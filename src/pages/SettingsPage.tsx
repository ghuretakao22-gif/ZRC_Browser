import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowDownToLine,
  CheckCircle2,
  Download,
  FolderSearch,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  AppSettings,
  AutoSyncStatus,
  BrowserCoreProgress,
  BrowserCoreStatus,
  BrowserEngineMode,
  DetectedBrowser,
  GpuMode,
  UpdaterState,
  WindowMode,
} from '../../electron/shared/types';

interface SettingsPageProps {
  settings: AppSettings;
  detectedBrowsers: DetectedBrowser[];
  browserCoreStatus: BrowserCoreStatus | null;
  browserCoreProgress: BrowserCoreProgress | null;
  updaterState: UpdaterState | null;
  autoSyncStatus: AutoSyncStatus | null;
  onSyncIntelligenceNow: () => Promise<void>;
  onInstallBrowserCore: () => Promise<void>;
  onCheckUpdates: () => Promise<void>;
  onInstallUpdate: () => void;
  onInstallFromFile: () => Promise<void>;
  onSaveFeedUrl: (url: string) => Promise<void>;
  onSaveSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onPickBrowser: () => Promise<string | null>;
  onRefreshBrowsers: () => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: () => Promise<void>;
}

export function SettingsPage({
  settings,
  detectedBrowsers,
  browserCoreStatus,
  browserCoreProgress,
  updaterState,
  autoSyncStatus,
  onSyncIntelligenceNow,
  onInstallBrowserCore,
  onCheckUpdates,
  onInstallUpdate,
  onInstallFromFile,
  onSaveFeedUrl,
  onSaveSettings,
  onPickBrowser,
  onRefreshBrowsers,
  onExportBackup,
  onImportBackup,
}: SettingsPageProps) {
  const [browserPath, setBrowserPath] = useState(settings.browserPath);
  const [browserEngine, setBrowserEngine] = useState<BrowserEngineMode>(settings.browserEngine ?? 'auto');
  const [gpuMode, setGpuMode] = useState<GpuMode>(settings.gpuMode ?? 'real_hardware');
  const [bypassBridgeForNoAuthProxies, setBypassBridgeForNoAuthProxies] = useState(
    settings.bypassBridgeForNoAuthProxies ?? false
  );
  const [launchDelayMs, setLaunchDelayMs] = useState(settings.launchDelayMs);
  const [maxConcurrentLaunches, setMaxConcurrentLaunches] = useState(settings.maxConcurrentLaunches);
  const [defaultWindowWidth, setDefaultWindowWidth] = useState(settings.defaultWindowWidth);
  const [defaultWindowHeight, setDefaultWindowHeight] = useState(settings.defaultWindowHeight);
  const [defaultStartupUrl, setDefaultStartupUrl] = useState(settings.defaultStartupUrl);
  const [windowMode, setWindowMode] = useState<WindowMode>(settings.windowMode);
  const [autoTileWindows, setAutoTileWindows] = useState(settings.autoTileWindows);
  const [preLaunchProxyGuard, setPreLaunchProxyGuard] = useState(settings.preLaunchProxyGuard ?? true);
  const [autoSyncProxyGeo, setAutoSyncProxyGeo] = useState(settings.autoSyncProxyGeo ?? true);
  const [autoClearHistoryDefault, setAutoClearHistoryDefault] = useState(settings.autoClearHistoryDefault ?? false);
  const [autoRotateIdentityOnLaunch, setAutoRotateIdentityOnLaunch] = useState(
    settings.autoRotateIdentityOnLaunch ?? false
  );
  const [dailyAutoRefreshIntel, setDailyAutoRefreshIntel] = useState(settings.dailyAutoRefreshIntel ?? true);
  const [theme, setTheme] = useState<'dark' | 'light'>(settings.theme);
  const [feedUrl, setFeedUrl] = useState(updaterState?.feedUrl ?? settings.updateFeedUrl ?? '');
  const [fallbackFeedUrl, setFallbackFeedUrl] = useState(settings.fallbackUpdateFeedUrl ?? '');

  useEffect(() => {
    setBrowserPath(settings.browserPath);
    setBrowserEngine(settings.browserEngine ?? 'auto');
    setGpuMode(settings.gpuMode ?? 'real_hardware');
    setBypassBridgeForNoAuthProxies(settings.bypassBridgeForNoAuthProxies ?? false);
    setLaunchDelayMs(settings.launchDelayMs);
    setMaxConcurrentLaunches(settings.maxConcurrentLaunches);
    setDefaultWindowWidth(settings.defaultWindowWidth);
    setDefaultWindowHeight(settings.defaultWindowHeight);
    setDefaultStartupUrl(settings.defaultStartupUrl);
    setWindowMode(settings.windowMode ?? 'normal');
    setAutoTileWindows(settings.autoTileWindows);
    setPreLaunchProxyGuard(settings.preLaunchProxyGuard ?? true);
    setAutoSyncProxyGeo(settings.autoSyncProxyGeo ?? true);
    setAutoClearHistoryDefault(settings.autoClearHistoryDefault ?? false);
    setAutoRotateIdentityOnLaunch(settings.autoRotateIdentityOnLaunch ?? false);
    setDailyAutoRefreshIntel(settings.dailyAutoRefreshIntel ?? true);
    setTheme(settings.theme);
    if (updaterState?.feedUrl) setFeedUrl(updaterState.feedUrl);
    setFallbackFeedUrl(settings.fallbackUpdateFeedUrl ?? '');
  }, [settings, updaterState?.feedUrl]);

  const isCoreInstalling =
    Boolean(browserCoreStatus?.installing) ||
    Boolean(browserCoreProgress && browserCoreProgress.stage !== 'ready' && browserCoreProgress.stage !== 'error');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      browserPath,
      browserEngine,
      gpuMode,
      bypassBridgeForNoAuthProxies,
      launchDelayMs: Math.max(200, Math.min(5000, launchDelayMs)),
      maxConcurrentLaunches: Math.max(1, Math.min(10, maxConcurrentLaunches)),
      defaultWindowWidth,
      defaultWindowHeight,
      defaultStartupUrl,
      windowMode,
      autoTileWindows,
      preLaunchProxyGuard,
      autoSyncProxyGeo,
      autoClearHistoryDefault,
      autoRotateIdentityOnLaunch,
      dailyAutoRefreshIntel,
      theme,
    });
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <section className="rounded-xl border border-[#E6E8EE] dark:border-[#2E3440] bg-white dark:bg-[#1B1F27] p-5 luxury-surface">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0F172A] border border-[#D4AF37]/45 flex items-center justify-center text-[#F2D680] shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8]">
                  ZRC Browser Engine
                </h2>
                {browserCoreStatus?.installed && (
                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/20 text-[#15803D] dark:text-[#4ADE80] border border-emerald-200 dark:border-emerald-500/35 font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    v{browserCoreStatus.version}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#9CA3AF] mt-0.5">
                Isolated Chromium browser runtime with native extension loading and SSD Memory Saver.
              </p>
              <p className="text-[11px] font-mono text-[#64748B] dark:text-[#9CA3AF] mt-1">
                Location: {browserCoreStatus?.installDir ?? '%LOCALAPPDATA%\\ZRC Browser\\browser-core'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isCoreInstalling}
            onClick={() => void onInstallBrowserCore()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-50 text-xs font-semibold shadow-sm transition-all shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {isCoreInstalling
              ? 'Installing...'
              : browserCoreStatus?.installed
                ? 'Update Browser Engine'
                : 'Install Browser Engine'}
          </button>
        </div>

        {isCoreInstalling && browserCoreProgress && (
          <div className="mt-3 pt-3 border-t border-[#E6E8EE] dark:border-white/10">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#92620A] dark:text-[#F6DF92] font-medium">{browserCoreProgress.message}</span>
              <span className="font-mono text-[#64748B] dark:text-[#CBD5E1]">{browserCoreProgress.percent}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#E6E8EE] dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#C5932C] transition-all duration-200"
                style={{ width: `${Math.max(4, browserCoreProgress.percent)}%` }}
              />
            </div>
          </div>
        )}
      </section>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-[#E6E8EE] dark:border-[#2E3440] bg-white dark:bg-[#1B1F27] p-5 space-y-5 luxury-surface"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8]">
              Engine, Privacy Kill-Switch & Appearance
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#9CA3AF]">
              Configure browser binary, sequential pacing, pre-launch proxy protection, and UI theme
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] text-xs font-semibold transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            Save Settings
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="set-browser" className="text-xs font-semibold">
              Active Browser Executable Path
            </label>
            <button
              type="button"
              onClick={() => void onRefreshBrowsers()}
              className="text-xs text-[#92620A] dark:text-[#E5C158] hover:underline inline-flex items-center gap-1 font-semibold"
            >
              <RefreshCw className="w-3 h-3" />
              Re-scan Browsers
            </button>
          </div>

          <div className="flex gap-2">
            <input
              id="set-browser"
              value={browserPath}
              onChange={(e) => setBrowserPath(e.target.value)}
              placeholder="%LOCALAPPDATA%\ZRC Browser\browser-core\current\chrome-win64\chrome.exe"
              className="flex-1 rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
            <button
              type="button"
              onClick={async () => {
                const picked = await onPickBrowser();
                if (picked) setBrowserPath(picked);
              }}
              className="px-3 py-1.5 rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              Browse...
            </button>
          </div>

          {detectedBrowsers.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {detectedBrowsers.map((b) => (
                <button
                  key={b.path}
                  type="button"
                  onClick={() => setBrowserPath(b.path)}
                  className={`text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
                    browserPath.toLowerCase() === b.path.toLowerCase()
                      ? 'border-[#C5932C] bg-[#FBF7EC] dark:bg-[#D4AF37]/15 text-[#92620A] dark:text-[#F6DF92] font-semibold'
                      : 'border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6'
                  }`}
                >
                  {b.name} (v{b.majorVersion})
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label htmlFor="set-delay" className="block font-semibold mb-1">
              Launch Delay (200–5000 ms)
            </label>
            <input
              id="set-delay"
              type="number"
              min={200}
              max={5000}
              step={100}
              value={launchDelayMs}
              onChange={(e) => setLaunchDelayMs(Number(e.target.value) || 1500)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor="set-conc" className="block font-semibold mb-1">
              Max Concurrent (1 = Sequential)
            </label>
            <input
              id="set-conc"
              type="number"
              min={1}
              max={10}
              value={maxConcurrentLaunches}
              onChange={(e) => setMaxConcurrentLaunches(Number(e.target.value) || 1)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor="set-w" className="block font-semibold mb-1">
              Default Width
            </label>
            <input
              id="set-w"
              type="number"
              min={640}
              value={defaultWindowWidth}
              onChange={(e) => setDefaultWindowWidth(Number(e.target.value) || 1280)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor="set-h" className="block font-semibold mb-1">
              Default Height
            </label>
            <input
              id="set-h"
              type="number"
              min={480}
              value={defaultWindowHeight}
              onChange={(e) => setDefaultWindowHeight(Number(e.target.value) || 820)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label htmlFor="set-winmode" className="block font-semibold mb-1">
              Window Mode
            </label>
            <select
              id="set-winmode"
              value={windowMode}
              onChange={(e) => setWindowMode(e.target.value as WindowMode)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5"
            >
              <option value="normal">Normal (1280×820 Cascade)</option>
              <option value="maximized">Maximized</option>
              <option value="custom">Custom Per-Profile Size</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-url" className="block font-semibold mb-1">
              Default Startup URL
            </label>
            <input
              id="set-url"
              value={defaultStartupUrl}
              onChange={(e) => setDefaultStartupUrl(e.target.value)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor="set-theme" className="block font-semibold mb-1">
              UI Theme
            </label>
            <select
              id="set-theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5"
            >
              <option value="light">Frosted Grey & Pearl (Default)</option>
              <option value="dark">Smoked Graphite Dark</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label htmlFor="set-engine-mode" className="block font-semibold mb-1">
              Browser Engine Mode
            </label>
            <select
              id="set-engine-mode"
              value={browserEngine}
              onChange={(e) => setBrowserEngine(e.target.value as BrowserEngineMode)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5"
            >
              <option value="auto">Auto (Prefer System Google Chrome Ultra-Trust)</option>
              <option value="core">ZRC Browser Core (Zero-CDP Standalone Chromium)</option>
              <option value="system_chrome">System Google Chrome (Native Ultra-Trust — Widevine DRM &amp; H.264)</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-gpu-mode" className="block font-semibold mb-1">
              GPU / WebGL Match Policy
            </label>
            <select
              id="set-gpu-mode"
              value={gpuMode}
              onChange={(e) => setGpuMode(e.target.value as GpuMode)}
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5"
            >
              <option value="real_hardware">Real Hardware Match (Recommended — Highest Trust)</option>
              <option value="custom_spoof">Custom GPU Spoof (Overrides WebGL Renderer String)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-2 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={bypassBridgeForNoAuthProxies}
              onChange={(e) => setBypassBridgeForNoAuthProxies(e.target.checked)}
              className="accent-[#C5932C]"
            />
            <span>
              <strong>Direct No-Auth Proxy Pass-Through</strong> — skip local proxy bridge hop for IP-whitelisted no-auth proxies for maximum throughput
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={preLaunchProxyGuard}
              onChange={(e) => setPreLaunchProxyGuard(e.target.checked)}
              className="accent-[#C5932C]"
            />
            <span>
              <strong>Pre-Launch Proxy Health Guard (Zero-Leak Kill-Switch)</strong> — block launch if a profile&apos;s assigned proxy is unreachable or fails auth
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSyncProxyGeo}
              onChange={(e) => setAutoSyncProxyGeo(e.target.checked)}
              className="accent-[#C5932C]"
            />
            <span>
              <strong>Live Proxy Exit-IP &amp; Geo Auto-Sync</strong> — automatically resolve exit country, timezone &amp; locale through the proxy before each launch
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoClearHistoryDefault}
              onChange={(e) => setAutoClearHistoryDefault(e.target.checked)}
              className="accent-[#C5932C]"
            />
            <span>
              <strong>Auto-Clear Browsing History on Profile Close</strong> — wipe History, Cookies &amp; site data on exit for new profiles (off by default to keep logins)
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRotateIdentityOnLaunch}
              onChange={(e) => setAutoRotateIdentityOnLaunch(e.target.checked)}
              className="accent-[#C5932C]"
            />
            <span>
              <strong>Auto-Refresh Identity Before Launch</strong> — rotate device fingerprint and wipe cookies/history cleanly before starting stopped profiles (fresh anonymous device every run)
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={dailyAutoRefreshIntel}
              onChange={(e) => setDailyAutoRefreshIntel(e.target.checked)}
              className="accent-[#C5932C]"
            />
            <span>
              <strong>Daily Auto-Refresh New Sessions</strong> — automatically apply today&apos;s updated fingerprint &amp; hardware templates to every new profile and Quick Session (ON by default)
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoTileWindows}
              onChange={(e) => setAutoTileWindows(e.target.checked)}
              className="accent-[#C5932C]"
            />
            <span>Auto-tile windows into grid during batch launch (off by default for full-size sequential windows)</span>
          </label>
        </div>
      </form>

      <section className="rounded-xl border border-[#E6E8EE] dark:border-[#2E3440] bg-white dark:bg-[#1B1F27] p-5 space-y-3 luxury-surface">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold tracking-tight">
              Autonomous Updates &amp; Daily Intelligence (v{updaterState?.currentVersion ?? '1.7.0'})
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#9CA3AF]">
              Three-pipeline background delivery keeps the shell, browser core, and fingerprint templates current without interrupting running profiles.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onSyncIntelligenceNow()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E9D8A6] dark:border-[#D4AF37]/35 bg-[#FBF7EC] dark:bg-[#D4AF37]/15 text-[#92620A] dark:text-[#F6DF92] hover:opacity-90 text-xs font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${autoSyncStatus?.stage === 'syncing_intel' || autoSyncStatus?.stage === 'updating_core' ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
            {updaterState?.stage === 'downloaded' ? (
              <button
                type="button"
                onClick={onInstallUpdate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                Restart & Update Now
              </button>
            ) : (
              <button
                type="button"
                disabled={updaterState?.stage === 'checking' || updaterState?.stage === 'downloading'}
                onClick={() => void onCheckUpdates()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6 disabled:opacity-50 text-xs font-semibold"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    updaterState?.stage === 'checking' || updaterState?.stage === 'downloading'
                      ? 'animate-spin'
                      : ''
                  }`}
                />
                Check for Updates
              </button>
            )}
            <button
              type="button"
              onClick={() => void onInstallFromFile()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6 text-xs font-medium"
            >
              <Upload className="w-3.5 h-3.5" />
              Install Update from Local File...
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-lg border border-[#E6E8EE] dark:border-white/10 bg-[#F9FAFB] dark:bg-[#14171D] p-3">
            <div className="font-semibold text-[#0F172A] dark:text-[#F5F6F8]">1. App Auto-Updater</div>
            <div className="text-[11px] text-[#64748B] dark:text-[#9CA3AF] mt-0.5">
              v{updaterState?.currentVersion ?? '1.8.0'} · {updaterState?.message ?? 'Up to date'}
            </div>
          </div>
          <div className="rounded-lg border border-[#E6E8EE] dark:border-white/10 bg-[#F9FAFB] dark:bg-[#14171D] p-3">
            <div className="font-semibold text-[#0F172A] dark:text-[#F5F6F8]">2. Browser Core Auto-Updater</div>
            <div className="text-[11px] text-[#64748B] dark:text-[#9CA3AF] mt-0.5">
              {browserCoreStatus?.installed
                ? `Installed v${browserCoreStatus.version} (Target v${autoSyncStatus?.chromeStableVersion ?? browserCoreStatus.version})`
                : 'Not installed — using system Chrome'}
            </div>
          </div>
          <div className="rounded-lg border border-[#E6E8EE] dark:border-white/10 bg-[#F9FAFB] dark:bg-[#14171D] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A] dark:text-[#F5F6F8]">3. Daily Fingerprint Engine</span>
              {autoSyncStatus?.offlineFallback ? (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  Server Unreachable
                </span>
              ) : autoSyncStatus?.lastSyncedAt ? (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                  Live Connected
                </span>
              ) : null}
            </div>
            <div
              className={`text-[11px] mt-0.5 ${
                autoSyncStatus?.offlineFallback
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-[#64748B] dark:text-[#9CA3AF]'
              }`}
            >
              {autoSyncStatus?.offlineFallback
                ? `Server Unreachable — DNS/Host Pending (${feedUrl || 'https://coremail.shop/api/daily-intel'}) · Cache ${autoSyncStatus?.dailyBuildId ?? 'local'}`
                : autoSyncStatus?.dailyBuildId
                  ? `Build ${autoSyncStatus.dailyBuildId} · ${autoSyncStatus.message}`
                  : 'Waiting for initial sync check'}
            </div>
          </div>
        </div>
        <div className="flex gap-2 text-xs">
          <input
            value={feedUrl}
            onChange={(e) => setFeedUrl(e.target.value)}
            placeholder="Primary: https://coremail.shop/api/releases/"
            className="flex-1 rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 font-mono"
          />
          <button
            type="button"
            onClick={() => void onSaveFeedUrl(feedUrl)}
            className="px-3 py-1.5 rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6 font-medium"
          >
            Set Update URL
          </button>
        </div>
        <div className="flex gap-2 text-xs">
          <input
            value={fallbackFeedUrl}
            onChange={(e) => setFallbackFeedUrl(e.target.value)}
            placeholder="Optional Fallback Daily Intel URL (e.g. GitHub Raw URL)"
            className="flex-1 rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 font-mono"
          />
          <button
            type="button"
            onClick={() => void onSaveSettings({ fallbackUpdateFeedUrl: fallbackFeedUrl.trim() })}
            className="px-3 py-1.5 rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6 font-medium"
          >
            Set Fallback URL
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-[#E6E8EE] dark:border-[#2E3440] bg-white dark:bg-[#1B1F27] p-5 luxury-surface">
        <h2 className="text-sm font-bold tracking-tight">Backup & Restore (SQLite + Metadata ZIP)</h2>
        <p className="text-xs text-[#64748B] dark:text-[#9CA3AF] mt-1">
          Export or restore your local ZRC Browser database containing all profiles, fingerprints, extensions, and encrypted proxy credentials.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void onExportBackup()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] text-xs font-semibold"
          >
            <Archive className="w-4 h-4" />
            Export Backup ZIP
          </button>
          <button
            type="button"
            onClick={() => void onImportBackup()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6 text-xs font-semibold"
          >
            <Upload className="w-4 h-4" />
            Restore Backup ZIP
          </button>
        </div>
      </section>
    </div>
  );
}
