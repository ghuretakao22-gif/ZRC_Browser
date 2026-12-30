import { app } from 'electron';
import http from 'node:http';
import https from 'node:https';
import { RemoteControlState } from '../shared/types';
import { DEFAULT_REMOTE_STATUS_URL, PRIMARY_DOMAIN } from '../updateConfig';
import { compareDotVersions } from './autoIntelligence';

const POLL_INTERVAL_MS = 5 * 60 * 1000;

interface RemoteStatusApiPayload {
  appEnabled?: boolean;
  lockMessage?: string;
  minVersion?: string;
  notice?: string | null;
  requireAccessKey?: boolean;
  accessKeyValid?: boolean;
  latestVersion?: string;
  downloadUrlWin?: string;
  downloadUrlMac?: string;
  dailyIntelUrl?: string;
}

function fetchJson(
  url: string,
  timeoutMs = 8000,
  extraHeaders: Record<string, string> = {}
): Promise<RemoteStatusApiPayload> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(
      url,
      {
        headers: {
          'User-Agent': `ZRC-Browser/${app.getVersion()}`,
          Accept: 'application/json',
          ...extraHeaders,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const code = res.statusCode ?? 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          fetchJson(res.headers.location, timeoutMs, extraHeaders).then(resolve, reject);
          return;
        }
        if (code < 200 || code >= 300) {
          res.resume();
          reject(new Error(`HTTP ${code}`));
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as RemoteStatusApiPayload;
            resolve(parsed);
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Remote status request timed out')));
  });
}

export class RemoteControlManager {
  private state: RemoteControlState;
  private bootTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private inFlight: Promise<RemoteControlState> | null = null;

  constructor(
    private readonly getAccessKey: () => string | undefined,
    private readonly onStateChange: (state: RemoteControlState) => void,
    private readonly onKillSwitchLocked?: (message: string) => void,
    private readonly onMinVersionRequired?: () => void
  ) {
    this.state = {
      appEnabled: true,
      locked: false,
      lockMessage: '',
      requireAccessKey: false,
      accessKeyValid: true,
      minVersion: '1.0.0',
      updateRequired: false,
      latestVersion: app.getVersion(),
      notice: null,
      lastCheckedAt: null,
      reachable: false,
      statusUrl: DEFAULT_REMOTE_STATUS_URL,
      domain: PRIMARY_DOMAIN,
    };
  }

  public getState(): RemoteControlState {
    return { ...this.state };
  }

  public start(): void {
    this.bootTimer = setTimeout(() => {
      void this.checkNow();
    }, 1500);
    this.pollTimer = setInterval(() => {
      void this.checkNow();
    }, POLL_INTERVAL_MS);
  }

  public dispose(): void {
    if (this.bootTimer) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public async checkNow(explicitKey?: string): Promise<RemoteControlState> {
    if (this.inFlight && explicitKey === undefined) {
      return this.inFlight;
    }
    const run = async (): Promise<RemoteControlState> => {
      const base = DEFAULT_REMOTE_STATUS_URL;
      const key = (explicitKey ?? this.getAccessKey() ?? '').trim();

      try {
        const data = await fetchJson(base, 8000, key ? { 'x-access-key': key } : {});
        const appEnabled = data.appEnabled !== false;
        const requireAccessKey = Boolean(data.requireAccessKey);
        const accessKeyValid = requireAccessKey ? Boolean(data.accessKeyValid) : true;
        const minVersion = (data.minVersion || '1.0.0').trim();
        const currentVer = app.getVersion();
        const updateRequired = Boolean(minVersion && compareDotVersions(currentVer, minVersion) < 0);
        const lockMessage =
          !appEnabled
            ? (data.lockMessage || 'Service paused by administrator.')
            : requireAccessKey && !accessKeyValid
              ? (data.lockMessage || 'Valid access key required to use ZRC Browser.')
              : '';
        const locked = !appEnabled || (requireAccessKey && !accessKeyValid);

        this.state = {
          appEnabled,
          locked,
          lockMessage,
          requireAccessKey,
          accessKeyValid,
          minVersion,
          updateRequired,
          latestVersion: data.latestVersion || currentVer,
          notice: data.notice ? String(data.notice).trim() : null,
          lastCheckedAt: new Date().toISOString(),
          reachable: true,
          statusUrl: base,
          domain: PRIMARY_DOMAIN,
        };
        this.onStateChange(this.getState());

        if (!appEnabled) {
          this.onKillSwitchLocked?.(lockMessage);
        }
        if (updateRequired) {
          this.onMinVersionRequired?.();
        }
      } catch {
        // Keep last known lock state; never break offline users when status host isn't reachable yet
        this.state = {
          ...this.state,
          reachable: false,
          lastCheckedAt: new Date().toISOString(),
        };
        this.onStateChange(this.getState());
      } finally {
        this.inFlight = null;
      }
      return this.getState();
    };

    this.inFlight = run();
    return this.inFlight;
  }
}
