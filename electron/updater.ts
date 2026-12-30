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
    this.state = {
      stage: 'idle',
      currentVersion: app.getVersion(),
      availableVersion: null,
      progressPercent: 0,
      downloadedMb: 0,
      totalMb: 0,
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
        progressPercent: 0,
        message: `Downloading ZRC Browser v${info.version}...`,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.emit({
        stage: 'not-available',
        availableVersion: null,
        progressPercent: 0,
        message: `ZRC Browser v${this.state.currentVersion} is up to date`,
        lastCheckedAt: new Date().toISOString(),
      });
    });

    autoUpdater.on('download-progress', (prog: ProgressInfo) => {
      const downloadedMb = Math.round((prog.transferred / (1024 * 1024)) * 10) / 10;
      const totalMb = Math.round((prog.total / (1024 * 1024)) * 10) / 10;
      const pct = Math.max(0, Math.min(100, Math.round(prog.percent)));
      this.emit({
        stage: 'downloading',
        progressPercent: pct,
        downloadedMb,
        totalMb,
        message: `Downloading update (${pct}% · ${downloadedMb} / ${totalMb} MB)...`,
      });
    });

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      this.emit({
        stage: 'downloaded',
        availableVersion: info.version,
        progressPercent: 100,
        message: `Update v${info.version} ready to install`,
      });
    });

    autoUpdater.on('error', (err: Error) => {
      const msg = (err?.message || 'Update check failed').split('\n')[0].slice(0, 90);
      this.emit({
        stage: 'error',
        message: this.manualRequest
          ? `Update server unavailable (${msg})`
          : `Background update check error (${msg})`,
        lastCheckedAt: new Date().toISOString(),
      });
      this.manualRequest = false;
    });

    // Silent initial check 8s after boot, then every 4 hours
    this.initialTimer = setTimeout(() => {
      void this.checkForUpdates(false);
    }, 8000);
    this.periodicTimer = setInterval(() => {
      void this.checkForUpdates(false);
    }, 4 * 60 * 60 * 1000);
  }

  public async checkForUpdates(manual = true): Promise<UpdaterState> {
    this.manualRequest = manual;
    if (!app.isPackaged) {
      if (manual) {
        this.emit({
          stage: 'not-available',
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
