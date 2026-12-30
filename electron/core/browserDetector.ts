import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BrowserEngineMode, DetectedBrowser } from '../shared/types';
import { getInstalledBrowserCoreStatus } from './browserCore';

function readVersionFromFolder(exePath: string): string {
  try {
    const dir = path.dirname(exePath);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const m = entry.name.match(/^(\d+\.\d+\.\d+\.\d+)(?:\.manifest)?$/);
      if (m) {
        return m[1];
      }
    }
  } catch {
    // fallback below
  }
  try {
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const psFull = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const out = execFileSync(
      fs.existsSync(psFull) ? psFull : 'powershell.exe',
      ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${exePath.replace(/'/g, "''")}').VersionInfo.ProductVersion`],
      { encoding: 'utf8', timeout: 3000 }
    ).trim();
    if (out) return out;
  } catch {
    // ignore
  }
  return '134.0.0.0';
}

export function parseMajorVersion(version: string): number {
  const match = version.match(/^(\d+)/);
  return match ? Number(match[1]) : 134;
}

function isChromiumCoreBinary(exePath: string, name?: string): boolean {
  const norm = exePath.toLowerCase();
  if (norm.includes('browser-core') || norm.includes('chrome-win64') || norm.includes('ungoogled')) {
    return true;
  }
  if (name && (name.includes('ZRC Browser Core') || name === 'Chromium')) {
    return true;
  }
  return norm.includes('\\chromium\\application\\chrome.exe');
}

export function detectInstalledBrowsers(): DetectedBrowser[] {
  const localAppData = process.env.LOCALAPPDATA ?? '';
  const programFiles = process.env.PROGRAMFILES ?? 'C:\\Program Files';
  const programFilesX86 = process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)';

  const found: DetectedBrowser[] = [];
  const seen = new Set<string>();

  // #1 Preferred Engine when installed: System Google Chrome (Ultra-Trust: Widevine DRM, H.264, zero CfT banner)
  const candidates: Array<{ name: string; path: string; isChromiumCore?: boolean }> =
    process.platform === 'darwin'
      ? [
          { name: 'Google Chrome', path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', isChromiumCore: false },
          { name: 'Chromium', path: '/Applications/Chromium.app/Contents/MacOS/Chromium', isChromiumCore: true },
          { name: 'Brave Browser', path: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', isChromiumCore: false },
          { name: 'Microsoft Edge', path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', isChromiumCore: false },
        ]
      : [
          { name: 'Google Chrome', path: path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'), isChromiumCore: false },
          { name: 'Google Chrome (x86)', path: path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'), isChromiumCore: false },
          { name: 'Google Chrome (User)', path: path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'), isChromiumCore: false },
          { name: 'Chromium', path: path.join(localAppData, 'Chromium', 'Application', 'chrome.exe'), isChromiumCore: true },
          { name: 'Brave Browser', path: path.join(programFiles, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'), isChromiumCore: false },
          { name: 'Brave Browser (User)', path: path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'), isChromiumCore: false },
          { name: 'Microsoft Edge', path: path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), isChromiumCore: false },
          { name: 'Microsoft Edge (x64)', path: path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), isChromiumCore: false },
        ];

  for (const c of candidates) {
    if (!c.path) continue;
    const normalized = path.normalize(c.path);
    if (seen.has(normalized.toLowerCase())) continue;
    if (fs.existsSync(normalized)) {
      seen.add(normalized.toLowerCase());
      const version = readVersionFromFolder(normalized);
      found.push({
        name: c.name,
        path: normalized,
        version,
        majorVersion: parseMajorVersion(version),
        isChromiumCore: Boolean(c.isChromiumCore),
      });
    }
  }

  // Fallback / Optional Engine: Managed ZRC Browser Core
  const core = getInstalledBrowserCoreStatus();
  if (core.installed && core.executablePath && core.version && core.majorVersion) {
    const normCore = path.normalize(core.executablePath);
    if (!seen.has(normCore.toLowerCase())) {
      seen.add(normCore.toLowerCase());
      found.push({
        name: 'ZRC Browser Core',
        path: normCore,
        version: core.version,
        majorVersion: core.majorVersion,
        isChromiumCore: true,
      });
    }
  }

  return found;
}

export function resolveBrowserExecutable(
  configuredPath: string,
  engineMode: BrowserEngineMode = 'auto'
): {
  path: string;
  version: string;
  majorVersion: number;
  isChromiumCore: boolean;
} {
  const detected = detectInstalledBrowsers();

  if (engineMode === 'system_chrome') {
    const chrome = detected.find((b) => b.name.startsWith('Google Chrome'));
    if (chrome) {
      return {
        path: chrome.path,
        version: chrome.version,
        majorVersion: chrome.majorVersion,
        isChromiumCore: false,
      };
    }
  } else if (engineMode === 'core') {
    const core = detected.find((b) => b.isChromiumCore);
    if (core) {
      return {
        path: core.path,
        version: core.version,
        majorVersion: core.majorVersion,
        isChromiumCore: true,
      };
    }
  } else {
    // 'auto' prioritizes System Google Chrome (Ultra-Trust) when available unless user explicitly chose a non-Core custom binary
    const chrome = detected.find((b) => b.name.startsWith('Google Chrome'));
    if (chrome && (!configuredPath || isChromiumCoreBinary(configuredPath))) {
      return {
        path: chrome.path,
        version: chrome.version,
        majorVersion: chrome.majorVersion,
        isChromiumCore: false,
      };
    }
  }

  if (configuredPath && fs.existsSync(configuredPath)) {
    const core = getInstalledBrowserCoreStatus();
    if (
      core.installed &&
      core.executablePath &&
      path.normalize(configuredPath).toLowerCase() === path.normalize(core.executablePath).toLowerCase()
    ) {
      return {
        path: core.executablePath,
        version: core.version || '134.0.0.0',
        majorVersion: core.majorVersion || 134,
        isChromiumCore: true,
      };
    }
    const version = readVersionFromFolder(configuredPath);
    return {
      path: configuredPath,
      version,
      majorVersion: parseMajorVersion(version),
      isChromiumCore: isChromiumCoreBinary(configuredPath),
    };
  }
  if (detected.length > 0) {
    return {
      path: detected[0].path,
      version: detected[0].version,
      majorVersion: detected[0].majorVersion,
      isChromiumCore: Boolean(detected[0].isChromiumCore),
    };
  }
  throw new Error(
    'No browser engine found. Install Google Chrome or ZRC Browser Core from Settings/Dashboard.'
  );
}
