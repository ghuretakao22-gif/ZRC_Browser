import path from 'node:path';
import { BrowserWindow, globalShortcut, screen } from 'electron';
import { AppDatabase } from '../db/database';
import { StartSyncInput, SyncState, SyncWindowMember } from '../shared/types';
import { ProfileLauncher } from './profileLauncher';
import { SyncLocatorBridge } from './syncLocatorBridge';
import { WinWindowHelper } from './winWindowHelper';
import { WinSyncHelper } from './winSyncHelper';

const BAR_WIDTH = 1040;
const BAR_COLLAPSED_HEIGHT = 54;

export class SyncManager {
  private readonly syncHelper = new WinSyncHelper();
  private active = false;
  private paused = false;
  private humanize = false;
  private smartTarget = true;
  private autoMaster = true;
  private zoomPercent = 100;
  private lastSkippedCount = 0;
  private lastSkipMessage: string | null = null;
  private skipClearTimer: NodeJS.Timeout | null = null;
  private humanizeMinMs = 15;
  private humanizeMaxMs = 45;
  private humanizeJitterPx = 1;
  private masterProfileId: string | null = null;
  private followerProfileIds = new Set<string>();
  private lastError: string | null = null;
  private syncBarWindow: BrowserWindow | null = null;

  constructor(
    private readonly db: AppDatabase,
    private readonly launcher: ProfileLauncher,
    private readonly winHelper: WinWindowHelper,
    private readonly preloadPath: string,
    private readonly iconPath: string,
    private readonly onStateChange: (state: SyncState) => void,
    private readonly onBeforeGridArrange?: () => void,
    private readonly locatorBridge?: SyncLocatorBridge
  ) {
    this.locatorBridge?.setOnConnectionChange(() => {
      if (this.active) {
        this.emitState();
      }
    });

    this.syncHelper.onAutoMaster((newMasterPid) => {
      void this.handleAutoMasterSwitchFromOs(newMasterPid);
    });

    this.syncHelper.onMasterClick((clickId, masterPid, rx, ry) => {
      if (!this.active || this.paused || !this.smartTarget || !this.locatorBridge) {
        this.syncHelper.sendClickTargets(clickId, [], []);
        return;
      }
      const running = this.getRunningMembers();
      const pidByProfile = new Map(running.map((r) => [r.profileId, r.pid]));
      const profileByPid = new Map(running.map((r) => [r.pid, r.profileId]));
      const originMasterId = profileByPid.get(masterPid) ?? this.masterProfileId;
      if (
        this.autoMaster &&
        originMasterId &&
        originMasterId !== this.masterProfileId &&
        running.some((r) => r.profileId === originMasterId)
      ) {
        const prevMaster = this.masterProfileId;
        this.masterProfileId = originMasterId;
        this.followerProfileIds.delete(originMasterId);
        if (prevMaster && prevMaster !== originMasterId && pidByProfile.has(prevMaster)) {
          this.followerProfileIds.add(prevMaster);
        }
        this.locatorBridge.setSyncState({
          active: this.active,
          paused: this.paused,
          smartTarget: this.smartTarget,
          autoMaster: this.autoMaster,
          zoomPercent: this.zoomPercent,
          masterProfileId: this.masterProfileId,
          followerProfileIds: Array.from(this.followerProfileIds),
        });
        this.emitState();
      }

      const targetFollowerIds = Array.from(this.followerProfileIds).filter(
        (id) => id !== originMasterId && pidByProfile.has(id)
      );
      if (!originMasterId || targetFollowerIds.length === 0) {
        this.syncHelper.sendClickTargets(clickId, [], []);
        return;
      }

      void this.locatorBridge
        .resolveClickTargets(rx, ry, originMasterId, targetFollowerIds, 220)
        .then((res) => {
          const targets = res.hits
            .map((h) => {
              const pid = pidByProfile.get(h.profileId);
              return pid ? { pid, tx: h.tx, ty: h.ty } : null;
            })
            .filter((t): t is { pid: number; tx: number; ty: number } => Boolean(t));
          const skipPids = res.rejectedProfileIds
            .map((id) => pidByProfile.get(id))
            .filter((p): p is number => typeof p === 'number' && p > 0);
          this.syncHelper.sendClickTargets(clickId, targets, skipPids);
          if (res.rejectedProfileIds.length > 0) {
            this.recordSkippedNotice(res.rejectedProfileIds.length);
          }
        })
        .catch(() => {
          this.syncHelper.sendClickTargets(clickId, [], []);
        });
    });
  }

  private handleAutoMasterSwitchFromOs(newMasterPid: number): void {
    if (!this.active || !this.autoMaster || this.paused) return;
    const running = this.getRunningMembers();
    const member = running.find((r) => r.pid === newMasterPid);
    if (!member || member.profileId === this.masterProfileId) return;
    const prevMaster = this.masterProfileId;
    this.masterProfileId = member.profileId;
    this.followerProfileIds.delete(member.profileId);
    if (prevMaster && prevMaster !== member.profileId && running.some((r) => r.profileId === prevMaster)) {
      this.followerProfileIds.add(prevMaster);
    }
    this.locatorBridge?.setSyncState({
      active: this.active,
      paused: this.paused,
      smartTarget: this.smartTarget,
      autoMaster: this.autoMaster,
      zoomPercent: this.zoomPercent,
      masterProfileId: this.masterProfileId,
      followerProfileIds: Array.from(this.followerProfileIds),
    });
    this.emitState();
  }

  private recordSkippedNotice(count: number): void {
    this.lastSkippedCount = count;
    this.lastSkipMessage = `Skipped ${count} — element not on page`;
    if (this.skipClearTimer) clearTimeout(this.skipClearTimer);
    this.skipClearTimer = setTimeout(() => {
      this.skipClearTimer = null;
      this.lastSkippedCount = 0;
      this.lastSkipMessage = null;
      if (this.active) this.emitState();
    }, 3200);
    this.emitState();
  }

  private getRunningMembers(): Array<{ profileId: string; profileName: string; pid: number }> {
    return this.launcher.getRunningPids().map((p) => ({
      profileId: p.profileId,
      profileName: this.db.getProfileRecord(p.profileId)?.name ?? p.profileId,
      pid: p.pid,
    }));
  }

  public getState(): SyncState {
    const running = this.getRunningMembers();
    const members: SyncWindowMember[] = running.map((r) => ({
      profileId: r.profileId,
      profileName: r.profileName,
      pid: r.pid,
      isMaster: this.active && r.profileId === this.masterProfileId,
      isIncluded: this.active && this.followerProfileIds.has(r.profileId),
    }));

    return {
      active: this.active,
      paused: this.paused,
      humanize: this.humanize,
      smartTarget: this.smartTarget,
      autoMaster: this.autoMaster,
      zoomPercent: this.zoomPercent,
      humanizeMinMs: this.humanizeMinMs,
      humanizeMaxMs: this.humanizeMaxMs,
      humanizeJitterPx: this.humanizeJitterPx,
      masterProfileId: this.masterProfileId,
      followerProfileIds: Array.from(this.followerProfileIds),
      connectedLocatorIds: this.locatorBridge?.getConnectedProfileIds() ?? [],
      lastSkippedCount: this.lastSkippedCount,
      lastSkipMessage: this.lastSkipMessage,
      members,
      error: this.lastError,
    };
  }

  private emitState(): SyncState {
    const st = this.getState();
    this.onStateChange(st);
    if (this.syncBarWindow && !this.syncBarWindow.isDestroyed()) {
      this.syncBarWindow.webContents.send('sync:state', st);
    }
    return st;
  }

  private async pushHookConfig(): Promise<void> {
    if (!this.active || !this.masterProfileId) return;
    const running = this.getRunningMembers();
    const pidByProfile = new Map(running.map((r) => [r.profileId, r.pid]));
    const masterPid = pidByProfile.get(this.masterProfileId);
    if (!masterPid) return;

    const followerPids: number[] = [];
    for (const fid of this.followerProfileIds) {
      if (fid === this.masterProfileId) continue;
      const fpid = pidByProfile.get(fid);
      if (fpid) followerPids.push(fpid);
    }

    this.locatorBridge?.setSyncState({
      active: this.active,
      paused: this.paused,
      smartTarget: this.smartTarget,
      autoMaster: this.autoMaster,
      zoomPercent: this.zoomPercent,
      masterProfileId: this.masterProfileId,
      followerProfileIds: Array.from(this.followerProfileIds),
    });

    await this.syncHelper.configure({
      masterPid,
      followerPids,
      humanize: this.humanize,
      minMs: this.humanizeMinMs,
      maxMs: this.humanizeMaxMs,
      jitterPx: this.humanizeJitterPx,
      paused: this.paused,
      smartTarget: this.smartTarget,
      autoMaster: this.autoMaster,
    });
  }

  private registerHotkey(): void {
    try {
      if (globalShortcut.isRegistered('F8')) {
        globalShortcut.unregister('F8');
      }
      globalShortcut.register('F8', () => {
        if (this.active) {
          void this.togglePause();
        }
      });
    } catch {
      // ignore if F8 claimed by OS/other app
    }
  }

  private unregisterHotkey(): void {
    try {
      if (globalShortcut.isRegistered('F8')) {
        globalShortcut.unregister('F8');
      }
    } catch {
      // ignore
    }
  }

  private openFloatingBar(): void {
    if (this.syncBarWindow && !this.syncBarWindow.isDestroyed()) {
      this.syncBarWindow.setAlwaysOnTop(true, 'screen-saver');
      this.syncBarWindow.show();
      this.syncBarWindow.moveTop();
      return;
    }

    const workArea = screen.getPrimaryDisplay().workArea;
    const x = Math.round(workArea.x + Math.max(0, (workArea.width - BAR_WIDTH) / 2));
    const y = workArea.y + 6;

    const win = new BrowserWindow({
      width: BAR_WIDTH,
      height: BAR_COLLAPSED_HEIGHT,
      x,
      y,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      hasShadow: false,
      backgroundColor: '#00000000',
      title: 'ZRC Browser Synchronizer',
      ...(this.iconPath ? { icon: this.iconPath } : {}),
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    win.setAlwaysOnTop(true, 'screen-saver');

    if (process.env.VITE_DEV_SERVER_URL) {
      void win.loadURL(`${process.env.VITE_DEV_SERVER_URL}#/sync-bar`);
    } else {
      void win.loadFile(path.join(__dirname, '../../dist/index.html'), { hash: '/sync-bar' });
    }

    const ensureShown = () => {
      if (!win.isDestroyed()) {
        win.setAlwaysOnTop(true, 'screen-saver');
        win.show();
        win.moveTop();
      }
    };

    win.once('ready-to-show', ensureShown);
    setTimeout(ensureShown, 350);

    win.webContents.once('did-finish-load', () => {
      if (!win.isDestroyed()) {
        win.webContents.send('sync:state', this.getState());
        ensureShown();
      }
    });

    win.on('closed', () => {
      this.syncBarWindow = null;
      if (this.active) {
        void this.stopSync();
      }
    });

    this.syncBarWindow = win;
  }

  public setBarHeight(heightPx: number): void {
    if (!this.syncBarWindow || this.syncBarWindow.isDestroyed()) return;
    const clamped = Math.max(BAR_COLLAPSED_HEIGHT, Math.min(420, Math.round(heightPx)));
    const [curW] = this.syncBarWindow.getSize();
    this.syncBarWindow.setSize(curW || BAR_WIDTH, clamped, false);
  }

  public async startSync(input: StartSyncInput): Promise<SyncState> {
    const running = this.getRunningMembers();
    if (running.length < 2) {
      throw new Error('Launch at least 2 browser profiles before starting the Synchronizer.');
    }

    const masterValid = running.some((r) => r.profileId === input.masterProfileId);
    const masterId = masterValid ? input.masterProfileId : running[0].profileId;
    const runningIds = new Set(running.map((r) => r.profileId));

    const nextFollowers = new Set<string>();
    if (input.followerProfileIds && input.followerProfileIds.length > 0) {
      for (const fid of input.followerProfileIds) {
        if (fid !== masterId && runningIds.has(fid)) {
          nextFollowers.add(fid);
        }
      }
    } else {
      for (const r of running) {
        if (r.profileId !== masterId) {
          nextFollowers.add(r.profileId);
        }
      }
    }

    this.active = true;
    this.paused = false;
    this.humanize = input.humanize !== undefined ? input.humanize : false;
    this.smartTarget = input.smartTarget !== undefined ? input.smartTarget : true;
    this.autoMaster = input.autoMaster !== undefined ? Boolean(input.autoMaster) : true;
    if (typeof input.zoomPercent === 'number' && Number.isFinite(input.zoomPercent)) {
      this.zoomPercent = Math.max(50, Math.min(200, Math.round(input.zoomPercent)));
    }
    this.lastSkippedCount = 0;
    this.lastSkipMessage = null;
    this.masterProfileId = masterId;
    this.followerProfileIds = nextFollowers;
    this.lastError = null;

    const syncMembers = [
      running.find((r) => r.profileId === masterId)!,
      ...running.filter((r) => nextFollowers.has(r.profileId)),
    ].filter(Boolean);
    const resolvedList = await this.syncHelper.resolveWindows(syncMembers.map((m) => m.pid));
    const validHwnds = resolvedList.filter((w) => w.topHwnd !== 0 && w.renderHwnd !== 0);
    console.info(
      '[SyncManager] Resolved windows:',
      syncMembers.map((m) => {
        const w = resolvedList.find((x) => x.pid === m.pid);
        return `${m.profileId}(pid=${m.pid},top=${w?.topHwnd ?? 0},render=${w?.renderHwnd ?? 0})`;
      }).join(', ')
    );
    if (validHwnds.length < 2) {
      this.active = false;
      this.masterProfileId = null;
      this.followerProfileIds.clear();
      const errMsg = `Synchronizer found only ${validHwnds.length} visible Chrome window(s) (need at least 2). Ensure browser windows are finished opening and not hidden.`;
      this.lastError = errMsg;
      this.emitState();
      throw new Error(errMsg);
    }

    this.registerHotkey();
    await this.pushHookConfig();
    this.openFloatingBar();

    if (input.autoGrid) {
      await this.arrangeGrid();
    } else {
      this.focusMaster();
    }

    return this.emitState();
  }

  public async stopSync(): Promise<SyncState> {
    const wasActive = this.active;
    this.active = false;
    this.paused = false;
    this.masterProfileId = null;
    this.followerProfileIds.clear();
    this.locatorBridge?.setSyncState({
      active: false,
      paused: false,
      smartTarget: this.smartTarget,
      autoMaster: this.autoMaster,
      masterProfileId: null,
      followerProfileIds: [],
    });
    this.unregisterHotkey();
    await this.syncHelper.stopHooks();

    if (this.syncBarWindow && !this.syncBarWindow.isDestroyed()) {
      const bar = this.syncBarWindow;
      this.syncBarWindow = null;
      bar.destroy();
    }

    if (wasActive) {
      return this.emitState();
    }
    return this.getState();
  }

  public async togglePause(): Promise<SyncState> {
    if (!this.active) return this.getState();
    return this.setPaused(!this.paused);
  }

  public async setPaused(paused: boolean): Promise<SyncState> {
    if (!this.active) return this.getState();
    this.paused = paused;
    this.locatorBridge?.setSyncState({
      active: this.active,
      paused: this.paused,
      smartTarget: this.smartTarget,
      autoMaster: this.autoMaster,
      zoomPercent: this.zoomPercent,
      masterProfileId: this.masterProfileId,
      followerProfileIds: Array.from(this.followerProfileIds),
    });
    await this.syncHelper.setPaused(paused);
    return this.emitState();
  }

  public async setMaster(profileId: string): Promise<SyncState> {
    if (!this.active) return this.getState();
    const running = this.getRunningMembers();
    if (!running.some((r) => r.profileId === profileId)) {
      return this.getState();
    }
    const prevMaster = this.masterProfileId;
    this.masterProfileId = profileId;
    this.followerProfileIds.delete(profileId);
    if (prevMaster && prevMaster !== profileId && running.some((r) => r.profileId === prevMaster)) {
      this.followerProfileIds.add(prevMaster);
    }
    await this.pushHookConfig();
    this.focusMaster();
    return this.emitState();
  }

  public async toggleFollower(profileId: string, included: boolean): Promise<SyncState> {
    if (!this.active || profileId === this.masterProfileId) return this.getState();
    const running = this.getRunningMembers();
    if (included && running.some((r) => r.profileId === profileId)) {
      this.followerProfileIds.add(profileId);
    } else {
      this.followerProfileIds.delete(profileId);
    }
    await this.pushHookConfig();
    return this.emitState();
  }

  public async setHumanize(
    humanize: boolean,
    minMs?: number,
    maxMs?: number,
    jitterPx?: number
  ): Promise<SyncState> {
    this.humanize = humanize;
    if (typeof minMs === 'number') this.humanizeMinMs = Math.max(0, Math.min(500, minMs));
    if (typeof maxMs === 'number') this.humanizeMaxMs = Math.max(this.humanizeMinMs, Math.min(600, maxMs));
    if (typeof jitterPx === 'number') this.humanizeJitterPx = Math.max(0, Math.min(6, jitterPx));
    if (this.active) {
      await this.pushHookConfig();
    }
    return this.emitState();
  }

  public async setSmartTarget(enabled: boolean): Promise<SyncState> {
    this.smartTarget = Boolean(enabled);
    if (this.active) {
      await this.pushHookConfig();
    }
    return this.emitState();
  }

  public async setAutoMaster(enabled: boolean): Promise<SyncState> {
    this.autoMaster = Boolean(enabled);
    if (this.active) {
      await this.pushHookConfig();
    }
    return this.emitState();
  }

  public setZoomPercent(zoomPercent: number): SyncState {
    this.zoomPercent = Math.max(50, Math.min(200, Math.round(zoomPercent)));
    this.locatorBridge?.setZoomPercent(this.zoomPercent);
    return this.emitState();
  }

  private getSyncedPidsOrdered(): number[] {
    const running = this.getRunningMembers();
    const pidById = new Map(running.map((r) => [r.profileId, r.pid]));
    const pids: number[] = [];
    if (this.masterProfileId && pidById.has(this.masterProfileId)) {
      pids.push(pidById.get(this.masterProfileId)!);
    }
    for (const fid of this.followerProfileIds) {
      const p = pidById.get(fid);
      if (p !== undefined && !pids.includes(p)) pids.push(p);
    }
    return pids;
  }

  public async arrangeGrid(): Promise<number> {
    const pids = this.active
      ? this.getSyncedPidsOrdered()
      : this.getRunningMembers().map((r) => r.pid);
    if (pids.length === 0 || process.platform !== 'win32') return 0;

    this.onBeforeGridArrange?.();

    // Leave 58px top strip cleanly for the Always-On-Top Floating Sync Bar
    const topStrip = this.active ? 58 : 0;
    const moves = pids.map((pid, idx) => {
      const b = this.launcher.computeTileBounds(idx, pids.length, topStrip);
      return { pid, ...b };
    });

    const moved = await this.winHelper.tileWindows(moves);
    this.focusMaster();
    if (this.syncBarWindow && !this.syncBarWindow.isDestroyed()) {
      this.syncBarWindow.setAlwaysOnTop(true, 'screen-saver');
      this.syncBarWindow.moveTop();
    }
    return moved;
  }

  public async cascadeReset(): Promise<number> {
    const pids = this.active
      ? this.getSyncedPidsOrdered()
      : this.getRunningMembers().map((r) => r.pid);
    if (pids.length === 0 || process.platform !== 'win32') return 0;

    const settings = this.db.getSettings();
    const wa = screen.getPrimaryDisplay().workArea;
    const topStrip = this.active ? 58 : 0;
    const winW = Math.min(wa.width, settings.defaultWindowWidth || 1280);
    const winH = Math.min(wa.height - topStrip, settings.defaultWindowHeight || 820);

    const moves = pids.map((pid, idx) => {
      const slot = idx % 8;
      return {
        pid,
        x: Math.min(wa.x + Math.max(0, wa.width - winW), wa.x + 28 + slot * 26),
        y: Math.min(wa.y + Math.max(topStrip, wa.height - winH), wa.y + topStrip + 12 + slot * 26),
        w: winW,
        h: winH,
      };
    });

    const moved = await this.winHelper.tileWindows(moves);
    this.focusMaster();
    return moved;
  }

  public focusMaster(): void {
    if (!this.masterProfileId) return;
    const m = this.getRunningMembers().find((r) => r.profileId === this.masterProfileId);
    if (m) {
      this.winHelper.focusWindow(m.pid);
    }
  }

  public async broadcastText(text: string): Promise<void> {
    if (!this.active || !text) return;
    const pids = this.getSyncedPidsOrdered();
    if (pids.length === 0) return;
    await this.syncHelper.broadcastText(pids, text);
  }

  public onRuntimeChanged(): void {
    if (!this.active) {
      this.emitState();
      return;
    }

    const running = this.getRunningMembers();
    if (running.length < 2) {
      void this.stopSync();
      return;
    }

    const runningIds = new Set(running.map((r) => r.profileId));
    let changed = false;

    for (const fid of Array.from(this.followerProfileIds)) {
      if (!runningIds.has(fid)) {
        this.followerProfileIds.delete(fid);
        changed = true;
      }
    }

    if (!this.masterProfileId || !runningIds.has(this.masterProfileId)) {
      const nextMaster =
        Array.from(this.followerProfileIds).find((id) => runningIds.has(id)) ??
        running[0].profileId;
      this.masterProfileId = nextMaster;
      this.followerProfileIds.delete(nextMaster);
      changed = true;
    }

    if (changed) {
      void this.pushHookConfig();
    }
    this.emitState();
  }

  public close(): void {
    this.unregisterHotkey();
    this.syncHelper.close();
    if (this.syncBarWindow && !this.syncBarWindow.isDestroyed()) {
      this.syncBarWindow.destroy();
      this.syncBarWindow = null;
    }
  }
}
