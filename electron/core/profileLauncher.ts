import { ChildProcess, execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { screen } from 'electron';
import { AppDatabase } from '../db/database';
import {
  BatchProgressEvent,
  FingerprintConfig,
  MAX_CONCURRENT_RUNNING,
  ProfileRecord,
  ProfileRuntimeState,
  ProfileView,
  WebRTCMode,
} from '../shared/types';
import { resolveBrowserExecutable } from './browserDetector';
import { tryApplyPendingCoreSwap } from './browserCore';
import { attachPipeStealthSession } from './cdpClient';
import { generateFingerprint, getActiveDailyIntel, resolveLocaleProfileFromCountry } from './fingerprint';
import { LocalProxyBridge } from './proxyBridge';
import { quickProxyReachabilityCheck, testProxyConnection } from './proxyTester';
import { buildWorkerPreludeScript, writeStealthExtension } from './stealthExtension';
import { WinWindowHelper } from './winWindowHelper';

export interface DiagnosticProfileMeta {
  profileId: string;
  profileName: string;
  exitIp: string | null;
  countryCode: string | null;
  country: string | null;
  city: string | null;
  targetTimezone: string | null;
  targetLocale: string;
  targetUa: string;
  chromeMajor: number;
  chromeFullVersion: string;
}

interface RunningInstance {
  profileId: string;
  profileName: string;
  profileDir: string;
  browserPath: string;
  isEphemeral: boolean;
  autoClearHistory: boolean;
  process: ChildProcess;
  pid: number;
  debugPort: number | null;
  bridge: LocalProxyBridge | null;
  pipeSession?: { dispose: () => void } | null;
  startedAt: string;
  lastFocusedAt: number;
}

function seedWidevineCdmForProfile(profileDir: string, browserPath: string, browserVersion?: string): void {
  if (process.platform !== 'win32') return;
  try {
    const destRoot = path.join(profileDir, 'WidevineCdm');
    if (fs.existsSync(destRoot) && fs.readdirSync(destRoot).length > 0) return;

    const localAppData = process.env.LOCALAPPDATA ?? '';
    const programFiles = process.env.PROGRAMFILES ?? 'C:\\Program Files';
    const programFilesX86 = process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)';
    const exeDir = path.dirname(browserPath);

    const candidateDirs: string[] = [
      path.join(localAppData, 'Google', 'Chrome', 'User Data', 'WidevineCdm'),
      ...(browserVersion ? [path.join(exeDir, browserVersion, 'WidevineCdm')] : []),
      path.join(exeDir, 'WidevineCdm'),
      path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'WidevineCdm'),
    ];

    // Scan Chrome/Edge version subfolders for bundled WidevineCdm if User Data cache is empty
    for (const appRoot of [
      exeDir,
      path.join(programFiles, 'Google', 'Chrome', 'Application'),
      path.join(programFilesX86, 'Microsoft', 'Edge', 'Application'),
    ]) {
      if (!fs.existsSync(appRoot)) continue;
      try {
        for (const ent of fs.readdirSync(appRoot, { withFileTypes: true })) {
          if (ent.isDirectory() && /^\d+\.\d+/.test(ent.name)) {
            candidateDirs.push(path.join(appRoot, ent.name, 'WidevineCdm'));
          }
        }
      } catch {}
    }

    for (const src of candidateDirs) {
      if (!fs.existsSync(src)) continue;
      try {
        const entries = fs.readdirSync(src);
        if (entries.length === 0) continue;
        // If src already has a manifest.json + _platform_specific directly, wrap in version subfolder expected by Chrome User Data
        if (entries.includes('manifest.json')) {
          let ver = browserVersion || '4.10.2891.0';
          try {
            const m = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8')) as { version?: string };
            if (m.version) ver = m.version;
          } catch {}
          fs.mkdirSync(path.join(destRoot, ver), { recursive: true });
          fs.cpSync(src, path.join(destRoot, ver), { recursive: true, force: false });
        } else {
          fs.mkdirSync(destRoot, { recursive: true });
          fs.cpSync(src, destRoot, { recursive: true, force: false });
        }
        return;
      } catch {
        // try next source
      }
    }
  } catch {
    // non-fatal Widevine seeding fallback
  }
}

function getTaskkillExe(): string {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const full = path.join(sysRoot, 'System32', 'taskkill.exe');
  return fs.existsSync(full) ? full : 'taskkill.exe';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'about:blank';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export class ProfileLauncher {
  private running = new Map<string, RunningInstance>();
  private states = new Map<string, ProfileRuntimeState>();
  private batchCancelled = false;
  private lowRamGate: { resolve: (proceed: boolean) => void } | null = null;
  private localBypassPorts = new Set<number>();
  private cascadeCounter = 0;

  constructor(
    private readonly db: AppDatabase,
    private readonly profilesRootDir: string,
    private readonly onStateChange: (states: ProfileRuntimeState[]) => void,
    private readonly onBatchProgress: (ev: BatchProgressEvent) => void,
    private readonly winHelper?: WinWindowHelper,
    private readonly iconPath: string = '',
    private readonly onDiagnosticsMeta?: (meta: DiagnosticProfileMeta) => void,
    private readonly getSyncLocatorConfig?: () => {
      port: number;
      token: string;
      waitReady?: (profileId: string, timeoutMs?: number) => Promise<boolean>;
    } | null
  ) {
    fs.mkdirSync(this.profilesRootDir, { recursive: true });
  }

  public cleanStaleProfileLocks(): number {
    let cleaned = 0;
    try {
      if (!fs.existsSync(this.profilesRootDir)) return 0;
      const entries = fs.readdirSync(this.profilesRootDir, { withFileTypes: true });
      const lockFiles = ['SingletonLock', 'SingletonCookie', 'SingletonSocket', 'DevToolsActivePort'];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (this.running.has(entry.name)) continue;
        const dir = path.join(this.profilesRootDir, entry.name);
        for (const base of [dir, path.join(dir, 'Default')]) {
          for (const lf of lockFiles) {
            const p = path.join(base, lf);
            if (fs.existsSync(p)) {
              try {
                fs.rmSync(p, { force: true });
                cleaned++;
              } catch {
                // ignore locked file
              }
            }
          }
        }
      }
    } catch {
      // ignore startup cleanup issues
    }
    return cleaned;
  }

  public addLocalDiagPort(port: number): void {
    this.localBypassPorts.add(port);
  }

  public getProfileDir(profileId: string): string {
    return path.join(this.profilesRootDir, profileId);
  }

  public getAllRuntimeStates(): ProfileRuntimeState[] {
    return Array.from(this.states.values());
  }

  public getRuntimeState(profileId: string): ProfileRuntimeState {
    return (
      this.states.get(profileId) ?? {
        profileId,
        status: 'stopped',
        stage: null,
        pid: null,
        debugPort: null,
        localProxyPort: null,
        memoryMb: 0,
        error: null,
        startedAt: null,
      }
    );
  }

  public getActiveProxyBridgeCount(): number {
    let count = 0;
    for (const inst of this.running.values()) {
      if (inst.bridge) count++;
    }
    return count;
  }

  public getRunningPids(): Array<{ profileId: string; pid: number }> {
    const out: Array<{ profileId: string; pid: number }> = [];
    for (const inst of this.running.values()) {
      out.push({ profileId: inst.profileId, pid: inst.pid });
    }
    return out;
  }

  public updateMemoryMetrics(pidToMb: Map<number, number>): void {
    let changed = false;
    for (const [profileId, inst] of this.running.entries()) {
      const mb = pidToMb.get(inst.pid) ?? 0;
      const cur = this.states.get(profileId);
      if (cur && cur.memoryMb !== mb) {
        cur.memoryMb = mb;
        changed = true;
      }
    }
    if (changed) {
      this.emitStates();
    }
  }

  public setProfileStage(profileId: string, stage: string | null): void {
    const cur = this.getRuntimeState(profileId);
    this.setState({ ...cur, stage });
  }

  private setState(state: ProfileRuntimeState): void {
    this.states.set(state.profileId, state);
    this.emitStates();
  }

  private emitStates(): void {
    this.onStateChange(this.getAllRuntimeStates());
  }

  public toProfileView(record: ProfileRecord): ProfileView {
    const settings = this.db.getSettings();
    let chromeMajor = 134;
    try {
      chromeMajor = resolveBrowserExecutable(settings.browserPath).majorVersion;
    } catch {
      // fallback
    }
    let fp: FingerprintConfig;
    try {
      fp = JSON.parse(record.fingerprint_json) as FingerprintConfig;
    } catch {
      fp = generateFingerprint(chromeMajor);
    }
    const proxy = record.proxy_id ? this.db.getProxyView(record.proxy_id) : null;
    const extensionIds = this.db.getProfileExtensionIds(record.id);

    return {
      id: record.id,
      name: record.name,
      groupName: record.group_name,
      notes: record.notes,
      proxyId: record.proxy_id,
      proxy,
      startupUrl: record.startup_url,
      webrtcMode: record.webrtc_mode,
      fingerprint: fp,
      windowWidth: record.window_width,
      windowHeight: record.window_height,
      isEphemeral: Boolean(record.is_ephemeral),
      autoClearHistory: Boolean(record.auto_clear_history),
      extensionIds,
      lastUsedAt: record.last_used_at,
      createdAt: record.created_at,
      runtime: this.getRuntimeState(record.id),
      profileDir: this.getProfileDir(record.id),
    };
  }

  private prepareChromeProfileFiles(
    profileDir: string,
    profileName: string,
    resolvedAcceptLanguage: string,
    webrtcMode: WebRTCMode
  ): void {
    const defaultDir = path.join(profileDir, 'Default');
    fs.mkdirSync(defaultDir, { recursive: true });
    const brandedName = `${profileName} — ZRC Browser`;

    const localStatePath = path.join(profileDir, 'Local State');
    let localState: Record<string, unknown> = {};
    if (fs.existsSync(localStatePath)) {
      try {
        localState = JSON.parse(fs.readFileSync(localStatePath, 'utf8')) as Record<string, unknown>;
      } catch {
        localState = {};
      }
    }
    const profileSection = (localState.profile as Record<string, unknown>) ?? {};
    const infoCache = (profileSection.info_cache as Record<string, unknown>) ?? {};
    const defaultCache = (infoCache.Default as Record<string, unknown>) ?? {};
    defaultCache.name = brandedName;
    defaultCache.is_using_default_name = false;
    infoCache.Default = defaultCache;
    profileSection.info_cache = infoCache;
    localState.profile = profileSection;
    fs.writeFileSync(localStatePath, JSON.stringify(localState), 'utf8');

    const prefsPath = path.join(defaultDir, 'Preferences');
    let prefs: Record<string, unknown> = {};
    if (fs.existsSync(prefsPath)) {
      try {
        prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8')) as Record<string, unknown>;
      } catch {
        prefs = {};
      }
    }
    const prefsProfile = (prefs.profile as Record<string, unknown>) ?? {};
    prefsProfile.name = brandedName;
    prefsProfile.exit_type = 'Normal';
    prefsProfile.exited_cleanly = true;
    prefs.profile = prefsProfile;

    const browserPrefs = (prefs.browser as Record<string, unknown>) ?? {};
    browserPrefs.check_default_browser = false;
    prefs.browser = browserPrefs;

    const intlPrefs = (prefs.intl as Record<string, unknown>) ?? {};
    intlPrefs.accept_languages = resolvedAcceptLanguage;
    prefs.intl = intlPrefs;

    // Hard DNS, WebRTC, network prediction & credential autofill leak locks
    prefs.dns_over_https = { mode: 'off' };
    prefs.async_dns = { enabled: false };
    prefs.built_in_dns_client_enabled = false;
    prefs.net = {
      ...((prefs.net as Record<string, unknown>) ?? {}),
      network_prediction_options: 2,
    };
    prefs.safebrowsing = {
      ...((prefs.safebrowsing as Record<string, unknown>) ?? {}),
      enabled: false,
      enhanced: false,
    };
    prefs.alternate_error_pages = { enabled: false };
    prefs.search = {
      ...((prefs.search as Record<string, unknown>) ?? {}),
      suggest_enabled: false,
    };
    prefs.webrtc = {
      ip_handling_policy:
        webrtcMode === 'real'
          ? 'default'
          : webrtcMode === 'altered'
            ? 'default_public_interface_only'
            : 'disable_non_proxied_udp',
      multiple_routes_enabled: false,
      nonproxied_udp_enabled: false,
    };
    prefs.autofill = {
      ...((prefs.autofill as Record<string, unknown>) ?? {}),
      profile_enabled: false,
      credit_card_enabled: false,
    };
    prefs.credentials_enable_service = false;

    // Chromium Native Memory Saver (Aggressive background tab discard to SSD after 3 min)
    const perfTuning = (prefs.performance_tuning as Record<string, unknown>) ?? {};
    const highEff = (perfTuning.high_efficiency_mode as Record<string, unknown>) ?? {};
    highEff.state = 2;
    highEff.time_before_discard_in_minutes = 3;
    perfTuning.high_efficiency_mode = highEff;
    prefs.performance_tuning = perfTuning;

    fs.writeFileSync(prefsPath, JSON.stringify(prefs), 'utf8');
  }

  private getWorkArea(): { x: number; y: number; width: number; height: number } {
    try {
      return screen.getPrimaryDisplay().workArea;
    } catch {
      return { x: 0, y: 0, width: 1920, height: 1040 };
    }
  }

  private computeCascadePosition(
    seqIdx: number,
    winW: number,
    winH: number,
    maxW?: number,
    maxH?: number
  ): { x: number; y: number } {
    const wa = this.getWorkArea();
    const usableW = Math.min(wa.width, maxW ?? wa.width);
    const usableH = Math.min(wa.height, maxH ?? wa.height);
    const step = 24;
    const slot = seqIdx % 8;
    const x = Math.min(wa.x + Math.max(0, usableW - winW), wa.x + 20 + slot * step);
    const y = Math.min(wa.y + Math.max(0, usableH - winH), wa.y + 18 + slot * step);
    return { x, y };
  }

  public computeTileBounds(
    slotIndex: number,
    totalSlots: number,
    topStrip = 0,
    workAreaOverride?: { x: number; y: number; width: number; height: number }
  ): { x: number; y: number; w: number; h: number } {
    const workArea = workAreaOverride ?? this.getWorkArea();
    const usableY = workArea.y + topStrip;
    const usableH = Math.max(380, workArea.height - topStrip);
    const count = Math.max(1, totalSlots);
    const cols =
      count <= 1
        ? 1
        : count === 2
          ? 2
          : count === 3
            ? 3
            : count === 4
              ? 2
              : count <= 6
                ? 3
                : count <= 9
                  ? 3
                  : 5;
    const rows = Math.ceil(count / cols);
    const idx = slotIndex % count;
    const row = Math.floor(idx / cols);
    const col = idx % cols;

    // Enforce Chrome's Windows minimum dimensions (~520x380) uniformly so ALL windows stay pixel-identical
    const MIN_CHROME_W = 520;
    const MIN_CHROME_H = 380;
    const rawCellW = Math.floor(workArea.width / cols);
    const rawCellH = Math.floor(usableH / rows);
    const w = Math.min(workArea.width, Math.max(MIN_CHROME_W, rawCellW));
    const h = Math.min(usableH, Math.max(MIN_CHROME_H, rawCellH));

    const xSpan = Math.max(0, workArea.width - w);
    const ySpan = Math.max(0, usableH - h);
    const x = workArea.x + (cols > 1 ? Math.round((xSpan * col) / (cols - 1)) : 0);
    const y = usableY + (rows > 1 ? Math.round((ySpan * row) / (rows - 1)) : 0);
    return { x, y, w, h };
  }

  public async launchProfile(
    profileId: string,
    options?: { overrideUrl?: string; tileSlot?: { index: number; total: number } }
  ): Promise<void> {
    if (this.running.has(profileId)) {
      if (options?.overrideUrl) {
        const inst = this.running.get(profileId)!;
        const target = normalizeUrl(options.overrideUrl);
        if (target && target !== 'about:blank') {
          try {
            spawn(inst.browserPath, [`--user-data-dir=${inst.profileDir}`, '--no-first-run', target], {
              detached: false,
              stdio: 'ignore',
              windowsHide: false,
            });
          } catch {
            // ignore
          }
        }
      }
      return;
    }

    if (this.running.size >= MAX_CONCURRENT_RUNNING) {
      throw new Error(
        `Maximum ${MAX_CONCURRENT_RUNNING} concurrent running profiles reached. Please stop an active profile first.`
      );
    }

    const record = this.db.getProfileRecord(profileId);
    if (!record) {
      throw new Error(`Profile not found: ${profileId}`);
    }

    if (this.running.size === 0) {
      await tryApplyPendingCoreSwap().catch(() => false);
    }

    const settings = this.db.getSettings();
    let parsedFp: Partial<FingerprintConfig> = {};
    try {
      parsedFp = JSON.parse(record.fingerprint_json) as Partial<FingerprintConfig>;
    } catch {
      parsedFp = {};
    }
    const effectiveEngine = parsedFp.browserEngine ?? settings.browserEngine ?? 'auto';
    const browser = resolveBrowserExecutable(settings.browserPath, effectiveEngine);
    const profileDir = this.getProfileDir(profileId);
    fs.mkdirSync(profileDir, { recursive: true });

    this.setState({
      profileId,
      status: 'launching',
      stage: 'Starting',
      pid: null,
      debugPort: null,
      localProxyPort: null,
      memoryMb: 0,
      error: null,
      startedAt: null,
    });

    let bridge: LocalProxyBridge | null = null;

    try {
      if (settings.autoRotateIdentityOnLaunch) {
        this.clearProfileSiteDataFromDir(profileDir);
      }

      let fp: FingerprintConfig;
      if (settings.autoRotateIdentityOnLaunch) {
        fp = generateFingerprint(browser.majorVersion, {
          gpuMode: settings.gpuMode ?? 'real_hardware',
          useDailyPool: settings.dailyAutoRefreshIntel !== false,
        });
        this.db.updateProfile({ id: profileId, fingerprint: fp });
      } else {
        try {
          fp = JSON.parse(record.fingerprint_json) as FingerprintConfig;
        } catch {
          fp = generateFingerprint(browser.majorVersion, { gpuMode: settings.gpuMode ?? 'real_hardware' });
        }
        if (settings.dailyAutoRefreshIntel !== false) {
          const activeIntel = getActiveDailyIntel();
          const targetFullVer =
            browser.version ||
            (activeIntel?.chromeStable?.majorVersion === browser.majorVersion
              ? activeIntel.chromeStable.version
              : `${browser.majorVersion}.0.0.0`);
          const targetBuildId = activeIntel?.dailyBuildId ?? fp.intelBuildId;
          const syncedUa = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.majorVersion}.0.0.0 Safari/537.36`;
          if (
            fp.chromeMajor !== browser.majorVersion ||
            fp.chromeFullVersion !== targetFullVer ||
            fp.userAgent !== syncedUa ||
            fp.intelBuildId !== targetBuildId
          ) {
            fp = {
              ...fp,
              chromeMajor: browser.majorVersion,
              chromeFullVersion: targetFullVer,
              userAgent: syncedUa,
              intelBuildId: targetBuildId,
            };
            this.db.updateProfile({ id: profileId, fingerprint: fp });
          }
        }
      }
      if (!fp.gpuMode) {
        fp.gpuMode = settings.gpuMode ?? 'real_hardware';
      }

      const proxyCreds = record.proxy_id ? this.db.getProxyCredentials(record.proxy_id) : null;
      const proxyViewBefore = record.proxy_id ? this.db.getProxyView(record.proxy_id) : null;
      let liveExitIp = proxyViewBefore?.exitIp ?? null;
      let liveCountry = proxyViewBefore?.country ?? null;
      let liveCity = proxyViewBefore?.city ?? null;
      let localProxyPort: number | null = null;
      let directProxyServer: string | null = null;

      if (proxyCreds) {
        const upstream = {
          protocol: proxyCreds.protocol,
          host: proxyCreds.host,
          port: proxyCreds.port,
          username: proxyCreds.username,
          password: proxyCreds.password,
        };

        if (settings.autoSyncProxyGeo !== false) {
          this.setProfileStage(profileId, 'Syncing Proxy Geo');
          const liveGeo = await testProxyConnection(proxyCreds.id, upstream, {
            hardCapMs: 2200,
            autoDetectProtocol: false,
            bypassCache: false,
          });
          if (liveGeo.status === 'connected') {
            this.db.saveProxyTestResult(liveGeo);
            if (liveGeo.countryCode) proxyCreds.countryCode = liveGeo.countryCode;
            if (liveGeo.timezone) proxyCreds.timezone = liveGeo.timezone;
            if (liveGeo.latitude !== null) proxyCreds.latitude = liveGeo.latitude;
            if (liveGeo.longitude !== null) proxyCreds.longitude = liveGeo.longitude;
            liveExitIp = liveGeo.exitIp ?? liveExitIp;
            liveCountry = liveGeo.country ?? liveCountry;
            liveCity = liveGeo.city ?? liveCity;
          } else if (settings.preLaunchProxyGuard !== false) {
            if (liveGeo.status === 'timeout') {
              try {
                await quickProxyReachabilityCheck(upstream, 3500);
              } catch (proxyErr) {
                this.db.saveProxyTestResult(liveGeo);
                const detail = proxyErr instanceof Error ? proxyErr.message : String(proxyErr);
                throw new Error(`Proxy unreachable — launch blocked to protect your local IP (${detail})`);
              }
            } else {
              this.db.saveProxyTestResult(liveGeo);
              const detail = liveGeo.errorMessage || liveGeo.status;
              throw new Error(`Proxy unreachable — launch blocked to protect your local IP (${detail})`);
            }
          }
        } else if (settings.preLaunchProxyGuard !== false) {
          this.setProfileStage(profileId, 'Checking Proxy');
          try {
            await quickProxyReachabilityCheck(upstream, 5000);
          } catch (proxyErr) {
            const detail = proxyErr instanceof Error ? proxyErr.message : String(proxyErr);
            throw new Error(`Proxy unreachable — launch blocked to protect your local IP (${detail})`);
          }
        }

        // Never pass raw socks5:// directly (Chromium may resolve DNS locally on no-auth socks5); only allow direct pass-through for HTTP
        const canBypassBridge =
          Boolean(settings.bypassBridgeForNoAuthProxies) &&
          (upstream.protocol === 'http' || upstream.protocol === 'https') &&
          !upstream.username &&
          !upstream.password;
        if (canBypassBridge) {
          directProxyServer = `${upstream.protocol}://${upstream.host}:${upstream.port}`;
        } else {
          bridge = new LocalProxyBridge(upstream);
          localProxyPort = await bridge.start();
        }
      }

      const resolvedTimezone = fp.timezone ?? proxyCreds?.timezone ?? null;
      const resolvedLat = fp.latitude ?? proxyCreds?.latitude ?? null;
      const resolvedLon = fp.longitude ?? proxyCreds?.longitude ?? null;

      // Auto-sync locale & Accept-Language to proxy country (or timezone hint) unless user explicitly set non-default locale
      const countrySynced = resolveLocaleProfileFromCountry(proxyCreds?.countryCode, resolvedTimezone);
      const useCountrySync = Boolean(proxyCreds?.countryCode || resolvedTimezone) && (!fp.locale || fp.locale === 'en-US');
      const resolvedLocale = useCountrySync ? countrySynced.locale : (fp.locale || 'en-US');
      const resolvedLanguages = useCountrySync ? countrySynced.languages : (fp.languages?.length ? fp.languages : [resolvedLocale, 'en']);
      const resolvedAcceptLanguage = useCountrySync
        ? countrySynced.acceptLanguage
        : (fp.acceptLanguage || `${resolvedLocale},en;q=0.9`);

      const preset = fp.devicePreset ?? 'windows_desktop';
      const cleanUa =
        preset !== 'windows_desktop' && fp.userAgent
          ? fp.userAgent.replace(/Chrome\/\d+\.0\.0\.0/, `Chrome/${browser.majorVersion}.0.0.0`)
          : `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.majorVersion}.0.0.0 Safari/537.36`;

      const locatorCfg = this.getSyncLocatorConfig?.();
      const stealthConfig = {
        fingerprint: {
          ...fp,
          chromeMajor: browser.majorVersion,
          chromeFullVersion: browser.version || `${browser.majorVersion}.0.0.0`,
          userAgent: cleanUa,
          timezone: resolvedTimezone,
          locale: resolvedLocale,
          languages: resolvedLanguages,
          acceptLanguage: resolvedAcceptLanguage,
          latitude: resolvedLat,
          longitude: resolvedLon,
        },
        webrtcMode: record.webrtc_mode,
        countryCode: proxyCreds?.countryCode,
        syncLocator: locatorCfg ? { port: locatorCfg.port, token: locatorCfg.token, profileId } : null,
      };
      const workerPreludeScript = buildWorkerPreludeScript(stealthConfig);
      const stealthExtPath = writeStealthExtension(profileDir, stealthConfig);
      seedWidevineCdmForProfile(profileDir, browser.path, browser.version);

      this.onDiagnosticsMeta?.({
        profileId,
        profileName: record.name,
        exitIp: liveExitIp,
        countryCode: proxyCreds?.countryCode ?? null,
        country: liveCountry,
        city: liveCity,
        targetTimezone: resolvedTimezone,
        targetLocale: resolvedLocale,
        targetUa: cleanUa,
        chromeMajor: browser.majorVersion,
        chromeFullVersion: browser.version || `${browser.majorVersion}.0.0.0`,
      });

      this.prepareChromeProfileFiles(profileDir, record.name, resolvedAcceptLanguage, record.webrtc_mode);

      const userExts = this.db
        .getEnabledExtensionsForProfile(profileId)
        .filter((e) => fs.existsSync(path.join(e.path, 'manifest.json')));

      const extensionPaths = [stealthExtPath, ...userExts.map((e) => e.path)];

      // Retail branded Google Chrome v137+ loads unpacked stealth extension via zero-port OS pipe.
      // ZRC Browser Core also uses --load-extension natively + zero-port OS pipe for ServiceWorker TZ/Locale parity.
      const needOneShotExtLoader = !browser.isChromiumCore && browser.majorVersion >= 137;
      const debugPort: number | null = null;

      const disabledFeatures = [
        'Translate',
        'OptimizationHints',
        'MediaRouter',
        'AutofillServerCommunication',
        'LiveCaption',
        'InterestFeedContentSuggestions',
      ];
      if (browser.isChromiumCore) {
        // Portable Chromium Core in user AppData requires disabling LPAC NetworkServiceSandbox
        // and restoring --load-extension support so zero CDP / debugger is ever needed.
        disabledFeatures.push('NetworkServiceSandbox', 'DisableLoadExtensionCommandLineSwitch');
      }

      const isChromeBinary = path.basename(browser.path).toLowerCase() === 'chrome.exe';
      const args: string[] = [
        `--user-data-dir=${profileDir}`,
        ...(!isChromeBinary || preset !== 'windows_desktop' ? [`--user-agent=${cleanUa}`] : []),
        `--lang=${resolvedLocale}`,
        ...(fp.devicePixelRatio && Math.abs(fp.devicePixelRatio - 1) > 0.05
          ? [`--force-device-scale-factor=${fp.devicePixelRatio}`]
          : []),
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-sync',
        '--disable-background-networking',
        ...(browser.isChromiumCore ? ['--disable-component-update'] : []),
        '--disable-default-apps',
        '--disable-breakpad',
        '--disable-crash-reporter',
        '--disable-domain-reliability',
        '--disable-client-side-phishing-detection',
        '--metrics-recording-only',
        '--no-pings',
        '--password-store=basic',
        `--disk-cache-dir=${path.join(profileDir, 'Cache')}`,
        '--disk-cache-size=104857600',
        '--media-cache-size=20971520',
        '--enable-features=HighEfficiencyModeAvailable,BatterySaverModeAvailable',
        `--disable-features=${disabledFeatures.join(',')}`,
        '--remote-debugging-pipe',
      ];

      if (needOneShotExtLoader) {
        args.push('--enable-unsafe-extension-debugging');
      } else {
        args.push(`--load-extension=${extensionPaths.join(',')}`);
      }

      if (localProxyPort !== null || directProxyServer !== null) {
        const diagBypass = Array.from(this.localBypassPorts).map((p) => `127.0.0.1:${p}`);
        const bypassRules = ['<-loopback>', ...diagBypass].join(';');
        const proxyArg = directProxyServer ?? `http://127.0.0.1:${localProxyPort}`;
        args.push(
          `--proxy-server=${proxyArg}`,
          `--proxy-bypass-list=${bypassRules}`,
          '--disable-quic'
        );
      }

      if (record.webrtc_mode === 'proxy_only') {
        args.push('--force-webrtc-ip-handling-policy=disable_non_proxied_udp');
      } else if (record.webrtc_mode === 'altered') {
        args.push('--force-webrtc-ip-handling-policy=default_public_interface_only');
      }

      const hostWorkArea = this.getWorkArea();
      const maxAvailW = Math.min(fp.availWidth || hostWorkArea.width, hostWorkArea.width);
      const maxAvailH = Math.min(fp.availHeight || hostWorkArea.height, hostWorkArea.height);
      if (options?.tileSlot && settings.autoTileWindows) {
        const bounds = this.computeTileBounds(options.tileSlot.index, options.tileSlot.total);
        const clampedW = Math.min(bounds.w, maxAvailW);
        const clampedH = Math.min(bounds.h, maxAvailH);
        args.push(`--window-position=${bounds.x},${bounds.y}`, `--window-size=${clampedW},${clampedH}`);
      } else if (settings.windowMode === 'maximized') {
        args.push('--start-maximized');
      } else {
        const reqW = settings.windowMode === 'custom' ? record.window_width : settings.defaultWindowWidth;
        const reqH = settings.windowMode === 'custom' ? record.window_height : settings.defaultWindowHeight;
        const winW = Math.max(520, Math.min(reqW || 1200, maxAvailW));
        const winH = Math.max(380, Math.min(reqH || 680, maxAvailH));
        const seqIndex = options?.tileSlot ? options.tileSlot.index : this.cascadeCounter++;
        const pos = this.computeCascadePosition(seqIndex, winW, winH, maxAvailW, maxAvailH);
        args.push(`--window-position=${pos.x},${pos.y}`, `--window-size=${winW},${winH}`);
      }

      // Clean any legacy stale _zrc_boot.html from older launches
      try { fs.rmSync(path.join(profileDir, '_zrc_boot.html'), { force: true }); } catch {}

      // Loopback boot gate ensures extension loading / DNR rules finish before navigating to targetUrl (zero disk artifact, zero Referer)
      let bootGateServer: http.Server | null = null;
      let bootGateReadyResolve: () => void = () => {};
      const bootGateReady = new Promise<void>((resolve) => {
        bootGateReadyResolve = resolve;
      });
      const targetUrl = normalizeUrl(options?.overrideUrl ?? record.startup_url);
      if (targetUrl && targetUrl !== 'about:blank') {
        try {
          const srv = http.createServer((_req, res) => {
            void Promise.race([bootGateReady, sleep(4500)]).then(() => {
              res.writeHead(200, {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store',
                'Referrer-Policy': 'no-referrer',
              });
              res.end(
                `<!doctype html><html><head><meta charset="utf-8"><title>Opening...</title></head><body style="margin:0;background:#ffffff"><script>location.replace(${JSON.stringify(targetUrl)});</script></body></html>`
              );
              setTimeout(() => {
                try { srv.close(); } catch {}
              }, 300);
            });
          });
          bootGateServer = srv;
          const bootPort = await new Promise<number>((resolve, reject) => {
            srv.once('error', reject);
            srv.listen(0, '127.0.0.1', () => {
              const addr = srv.address();
              if (!addr || typeof addr === 'string') reject(new Error('boot gate err'));
              else resolve(addr.port);
            });
          });
          const bypassIdx = args.findIndex((a) => a.startsWith('--proxy-bypass-list='));
          if (bypassIdx >= 0) {
            args[bypassIdx] = `${args[bypassIdx]};127.0.0.1:${bootPort}`;
          }
          args.push(`http://127.0.0.1:${bootPort}/boot`);
        } catch {
          try { bootGateServer?.close(); } catch {}
          bootGateServer = null;
          args.push(targetUrl);
        }
      }

      const childEnv: NodeJS.ProcessEnv = { ...process.env };
      if (resolvedTimezone) {
        childEnv.TZ = resolvedTimezone;
      }

      const proc = spawn(browser.path, args, {
        env: childEnv,
        detached: false,
        stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
        windowsHide: false,
      });

      if (!proc.pid) {
        throw new Error('Failed to spawn browser process (no PID returned)');
      }

      const pipeSession = attachPipeStealthSession(proc, {
        timezoneId: resolvedTimezone,
        locale: resolvedLocale,
        userAgent: cleanUa,
        acceptLanguage: resolvedAcceptLanguage,
        platform: fp.platform,
        hardwareConcurrency: fp.hardwareConcurrency,
        workerPreludeScript,
        extensionPathsToLoad: needOneShotExtLoader ? extensionPaths : undefined,
      });

      const instance: RunningInstance = {
        profileId,
        profileName: record.name,
        profileDir,
        browserPath: browser.path,
        isEphemeral: Boolean(record.is_ephemeral),
        autoClearHistory: Boolean(record.auto_clear_history || settings.autoClearHistoryDefault),
        process: proc,
        pid: proc.pid,
        debugPort,
        bridge,
        pipeSession,
        startedAt: new Date().toISOString(),
        lastFocusedAt: Date.now(),
      };
      this.running.set(profileId, instance);
      this.db.touchProfileLastUsed(profileId);

      // Apply ZRC Browser taskbar AppUserModelID + WM_SETICON asynchronously via persistent Win32 helper
      if (this.winHelper && this.iconPath) {
        this.winHelper.brandBrowserWindow(proc.pid, profileId, record.name, this.iconPath);
      }

      proc.once('exit', () => {
        void this.cleanupInstance(profileId);
      });

      proc.once('error', (err) => {
        void this.cleanupInstance(profileId, err.message);
      });

      this.setState({
        profileId,
        status: 'launching',
        stage: needOneShotExtLoader ? 'Loading Stealth' : 'Opening',
        pid: proc.pid,
        debugPort,
        localProxyPort,
        memoryMb: 0,
        error: null,
        startedAt: instance.startedAt,
      });

      try {
        await pipeSession.waitExtensionsLoaded;
        if (locatorCfg?.waitReady) {
          await locatorCfg.waitReady(profileId, 1500);
          await sleep(40);
        } else {
          await sleep(needOneShotExtLoader ? 250 : 1100);
        }
      } catch {
        // Non-fatal: browser still runs directly at targetUrl
      } finally {
        bootGateReadyResolve();
      }
      if (bootGateServer) {
        const srvToClose = bootGateServer;
        setTimeout(() => {
          try {
            srvToClose.closeAllConnections?.();
            srvToClose.close();
          } catch {}
        }, 5000);
      }

      if (this.running.has(profileId)) {
        this.setState({
          profileId,
          status: 'running',
          stage: 'Live',
          pid: proc.pid,
          debugPort: null,
          localProxyPort,
          memoryMb: 0,
          error: null,
          startedAt: instance.startedAt,
        });
      }
    } catch (err) {
      if (bridge) await bridge.close();
      const msg = err instanceof Error ? err.message : String(err);
      this.setState({
        profileId,
        status: 'error',
        stage: null,
        pid: null,
        debugPort: null,
        localProxyPort: null,
        memoryMb: 0,
        error: msg,
        startedAt: null,
      });
      throw err;
    }
  }

  private async cleanupInstance(profileId: string, errorMsg?: string): Promise<void> {
    const inst = this.running.get(profileId);
    if (!inst) return;
    this.running.delete(profileId);
    if (inst.pipeSession) {
      try { inst.pipeSession.dispose(); } catch {}
    }
    if (inst.bridge) {
      await inst.bridge.close().catch(() => {});
    }
    if (inst.isEphemeral) {
      setTimeout(() => {
        try {
          fs.rmSync(inst.profileDir, { recursive: true, force: true });
        } catch {
          // ignore locked files
        }
      }, 600);
    } else if (inst.autoClearHistory) {
      setTimeout(() => {
        this.clearProfileSiteDataFromDir(inst.profileDir);
      }, 700);
    }
    this.setState({
      profileId,
      status: errorMsg ? 'error' : 'stopped',
      stage: null,
      pid: null,
      debugPort: null,
      localProxyPort: null,
      memoryMb: 0,
      error: errorMsg ?? null,
      startedAt: null,
    });
  }

  public async stopProfile(profileId: string): Promise<void> {
    const inst = this.running.get(profileId);
    if (!inst) {
      const cur = this.getRuntimeState(profileId);
      if (cur.status === 'queued') {
        this.setState({ ...cur, status: 'stopped', stage: null, error: null });
      }
      return;
    }

    await new Promise<void>((resolve) => {
      let exited = false;
      let killed = process.platform !== 'win32';
      const maybeDone = () => {
        if (exited && killed) {
          setTimeout(resolve, 200);
        }
      };

      const timer = setTimeout(() => {
        if (process.platform === 'win32') {
          execFile(getTaskkillExe(), ['/PID', String(inst.pid), '/T', '/F'], () => {
            killed = true;
            if (exited) clearTimeout(timer);
            maybeDone();
          });
        } else {
          try {
            inst.process.kill('SIGKILL');
          } catch {
            // ignore
          }
          exited = true;
          killed = true;
          maybeDone();
        }
      }, 1500);

      inst.process.once('exit', () => {
        exited = true;
        killed = true;
        clearTimeout(timer);
        maybeDone();
      });

      if (process.platform === 'win32') {
        execFile(getTaskkillExe(), ['/PID', String(inst.pid), '/T', '/F'], () => {
          killed = true;
          if (exited) clearTimeout(timer);
          maybeDone();
        });
      } else {
        try {
          inst.process.kill('SIGTERM');
        } catch {
          clearTimeout(timer);
          exited = true;
          killed = true;
          maybeDone();
        }
      }
    });

    await this.cleanupInstance(profileId);
  }

  public async stopAll(): Promise<void> {
    this.batchCancelled = true;
    this.resumeAfterLowRam(false);
    const ids = Array.from(this.running.keys());
    await Promise.allSettled(ids.map((id) => this.stopProfile(id)));
  }

  public cancelBatch(): void {
    this.batchCancelled = true;
    this.resumeAfterLowRam(false);
  }

  public resumeAfterLowRam(proceed = true): void {
    if (this.lowRamGate) {
      const gate = this.lowRamGate;
      this.lowRamGate = null;
      gate.resolve(proceed);
    }
  }

  public async launchBatch(
    profileIds: string[],
    overrideUrls?: string[],
    taskId = `batch-${Date.now()}`
  ): Promise<{ launched: number; failed: number }> {
    this.batchCancelled = false;
    this.lowRamGate = null;
    const settings = this.db.getSettings();
    const delayMs = Math.max(200, Math.min(5000, settings.launchDelayMs));
    const maxConcurrent = Math.max(1, Math.min(10, settings.maxConcurrentLaunches));

    const total = profileIds.length;
    let completed = 0;
    let failed = 0;
    let launched = 0;
    let ignoreLowRamOnce = false;

    for (const id of profileIds) {
      if (!this.running.has(id)) {
        this.setState({
          profileId: id,
          status: 'queued',
          stage: 'Queued',
          pid: null,
          debugPort: null,
          localProxyPort: null,
          memoryMb: 0,
          error: null,
          startedAt: null,
        });
      }
    }

    let cursor = 0;
    const runWorker = async (): Promise<void> => {
      while (!this.batchCancelled) {
        const idx = cursor++;
        if (idx >= total) return;
        const pid = profileIds[idx];
        const rec = this.db.getProfileRecord(pid);
        const name = rec?.name ?? pid;

        // Smart RAM Guard: only pause if free RAM drops below 550 MB AND more profiles remain unlaunched
        const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
        if (idx > 0 && idx < total && !ignoreLowRamOnce && freeRamMb < 550) {
          this.onBatchProgress({
            taskId,
            total,
            completed,
            failed,
            currentProfileName: name,
            status: 'paused_low_ram',
            freeRamMb,
            message: `System RAM is low (${freeRamMb} MB free) — paused before launching ${name}.`,
          });
          const proceed = await new Promise<boolean>((resolve) => {
            this.lowRamGate = { resolve };
          });
          if (!proceed || this.batchCancelled) {
            this.batchCancelled = true;
            return;
          }
          ignoreLowRamOnce = true;
        }

        const overrideUrl =
          overrideUrls && overrideUrls.length > 0
            ? overrideUrls[overrideUrls.length === 1 ? 0 : idx % overrideUrls.length]
            : undefined;

        try {
          await this.launchProfile(pid, {
            overrideUrl,
            tileSlot: { index: idx, total },
          });
          launched++;
        } catch {
          failed++;
        } finally {
          completed++;
          this.onBatchProgress({
            taskId,
            total,
            completed,
            failed,
            currentProfileName: name,
            status: this.batchCancelled ? 'cancelled' : completed >= total ? 'completed' : 'running',
            message: this.batchCancelled
              ? 'Batch launch cancelled'
              : `Launched ${completed}/${total} (${name})`,
          });
        }

        if (!this.batchCancelled && cursor < total) {
          await sleep(delayMs);
        }
      }
    };

    const workers = Array.from({ length: Math.min(maxConcurrent, Math.max(1, total)) }, () => runWorker());
    await Promise.all(workers);

    if (this.batchCancelled) {
      for (const id of profileIds) {
        const st = this.getRuntimeState(id);
        if (st.status === 'queued') {
          this.setState({ ...st, status: 'stopped', stage: null });
        }
      }
      this.onBatchProgress({
        taskId,
        total,
        completed,
        failed,
        currentProfileName: '',
        status: 'cancelled',
        message: `Cancelled after ${completed}/${total}`,
      });
    } else {
      this.onBatchProgress({
        taskId,
        total,
        completed,
        failed,
        currentProfileName: '',
        status: 'completed',
        message: `Launched ${completed}/${total} profile(s)`,
      });
    }

    return { launched, failed };
  }

  public async openUrlsInProfiles(profileIds: string[], urls: string[]): Promise<void> {
    if (urls.length === 0) return;
    await Promise.allSettled(
      profileIds.map(async (id, idx) => {
        const target = normalizeUrl(urls.length === 1 ? urls[0] : urls[idx % urls.length]);
        const inst = this.running.get(id);
        if (inst) {
          if (target && target !== 'about:blank') {
            try {
              spawn(inst.browserPath, [`--user-data-dir=${inst.profileDir}`, '--no-first-run', target], {
                detached: false,
                stdio: 'ignore',
                windowsHide: false,
              });
            } catch {
              // ignore
            }
          }
        } else {
          await this.launchProfile(id, { overrideUrl: target });
        }
      })
    );
  }

  public async tileRunningWindows(profileIds?: string[]): Promise<number> {
    const targets = (profileIds && profileIds.length > 0 ? profileIds : Array.from(this.running.keys()))
      .map((id) => this.running.get(id))
      .filter((inst): inst is RunningInstance => Boolean(inst));

    if (targets.length === 0 || process.platform !== 'win32') return 0;

    const moves = targets.map((inst, idx) => {
      const b = this.computeTileBounds(idx, targets.length);
      return { pid: inst.pid, ...b };
    });

    if (this.winHelper) {
      return this.winHelper.tileWindows(moves);
    }
    return 0;
  }

  public async trimRunningProfiles(
    skipForeground = false,
    options?: { minIdleMs?: number; lowRamThresholdMb?: number }
  ): Promise<{
    trimmedProcesses: number;
    beforeMb: number;
    afterMb: number;
    savedMb: number;
  }> {
    const entries = Array.from(this.running.values());
    if (entries.length === 0 || !this.winHelper || process.platform !== 'win32') {
      return { trimmedProcesses: 0, beforeMb: 0, afterMb: 0, savedMb: 0 };
    }

    let pids = entries.map((e) => e.pid);
    if (options) {
      const now = Date.now();
      const fgPid = await this.winHelper.getForegroundPid().catch(() => 0);
      const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
      const lowRam = freeRamMb < (options.lowRamThresholdMb ?? 1800);
      const minIdleMs = options.minIdleMs ?? 180_000;

      const eligible: number[] = [];
      for (const inst of entries) {
        if (fgPid && inst.pid === fgPid) {
          inst.lastFocusedAt = now;
          continue;
        }
        if (lowRam || now - inst.lastFocusedAt >= minIdleMs) {
          eligible.push(inst.pid);
        }
      }
      pids = eligible;
      if (pids.length === 0) {
        return { trimmedProcesses: 0, beforeMb: 0, afterMb: 0, savedMb: 0 };
      }
    }

    const beforeMap = await this.winHelper.queryMemory(pids);
    let beforeMb = 0;
    for (const v of beforeMap.values()) beforeMb += v;

    const trimmedProcesses = await this.winHelper.trimProcesses(pids, skipForeground);
    const afterMap = await this.winHelper.queryMemory(pids);
    let afterMb = 0;
    for (const v of afterMap.values()) afterMb += v;
    this.updateMemoryMetrics(afterMap);

    return {
      trimmedProcesses,
      beforeMb: Math.round(beforeMb),
      afterMb: Math.round(afterMb),
      savedMb: Math.max(0, Math.round(beforeMb - afterMb)),
    };
  }

  public deleteProfileDirectory(profileId: string): void {
    const dir = this.getProfileDir(profileId);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  public clearProfileCache(profileId: string): void {
    if (this.running.has(profileId)) {
      throw new Error('Stop the profile before clearing cache');
    }
    const profileDir = this.getProfileDir(profileId);
    const defaultDir = path.join(profileDir, 'Default');
    const cacheDirs = ['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'Service Worker'];
    for (const sub of cacheDirs) {
      const target = path.join(defaultDir, sub);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
    const rootCache = path.join(profileDir, 'Cache');
    if (fs.existsSync(rootCache)) {
      fs.rmSync(rootCache, { recursive: true, force: true });
    }
  }

  private clearProfileSiteDataFromDir(profileDir: string): void {
    const defaultDir = path.join(profileDir, 'Default');
    const targets = [
      path.join(defaultDir, 'History'),
      path.join(defaultDir, 'History-journal'),
      path.join(defaultDir, 'Visited Links'),
      path.join(defaultDir, 'Top Sites'),
      path.join(defaultDir, 'Top Sites-journal'),
      path.join(defaultDir, 'Cookies'),
      path.join(defaultDir, 'Cookies-journal'),
      path.join(defaultDir, 'Network', 'Cookies'),
      path.join(defaultDir, 'Network', 'Cookies-journal'),
      path.join(defaultDir, 'Local Storage'),
      path.join(defaultDir, 'Session Storage'),
      path.join(defaultDir, 'IndexedDB'),
      path.join(defaultDir, 'Service Worker'),
      path.join(defaultDir, 'Cache'),
      path.join(defaultDir, 'Code Cache'),
      path.join(defaultDir, 'GPUCache'),
      path.join(defaultDir, 'DawnCache'),
      path.join(profileDir, 'Cache'),
    ];
    for (const t of targets) {
      try {
        if (fs.existsSync(t)) {
          fs.rmSync(t, { recursive: true, force: true });
        }
      } catch {
        // ignore locked files
      }
    }
  }

  public clearProfileSiteData(profileId: string): void {
    if (this.running.has(profileId)) {
      throw new Error('Stop the profile before clearing browsing history & cookies');
    }
    this.clearProfileSiteDataFromDir(this.getProfileDir(profileId));
  }

  public rotateProfileIdentity(profileId: string): ProfileView {
    if (this.running.has(profileId)) {
      throw new Error('Stop the profile before rotating identity');
    }
    const settings = this.db.getSettings();
    let major = 159;
    try {
      major = resolveBrowserExecutable(settings.browserPath, settings.browserEngine ?? 'auto').majorVersion;
    } catch {
      major = 159;
    }
    this.clearProfileSiteDataFromDir(this.getProfileDir(profileId));
    const fp = generateFingerprint(major, {
      gpuMode: settings.gpuMode ?? 'real_hardware',
      useDailyPool: settings.dailyAutoRefreshIntel !== false,
    });
    const updated = this.db.updateProfile({ id: profileId, fingerprint: fp });
    if (!updated) {
      throw new Error(`Profile not found: ${profileId}`);
    }
    return this.toProfileView(updated);
  }
}
