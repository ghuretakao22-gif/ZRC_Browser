#!/usr/bin/env node
/**
 * ZRC Browser — Autonomous Daily Fingerprint Intelligence Generator
 * Fetches official Chrome-for-Testing Stable + Chromium Dash metadata,
 * derives GREASE brands & 120 realistic Windows desktop device templates,
 * and emits a SHA-256 verified declarative `daily-intel.json`.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CFT_URL =
  'https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json';
const CHROMIUM_DASH_URL =
  'https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Windows&num=1';

function fetchJson(url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'ZRC-Browser-Intel-Bot/1.7' }, timeout: timeoutMs },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          fetchJson(res.headers.location, timeoutMs).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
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
    req.on('timeout', () => req.destroy(new Error(`Timeout fetching ${url}`)));
  });
}

function deriveGreaseBrandForMajor(majorNum) {
  const chars = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_'];
  const versions = ['8', '99', '24'];
  const m = Number(majorNum) || 134;
  return {
    brand: `Not${chars[m % chars.length]}A${chars[(m + 1) % chars.length]}Brand`,
    version: versions[m % versions.length],
  };
}

function buildDevicePool(seedStr, count = 120) {
  const resolutions = [
    { w: 1920, h: 1080, dpr: 1, weight: 46 },
    { w: 1680, h: 1050, dpr: 1, weight: 16 },
    { w: 1600, h: 900, dpr: 1, weight: 14 },
    { w: 1440, h: 900, dpr: 1, weight: 10 },
    { w: 1366, h: 768, dpr: 1, weight: 6 },
    { w: 2560, h: 1440, dpr: 1, weight: 8 },
  ];
  const weightedRes = [];
  for (const r of resolutions) {
    for (let i = 0; i < r.weight; i++) weightedRes.push(r);
  }

  const cpuRamProfiles = [
    { cores: 4, mem: 4 },
    { cores: 4, mem: 8 },
    { cores: 6, mem: 8 },
    { cores: 8, mem: 8 },
    { cores: 8, mem: 16 },
    { cores: 12, mem: 16 },
    { cores: 16, mem: 16 },
  ];

  const gpuPairs = [
    { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
    { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F82) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
    { vendor: 'Google Inc. (NVIDIA)', renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
    { vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
    { vendor: 'Google Inc. (Intel)', renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
    { vendor: 'Google Inc. (AMD)', renderer: 'ANGLE (AMD, Radeon RX 580 Series (0x000067DF) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
    { vendor: 'Google Inc. (AMD)', renderer: 'ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)' },
  ];

  const pool = [];
  for (let i = 0; i < count; i++) {
    const h = crypto.createHash('sha256').update(`${seedStr}:${i}`).digest();
    const res = weightedRes[h.readUInt16BE(0) % weightedRes.length];
    const hw = cpuRamProfiles[h[2] % cpuRamProfiles.length];
    const gpu = gpuPairs[h[3] % gpuPairs.length];
    const osVersion = h[4] % 10 < 6 ? '11.0' : '10.0';
    pool.push({
      id: `tpl-${String(i + 1).padStart(3, '0')}`,
      osVersion,
      platformVersion: osVersion === '11.0' ? '15.0.0' : '10.0.0',
      screenWidth: res.w,
      screenHeight: res.h,
      availWidth: res.w,
      availHeight: res.h - (osVersion === '11.0' ? 48 : 40),
      devicePixelRatio: res.dpr,
      hardwareConcurrency: hw.cores,
      deviceMemory: hw.mem,
      webglVendor: gpu.vendor,
      webglRenderer: gpu.renderer,
    });
  }
  return pool;
}

export function computeIntelChecksum(payloadWithoutSha) {
  const canonical = JSON.stringify(payloadWithoutSha);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    if (arg.startsWith('--out=')) out.out = arg.slice(6);
    else if (arg.startsWith('--custom-core-url=')) out.customCoreUrl = arg.slice(18);
    else if (arg.startsWith('--custom-core-sha256=')) out.customCoreSha256 = arg.slice(21);
    else if (arg.startsWith('--custom-core-version=')) out.customCoreVersion = arg.slice(22);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const now = new Date();
  const dailyBuildId = `${now.getUTCFullYear()}.${String(now.getUTCMonth() + 1).padStart(2, '0')}.${String(now.getUTCDate()).padStart(2, '0')}`;

  let chromeVersion = '136.0.7103.92';
  let win64Url = '';
  let dashCommit = null;

  try {
    const cft = await fetchJson(CFT_URL, 15000);
    const stable = cft?.channels?.Stable;
    const win64 = stable?.downloads?.chrome?.find((d) => d.platform === 'win64');
    if (stable?.version) chromeVersion = stable.version;
    if (win64?.url) win64Url = win64.url;
  } catch (err) {
    console.warn('[daily-intel] CFT fetch failed, trying Chromium Dash fallback:', err.message);
  }

  try {
    const dash = await fetchJson(CHROMIUM_DASH_URL, 12000);
    if (Array.isArray(dash) && dash[0]?.version) {
      if (!win64Url) chromeVersion = dash[0].version;
      dashCommit = dash[0].hashes?.chromium ?? null;
    }
  } catch {
    // non-fatal metadata enrichment
  }

  if (args.customCoreUrl) {
    win64Url = args.customCoreUrl;
  }
  if (args.customCoreVersion) {
    chromeVersion = args.customCoreVersion;
  }

  const majorVersion = Number(String(chromeVersion).split('.')[0]) || 136;
  const grease = deriveGreaseBrandForMajor(majorVersion);

  const payload = {
    schemaVersion: 1,
    generatedAtUtc: now.toISOString(),
    dailyBuildId,
    chromeStable: {
      version: chromeVersion,
      majorVersion,
      win64Url,
      sha256: args.customCoreSha256 || null,
      chromiumCommit: dashCommit,
      channel: args.customCoreUrl ? 'CustomCore' : 'Stable',
    },
    grease: {
      brand: grease.brand,
      version: grease.version,
      secChUa: `"Google Chrome";v="${majorVersion}", "Chromium";v="${majorVersion}", "${grease.brand}";v="${grease.version}"`,
    },
    windowsPlatform: {
      defaultOsVersion: '11.0',
      platformVersions: ['10.0.0', '15.0.0'],
      architecture: 'x86',
      bitness: '64',
    },
    stealthFlags: {
      zeroCdpCore: true,
      realHardwareGpuDefault: true,
      hideChromeRuntimeOnWeb: true,
      webrtcModeDefault: 'proxy_only',
      o1DateCache: true,
    },
    devicePool: buildDevicePool(`${dailyBuildId}:${chromeVersion}`, 120),
  };

  const sha256 = computeIntelChecksum(payload);
  const signedDoc = { ...payload, sha256 };
  const serialized = JSON.stringify(signedDoc, null, 2);

  const outPaths = args.out
    ? [path.resolve(args.out)]
    : [
        path.join(__dirname, 'daily-intel.json'),
        path.resolve(__dirname, '..', '..', 'build', 'daily-intel.json'),
      ];

  for (const dest of outPaths) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, serialized, 'utf8');
    fs.renameSync(tmp, dest);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        dailyBuildId,
        chromeStable: signedDoc.chromeStable,
        grease: signedDoc.grease,
        devicePoolCount: signedDoc.devicePool.length,
        sha256,
        outputs: outPaths,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[daily-intel] Failed:', err);
  process.exit(1);
});
