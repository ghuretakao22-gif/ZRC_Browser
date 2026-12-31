export const MAX_PROFILES = 100;
export const MAX_PROXIES = 100;
export const MAX_QUICK_LAUNCH = 10;
export const MAX_CONCURRENT_RUNNING = 10;

export type ProxyProtocol = 'http' | 'https' | 'socks5';
export type ProxyStatus = 'untested' | 'connected' | 'auth_failed' | 'timeout' | 'unreachable';
export type WebRTCMode = 'proxy_only' | 'altered' | 'real';
export type ProfileRunStatus = 'stopped' | 'queued' | 'launching' | 'running' | 'error';
export type WindowMode = 'normal' | 'maximized' | 'custom';
export type GpuMode = 'real_hardware' | 'custom_spoof';
export type BrowserEngineMode = 'auto' | 'core' | 'system_chrome';
export type DevicePresetId =
  | 'windows_desktop'
  | 'macos_desktop'
  | 'android_mobile'
  | 'iphone_ios'
  | 'ipad_tablet';

export interface FingerprintConfig {
  seed: number;
  devicePreset?: DevicePresetId;
  userAgent: string;
  chromeMajor: number;
  chromeFullVersion?: string;
  platform: 'Win32' | 'MacIntel' | 'Linux armv8l' | 'iPhone' | 'iPad';
  osVersion: '10.0' | '11.0';
  maxTouchPoints?: number;
  acceptLanguage: string;
  languages: string[];
  screenWidth: number;
  screenHeight: number;
  availWidth: number;
  availHeight: number;
  devicePixelRatio: number;
  hardwareConcurrency: number;
  deviceMemory: number;
  gpuMode?: GpuMode;
  browserEngine?: BrowserEngineMode;
  intelBuildId?: string;
  webglVendor: string;
  webglRenderer: string;
  timezone: string | null; // null = auto from proxy or host
  locale: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface ProxyRecord {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username: string | null;
  password_enc: string | null;
  status: ProxyStatus;
  exit_ip: string | null;
  country: string | null;
  country_code: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  latency_ms: number | null;
  last_checked_at: string | null;
  error_message: string | null;
  created_at: string;
}

export interface ProxyView {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username: string | null;
  hasPassword: boolean;
  maskedPassword: string;
  status: ProxyStatus;
  exitIp: string | null;
  country: string | null;
  countryCode: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  errorMessage: string | null;
  assignedProfileIds: string[];
  assignedProfileNames: string[];
  createdAt: string;
}

export interface ParsedProxyInput {
  raw: string;
  valid: boolean;
  error?: string;
  protocol: ProxyProtocol;
  hasExplicitScheme: boolean;
  host: string;
  port: number;
  username: string | null;
  password: string | null;
}

export interface ProfileRecord {
  id: string;
  name: string;
  group_name: string;
  notes: string;
  proxy_id: string | null;
  startup_url: string;
  webrtc_mode: WebRTCMode;
  fingerprint_json: string;
  window_width: number;
  window_height: number;
  is_ephemeral: number;
  auto_clear_history?: number;
  last_used_at: string | null;
  created_at: string;
}

export interface ProfileRuntimeState {
  profileId: string;
  status: ProfileRunStatus;
  stage: string | null;
  pid: number | null;
  debugPort: number | null;
  localProxyPort: number | null;
  memoryMb: number;
  error: string | null;
  startedAt: string | null;
}

export interface ProfileView {
  id: string;
  name: string;
  groupName: string;
  notes: string;
  proxyId: string | null;
  proxy: ProxyView | null;
  startupUrl: string;
  webrtcMode: WebRTCMode;
  fingerprint: FingerprintConfig;
  windowWidth: number;
  windowHeight: number;
  isEphemeral: boolean;
  autoClearHistory: boolean;
  extensionIds: string[];
  lastUsedAt: string | null;
  createdAt: string;
  runtime: ProfileRuntimeState;
  profileDir: string;
}

export interface ExtensionView {
  id: string;
  name: string;
  version: string;
  description: string;
  path: string;
  iconDataUrl: string | null;
  enabled: boolean;
  assignedProfileIds: string[];
  createdAt: string;
}

export interface AppSettings {
  browserPath: string;
  browserEngine: BrowserEngineMode;
  gpuMode: GpuMode;
  bypassBridgeForNoAuthProxies: boolean;
  launchDelayMs: number;
  maxConcurrentLaunches: number;
  defaultWindowWidth: number;
  defaultWindowHeight: number;
  defaultStartupUrl: string;
  autoTileWindows: boolean;
  windowMode: WindowMode;
  preLaunchProxyGuard: boolean;
  autoSyncProxyGeo: boolean;
  autoClearHistoryDefault: boolean;
  dailyAutoRefreshIntel: boolean;
  autoRotateIdentityOnLaunch: boolean;
  updateFeedUrl?: string;
  fallbackUpdateFeedUrl?: string;
  remoteAccessKey?: string;
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
}

export interface RemoteControlState {
  appEnabled: boolean;
  locked: boolean;
  lockMessage: string;
  requireAccessKey: boolean;
  accessKeyValid: boolean;
  minVersion: string;
  updateRequired: boolean;
  latestVersion: string;
  notice: string | null;
  lastCheckedAt: string | null;
  reachable: boolean;
  statusUrl: string;
  domain: string;
}

export interface DailyIntelDeviceTemplate {
  id: string;
  osVersion: '10.0' | '11.0';
  platformVersion?: string;
  screenWidth: number;
  screenHeight: number;
  availWidth: number;
  availHeight: number;
  devicePixelRatio: number;
  hardwareConcurrency: number;
  deviceMemory: number;
  webglVendor: string;
  webglRenderer: string;
}

export interface DailyIntelDocument {
  schemaVersion: number;
  generatedAtUtc: string;
  dailyBuildId: string;
  chromeStable: {
    version: string;
    majorVersion: number;
    win64Url: string;
    sha256?: string | null;
    chromiumCommit?: string | null;
    channel?: string;
  };
  grease?: {
    brand: string;
    version: string;
    secChUa: string;
  };
  stealthFlags?: Record<string, boolean | string>;
  devicePool: DailyIntelDeviceTemplate[];
  sha256: string;
}

export type AutoSyncStage =
  | 'idle'
  | 'syncing_intel'
  | 'updating_core'
  | 'core_pending_swap'
  | 'up_to_date'
  | 'offline'
  | 'error';

export interface AutoSyncStatus {
  stage: AutoSyncStage;
  dailyBuildId: string | null;
  updatedFromBuildId?: string | null;
  templateCount?: number;
  chromeStableVersion: string | null;
  coreInstalledVersion: string | null;
  percent: number;
  message: string;
  lastSyncedAt: string | null;
  offlineFallback: boolean;
  offlineReason?: string | null;
  pendingCoreSwapVersion: string | null;
}

export interface WarmUpResult {
  profileId: string;
  visitedCount: number;
  durationMs: number;
}

export type UpdaterStage =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'up_to_date'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdaterState {
  stage: UpdaterStage;
  currentVersion: string;
  availableVersion: string | null;
  version?: string | null;
  progressPercent: number;
  percent?: number;
  downloadedMb: number;
  totalMb: number;
  transferredBytes?: number;
  totalBytes?: number;
  bytesPerSecond?: number;
  message: string;
  lastCheckedAt: string | null;
  feedUrl: string;
}

export interface DetectedBrowser {
  name: string;
  path: string;
  version: string;
  majorVersion: number;
  isChromiumCore?: boolean;
}

export interface BrowserCoreStatus {
  installed: boolean;
  installing: boolean;
  executablePath: string | null;
  version: string | null;
  majorVersion: number | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  installDir: string;
}

export interface BrowserCoreProgress {
  stage: 'checking' | 'downloading' | 'extracting' | 'ready' | 'error';
  percent: number;
  downloadedMb: number;
  totalMb: number;
  version?: string;
  message: string;
}

export interface SystemMetrics {
  runningCount: number;
  queuedCount: number;
  appRamMb: number;
  profilesRamMb: number;
  browserMemoryMb: number;
  systemFreeRamMb: number;
  systemTotalRamMb: number;
  systemUsedRamMb: number;
  otherWindowsRamMb: number;
  cpuLoadPercent: number;
  activeProxyBridges: number;
}

export interface TrimRamResult {
  trimmedProcesses: number;
  beforeMb: number;
  afterMb: number;
  savedMb: number;
}

export interface QuickBatchRequest {
  proxyText: string;
  profileCount: number;
  targetUrlsText: string;
  namePrefix: string;
  savePersistent: boolean;
  webrtcMode: WebRTCMode;
  autoTile: boolean;
  testProxiesFirst: boolean;
}

export interface QuickBatchResult {
  createdProfileIds: string[];
  createdProxyIds: string[];
  launchedCount: number;
  warnings: string[];
}

export interface BatchProgressEvent {
  taskId: string;
  total: number;
  completed: number;
  failed: number;
  currentProfileName: string;
  status: 'running' | 'completed' | 'cancelled' | 'paused_low_ram';
  message: string;
  freeRamMb?: number;
}

export interface CreateProfileInput {
  name: string;
  groupName?: string;
  notes?: string;
  proxyId?: string | null;
  startupUrl?: string;
  webrtcMode?: WebRTCMode;
  windowWidth?: number;
  windowHeight?: number;
  isEphemeral?: boolean;
  autoClearHistory?: boolean;
  fingerprint?: FingerprintConfig;
  extensionIds?: string[];
}

export interface UpdateProfileInput extends Partial<CreateProfileInput> {
  id: string;
}

export interface CreateProxyInput {
  name?: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string | null;
  password?: string | null;
}

export interface UpdateProxyInput extends Partial<CreateProxyInput> {
  id: string;
}

export interface ProxyTestResult {
  proxyId: string;
  status: ProxyStatus;
  detectedProtocol?: ProxyProtocol;
  exitIp: string | null;
  country: string | null;
  countryCode: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
  latencyMs: number | null;
  errorMessage: string | null;
}

export interface DiagnosticsInfo {
  localDiagUrl: string;
}

export interface BackupResult {
  filePath: string;
  profileCount: number;
  proxyCount: number;
  extensionCount: number;
}

export interface SyncWindowMember {
  profileId: string;
  profileName: string;
  pid: number;
  isMaster: boolean;
  isIncluded: boolean;
}

export interface SyncState {
  active: boolean;
  paused: boolean;
  humanize: boolean;
  smartTarget: boolean;
  autoMaster: boolean;
  zoomPercent: number;
  humanizeMinMs: number;
  humanizeMaxMs: number;
  humanizeJitterPx: number;
  masterProfileId: string | null;
  followerProfileIds: string[];
  connectedLocatorIds: string[];
  lastSkippedCount: number;
  lastSkipMessage: string | null;
  members: SyncWindowMember[];
  error: string | null;
}

export interface StartSyncInput {
  masterProfileId: string;
  followerProfileIds?: string[];
  humanize?: boolean;
  smartTarget?: boolean;
  autoMaster?: boolean;
  zoomPercent?: number;
  autoGrid?: boolean;
}
