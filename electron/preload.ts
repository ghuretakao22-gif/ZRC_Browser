import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AutoSyncStatus,
  BackupResult,
  BatchProgressEvent,
  BrowserCoreProgress,
  BrowserCoreStatus,
  CreateProfileInput,
  CreateProxyInput,
  DetectedBrowser,
  DevicePresetId,
  DiagnosticsInfo,
  ExtensionView,
  FingerprintConfig,
  GpuMode,
  ParsedProxyInput,
  ProfileRuntimeState,
  ProfileView,
  ProxyTestResult,
  ProxyView,
  QuickBatchRequest,
  QuickBatchResult,
  RemoteControlState,
  StartSyncInput,
  SyncState,
  SystemMetrics,
  TrimRamResult,
  UpdateProfileInput,
  UpdateProxyInput,
  UpdaterState,
  WarmUpResult,
} from './shared/types';

const electronApi = {
  // Settings & Browser detection
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('settings:update', partial),
  detectBrowsers: (): Promise<DetectedBrowser[]> => ipcRenderer.invoke('browser:detect'),
  getBrowserCoreStatus: (): Promise<BrowserCoreStatus> => ipcRenderer.invoke('browserCore:status'),
  installBrowserCore: (): Promise<BrowserCoreStatus> => ipcRenderer.invoke('browserCore:install'),
  pickBrowserExecutable: (): Promise<string | null> => ipcRenderer.invoke('browser:pickExecutable'),

  // Metrics & Diagnostics
  getSystemMetrics: (): Promise<SystemMetrics> => ipcRenderer.invoke('system:metrics'),
  trimRam: (): Promise<TrimRamResult> => ipcRenderer.invoke('system:trimRam'),
  getDiagnosticsInfo: (): Promise<DiagnosticsInfo> => ipcRenderer.invoke('diagnostics:info'),

  // Profiles
  listProfiles: (): Promise<ProfileView[]> => ipcRenderer.invoke('profiles:list'),
  quickAddProfile: (): Promise<ProfileView> => ipcRenderer.invoke('profiles:quickAdd'),
  createProfile: (input: CreateProfileInput): Promise<ProfileView> =>
    ipcRenderer.invoke('profiles:create', input),
  pasteAndAssignProxy: (profileId: string, proxyText: string): Promise<ProfileView> =>
    ipcRenderer.invoke('profiles:pasteProxy', profileId, proxyText),
  bulkCreateProfiles: (input: {
    count: number;
    namePattern: string;
    groupName: string;
    startupUrl: string;
    proxyIds: string[];
    webrtcMode: 'proxy_only' | 'altered' | 'real';
  }): Promise<ProfileView[]> => ipcRenderer.invoke('profiles:bulkCreate', input),
  updateProfile: (input: UpdateProfileInput): Promise<ProfileView> =>
    ipcRenderer.invoke('profiles:update', input),
  duplicateProfile: (profileId: string): Promise<ProfileView> =>
    ipcRenderer.invoke('profiles:duplicate', profileId),
  deleteProfiles: (profileIds: string[]): Promise<number> =>
    ipcRenderer.invoke('profiles:delete', profileIds),
  regenerateFingerprint: (
    profileId?: string,
    gpuMode?: GpuMode,
    devicePreset?: DevicePresetId
  ): Promise<FingerprintConfig> =>
    ipcRenderer.invoke('profiles:regenerateFingerprint', profileId, gpuMode, devicePreset),
  warmUpProfile: (profileId: string, customUrls?: string[]): Promise<WarmUpResult> =>
    ipcRenderer.invoke('profiles:warmUp', profileId, customUrls),
  openProfileFolder: (profileId: string): Promise<void> =>
    ipcRenderer.invoke('profiles:openFolder', profileId),
  clearProfileCache: (profileId: string): Promise<void> =>
    ipcRenderer.invoke('profiles:clearCache', profileId),
  clearProfilesSiteData: (profileIds: string[]): Promise<number> =>
    ipcRenderer.invoke('profiles:clearSiteData', profileIds),
  rotateProfileIdentity: (profileIds: string[]): Promise<ProfileView[]> =>
    ipcRenderer.invoke('profiles:rotateIdentity', profileIds),
  cleanQuickSessions: (): Promise<number> =>
    ipcRenderer.invoke('profiles:cleanQuickSessions'),

  // Launch & Browser Control
  launchProfile: (profileId: string, overrideUrl?: string): Promise<void> =>
    ipcRenderer.invoke('profiles:launch', profileId, overrideUrl),
  stopProfile: (profileId: string): Promise<void> => ipcRenderer.invoke('profiles:stop', profileId),
  launchProfilesBatch: (profileIds: string[], overrideUrls?: string[]): Promise<void> =>
    ipcRenderer.invoke('profiles:launchBatch', profileIds, overrideUrls),
  stopProfilesBatch: (profileIds: string[]): Promise<void> =>
    ipcRenderer.invoke('profiles:stopBatch', profileIds),
  stopAllProfiles: (): Promise<void> => ipcRenderer.invoke('profiles:stopAll'),
  restartProfilesBatch: (profileIds: string[]): Promise<void> =>
    ipcRenderer.invoke('profiles:restartBatch', profileIds),
  openUrlInProfiles: (profileIds: string[], urls: string[]): Promise<void> =>
    ipcRenderer.invoke('profiles:openUrls', profileIds, urls),
  tileWindows: (profileIds?: string[]): Promise<number> =>
    ipcRenderer.invoke('profiles:tileWindows', profileIds),
  cancelBatch: (): Promise<void> => ipcRenderer.invoke('batch:cancel'),
  resumeBatch: (): Promise<void> => ipcRenderer.invoke('batch:resume'),

  // Quick Batch Launcher (Priority #1)
  quickBatchLaunch: (req: QuickBatchRequest): Promise<QuickBatchResult> =>
    ipcRenderer.invoke('quickBatch:launch', req),

  // Proxies
  listProxies: (): Promise<ProxyView[]> => ipcRenderer.invoke('proxies:list'),
  parseProxiesPreview: (text: string): Promise<ParsedProxyInput[]> =>
    ipcRenderer.invoke('proxies:parsePreview', text),
  importProxies: (text: string): Promise<{ created: ProxyView[]; invalidCount: number }> =>
    ipcRenderer.invoke('proxies:import', text),
  createProxy: (input: CreateProxyInput): Promise<ProxyView> =>
    ipcRenderer.invoke('proxies:create', input),
  updateProxy: (input: UpdateProxyInput): Promise<ProxyView> =>
    ipcRenderer.invoke('proxies:update', input),
  deleteProxies: (proxyIds: string[]): Promise<number> =>
    ipcRenderer.invoke('proxies:delete', proxyIds),
  testProxy: (proxyId: string): Promise<ProxyTestResult> =>
    ipcRenderer.invoke('proxies:test', proxyId),
  testAllProxies: (proxyIds?: string[]): Promise<ProxyTestResult[]> =>
    ipcRenderer.invoke('proxies:testAll', proxyIds),
  assignProxiesSequentially: (profileIds: string[], proxyIds: string[]): Promise<void> =>
    ipcRenderer.invoke('proxies:assignSequentially', profileIds, proxyIds),
  exportProxiesText: (proxyIds?: string[]): Promise<string> =>
    ipcRenderer.invoke('proxies:exportText', proxyIds),

  // Extensions
  listExtensions: (): Promise<ExtensionView[]> => ipcRenderer.invoke('extensions:list'),
  pickAndAddExtension: (): Promise<ExtensionView | null> =>
    ipcRenderer.invoke('extensions:pickAndAdd'),
  addExtensionFromPath: (folderPath: string): Promise<ExtensionView> =>
    ipcRenderer.invoke('extensions:addFromPath', folderPath),
  toggleExtension: (id: string, enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('extensions:toggle', id, enabled),
  deleteExtension: (id: string): Promise<void> => ipcRenderer.invoke('extensions:delete', id),
  assignExtensionToProfiles: (extensionId: string, profileIds: string[]): Promise<void> =>
    ipcRenderer.invoke('extensions:assignToProfiles', extensionId, profileIds),

  // Backup & Restore
  exportBackup: (): Promise<BackupResult | null> => ipcRenderer.invoke('backup:export'),
  importBackup: (): Promise<BackupResult | null> => ipcRenderer.invoke('backup:import'),

  // Auto-Updater & Daily Intelligence Sync
  getAutoSyncStatus: (): Promise<AutoSyncStatus | null> => ipcRenderer.invoke('intel:getStatus'),
  syncIntelligenceNow: (): Promise<AutoSyncStatus | null> => ipcRenderer.invoke('intel:syncNow'),
  getUpdaterStatus: (): Promise<UpdaterState | null> => ipcRenderer.invoke('updater:getStatus'),
  checkForUpdates: (): Promise<UpdaterState | null> => ipcRenderer.invoke('updater:check'),
  downloadUpdate: (): Promise<UpdaterState | null> => ipcRenderer.invoke('updater:download'),
  installUpdateNow: (): Promise<void> => ipcRenderer.invoke('updater:installNow'),
  installUpdateFromFile: (): Promise<boolean> => ipcRenderer.invoke('updater:installFromFile'),
  setUpdateFeedUrl: (url: string): Promise<UpdaterState | null> => ipcRenderer.invoke('updater:setFeedUrl', url),

  // Remote Kill-Switch & Access Gate
  getRemoteStatus: (): Promise<RemoteControlState | null> => ipcRenderer.invoke('remote:getStatus'),
  checkRemoteStatus: (): Promise<RemoteControlState | null> => ipcRenderer.invoke('remote:checkNow'),
  submitRemoteAccessKey: (key: string): Promise<RemoteControlState | null> =>
    ipcRenderer.invoke('remote:submitAccessKey', key),

  // Multi-Window Synchronizer (Native Win32)
  getSyncState: (): Promise<SyncState> => ipcRenderer.invoke('sync:getState'),
  startSync: (input: StartSyncInput): Promise<SyncState> => ipcRenderer.invoke('sync:start', input),
  stopSync: (): Promise<SyncState> => ipcRenderer.invoke('sync:stop'),
  toggleSyncPause: (): Promise<SyncState> => ipcRenderer.invoke('sync:togglePause'),
  setSyncMaster: (profileId: string): Promise<SyncState> => ipcRenderer.invoke('sync:setMaster', profileId),
  toggleSyncFollower: (profileId: string, included: boolean): Promise<SyncState> =>
    ipcRenderer.invoke('sync:toggleFollower', profileId, included),
  setSyncHumanize: (humanize: boolean, minMs?: number, maxMs?: number, jitterPx?: number): Promise<SyncState> =>
    ipcRenderer.invoke('sync:setHumanize', humanize, minMs, maxMs, jitterPx),
  setSyncSmartTarget: (enabled: boolean): Promise<SyncState> =>
    ipcRenderer.invoke('sync:setSmartTarget', enabled),
  setSyncAutoMaster: (enabled: boolean): Promise<SyncState> =>
    ipcRenderer.invoke('sync:setAutoMaster', enabled),
  setSyncZoom: (zoomPercent: number): Promise<SyncState> =>
    ipcRenderer.invoke('sync:setZoom', zoomPercent),
  arrangeSyncGrid: (): Promise<number> => ipcRenderer.invoke('sync:arrangeGrid'),
  cascadeResetSync: (): Promise<number> => ipcRenderer.invoke('sync:cascadeReset'),
  focusSyncMaster: (): Promise<void> => ipcRenderer.invoke('sync:focusMaster'),
  broadcastSyncText: (text: string): Promise<void> => ipcRenderer.invoke('sync:broadcastText', text),
  setSyncBarHeight: (heightPx: number): Promise<void> => ipcRenderer.invoke('sync:setBarHeight', heightPx),

  // Push events
  onRuntimeUpdate: (cb: (states: ProfileRuntimeState[]) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, states: ProfileRuntimeState[]) => cb(states);
    ipcRenderer.on('runtime:update', handler);
    return () => ipcRenderer.removeListener('runtime:update', handler);
  },
  onBatchProgress: (cb: (ev: BatchProgressEvent) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: BatchProgressEvent) => cb(ev);
    ipcRenderer.on('batch:progress', handler);
    return () => ipcRenderer.removeListener('batch:progress', handler);
  },
  onProfilesChanged: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('profiles:changed', handler);
    return () => ipcRenderer.removeListener('profiles:changed', handler);
  },
  onProxiesChanged: (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('proxies:changed', handler);
    return () => ipcRenderer.removeListener('proxies:changed', handler);
  },
  onBrowserCoreProgress: (cb: (ev: BrowserCoreProgress) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, ev: BrowserCoreProgress) => cb(ev);
    ipcRenderer.on('browserCore:progress', handler);
    return () => ipcRenderer.removeListener('browserCore:progress', handler);
  },
  onUpdaterStatus: (cb: (state: UpdaterState) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, state: UpdaterState) => cb(state);
    ipcRenderer.on('updater:status', handler);
    return () => ipcRenderer.removeListener('updater:status', handler);
  },
  onAutoSyncStatus: (cb: (state: AutoSyncStatus) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, state: AutoSyncStatus) => cb(state);
    ipcRenderer.on('intel:status', handler);
    return () => ipcRenderer.removeListener('intel:status', handler);
  },
  onSyncState: (cb: (state: SyncState) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, state: SyncState) => cb(state);
    ipcRenderer.on('sync:state', handler);
    return () => ipcRenderer.removeListener('sync:state', handler);
  },
  onRemoteStatus: (cb: (state: RemoteControlState) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, state: RemoteControlState) => cb(state);
    ipcRenderer.on('remote:status', handler);
    return () => ipcRenderer.removeListener('remote:status', handler);
  },
};

contextBridge.exposeInMainWorld('api', electronApi);

export type ElectronApi = typeof electronApi;
