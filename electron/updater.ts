import { app } from 'electron';
import { autoUpdater, ProgressInfo, UpdateInfo } from 'electron-updater';
import { UpdaterState } from './shared/types';
import { normalizeFeedUrl } from './updateConfig';

export class AppUpdater {
  private state: UpdaterState;
  private onStateChange: ((state: UpdaterState) => void) | null = null;
  private initialTimer: NodeJS.Timeout | null = null;
  private periodicTimer: NodeJS.Timeout | null = null;
  private manualRequest = false;

  constructor(initialFeedUrl?: string | null) {
    const ver = app.getVersion();
    this.state = {
      stage: 'idle',
      currentVersion: ver,
      availableVersion: null,
      version: ver,
      progressPercent: 0,
      percent: 0,
      downloadedMb: 0,
      totalMb: 0,
      transferredBytes: 0,
      totalBytes: 0,
      bytesPerSecond: 0,
      message: 'Up to date',
      lastCheckedAt: null,
      feedUrl: normalizeFeedUrl(initialFeedUrl),
    };
  }

  public getStatus(): UpdaterState {
    return { ...this.state };
  }

  private emit(patch: Partial<UpdaterState>): void {
    this.state = { ...this.state, ...patch };
    this.onStateChange?.(this.getStatus());
  }

  public setFeedUrl(url: string): UpdaterState {
    const normalized = normalizeFeedUrl(url);
    this.emit({ feedUrl: normalized });
    if (app.isPackaged) {
      try {
        autoUpdater.setFeedURL({ provider: 'generic', url: normalized });
      } catch {
        // ignore invalid URL until check
      }
    }
    return this.getStatus();
  }

  public init(onStateChange: (state: UpdaterState) => void): void {
    this.onStateChange = onStateChange;

    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;

    try {
      autoUpdater.setFeedURL({ provider: 'generic', url: this.state.feedUrl });
    } catch {
      // ignore if dev/offline
    }

    autoUpdater.on('checking-for-update', () => {
      this.emit({
        stage: 'checking',
        message: 'Checking for updates...',
      });
    });

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      this.emit({
        stage: 'downloading',
        availableVersion: info.version,
        version: info.version,
        progressPercent: 0,
        percent: 0,
        downloadedMb: 0,
        totalMb: 0,
        transferredBytes: 0,
        totalBytes: 0,
        bytesPerSecond: 0,
        message: `Updating ZRC Browser v${info.version} — starting download...`,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.emit({
        stage: 'up_to_date',
        availableVersion: null,
        version: this.state.currentVersion,
        progressPercent: 0,
        percent: 0,
        downloadedMb: 0,
        totalMb: 0,
        transferredBytes: 0,
        totalBytes: 0,
        bytesPerSecond: 0,
        message: `ZRC Browser v${this.state.currentVersion} is up to date`,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('download-progress', (prog: ProgressInfo) => {
      const transferredBytes = Math.max(0, Number(prog.transferred) || 0);
      const totalBytes = Math.max(0, Number(prog.total) || 0);
      const bytesPerSecond = Math.max(0, Number(prog.bytesPerSecond) || 0);
      const downloadedMb = Math.round((transferredBytes / (1024 * 1024)) * 10) / 10;
      const totalMb = Math.round((totalBytes / (1024 * 1024)) * 10) / 10;
      const speedMb = (bytesPerSecond / (1024 * 1024)).toFixed(1);
      const pct = Math.max(0, Math.min(100, Math.round(prog.percent)));
      const targetVer = this.state.availableVersion || this.state.version || '';
      const verLabel = targetVer ? ` v${targetVer}` : '';
      this.emit({
        stage: 'downloading',
        progressPercent: pct,
        percent: pct,
        downloadedMb,
        totalMb,
        transferredBytes,
        totalBytes,
        bytesPerSecond,
        message: `Updating ZRC Browser${verLabel} — ${downloadedMb.toFixed(1)} MB / ${totalMb.toFixed(1)} MB (${pct}%) · ${speedMb} MB/s`,
      });
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      this.emit({
        stage: 'downloaded',
        availableVersion: info.version,
        version: info.version,
        progressPercent: 100,
        percent: 100,
        bytesPerSecond: 0,
        message: `ZRC Browser v${info.version} ready to install`,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('error', (err: Error) => {
      const msg = (err?.message || 'Update check failed').split('\n')[0].slice(0, 90);
      this.emit({
        stage: 'error',
        bytesPerSecond: 0,
        message: this.manualRequest
          ? `Update server unavailable (${msg})`
          : `Auto-update error (${msg})`,
        lastCheckedAt: new Date().toISOString(),
      });
      this.manualRequest = false;
    });

    // Automatic initial check 2s after startup, then every 30 minutes
    this.initialTimer = setTimeout(() => {
      void this.checkForUpdates(false);
    }, 2000);
    this.periodicTimer = setInterval(() => {
      void this.checkForUpdates(false);
    }, 30 * 60 * 1000);
  }

  public async checkForUpdates(manual = true): Promise<UpdaterState> {
    this.manualRequest = manual;
    if (!app.isPackaged) {
      if (manual) {
        this.emit({
          stage: 'up_to_date',
          version: this.state.currentVersion,
          message: `Development build v${this.state.currentVersion} (auto-updater active in packaged installer)`,
          lastCheckedAt: new Date().toISOString(),
        });
      }
      this.manualRequest = false;
      return this.getStatus();
    }
    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      const msg = err instanceof Error ? err.message.split('\n')[0].slice(0, 90) : 'Update check failed';
      this.emit({
        stage: 'error',
        message: `Update check failed (${msg})`,
        lastCheckedAt: new Date().toISOString(),
      });
    }
    this.manualRequest = false;
    return this.getStatus();
  }

  public async downloadUpdate(): Promise<UpdaterState> {
    if (!app.isPackaged) return this.getStatus();
    try {
      await autoUpdater.downloadUpdate();
    } catch {
      // handled by error event
    }
    return this.getStatus();
  }

  public installNow(): void {
    if (!app.isPackaged) return;
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
  }

  public dispose(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
  }
}
