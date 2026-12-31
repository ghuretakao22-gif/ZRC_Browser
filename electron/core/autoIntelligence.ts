import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import {
  AutoSyncStatus,
  BrowserCoreProgress,
  DailyIntelDocument,
} from '../shared/types';
import {
  DEFAULT_DAILY_INTEL_URL,
  DEFAULT_FALLBACK_FEED_URL,
  DEFAULT_UPDATE_FEED_URL,
  normalizeFeedUrl,
} from '../updateConfig';
import {
  getInstalledBrowserCoreStatus,
  getPendingCoreSwap,
  installOrUpdateBrowserCore,
  tryApplyPendingCoreSwap,
} from './browserCore';
import { setActiveDailyIntel } from './fingerprint';
import { ProfileLauncher } from './profileLauncher';

const SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000; // Every 6 hours

export function compareDotVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number(n) || 0);
  const pb = b.split('.').map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function verifyAndParseDailyIntel(rawJson: string): DailyIntelDocument {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Daily intelligence payload is not an object');
  }
  if (parsed.schemaVersion !== 1 || typeof parsed.dailyBuildId !== 'string') {
    throw new Error('Invalid daily-intel schemaVersion or dailyBuildId');
  }
  const cs = parsed.chromeStable as Record<string, unknown> | undefined;
  if (!cs || typeof cs.version !== 'string' || !Array.isArray(parsed.devicePool) || parsed.devicePool.length === 0) {
    throw new Error('Invalid chromeStable or empty devicePool in daily-intel.json');
  }
  const expectedSha = typeof parsed.sha256 === 'string' ? parsed.sha256 : '';
  if (!expectedSha) {
    throw new Error('Missing SHA-256 checksum on daily-intel.json');
  }
  const { sha256: _ignored, ...body } = parsed;
  const actualSha = crypto.createHash('sha256').update(JSON.stringify(body), 'utf8').digest('hex');
  if (actualSha.toLowerCase() !== expectedSha.toLowerCase()) {
    throw new Error(`daily-intel.json SHA-256 verification failed (${actualSha.slice(0, 12)})`);
  }
  return parsed as unknown as DailyIntelDocument;
}

function fetchIntelWithEtag(
  url: string,
  etag: string | null,
  timeoutMs = 10000
): Promise<{ statusCode: number; etag: string | null; body: string }> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const headers: Record<string, string> = {
      'User-Agent': 'ZRC-Browser/1.8',
      Accept: 'application/json',
    };
    if (etag) {
      headers['If-None-Match'] = etag;
    }
    const req = client.get(url, { headers, timeout: timeoutMs }, (res) => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400 && code !== 304 && res.headers.location) {
        res.resume();
        fetchIntelWithEtag(res.headers.location, etag, timeoutMs).then(resolve, reject);
        return;
      }
      if (code === 304) {
        res.resume();
        resolve({ statusCode: 304, etag: (res.headers.etag as string | undefined) ?? etag, body: '' });
        return;
      }
      if (code !== 200) {
        res.resume();
        reject(new Error(`HTTP ${code} fetching daily-intel.json`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        resolve({
          statusCode: 200,
          etag: (res.headers.etag as string | undefined) ?? null,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Daily intelligence feed timed out')));
  });
}

export class AutoIntelligenceManager {
  private readonly intelDir: string;
  private readonly cachedIntelPath: string;
  private readonly etagPath: string;
  private status: AutoSyncStatus;
  private currentIntel: DailyIntelDocument | null = null;
  private bootTimer: NodeJS.Timeout | null = null;
  private intervalTimer: NodeJS.Timeout | null = null;
  private syncInFlight: Promise<AutoSyncStatus> | null = null;

  constructor(
    userDataDir: string,
    private getFeedUrl: () => string | undefined,
    private readonly launcher: ProfileLauncher | null,
    private readonly onStatusChange?: (status: AutoSyncStatus) => void,
    private readonly onCoreProgress?: (ev: BrowserCoreProgress) => void,
    private readonly onCoreSwapped?: () => void,
    private getFallbackFeedUrl?: () => string | undefined
  ) {
    this.intelDir = path.join(userDataDir, 'intel');
    fs.mkdirSync(this.intelDir, { recursive: true });
    this.cachedIntelPath = path.join(this.intelDir, 'daily-intel.json');
    this.etagPath = path.join(this.intelDir, 'daily-intel.etag');

    this.status = {
      stage: 'idle',
      dailyBuildId: null,
      chromeStableVersion: null,
      coreInstalledVersion: getInstalledBrowserCoreStatus().version,
      percent: 0,
      message: 'Initializing intelligence engine...',
      lastSyncedAt: null,
      offlineFallback: false,
      offlineReason: null,
      pendingCoreSwapVersion: getPendingCoreSwap()?.version ?? null,
    };

    this.loadLocalBaseline();
  }

  public getStatus(): AutoSyncStatus {
    return { ...this.status };
  }

  public getCurrentIntel(): DailyIntelDocument | null {
    return this.currentIntel;
  }

  public resolveIntelFeedUrl(): string {
    const envUrl = process.env.ZRC_INTEL_FEED_URL?.trim();
    if (envUrl) return envUrl;
    const raw = (this.getFeedUrl() ?? '').trim();
    if (!raw || raw.toLowerCase().includes('zrcproxy.online') || normalizeFeedUrl(raw) === DEFAULT_UPDATE_FEED_URL) {
      return DEFAULT_DAILY_INTEL_URL;
    }
    const base = normalizeFeedUrl(raw);
    return `${base}daily-intel.json`;
  }

  public resolveIntelFeedUrls(): string[] {
    const urls: string[] = [this.resolveIntelFeedUrl()];
    const rawFallback = (this.getFallbackFeedUrl?.() ?? DEFAULT_FALLBACK_FEED_URL ?? '').trim();
    if (rawFallback) {
      const fbUrl = rawFallback.endsWith('.json')
        ? rawFallback
        : `${rawFallback.endsWith('/') ? rawFallback : `${rawFallback}/`}daily-intel.json`;
      if (!urls.includes(fbUrl)) {
        urls.push(fbUrl);
      }
    }
    return urls;
  }

  private emit(patch: Partial<AutoSyncStatus>): void {
    this.status = { ...this.status, ...patch };
    this.onStatusChange?.(this.getStatus());
  }

  private findBundledIntelPath(): string | null {
    const candidates: string[] = [];
    if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
      candidates.push(path.join(process.resourcesPath, 'daily-intel.json'));
    }
    try {
      const appPath = app.getAppPath();
      candidates.push(path.join(appPath, 'build', 'daily-intel.json'));
      candidates.push(path.join(appPath, 'automation', 'daily-intel', 'daily-intel.json'));
    } catch {
      // headless / non-Electron test runner fallback
    }
    candidates.push(path.resolve(__dirname, '..', '..', 'build', 'daily-intel.json'));
    candidates.push(path.resolve(__dirname, '..', '..', 'automation', 'daily-intel', 'daily-intel.json'));

    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return null;
  }

  public loadLocalBaseline(): void {
    let best: DailyIntelDocument | null = null;
    for (const p of [this.cachedIntelPath, this.findBundledIntelPath()]) {
      if (!p || !fs.existsSync(p)) continue;
      try {
        const parsed = verifyAndParseDailyIntel(fs.readFileSync(p, 'utf8'));
        if (!best || parsed.dailyBuildId > best.dailyBuildId) {
          best = parsed;
        }
      } catch {
        // ignore corrupted/stale file
      }
    }
    if (best) {
      this.currentIntel = best;
      setActiveDailyIntel(best);
      const coreStatus = getInstalledBrowserCoreStatus();
      this.emit({
        stage: 'up_to_date',
        dailyBuildId: best.dailyBuildId,
        updatedFromBuildId: null,
        templateCount: best.devicePool.length,
        chromeStableVersion: best.chromeStable.version,
        coreInstalledVersion: coreStatus.version,
        percent: 100,
        message: `Engine Live · ${best.dailyBuildId}`,
      });
    }
  }

  public start(): void {
    // Non-blocking boot sync (1.2s after ready) + 6-hour recurring refresh
    this.bootTimer = setTimeout(() => {
      void this.syncNow(false);
    }, 1200);
    this.intervalTimer = setInterval(() => {
      void this.syncNow(false);
    }, SYNC_INTERVAL_MS);
  }

  public dispose(): void {
    if (this.bootTimer) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  public async syncNow(manual = false): Promise<AutoSyncStatus> {
    if (this.syncInFlight) return this.syncInFlight;

    this.syncInFlight = (async () => {
      try {
        if (!this.launcher || this.launcher.getRunningPids().length === 0) {
          const swapped = await tryApplyPendingCoreSwap();
          if (swapped) this.onCoreSwapped?.();
        }

        const coreBefore = getInstalledBrowserCoreStatus();
        this.emit({
          stage: 'syncing_intel',
          coreInstalledVersion: coreBefore.version,
          pendingCoreSwapVersion: getPendingCoreSwap()?.version ?? null,
          percent: 15,
          offlineFallback: false,
          message: 'Updating Fingerprint Engine...',
        });

        const feedUrls = this.resolveIntelFeedUrls();
        const prevEtag = !manual && fs.existsSync(this.etagPath) ? fs.readFileSync(this.etagPath, 'utf8').trim() : null;
        const previousBuildId = this.currentIntel?.dailyBuildId ?? null;

        let activeDoc = this.currentIntel;
        let lastErrMsg = '';
        let fetchedOk = false;
        let upgradedFrom: string | null = null;

        for (let i = 0; i < feedUrls.length; i++) {
          const url = feedUrls[i];
          try {
            const res = await fetchIntelWithEtag(url, i === 0 ? prevEtag : null, 10000);
            if (res.statusCode === 200) {
              const verified = verifyAndParseDailyIntel(res.body);
              const tmp = `${this.cachedIntelPath}.tmp-${process.pid}`;
              fs.writeFileSync(tmp, JSON.stringify(verified, null, 2), 'utf8');
              fs.renameSync(tmp, this.cachedIntelPath);
              if (res.etag && i === 0) {
                fs.writeFileSync(this.etagPath, res.etag, 'utf8');
              }
              if (previousBuildId && verified.dailyBuildId !== previousBuildId) {
                upgradedFrom = previousBuildId;
              }
              activeDoc = verified;
              this.currentIntel = verified;
              setActiveDailyIntel(verified);
            }
            fetchedOk = true;
            break;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!lastErrMsg) lastErrMsg = msg;
          }
        }

        if (!fetchedOk) {
          // Graceful offline fallback: expose exact unreachable reason cleanly without crashing or stalling launch
          const coreNow = getInstalledBrowserCoreStatus();
          const shortErr = lastErrMsg.replace(/^getaddrinfo\s+/i, '').slice(0, 80) || 'Feed unreachable';
          this.emit({
            stage: 'offline',
            dailyBuildId: activeDoc?.dailyBuildId ?? null,
            chromeStableVersion: activeDoc?.chromeStable?.version ?? null,
            coreInstalledVersion: coreNow.version,
            percent: 100,
            offlineFallback: true,
            offlineReason: shortErr,
            message: activeDoc
              ? `Server Unreachable (${shortErr}) · Cache ${activeDoc.dailyBuildId}`
              : `Server Unreachable (${shortErr})`,
          });
          return this.getStatus();
        }

        // Step 2: Atomic Rolling Browser Core Auto-Update (if Core installed and remote version is newer)
        const coreStatus = getInstalledBrowserCoreStatus();
        const targetVer = activeDoc?.chromeStable?.version;
        const targetUrl = activeDoc?.chromeStable?.win64Url;

        if (
          coreStatus.installed &&
          coreStatus.version &&
          targetVer &&
          targetUrl &&
          compareDotVersions(targetVer, coreStatus.version) > 0
        ) {
          this.emit({
            stage: 'updating_core',
            dailyBuildId: activeDoc?.dailyBuildId ?? null,
            chromeStableVersion: targetVer,
            coreInstalledVersion: coreStatus.version,
            percent: 5,
            message: `Auto-updating Browser Core v${coreStatus.version} → v${targetVer}...`,
          });

          try {
            const result = await installOrUpdateBrowserCore(
              (ev) => {
                this.onCoreProgress?.(ev);
                if (ev.stage === 'downloading' || ev.stage === 'extracting') {
                  this.emit({
                    stage: 'updating_core',
                    percent: ev.percent,
                    message: ev.message,
                  });
                }
              },
              {
                version: targetVer,
                downloadUrl: targetUrl,
                sha256: activeDoc?.chromeStable?.sha256 ?? null,
              },
              {
                deferSwapIfBusy: () => Boolean(this.launcher && this.launcher.getRunningPids().length > 0),
              }
            );

            if (result.deferredSwap) {
              this.emit({
                stage: 'core_pending_swap',
                dailyBuildId: activeDoc?.dailyBuildId ?? null,
                chromeStableVersion: targetVer,
                coreInstalledVersion: result.version,
                pendingCoreSwapVersion: targetVer,
                percent: 100,
                lastSyncedAt: new Date().toISOString(),
                message: `Browser Core v${targetVer} staged — activates on next launch`,
              });
              return this.getStatus();
            }

            this.onCoreSwapped?.();
            this.emit({
              stage: 'up_to_date',
              dailyBuildId: activeDoc?.dailyBuildId ?? null,
              chromeStableVersion: targetVer,
              coreInstalledVersion: result.version,
              pendingCoreSwapVersion: null,
              percent: 100,
              offlineFallback: false,
              offlineReason: null,
              lastSyncedAt: new Date().toISOString(),
              message: `Live Connected · ${activeDoc?.dailyBuildId ?? 'Up to Date'}`,
            });
            return this.getStatus();
          } catch (coreErr) {
            const coreMsg =
              coreErr instanceof Error ? coreErr.message.split('\n')[0].slice(0, 80) : 'Browser Core update error';
            this.emit({
              stage: 'error',
              dailyBuildId: activeDoc?.dailyBuildId ?? null,
              chromeStableVersion: targetVer,
              coreInstalledVersion: getInstalledBrowserCoreStatus().version,
              offlineReason: coreMsg,
              lastSyncedAt: new Date().toISOString(),
              message: `Intel ${activeDoc?.dailyBuildId ?? 'Live'} · Core update failed (${coreMsg})`,
            });
            return this.getStatus();
          }
        }

        const pendingAfter = getPendingCoreSwap();
        const tplCount = activeDoc?.devicePool?.length ?? 0;
        this.emit({
          stage: pendingAfter ? 'core_pending_swap' : 'up_to_date',
          dailyBuildId: activeDoc?.dailyBuildId ?? null,
          updatedFromBuildId: upgradedFrom,
          templateCount: tplCount,
          chromeStableVersion: activeDoc?.chromeStable?.version ?? null,
          coreInstalledVersion: getInstalledBrowserCoreStatus().version,
          pendingCoreSwapVersion: pendingAfter?.version ?? null,
          percent: 100,
          offlineFallback: false,
          offlineReason: null,
          lastSyncedAt: new Date().toISOString(),
          message: pendingAfter
            ? `Browser Core v${pendingAfter.version} staged`
            : upgradedFrom && activeDoc?.dailyBuildId
              ? `Daily Fingerprint Updated → ${activeDoc.dailyBuildId} · ${tplCount} templates`
              : `Live Connected · ${activeDoc?.dailyBuildId ?? 'Ready'}`,
        });
        return this.getStatus();
      } finally {
        this.syncInFlight = null;
      }
    })();

    return this.syncInFlight;
  }
}
