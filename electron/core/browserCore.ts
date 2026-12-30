import AdmZip from 'adm-zip';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { BrowserCoreProgress, BrowserCoreStatus } from '../shared/types';
import { migrateLegacyBrowserCore } from './legacyMigration';

export interface CorePackageOverride {
  version: string;
  downloadUrl: string;
  sha256?: string | null;
}

interface PendingCoreSwap {
  version: string;
  stagedDir: string;
  createdAt: string;
}

const CFT_API_URL =
  'https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json';

interface CoreMeta {
  version: string;
  majorVersion: number;
  installedAt: string;
  aclReady?: boolean;
}

function getIcaclsExe(): string {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const full = path.join(sysRoot, 'System32', 'icacls.exe');
  return fs.existsSync(full) ? full : 'icacls.exe';
}

function grantSandboxAcl(targetDir: string): Promise<void> {
  if (process.platform !== 'win32') return Promise.resolve();
  return new Promise((resolve) => {
    execFile(
      getIcaclsExe(),
      [
        targetDir,
        '/grant',
        '*S-1-5-32-545:(OI)(CI)(RX)',
        '*S-1-15-2-1:(OI)(CI)(RX)',
        '*S-1-15-2-2:(OI)(CI)(RX)',
        '/T',
        '/Q',
      ],
      { timeout: 20000 },
      () => resolve()
    );
  });
}

export function getBrowserCoreRoot(): string {
  if (process.env.ZRC_BROWSER_CORE_DIR) {
    return path.normalize(process.env.ZRC_BROWSER_CORE_DIR);
  }
  migrateLegacyBrowserCore();
  const localAppData =
    process.platform === 'win32'
      ? process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
      : process.platform === 'darwin'
        ? path.join(os.homedir(), 'Library', 'Application Support')
        : process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(localAppData, 'ZRC Browser', 'browser-core');
}

function getCurrentCoreDir(rootDir = getBrowserCoreRoot()): string {
  return path.join(rootDir, 'current');
}

export function findCoreExecutable(rootDir = getBrowserCoreRoot()): string | null {
  const cur = getCurrentCoreDir(rootDir);
  const candidates =
    process.platform === 'darwin'
      ? [
          path.join(cur, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
          path.join(cur, 'chrome-mac-x64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        ]
      : [
          path.join(cur, 'chrome-win64', 'chrome.exe'),
          path.join(cur, 'chrome.exe'),
        ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function readCoreMeta(rootDir = getBrowserCoreRoot()): CoreMeta | null {
  const metaPath = path.join(rootDir, 'core-meta.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as CoreMeta;
  } catch {
    return null;
  }
}

function parseVersionFromCoreDir(exePath: string): { version: string; majorVersion: number } {
  try {
    const dir = path.dirname(exePath);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      const m = e.name.match(/^(\d+\.\d+\.\d+\.\d+)(?:\.manifest)?$/);
      if (m) {
        const version = m[1];
        const majorVersion = Number(version.split('.')[0]) || 134;
        return { version, majorVersion };
      }
    }
  } catch {
    // ignore
  }
  return { version: '134.0.0.0', majorVersion: 134 };
}

let activeInstallPromise: Promise<BrowserCoreStatus> | null = null;
let cachedLatestVersion: string | null = null;

export function getInstalledBrowserCoreStatus(rootDir = getBrowserCoreRoot()): BrowserCoreStatus {
  const exe = findCoreExecutable(rootDir);
  if (!exe) {
    return {
      installed: false,
      installing: Boolean(activeInstallPromise),
      executablePath: null,
      version: null,
      majorVersion: null,
      latestVersion: cachedLatestVersion,
      updateAvailable: false,
      installDir: rootDir,
    };
  }
  const meta = readCoreMeta(rootDir);
  const parsed = meta ?? parseVersionFromCoreDir(exe);
  return {
    installed: true,
    installing: Boolean(activeInstallPromise),
    executablePath: exe,
    version: parsed.version,
    majorVersion: parsed.majorVersion,
    latestVersion: cachedLatestVersion,
    updateAvailable: Boolean(cachedLatestVersion && cachedLatestVersion !== parsed.version),
    installDir: rootDir,
  };
}

function fetchJson(url: string, timeoutMs = 15000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(
      url,
      { headers: { 'User-Agent': 'ZRC-Browser/1.8' }, timeout: timeoutMs },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          fetchJson(res.headers.location, timeoutMs).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} fetching Chromium metadata`));
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Chromium metadata request timed out')));
  });
}

function downloadFileWithProgress(
  url: string,
  destPath: string,
  onChunk: (downloadedBytes: number, totalBytes: number) => void,
  redirectsLeft = 5
): Promise<void> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'ZRC-Browser/1.8' }, timeout: 60000 }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) {
          reject(new Error('Too many redirects downloading ZRC Browser Core'));
          return;
        }
        downloadFileWithProgress(res.headers.location, destPath, onChunk, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Failed to download Chromium Core (HTTP ${res.statusCode})`));
        return;
      }

      const totalBytes = Number(res.headers['content-length'] || 0);
      let downloadedBytes = 0;
      const out = fs.createWriteStream(destPath);
      res.on('data', (chunk: Buffer) => {
        downloadedBytes += chunk.length;
        onChunk(downloadedBytes, totalBytes);
      });
      res.pipe(out);
      out.on('finish', () => {
        out.close(() => resolve());
      });
      out.on('error', (err) => {
        try {
          out.close();
        } catch {
          // ignore
        }
        reject(err);
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Download timed out — check internet connection')));
  });
}

export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export function getPendingCoreSwap(rootDir = getBrowserCoreRoot()): PendingCoreSwap | null {
  const p = path.join(rootDir, 'pending-swap.json');
  if (!fs.existsSync(p)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as PendingCoreSwap;
    if (parsed?.stagedDir && fs.existsSync(parsed.stagedDir)) return parsed;
  } catch {
    // ignore malformed pending marker
  }
  return null;
}

function cleanupOldCoreArtifacts(rootDir: string, keepVersion?: string): void {
  try {
    const entries = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory() && e.name.startsWith('_old_')) {
        try {
          fs.rmSync(path.join(rootDir, e.name), { recursive: true, force: true });
        } catch {
          // ignore locked old folder
        }
      }
    }
    const stagingParent = path.join(rootDir, 'staging');
    if (fs.existsSync(stagingParent)) {
      for (const e of fs.readdirSync(stagingParent, { withFileTypes: true })) {
        if (!keepVersion || e.name !== keepVersion) {
          try {
            fs.rmSync(path.join(stagingParent, e.name), { recursive: true, force: true });
          } catch {
            // ignore
          }
        }
      }
    }
  } catch {
    // ignore
  }
}

export async function tryApplyPendingCoreSwap(rootDir = getBrowserCoreRoot()): Promise<boolean> {
  const pending = getPendingCoreSwap(rootDir);
  if (!pending) {
    cleanupOldCoreArtifacts(rootDir);
    return false;
  }
  const stagedExe = path.join(pending.stagedDir, 'chrome-win64', 'chrome.exe');
  if (!fs.existsSync(stagedExe)) {
    fs.rmSync(path.join(rootDir, 'pending-swap.json'), { force: true });
    return false;
  }

  const currentDir = getCurrentCoreDir(rootDir);
  const oldBackup = path.join(rootDir, `_old_${Date.now()}`);
  try {
    if (fs.existsSync(currentDir)) {
      fs.renameSync(currentDir, oldBackup);
    }
    fs.renameSync(pending.stagedDir, currentDir);
    await grantSandboxAcl(currentDir);
    const majorVersion = Number(pending.version.split('.')[0]) || 134;
    const meta: CoreMeta = {
      version: pending.version,
      majorVersion,
      installedAt: new Date().toISOString(),
      aclReady: true,
    };
    fs.writeFileSync(path.join(rootDir, 'core-meta.json'), JSON.stringify(meta, null, 2), 'utf8');
    fs.rmSync(path.join(rootDir, 'pending-swap.json'), { force: true });
    cleanupOldCoreArtifacts(rootDir);
    return true;
  } catch {
    // Rollback safely if current was locked by an active Chrome process
    if (!fs.existsSync(currentDir) && fs.existsSync(oldBackup)) {
      try {
        fs.renameSync(oldBackup, currentDir);
      } catch {
        // ignore
      }
    }
    return false;
  }
}

export async function fetchLatestChromiumCoreInfo(
  override?: CorePackageOverride | null
): Promise<{ version: string; downloadUrl: string; sha256?: string | null }> {
  if (override?.version && override?.downloadUrl) {
    cachedLatestVersion = override.version;
    return { version: override.version, downloadUrl: override.downloadUrl, sha256: override.sha256 ?? null };
  }
  const data = (await fetchJson(CFT_API_URL, 15000)) as {
    channels?: {
      Stable?: {
        version?: string;
        downloads?: {
          chrome?: Array<{ platform?: string; url?: string }>;
        };
      };
    };
  };
  const stable = data?.channels?.Stable;
  const win64 = stable?.downloads?.chrome?.find((d) => d.platform === 'win64');
  if (!stable?.version || !win64?.url) {
    throw new Error('Could not resolve Chrome-for-Testing Stable Win64 package URL');
  }
  cachedLatestVersion = stable.version;
  return { version: stable.version, downloadUrl: win64.url, sha256: null };
}

export async function installOrUpdateBrowserCore(
  onProgress?: (ev: BrowserCoreProgress) => void,
  override?: CorePackageOverride | null,
  options?: { deferSwapIfBusy?: () => boolean }
): Promise<BrowserCoreStatus & { deferredSwap?: boolean }> {
  if (activeInstallPromise) {
    return activeInstallPromise;
  }

  const rootDir = getBrowserCoreRoot();
  const emit = (ev: BrowserCoreProgress) => {
    onProgress?.(ev);
  };

  activeInstallPromise = (async () => {
    const tmpDir = path.join(rootDir, '_tmp');
    const currentDir = getCurrentCoreDir(rootDir);
    const zipPath = path.join(tmpDir, 'chrome-win64.zip');

    try {
      fs.mkdirSync(tmpDir, { recursive: true });
      emit({
        stage: 'checking',
        percent: 2,
        downloadedMb: 0,
        totalMb: 0,
        message: 'Checking latest Browser Core release...',
      });

      const { version, downloadUrl, sha256 } = await fetchLatestChromiumCoreInfo(override);
      const stagedDir = path.join(rootDir, 'staging', version);

      let lastEmitAt = 0;
      await downloadFileWithProgress(downloadUrl, zipPath, (downloadedBytes, totalBytes) => {
        const now = Date.now();
        if (now - lastEmitAt < 180 && downloadedBytes < totalBytes) return;
        lastEmitAt = now;
        const downloadedMb = Math.round((downloadedBytes / (1024 * 1024)) * 10) / 10;
        const totalMb = totalBytes > 0 ? Math.round((totalBytes / (1024 * 1024)) * 10) / 10 : 0;
        const pct = totalBytes > 0 ? Math.max(5, Math.min(82, Math.round((downloadedBytes / totalBytes) * 80) + 4)) : 40;
        emit({
          stage: 'downloading',
          percent: pct,
          downloadedMb,
          totalMb,
          version,
          message:
            totalMb > 0
              ? `Auto-updating Browser Core v${version} (${downloadedMb} / ${totalMb} MB)...`
              : `Auto-updating Browser Core v${version} (${downloadedMb} MB)...`,
        });
      });

      if (sha256) {
        const actualHash = await computeFileSha256(zipPath);
        if (actualHash.toLowerCase() !== sha256.toLowerCase()) {
          throw new Error(`Browser Core checksum mismatch (expected ${sha256.slice(0, 12)}, got ${actualHash.slice(0, 12)})`);
        }
      }

      emit({
        stage: 'extracting',
        percent: 86,
        downloadedMb: 0,
        totalMb: 0,
        version,
        message: `Staging Browser Core v${version}...`,
      });

      fs.rmSync(stagedDir, { recursive: true, force: true });
      fs.mkdirSync(stagedDir, { recursive: true });
      const zip = new AdmZip(zipPath);
      zip.extractAllTo(stagedDir, true);

      const stagedExe = path.join(stagedDir, 'chrome-win64', 'chrome.exe');
      if (!fs.existsSync(stagedExe)) {
        throw new Error('Downloaded archive did not contain chrome-win64/chrome.exe');
      }

      if (options?.deferSwapIfBusy?.()) {
        const pendingMarker: PendingCoreSwap = {
          version,
          stagedDir,
          createdAt: new Date().toISOString(),
        };
        fs.writeFileSync(path.join(rootDir, 'pending-swap.json'), JSON.stringify(pendingMarker, null, 2), 'utf8');
        cleanupOldCoreArtifacts(rootDir, version);
        fs.rmSync(tmpDir, { recursive: true, force: true });
        activeInstallPromise = null;
        emit({
          stage: 'ready',
          percent: 100,
          downloadedMb: 0,
          totalMb: 0,
          version,
          message: `Browser Core v${version} staged (will activate automatically on next clean launch)`,
        });
        return { ...getInstalledBrowserCoreStatus(rootDir), deferredSwap: true };
      }

      const oldBackup = path.join(rootDir, `_old_${Date.now()}`);
      if (fs.existsSync(currentDir)) {
        try {
          fs.renameSync(currentDir, oldBackup);
        } catch {
          throw new Error('Close all running browser profiles before updating ZRC Browser Core');
        }
      }
      fs.renameSync(stagedDir, currentDir);
      await grantSandboxAcl(currentDir);

      const majorVersion = Number(version.split('.')[0]) || 134;
      const meta: CoreMeta = {
        version,
        majorVersion,
        installedAt: new Date().toISOString(),
        aclReady: true,
      };
      fs.writeFileSync(path.join(rootDir, 'core-meta.json'), JSON.stringify(meta, null, 2), 'utf8');
      fs.rmSync(path.join(rootDir, 'pending-swap.json'), { force: true });
      cleanupOldCoreArtifacts(rootDir);
      fs.rmSync(tmpDir, { recursive: true, force: true });

      activeInstallPromise = null;
      const status = getInstalledBrowserCoreStatus(rootDir);
      emit({
        stage: 'ready',
        percent: 100,
        downloadedMb: 0,
        totalMb: 0,
        version,
        message: `ZRC Browser Core v${version} installed and ready`,
      });
      return status;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      emit({
        stage: 'error',
        percent: 0,
        downloadedMb: 0,
        totalMb: 0,
        message: msg,
      });
      throw err;
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      activeInstallPromise = null;
    }
  })();

  return activeInstallPromise;
}
