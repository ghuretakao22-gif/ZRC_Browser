import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DailyIntelDocument, DevicePresetId, FingerprintConfig, GpuMode } from '../shared/types';
import { resolveLocaleProfileFromCountry as resolveGlobalCountryLocale } from './localeMap';

interface GpuPair {
  vendor: string;
  renderer: string;
}

let cachedHostGpu: GpuPair | null | undefined = undefined;
let cachedHostScreen: { w: number; h: number; availW: number; availH: number; dpr: number } | null | undefined =
  undefined;

export function detectHostWindowsScreen(): { w: number; h: number; availW: number; availH: number; dpr: number } | null {
  if (cachedHostScreen !== undefined) return cachedHostScreen;
  if (process.platform !== 'win32') {
    cachedHostScreen = null;
    return null;
  }
  try {
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const psFull = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const out = execFileSync(
      fs.existsSync(psFull) ? psFull : 'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "Add-Type -AssemblyName System.Windows.Forms; $s=[System.Windows.Forms.Screen]::PrimaryScreen; Write-Output ($s.Bounds.Width.ToString()+','+$s.Bounds.Height.ToString()+','+$s.WorkingArea.Width.ToString()+','+$s.WorkingArea.Height.ToString())",
      ],
      { encoding: 'utf8', timeout: 3000, windowsHide: true }
    ).trim();
    const parts = out.split(',').map((n) => Number(n.trim()));
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n) && n > 200)) {
      cachedHostScreen = { w: parts[0], h: parts[1], availW: parts[2], availH: parts[3], dpr: 1 };
      return cachedHostScreen;
    }
  } catch {
    // fallback cleanly
  }
  cachedHostScreen = null;
  return null;
}

export function detectHostWindowsGpu(): GpuPair | null {
  if (cachedHostGpu !== undefined) return cachedHostGpu;
  if (process.platform !== 'win32') {
    cachedHostGpu = null;
    return null;
  }
  try {
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const psFull = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const out = execFileSync(
      fs.existsSync(psFull) ? psFull : 'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        '(Get-CimInstance Win32_VideoController | Select-Object -First 1 -ExpandProperty Name)',
      ],
      { encoding: 'utf8', timeout: 3000, windowsHide: true }
    )
      .trim()
      .split(/\r?\n/)[0]
      ?.trim();
    if (out) {
      const upper = out.toUpperCase();
      let vendorBrand = 'NVIDIA';
      if (upper.includes('INTEL')) vendorBrand = 'Intel';
      else if (upper.includes('AMD') || upper.includes('RADEON') || upper.includes('ATI')) vendorBrand = 'AMD';
      else if (upper.includes('MICROSOFT')) vendorBrand = 'Microsoft';
      cachedHostGpu = {
        vendor: `Google Inc. (${vendorBrand})`,
        renderer: `ANGLE (${vendorBrand}, ${out} Direct3D11 vs_5_0 ps_5_0, D3D11)`,
      };
      return cachedHostGpu;
    }
  } catch {
    // fallback cleanly
  }
  cachedHostGpu = null;
  return null;
}

const WINDOWS_GPU_PAIRS: GpuPair[] = [
  {
    vendor: 'Google Inc. (NVIDIA)',
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
  {
    vendor: 'Google Inc. (NVIDIA)',
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F82) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
  {
    vendor: 'Google Inc. (NVIDIA)',
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
  {
    vendor: 'Google Inc. (Intel)',
    renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
  {
    vendor: 'Google Inc. (Intel)',
    renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
  {
    vendor: 'Google Inc. (AMD)',
    renderer: 'ANGLE (AMD, Radeon RX 580 Series (0x000067DF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
  {
    vendor: 'Google Inc. (AMD)',
    renderer: 'ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  },
];

const DESKTOP_RESOLUTIONS: Array<{ w: number; h: number; dpr: number }> = [
  { w: 1920, h: 1080, dpr: 1 },
  { w: 1680, h: 1050, dpr: 1 },
  { w: 1440, h: 900, dpr: 1 },
  { w: 1600, h: 900, dpr: 1 },
  { w: 1366, h: 768, dpr: 1 },
  { w: 2560, h: 1440, dpr: 1 },
];

const HARDWARE_CORES = [4, 6, 8, 12, 16];
const DEVICE_MEMORIES = [4, 8, 16];

export interface LocaleProfile {
  locale: string;
  languages: string[];
  acceptLanguage: string;
}

export function resolveLocaleProfileFromCountry(
  countryCode?: string | null,
  timezone?: string | null
): LocaleProfile {
  const resolved = resolveGlobalCountryLocale(countryCode, timezone);
  return {
    locale: resolved.primaryLocale,
    languages: resolved.navigatorLanguages,
    acceptLanguage: resolved.acceptLanguageHeader,
  };
}

function pick<T>(arr: T[], randByte: number): T {
  return arr[randByte % arr.length];
}

let activeDailyIntel: DailyIntelDocument | null = null;

export function setActiveDailyIntel(intel: DailyIntelDocument | null): void {
  activeDailyIntel = intel;
}

export function getActiveDailyIntel(): DailyIntelDocument | null {
  return activeDailyIntel;
}

export function generateFingerprint(
  chromeMajor: number,
  overrides?: Partial<FingerprintConfig> & { useDailyPool?: boolean }
): FingerprintConfig {
  const bytes = randomBytes(16);
  const seed = bytes.readUInt32BE(0) || 13374242;
  const devicePreset: DevicePresetId = overrides?.devicePreset ?? 'windows_desktop';
  const gpuMode: GpuMode = overrides?.gpuMode ?? 'real_hardware';
  const realGpu =
    devicePreset === 'windows_desktop' && gpuMode === 'real_hardware' ? detectHostWindowsGpu() : null;
  const realScreen =
    devicePreset === 'windows_desktop' && gpuMode === 'real_hardware' ? detectHostWindowsScreen() : null;

  const pool = overrides?.useDailyPool !== false ? activeDailyIntel?.devicePool : undefined;
  const tpl = pool && pool.length > 0 ? pool[bytes.readUInt16BE(4) % pool.length] : null;

  const major = chromeMajor > 0 ? chromeMajor : activeDailyIntel?.chromeStable?.majorVersion || 134;

  let res = realScreen
    ? realScreen
    : tpl
      ? { w: tpl.screenWidth, h: tpl.screenHeight, availW: tpl.availWidth, availH: tpl.availHeight, dpr: tpl.devicePixelRatio }
      : (() => {
          const picked = pick(DESKTOP_RESOLUTIONS, bytes[4]);
          return { w: picked.w, h: picked.h, availW: picked.w, availH: picked.h - 40, dpr: picked.dpr };
        })();

  let gpu =
    realGpu ??
    (tpl ? { vendor: tpl.webglVendor, renderer: tpl.webglRenderer } : pick(WINDOWS_GPU_PAIRS, bytes[5]));
  let cores = tpl ? tpl.hardwareConcurrency : pick(HARDWARE_CORES, bytes[6]);
  let mem = tpl ? tpl.deviceMemory : pick(DEVICE_MEMORIES, bytes[7]);
  const osVersion: '10.0' | '11.0' = tpl ? tpl.osVersion : bytes[8] % 2 === 0 ? '10.0' : '11.0';
  let platform: FingerprintConfig['platform'] = 'Win32';
  let maxTouchPoints = 0;
  let userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;

  if (devicePreset === 'macos_desktop') {
    platform = 'MacIntel';
    res = { w: 1440, h: 900, availW: 1440, availH: 875, dpr: 1 };
    gpu = { vendor: 'Google Inc. (Apple)', renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)' };
    cores = 8;
    mem = 8;
    userAgent = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
  } else if (devicePreset === 'android_mobile') {
    platform = 'Linux armv8l';
    res = { w: 412, h: 915, availW: 412, availH: 915, dpr: 1 };
    gpu = { vendor: 'Qualcomm', renderer: 'Adreno (TM) 740' };
    cores = 8;
    mem = 8;
    maxTouchPoints = 5;
    userAgent = `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Mobile Safari/537.36`;
  } else if (devicePreset === 'iphone_ios') {
    platform = 'iPhone';
    res = { w: 390, h: 844, availW: 390, availH: 844, dpr: 1 };
    gpu = { vendor: 'Apple Inc.', renderer: 'Apple GPU' };
    cores = 6;
    mem = 4;
    maxTouchPoints = 5;
    userAgent = `Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1`;
  } else if (devicePreset === 'ipad_tablet') {
    platform = 'iPad';
    res = { w: 820, h: 1180, availW: 820, availH: 1180, dpr: 1 };
    gpu = { vendor: 'Apple Inc.', renderer: 'Apple GPU' };
    cores = 8;
    mem = 8;
    maxTouchPoints = 5;
    userAgent = `Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1`;
  }

  const base: FingerprintConfig = {
    seed,
    devicePreset,
    userAgent,
    chromeMajor: major,
    chromeFullVersion:
      overrides?.chromeFullVersion ||
      (activeDailyIntel?.chromeStable?.majorVersion === major
        ? activeDailyIntel.chromeStable.version
        : `${major}.0.0.0`),
    platform,
    osVersion,
    maxTouchPoints,
    acceptLanguage: 'en-US,en;q=0.9',
    languages: ['en-US', 'en'],
    screenWidth: res.w,
    screenHeight: res.h,
    availWidth: res.availW,
    availHeight: res.availH,
    devicePixelRatio: res.dpr,
    hardwareConcurrency: cores,
    deviceMemory: mem,
    gpuMode,
    intelBuildId: activeDailyIntel?.dailyBuildId,
    webglVendor: gpu.vendor,
    webglRenderer: gpu.renderer,
    timezone: null,
    locale: 'en-US',
    latitude: null,
    longitude: null,
  };

  return { ...base, ...overrides };
}
