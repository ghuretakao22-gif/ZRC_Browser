import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AppDatabase } from './db/database';
import { detectInstalledBrowsers, resolveBrowserExecutable } from './core/browserDetector';
import { getInstalledBrowserCoreStatus, installOrUpdateBrowserCore } from './core/browserCore';
import { AutoIntelligenceManager } from './core/autoIntelligence';
import { generateFingerprint } from './core/fingerprint';
import { parseProxyBulkText, parseProxyLine } from './core/proxyParser';
import { testProxiesBatch, testProxyConnection } from './core/proxyTester';
import { ProfileLauncher } from './core/profileLauncher';
import { warmUpProfile } from './core/profileWarmer';
import { validateUnpackedExtension } from './core/extensionManager';
import { ResourceMonitor } from './core/resourceMonitor';
import { DiagnosticsServer } from './core/diagnostics';
import { exportDatabaseBackup, restoreDatabaseBackup } from './core/backup';
import { WinWindowHelper } from './core/winWindowHelper';
import { SyncLocatorBridge } from './core/syncLocatorBridge';
import { SyncManager } from './core/syncManager';
import { migrateLegacyZrcLoginData } from './core/legacyMigration';
import { RemoteControlManager } from './core/remoteControl';
import { AppUpdater } from './updater';
import {
  AppSettings,
  CreateProfileInput,
  CreateProxyInput,
  DevicePresetId,
  GpuMode,
  MAX_PROFILES,
  MAX_PROXIES,
  MAX_QUICK_LAUNCH,
  QuickBatchRequest,
  QuickBatchResult,
  StartSyncInput,
  UpdateProfileInput,
  UpdateProxyInput,
  WebRTCMode,
} from './shared/types';

let mainWindow: BrowserWindow | null = null;
let db: AppDatabase | null = null;
let launcher: ProfileLauncher | null = null;
let monitor: ResourceMonitor | null = null;
let diagServer: DiagnosticsServer | null = null;
let winHelper: WinWindowHelper | null = null;
let locatorBridge: SyncLocatorBridge | null = null;
let syncManager: SyncManager | null = null;
let appUpdater: AppUpdater | null = null;
let autoIntel: AutoIntelligenceManager | null = null;
let remoteControl: RemoteControlManager | null = null;
let bgTrimTimer: NodeJS.Timeout | null = null;
let resolvedAppIconPath = '';
let resolvedProfileIconPath = '';

function resolveDiskAssetIcon(userDataDir: string, resourceName: string, localDestName: string): string {
  const candidates = [
    path.join(process.resourcesPath ?? '', resourceName),
    path.join(__dirname, '../build', resourceName),
  ];
  const src = candidates.find((p) => p && fs.existsSync(p));
  if (!src) return '';
  const dest = path.join(userDataDir, localDestName);
  try {
    fs.copyFileSync(src, dest);
    return dest;
  } catch {
    return src;
  }
}

function sendToRenderer(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
}

function getChromeMajorSafe(configuredPath: string): number {
  try {
    return resolveBrowserExecutable(configuredPath).majorVersion;
  } catch {
    return 134;
  }
}

function createMainWindow(theme: 'dark' | 'light' = 'light'): void {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 960,
    minHeight: 580,
    show: false,
    backgroundColor: theme === 'dark' ? '#0E1014' : '#F7F8FA',
    title: 'ZRC Browser',
    ...(resolvedAppIconPath && fs.existsSync(resolvedAppIconPath) ? { icon: resolvedAppIconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(
  database: AppDatabase,
  profLauncher: ProfileLauncher,
  resMonitor: ResourceMonitor,
  diagnostics: DiagnosticsServer
): void {
  // ---- SETTINGS & BROWSER ----
  ipcMain.handle('settings:get', () => database.getSettings());
  ipcMain.handle('settings:update', (_e, partial: Partial<AppSettings>) =>
    database.updateSettings(partial)
  );
  ipcMain.handle('browser:detect', () => detectInstalledBrowsers());
  ipcMain.handle('browserCore:status', () => getInstalledBrowserCoreStatus());
  ipcMain.handle('browserCore:install', async () => {
    const intelStable = autoIntel?.getCurrentIntel()?.chromeStable;
    const override =
      intelStable?.version && intelStable?.win64Url
        ? { version: intelStable.version, downloadUrl: intelStable.win64Url, sha256: intelStable.sha256 }
        : null;
    const status = await installOrUpdateBrowserCore((ev) => {
      sendToRenderer('browserCore:progress', ev);
    }, override);
    if (status.installed && status.executablePath) {
      database.updateSettings({ browserPath: status.executablePath });
      sendToRenderer('profiles:changed');
    }
    return status;
  });

  // ---- AUTONOMOUS INTELLIGENCE & AUTO-SYNC ----
  ipcMain.handle('intel:getStatus', () => autoIntel?.getStatus() ?? null);
  ipcMain.handle('intel:syncNow', async () => {
    const intelStatus = await autoIntel?.syncNow(true);
    void appUpdater?.checkForUpdates(false);
    return intelStatus ?? null;
  });
  ipcMain.handle('browser:pickExecutable', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select Chrome / Chromium Executable',
      properties: ['openFile'],
      filters: [{ name: 'Executable', extensions: ['exe'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  // ---- METRICS & DIAGNOSTICS ----
  ipcMain.handle('system:metrics', () => resMonitor.collectMetrics(profLauncher, winHelper ?? undefined));
  ipcMain.handle('system:trimRam', () => profLauncher.trimRunningProfiles(false));
  ipcMain.handle('diagnostics:info', () => ({ localDiagUrl: diagnostics.getUrl() }));

  // ---- AUTO-UPDATER ----
  ipcMain.handle('updater:getStatus', () => appUpdater?.getStatus() ?? null);
  ipcMain.handle('updater:check', () => appUpdater?.checkForUpdates(true) ?? null);
  ipcMain.handle('updater:download', () => appUpdater?.downloadUpdate() ?? null);
  ipcMain.handle('updater:installNow', () => {
    appUpdater?.installNow();
  });
  ipcMain.handle('updater:installFromFile', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select ZRC Browser Installer (.exe)',
      properties: ['openFile'],
      filters: [{ name: 'ZRC Browser Setup', extensions: ['exe'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return false;
    const installerPath = res.filePaths[0];
    const child = spawn(installerPath, [], { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => app.quit(), 250);
    return true;
  });
  ipcMain.handle('updater:setFeedUrl', (_e, url: string) => {
    database.updateSettings({ updateFeedUrl: url });
    return appUpdater?.setFeedUrl(url) ?? null;
  });

  // ---- REMOTE CONTROL & ACCESS GATE ----
  ipcMain.handle('remote:getStatus', () => remoteControl?.getState() ?? null);
  ipcMain.handle('remote:checkNow', () => remoteControl?.checkNow() ?? null);
  ipcMain.handle('remote:submitAccessKey', async (_e, key: string) => {
    database.updateSettings({ remoteAccessKey: key.trim() });
    return (await remoteControl?.checkNow(key.trim())) ?? null;
  });

  // ---- PROFILES ----
  ipcMain.handle('profiles:list', () => {
    return database.listProfileRecords().map((rec) => profLauncher.toProfileView(rec));
  });

  ipcMain.handle('profiles:quickAdd', () => {
    const settings = database.getSettings();
    const major = getChromeMajorSafe(settings.browserPath);
    const existingCount = database.listProfileRecords().length;
    const name = `Profile ${String(existingCount + 1).padStart(2, '0')}`;
    const rec = database.createProfile({
      name,
      groupName: 'Default',
      startupUrl: settings.defaultStartupUrl,
      webrtcMode: 'proxy_only',
      windowWidth: settings.defaultWindowWidth,
      windowHeight: settings.defaultWindowHeight,
      autoClearHistory: settings.autoClearHistoryDefault ?? false,
      fingerprint: generateFingerprint(major, {
        gpuMode: settings.gpuMode ?? 'real_hardware',
        useDailyPool: settings.dailyAutoRefreshIntel !== false,
      }),
    });
    sendToRenderer('profiles:changed');
    return profLauncher.toProfileView(rec);
  });

  ipcMain.handle('profiles:create', (_e, input: CreateProfileInput) => {
    const settings = database.getSettings();
    const major = getChromeMajorSafe(settings.browserPath);
    const fp =
      input.fingerprint ??
      generateFingerprint(major, {
        gpuMode: settings.gpuMode ?? 'real_hardware',
        useDailyPool: settings.dailyAutoRefreshIntel !== false,
      });
    const rec = database.createProfile({
      ...input,
      autoClearHistory: input.autoClearHistory ?? settings.autoClearHistoryDefault ?? false,
      fingerprint: fp,
    });
    sendToRenderer('profiles:changed');
    return profLauncher.toProfileView(rec);
  });

  ipcMain.handle('profiles:pasteProxy', async (_e, profileId: string, proxyText: string) => {
    const parsed = parseProxyLine(proxyText);
    if (!parsed.valid) {
      throw new Error(parsed.error || 'Invalid proxy format');
    }
    const [created] = database.createProxies([
      {
        name: parsed.hasExplicitScheme
          ? `${parsed.protocol.toUpperCase()} ${parsed.host}:${parsed.port}`
          : `Auto ${parsed.host}:${parsed.port}`,
        protocol: parsed.protocol,
        host: parsed.host,
        port: parsed.port,
        username: parsed.username,
        password: parsed.password,
      },
    ]);
    database.assignProxyToProfile(profileId, created.id);
    sendToRenderer('proxies:changed');
    sendToRenderer('profiles:changed');

    const creds = database.getProxyCredentials(created.id);
    if (creds) {
      const testRes = await testProxyConnection(created.id, creds, {
        hardCapMs: 12000,
        autoDetectProtocol: !parsed.hasExplicitScheme,
      });
      database.saveProxyTestResult(testRes);
      sendToRenderer('proxies:changed');
      sendToRenderer('profiles:changed');
    }
    const updatedRec = database.getProfileRecord(profileId);
    if (!updatedRec) throw new Error('Profile not found');
    return profLauncher.toProfileView(updatedRec);
  });

  ipcMain.handle(
    'profiles:bulkCreate',
    (
      _e,
      input: {
        count: number;
        namePattern: string;
        groupName: string;
        startupUrl: string;
        proxyIds: string[];
        webrtcMode: WebRTCMode;
      }
    ) => {
      const settings = database.getSettings();
      const major = getChromeMajorSafe(settings.browserPath);
      const count = Math.max(1, Math.min(MAX_PROFILES, Math.floor(input.count)));
      const currentTotal = database.getProfileCount();
      if (currentTotal + count > MAX_PROFILES) {
        throw new Error(
          `Profile limit reached (${currentTotal}/${MAX_PROFILES}). Please delete old profiles from Browser Profiles before creating new ones.`
        );
      }
      const created = [];
      for (let i = 0; i < count; i++) {
        const num = i + 1;
        const name = (input.namePattern || 'Profile {n}').replace(/\{n\}/gi, String(num).padStart(2, '0'));
        const proxyId = input.proxyIds.length > 0 ? input.proxyIds[i % input.proxyIds.length] : null;
        const rec = database.createProfile({
          name,
          groupName: input.groupName || 'Default',
          proxyId,
          startupUrl: input.startupUrl || settings.defaultStartupUrl,
          webrtcMode: input.webrtcMode || 'proxy_only',
          fingerprint: generateFingerprint(major, { gpuMode: settings.gpuMode ?? 'real_hardware' }),
        });
        created.push(profLauncher.toProfileView(rec));
      }
      sendToRenderer('profiles:changed');
      sendToRenderer('proxies:changed');
      return created;
    }
  );

  ipcMain.handle('profiles:update', (_e, input: UpdateProfileInput) => {
    const rec = database.updateProfile(input);
    if (!rec) throw new Error('Profile not found');
    sendToRenderer('profiles:changed');
    sendToRenderer('proxies:changed');
    return profLauncher.toProfileView(rec);
  });

  ipcMain.handle('profiles:duplicate', (_e, profileId: string) => {
    const orig = database.getProfileRecord(profileId);
    if (!orig) throw new Error('Profile not found');
    const settings = database.getSettings();
    const major = getChromeMajorSafe(settings.browserPath);
    const extIds = database.getProfileExtensionIds(profileId);
    const rec = database.createProfile({
      name: `${orig.name} (Copy)`,
      groupName: orig.group_name,
      notes: orig.notes,
      proxyId: orig.proxy_id,
      startupUrl: orig.startup_url,
      webrtcMode: orig.webrtc_mode,
      windowWidth: orig.window_width,
      windowHeight: orig.window_height,
      fingerprint: generateFingerprint(major, {
        gpuMode: settings.gpuMode ?? 'real_hardware',
        useDailyPool: settings.dailyAutoRefreshIntel !== false,
      }),
      extensionIds: extIds,
    });
    sendToRenderer('profiles:changed');
    return profLauncher.toProfileView(rec);
  });

  ipcMain.handle('profiles:delete', async (_e, profileIds: string[]) => {
    for (const id of profileIds) {
      await profLauncher.stopProfile(id);
      profLauncher.deleteProfileDirectory(id);
    }
    const count = database.deleteProfiles(profileIds);
    sendToRenderer('profiles:changed');
    sendToRenderer('proxies:changed');
    return count;
  });

  ipcMain.handle(
    'profiles:regenerateFingerprint',
    (_e, profileId?: string, gpuMode?: GpuMode, devicePreset?: DevicePresetId) => {
      const settings = database.getSettings();
      const major = getChromeMajorSafe(settings.browserPath);
      const fp = generateFingerprint(major, {
        gpuMode: gpuMode ?? settings.gpuMode ?? 'real_hardware',
        devicePreset: devicePreset ?? 'windows_desktop',
        useDailyPool: settings.dailyAutoRefreshIntel !== false,
      });
      if (profileId) {
        database.updateProfile({ id: profileId, fingerprint: fp });
        sendToRenderer('profiles:changed');
      }
      return fp;
    }
  );

  ipcMain.handle('profiles:warmUp', async (_e, profileId: string, customUrls?: string[]) => {
    return warmUpProfile(profLauncher, profileId, customUrls);
  });

  ipcMain.handle('profiles:openFolder', async (_e, profileId: string) => {
    const dir = profLauncher.getProfileDir(profileId);
    await shell.openPath(dir);
  });

  ipcMain.handle('profiles:clearCache', (_e, profileId: string) => {
    profLauncher.clearProfileCache(profileId);
  });

  ipcMain.handle('profiles:clearSiteData', (_e, profileIds: string[]) => {
    let cleared = 0;
    for (const id of profileIds) {
      profLauncher.clearProfileSiteData(id);
      cleared++;
    }
    return cleared;
  });

  ipcMain.handle('profiles:rotateIdentity', (_e, profileIds: string[]) => {
    const updated = [];
    for (const id of profileIds) {
      updated.push(profLauncher.rotateProfileIdentity(id));
    }
    sendToRenderer('profiles:changed');
    return updated;
  });

  ipcMain.handle('profiles:cleanQuickSessions', () => {
    const runningSet = new Set(profLauncher.getRunningPids().map((p) => p.profileId));
    const ephemeralIds = database.listEphemeralProfileIds().filter((id) => !runningSet.has(id));
    for (const id of ephemeralIds) {
      profLauncher.deleteProfileDirectory(id);
    }
    const deleted = database.deleteProfiles(ephemeralIds);
    sendToRenderer('profiles:changed');
    return deleted;
  });

  // ---- LAUNCH & CONTROL ----
  const assertNotRemoteLocked = () => {
    const st = remoteControl?.getState();
    if (st?.locked) {
      throw new Error(st.lockMessage || 'ZRC Browser is locked by administrator.');
    }
  };

  ipcMain.handle('profiles:launch', async (_e, profileId: string, overrideUrl?: string) => {
    assertNotRemoteLocked();
    await profLauncher.launchProfile(profileId, { overrideUrl });
  });

  ipcMain.handle('profiles:stop', async (_e, profileId: string) => {
    await profLauncher.stopProfile(profileId);
  });

  ipcMain.handle('profiles:launchBatch', async (_e, profileIds: string[], overrideUrls?: string[]) => {
    assertNotRemoteLocked();
    await profLauncher.launchBatch(profileIds, overrideUrls);
  });

  ipcMain.handle('profiles:stopBatch', async (_e, profileIds: string[]) => {
    await Promise.allSettled(profileIds.map((id) => profLauncher.stopProfile(id)));
  });

  ipcMain.handle('profiles:stopAll', async () => {
    await profLauncher.stopAll();
  });

  ipcMain.handle('profiles:restartBatch', async (_e, profileIds: string[]) => {
    assertNotRemoteLocked();
    await Promise.allSettled(profileIds.map((id) => profLauncher.stopProfile(id)));
    await profLauncher.launchBatch(profileIds);
  });

  ipcMain.handle('profiles:openUrls', async (_e, profileIds: string[], urls: string[]) => {
    await profLauncher.openUrlsInProfiles(profileIds, urls);
  });

  ipcMain.handle('profiles:tileWindows', async (_e, profileIds?: string[]) => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
      mainWindow.minimize();
    }
    return profLauncher.tileRunningWindows(profileIds);
  });

  ipcMain.handle('batch:cancel', () => {
    profLauncher.cancelBatch();
  });

  ipcMain.handle('batch:resume', () => {
    profLauncher.resumeAfterLowRam(true);
  });

  // ---- MULTI-WINDOW SYNCHRONIZER ----
  ipcMain.handle('sync:getState', () => syncManager?.getState() ?? null);
  ipcMain.handle('sync:start', (_e, input: StartSyncInput) => {
    if (!syncManager) throw new Error('Synchronizer not initialized');
    return syncManager.startSync(input);
  });
  ipcMain.handle('sync:stop', () => syncManager?.stopSync() ?? null);
  ipcMain.handle('sync:togglePause', () => syncManager?.togglePause() ?? null);
  ipcMain.handle('sync:setMaster', (_e, profileId: string) => syncManager?.setMaster(profileId) ?? null);
  ipcMain.handle('sync:toggleFollower', (_e, profileId: string, included: boolean) =>
    syncManager?.toggleFollower(profileId, included) ?? null
  );
  ipcMain.handle(
    'sync:setHumanize',
    (_e, humanize: boolean, minMs?: number, maxMs?: number, jitterPx?: number) =>
      syncManager?.setHumanize(humanize, minMs, maxMs, jitterPx) ?? null
  );
  ipcMain.handle('sync:setSmartTarget', (_e, enabled: boolean) =>
    syncManager?.setSmartTarget(enabled) ?? null
  );
  ipcMain.handle('sync:setAutoMaster', (_e, enabled: boolean) =>
    syncManager?.setAutoMaster(enabled) ?? null
  );
  ipcMain.handle('sync:setZoom', (_e, zoomPercent: number) =>
    syncManager?.setZoomPercent(zoomPercent) ?? null
  );
  ipcMain.handle('sync:arrangeGrid', () => syncManager?.arrangeGrid() ?? 0);
  ipcMain.handle('sync:cascadeReset', () => syncManager?.cascadeReset() ?? 0);
  ipcMain.handle('sync:focusMaster', () => {
    syncManager?.focusMaster();
  });
  ipcMain.handle('sync:broadcastText', (_e, text: string) => syncManager?.broadcastText(text));
  ipcMain.handle('sync:setBarHeight', (_e, heightPx: number) => {
    syncManager?.setBarHeight(heightPx);
  });

  // ---- QUICK BATCH LAUNCHER (PRIORITY #1) ----
  ipcMain.handle('quickBatch:launch', async (_e, req: QuickBatchRequest): Promise<QuickBatchResult> => {
    assertNotRemoteLocked();
    const settings = database.getSettings();
    const major = getChromeMajorSafe(settings.browserPath);
    const parsedProxies = parseProxyBulkText(req.proxyText);
    const validProxies = parsedProxies.filter((p) => p.valid);
    const invalidCount = parsedProxies.length - validProxies.length;

    const warnings: string[] = [];
    if (invalidCount > 0) {
      warnings.push(`Skipped ${invalidCount} malformed proxy line(s)`);
    }

    const count = Math.max(1, Math.floor(req.profileCount || validProxies.length || 1));
    if (count > MAX_QUICK_LAUNCH) {
      throw new Error(`Maximum ${MAX_QUICK_LAUNCH} profiles can be launched at once in Quick Launch.`);
    }
    const existingProfiles = database.getProfileCount();
    if (existingProfiles + count > MAX_PROFILES) {
      throw new Error(
        `Profile limit reached (${existingProfiles}/${MAX_PROFILES}). Please delete old profiles from Browser Profiles before creating new ones.`
      );
    }

    const cappedProxies = validProxies.slice(0, MAX_QUICK_LAUNCH);
    if (validProxies.length > MAX_QUICK_LAUNCH) {
      warnings.push(`Only the first ${MAX_QUICK_LAUNCH} proxies were used (Quick Launch max ${MAX_QUICK_LAUNCH})`);
    }
    const existingProxies = database.getProxyCount();
    if (existingProxies + cappedProxies.length > MAX_PROXIES) {
      throw new Error(
        `Proxy limit reached (${existingProxies}/${MAX_PROXIES}). Please delete unused proxies from Proxy Manager first.`
      );
    }

    const targetUrls = req.targetUrlsText
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter((u) => u.length > 0);
    const fallbackUrl = settings.defaultStartupUrl;

    const createdProxies =
      cappedProxies.length > 0
        ? database.createProxies(
            cappedProxies.map((p, idx) => ({
              name: p.hasExplicitScheme
                ? `Batch ${p.protocol.toUpperCase()} #${idx + 1}`
                : `Auto Batch #${idx + 1}`,
              protocol: p.protocol,
              host: p.host,
              port: p.port,
              username: p.username,
              password: p.password,
            }))
          )
        : [];

    if (req.testProxiesFirst && createdProxies.length > 0) {
      const checkItems = createdProxies
        .map((px, idx) => {
          const creds = database.getProxyCredentials(px.id);
          const autoDetect = !cappedProxies[idx]?.hasExplicitScheme;
          return creds ? { proxyId: px.id, upstream: creds, autoDetectProtocol: autoDetect } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const testResults = await testProxiesBatch(checkItems, 5, 12000);
      let failedGeo = 0;
      for (const res of testResults) {
        database.saveProxyTestResult(res);
        if (res.status !== 'connected') failedGeo++;
      }
      if (failedGeo > 0) {
        warnings.push(`${failedGeo} proxy(ies) failed Geo/connection check (marked in Proxy Manager); healthy profiles still launched`);
      }
    }

    const createdProfileIds: string[] = [];
    const prefix = (req.namePrefix || 'Quick Profile').trim();

    for (let i = 0; i < count; i++) {
      const proxy = createdProxies.length > 0 ? createdProxies[i % createdProxies.length] : null;
      const url =
        targetUrls.length > 0
          ? targetUrls[targetUrls.length === 1 ? 0 : i % targetUrls.length]
          : fallbackUrl;
      const name = `${prefix} ${String(i + 1).padStart(2, '0')}`;
      const rec = database.createProfile({
        name,
        groupName: req.savePersistent ? 'Batch' : 'Quick Session',
        proxyId: proxy ? proxy.id : null,
        startupUrl: url,
        webrtcMode: req.webrtcMode || 'proxy_only',
        isEphemeral: !req.savePersistent,
        fingerprint: generateFingerprint(major, {
          gpuMode: settings.gpuMode ?? 'real_hardware',
          useDailyPool: settings.dailyAutoRefreshIntel !== false,
        }),
      });
      createdProfileIds.push(rec.id);
    }

    sendToRenderer('proxies:changed');
    sendToRenderer('profiles:changed');

    if (req.autoTile !== settings.autoTileWindows) {
      database.updateSettings({ autoTileWindows: req.autoTile });
    }
    if (req.autoTile && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
      mainWindow.minimize();
    }

    const batchRes = await profLauncher.launchBatch(createdProfileIds, undefined, `quick-${Date.now()}`);

    return {
      createdProfileIds,
      createdProxyIds: createdProxies.map((p) => p.id),
      launchedCount: batchRes.launched,
      warnings,
    };
  });

  // ---- PROXIES ----
  ipcMain.handle('proxies:list', () => database.listProxies());
  ipcMain.handle('proxies:parsePreview', (_e, text: string) => parseProxyBulkText(text));
  ipcMain.handle('proxies:import', (_e, text: string) => {
    const parsed = parseProxyBulkText(text);
    const valid = parsed.filter((p) => p.valid);
    const created = database.createProxies(
      valid.map((p) => ({
        name: p.hasExplicitScheme ? `${p.protocol.toUpperCase()} ${p.host}:${p.port}` : `Auto ${p.host}:${p.port}`,
        protocol: p.protocol,
        host: p.host,
        port: p.port,
        username: p.username,
        password: p.password,
      }))
    );
    sendToRenderer('proxies:changed');
    return { created, invalidCount: parsed.length - valid.length };
  });

  ipcMain.handle('proxies:create', (_e, input: CreateProxyInput) => {
    const [created] = database.createProxies([input]);
    sendToRenderer('proxies:changed');
    return created;
  });

  ipcMain.handle('proxies:update', (_e, input: UpdateProxyInput) => {
    const updated = database.updateProxy(input);
    if (!updated) throw new Error('Proxy not found');
    sendToRenderer('proxies:changed');
    sendToRenderer('profiles:changed');
    return updated;
  });

  ipcMain.handle('proxies:delete', (_e, proxyIds: string[]) => {
    const count = database.deleteProxies(proxyIds);
    sendToRenderer('proxies:changed');
    sendToRenderer('profiles:changed');
    return count;
  });

  ipcMain.handle('proxies:test', async (_e, proxyId: string) => {
    const rec = database.getProxyRecord(proxyId);
    const creds = database.getProxyCredentials(proxyId);
    if (!rec || !creds) throw new Error('Proxy not found');
    const res = await testProxyConnection(proxyId, creds, {
      hardCapMs: 12000,
      autoDetectProtocol: rec.name.startsWith('Auto'),
    });
    database.saveProxyTestResult(res);
    sendToRenderer('proxies:changed');
    sendToRenderer('profiles:changed');
    return res;
  });

  ipcMain.handle('proxies:testAll', async (_e, proxyIds?: string[]) => {
    const list =
      proxyIds && proxyIds.length > 0
        ? proxyIds
        : database.listProxyRecords().map((r) => r.id);
    const items: Array<{
      proxyId: string;
      upstream: NonNullable<ReturnType<AppDatabase['getProxyCredentials']>>;
      autoDetectProtocol: boolean;
    }> = [];
    const missingResults = [];
    for (const id of list) {
      const rec = database.getProxyRecord(id);
      const creds = database.getProxyCredentials(id);
      if (rec && creds) {
        items.push({ proxyId: id, upstream: creds, autoDetectProtocol: rec.name.startsWith('Auto') });
      } else {
        missingResults.push({
          proxyId: id,
          status: 'unreachable' as const,
          exitIp: null,
          country: null,
          countryCode: null,
          city: null,
          timezone: null,
          latitude: null,
          longitude: null,
          latencyMs: null,
          errorMessage: 'Proxy missing',
        });
      }
    }
    const tested = await testProxiesBatch(items, 5, 12000);
    for (const res of tested) {
      database.saveProxyTestResult(res);
    }
    sendToRenderer('proxies:changed');
    sendToRenderer('profiles:changed');
    return [...tested, ...missingResults];
  });

  ipcMain.handle('proxies:assignSequentially', (_e, profileIds: string[], proxyIds: string[]) => {
    for (let i = 0; i < profileIds.length; i++) {
      const proxyId = proxyIds.length > 0 ? proxyIds[i % proxyIds.length] : null;
      database.assignProxyToProfile(profileIds[i], proxyId);
    }
    sendToRenderer('profiles:changed');
    sendToRenderer('proxies:changed');
  });

  ipcMain.handle('proxies:exportText', (_e, proxyIds?: string[]) => {
    const all = database.listProxyRecords();
    const filtered = proxyIds && proxyIds.length > 0 ? all.filter((r) => proxyIds.includes(r.id)) : all;
    return filtered
      .map((r) => {
        const creds = database.getProxyCredentials(r.id);
        const auth =
          creds?.username || creds?.password
            ? `${encodeURIComponent(creds.username ?? '')}:${encodeURIComponent(creds.password ?? '')}@`
            : '';
        return `${r.protocol}://${auth}${r.host}:${r.port}`;
      })
      .join('\n');
  });

  // ---- EXTENSIONS ----
  ipcMain.handle('extensions:list', () => database.listExtensions());
  ipcMain.handle('extensions:pickAndAdd', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select Unpacked Chrome Extension Folder (containing manifest.json)',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const parsed = validateUnpackedExtension(res.filePaths[0]);
    const saved = database.upsertExtension(parsed);
    sendToRenderer('profiles:changed');
    return saved;
  });

  ipcMain.handle('extensions:addFromPath', (_e, folderPath: string) => {
    const parsed = validateUnpackedExtension(folderPath);
    const saved = database.upsertExtension(parsed);
    sendToRenderer('profiles:changed');
    return saved;
  });

  ipcMain.handle('extensions:toggle', (_e, id: string, enabled: boolean) => {
    database.toggleExtension(id, enabled);
    sendToRenderer('profiles:changed');
  });

  ipcMain.handle('extensions:delete', (_e, id: string) => {
    database.deleteExtension(id);
    sendToRenderer('profiles:changed');
  });

  ipcMain.handle('extensions:assignToProfiles', (_e, extensionId: string, profileIds: string[]) => {
    database.assignExtensionToProfiles(extensionId, profileIds);
    sendToRenderer('profiles:changed');
  });

  // ---- BACKUP & RESTORE ----
  ipcMain.handle('backup:export', async () => {
    const res = await dialog.showSaveDialog({
      title: 'Export ZRC Browser Backup',
      defaultPath: `zrc-browser-backup-${new Date().toISOString().slice(0, 10)}.zip`,
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
    });
    if (res.canceled || !res.filePath) return null;
    return exportDatabaseBackup(database, res.filePath);
  });

  ipcMain.handle('backup:import', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Restore ZRC Browser Backup',
      properties: ['openFile'],
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    await profLauncher.stopAll();
    const dbPath = database.dbPath;
    database.close();
    restoreDatabaseBackup(res.filePaths[0], dbPath);
    database.reopenFromDisk();
    sendToRenderer('profiles:changed');
    sendToRenderer('proxies:changed');
    return {
      filePath: res.filePaths[0],
      profileCount: database.listProfileRecords().length,
      proxyCount: database.listProxyRecords().length,
      extensionCount: database.listExtensions().length,
    };
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.setAppUserModelId('shop.coremail.zrcbrowser');

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;
  const userDataDir = app.getPath('userData');
  migrateLegacyZrcLoginData(userDataDir);
  resolvedAppIconPath = resolveDiskAssetIcon(userDataDir, 'icon.ico', 'zrc-browser.ico');
  resolvedProfileIconPath =
    resolveDiskAssetIcon(userDataDir, 'profile-icon.ico', 'zrc-profile.ico') || resolvedAppIconPath;
  db = new AppDatabase(userDataDir);

  const settings = db.getSettings();
  if (!settings.browserPath) {
    const detected = detectInstalledBrowsers();
    if (detected.length > 0) {
      db.updateSettings({ browserPath: detected[0].path });
    }
  }

  diagServer = new DiagnosticsServer();
  const diagPort = await diagServer.start();

  locatorBridge = new SyncLocatorBridge();
  const locatorPort = await locatorBridge.start();

  winHelper = new WinWindowHelper();
  appUpdater = new AppUpdater(settings.updateFeedUrl);

  launcher = new ProfileLauncher(
    db,
    path.join(userDataDir, 'profiles'),
    (states) => {
      sendToRenderer('runtime:update', states);
      syncManager?.onRuntimeChanged();
    },
    (ev) => sendToRenderer('batch:progress', ev),
    winHelper,
    resolvedProfileIconPath,
    (meta) => diagServer?.setProfileMeta(meta),
    () =>
      locatorBridge && locatorBridge.port > 0
        ? {
            port: locatorBridge.port,
            token: locatorBridge.token,
            waitReady: (pid, ms) => locatorBridge!.waitForProfileReady(pid, ms),
          }
        : null
  );
  launcher.cleanStaleProfileLocks();
  launcher.addLocalDiagPort(diagPort);
  launcher.addLocalDiagPort(locatorPort);

  syncManager = new SyncManager(
    db,
    launcher,
    winHelper,
    path.join(__dirname, 'preload.js'),
    resolvedAppIconPath,
    (st) => sendToRenderer('sync:state', st),
    () => {
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized()) {
        mainWindow.minimize();
      }
    },
    locatorBridge
  );

  monitor = new ResourceMonitor();

  registerIpcHandlers(db, launcher, monitor, diagServer);
  createMainWindow(settings.theme);

  if (db.recoveredFromCorruption && mainWindow) {
    const backup = db.recoveryBackupPath;
    mainWindow.webContents.once('did-finish-load', () => {
      void dialog.showMessageBox(mainWindow!, {
        type: 'warning',
        title: 'Database Auto-Recovery',
        message: 'ZRC Browser detected a corrupted local database and automatically recovered cleanly.',
        detail: backup ? `A backup of the previous database was preserved at:\n${backup}` : undefined,
      });
    });
  }

  // Defer helper warmup, autonomous daily intelligence sync & delta updater until after first window frame
  autoIntel = new AutoIntelligenceManager(
    userDataDir,
    () => db?.getSettings().updateFeedUrl,
    launcher,
    (st) => sendToRenderer('intel:status', st),
    (ev) => sendToRenderer('browserCore:progress', ev),
    () => sendToRenderer('profiles:changed'),
    () => db?.getSettings().fallbackUpdateFeedUrl
  );

  remoteControl = new RemoteControlManager(
    () => db?.getSettings().remoteAccessKey,
    (st) => sendToRenderer('remote:status', st),
    () => {
      if (launcher && launcher.getRunningPids().length > 0) {
        void launcher.stopAll();
      }
    },
    () => {
      void appUpdater?.checkForUpdates(true);
    }
  );

  setTimeout(() => {
    winHelper?.start();
    autoIntel?.start();
    remoteControl?.start();
    appUpdater?.init((st) => sendToRenderer('updater:status', st));
  }, 600);

  // Smart Background-Only Idle RAM offload ONLY for profiles idle >3 min or when free RAM < 1.8 GB
  bgTrimTimer = setInterval(() => {
    if (launcher && launcher.getRunningPids().length > 0) {
      void launcher
        .trimRunningProfiles(true, { minIdleMs: 180_000, lowRamThresholdMb: 1800 })
        .catch(() => {});
    }
  }, 45000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow(db?.getSettings().theme ?? 'light');
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

function cleanupQuickSessionsOnExit(): void {
  if (!db || !launcher) return;
  try {
    const ephemeralIds = db.listEphemeralProfileIds();
    for (const id of ephemeralIds) {
      try {
        launcher.deleteProfileDirectory(id);
      } catch {
        // ignore locked files
      }
    }
    if (ephemeralIds.length > 0) {
      db.deleteProfiles(ephemeralIds);
    }
  } catch {
    // ignore cleanup errors on shutdown
  }
}

let isQuitting = false;
app.on('before-quit', (e) => {
  if (bgTrimTimer) {
    clearInterval(bgTrimTimer);
    bgTrimTimer = null;
  }
  autoIntel?.dispose();
  remoteControl?.dispose();
  appUpdater?.dispose();
  if (isQuitting) return;
  if (launcher && launcher.getRunningPids().length > 0) {
    e.preventDefault();
    isQuitting = true;
    void launcher.stopAll().finally(() => {
      cleanupQuickSessionsOnExit();
      syncManager?.close();
      locatorBridge?.close();
      winHelper?.close();
      diagServer?.close();
      db?.close();
      app.quit();
    });
  } else {
    cleanupQuickSessionsOnExit();
    syncManager?.close();
    locatorBridge?.close();
    winHelper?.close();
    diagServer?.close();
    db?.close();
  }
});
