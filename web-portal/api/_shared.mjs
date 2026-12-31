import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PRIMARY_DOMAIN = (process.env.ZRC_PRIMARY_DOMAIN || 'coremail.shop').trim();
export const GITHUB_OWNER = (process.env.GITHUB_OWNER || 'ghuretakao22-gif').trim();
export const GITHUB_REPO = (process.env.GITHUB_REPO || 'ZRC_Browser').trim();
export const GITHUB_BRANCH = (process.env.GITHUB_BRANCH || 'main').trim();

const AUTH_MAX_FAILS = 5;
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_LOCKOUT_MS = 15 * 60 * 1000;
const authAttemptsByIp = new Map();

function extractClientIp(req) {
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function hashAccessKey(rawKey) {
  const cleaned = String(rawKey || '').trim();
  if (!cleaned) return '';
  if (/^sha256:[0-9a-f]{64}$/i.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  const salt = (process.env.ACCESS_KEY_SALT || 'zrc-browser-access-key-v1:').trim();
  const digest = crypto.createHash('sha256').update(`${salt}${cleaned}`, 'utf8').digest('hex');
  return `sha256:${digest}`;
}

export function verifyAccessKeyAgainstStored(suppliedKey, storedKeys) {
  const cleaned = String(suppliedKey || '').trim();
  if (!cleaned || !Array.isArray(storedKeys) || storedKeys.length === 0) return false;
  const hashedSupplied = hashAccessKey(cleaned);
  return storedKeys.some((entry) => {
    const k = String(entry || '').trim();
    if (!k) return false;
    if (/^sha256:[0-9a-f]{64}$/i.test(k)) {
      return safeEqual(hashedSupplied, k.toLowerCase());
    }
    return safeEqual(cleaned, k);
  });
}

export function verifyAdminPassword(req) {
  const expected = (process.env.ADMIN_PASSWORD || '').trim();
  if (!expected) {
    return { ok: false, status: 503, error: 'ADMIN_PASSWORD environment variable is not configured on Vercel.' };
  }

  const now = Date.now();
  const ip = extractClientIp(req);
  let rec = authAttemptsByIp.get(ip);
  if (rec) {
    if (rec.lockedUntil && now < rec.lockedUntil) {
      const retryAfterSeconds = Math.max(1, Math.ceil((rec.lockedUntil - now) / 1000));
      return {
        ok: false,
        status: 429,
        retryAfterSeconds,
        error: `Too many failed login attempts. Try again in ${retryAfterSeconds}s.`,
      };
    }
    rec.failures = rec.failures.filter((ts) => now - ts < AUTH_WINDOW_MS);
    if (rec.lockedUntil && now >= rec.lockedUntil) {
      rec.lockedUntil = 0;
    }
  } else {
    if (authAttemptsByIp.size > 500) authAttemptsByIp.clear();
    rec = { failures: [], lockedUntil: 0 };
    authAttemptsByIp.set(ip, rec);
  }

  const provided =
    (req.headers['x-admin-password'] && String(req.headers['x-admin-password'])) ||
    (req.headers.authorization && String(req.headers.authorization).replace(/^Bearer\s+/i, '')) ||
    '';

  if (!safeEqual(provided.trim(), expected)) {
    rec.failures.push(now);
    if (rec.failures.length >= AUTH_MAX_FAILS) {
      rec.lockedUntil = now + AUTH_LOCKOUT_MS;
      const retryAfterSeconds = Math.ceil(AUTH_LOCKOUT_MS / 1000);
      return {
        ok: false,
        status: 429,
        retryAfterSeconds,
        error: `Too many failed login attempts. Locked for ${Math.round(retryAfterSeconds / 60)} minutes.`,
      };
    }
    return { ok: false, status: 401, error: 'Invalid admin password.' };
  }

  authAttemptsByIp.delete(ip);
  return { ok: true };
}

function readLocalJson(relPath) {
  try {
    const fileUrl = new URL(`../${relPath}`, import.meta.url);
    const p = fileURLToPath(fileUrl);
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch {
    // ignore
  }
  return null;
}

function githubHeaders(extra = {}) {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  return {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ZRC-Browser-Portal/1.8',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export async function loadControlState() {
  const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/web-portal/control-state.json?ref=${encodeURIComponent(GITHUB_BRANCH)}`;
  try {
    const res = await fetch(apiUrl, { headers: githubHeaders(), cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && data.content) {
        const decoded = Buffer.from(data.content, 'base64').toString('utf8');
        return { state: JSON.parse(decoded), sha: data.sha || null, source: 'github' };
      }
    }
  } catch {
    // fallback to bundled file below
  }
  const local = readLocalJson('control-state.json') || {
    appEnabled: true,
    lockMessage: 'Service temporarily paused by administrator.',
    minVersion: '1.8.0',
    notice: '',
    requireAccessKey: false,
    accessKeys: [],
    updatedAt: new Date().toISOString(),
  };
  return { state: local, sha: null, source: 'bundled' };
}

export async function saveControlStateToGitHub(nextState) {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    throw new Error('GITHUB_TOKEN is not configured in Vercel Environment Variables.');
  }
  const { sha } = await loadControlState();
  const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/web-portal/control-state.json`;
  const payload = {
    message: `chore(admin): update control-state (${new Date().toISOString()})`,
    content: Buffer.from(JSON.stringify(nextState, null, 2) + '\n', 'utf8').toString('base64'),
    branch: GITHUB_BRANCH,
    ...(sha ? { sha } : {}),
  };
  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers: githubHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`GitHub update failed (${res.status}): ${txt.slice(0, 200)}`);
  }
  return await res.json();
}

const DEFAULT_WIN_SHA256 =
  (process.env.WINDOWS_INSTALLER_SHA256 || '').trim() ||
  '77c031d0b9cb2280459d622011b6c4f9b4a0d355c99c1e4f36c071693502ce8a';

export async function fetchLatestReleaseMeta() {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
  try {
    const res = await fetch(url, { headers: githubHeaders(), cache: 'no-store' });
    if (res.ok) {
      const rel = await res.json();
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const winAsset = assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe'));
      const macAsset = assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.dmg'));
      const ver = String(rel.tag_name || '1.8.1').replace(/^v/i, '');
      const assetDigest =
        winAsset && typeof winAsset.digest === 'string'
          ? winAsset.digest.replace(/^sha256:/i, '').trim()
          : '';
      return {
        latestVersion: ver,
        releaseDate: rel.published_at || new Date().toISOString(),
        fileSizeWin: winAsset ? winAsset.size : 105111212,
        fileSha256Win: assetDigest || DEFAULT_WIN_SHA256,
        downloadUrlWin:
          winAsset?.browser_download_url ||
          `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/ZRC.Browser.Setup.${ver}.exe`,
        downloadUrlMac: macAsset ? macAsset.browser_download_url : null,
        releaseReady: Boolean(winAsset),
      };
    }
  } catch {
    // fallback cleanly
  }
  return {
    latestVersion: '1.8.1',
    releaseDate: new Date().toISOString(),
    fileSizeWin: 105111212,
    fileSha256Win: DEFAULT_WIN_SHA256,
    downloadUrlWin: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/ZRC.Browser.Setup.1.8.1.exe`,
    downloadUrlMac: null,
    releaseReady: false,
  };
}

export async function loadDailyIntelRaw() {
  const rawUrl = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/${encodeURIComponent(GITHUB_BRANCH)}/automation/daily-intel/daily-intel.json`;
  try {
    const res = await fetch(rawUrl, { headers: { 'User-Agent': 'ZRC-Browser-Portal/1.8' }, cache: 'no-store' });
    if (res.ok) {
      const text = await res.text();
      return { text, etag: res.headers.get('etag') || null, source: 'github' };
    }
  } catch {
    // fallback cleanly to bundled snapshot
  }
  const bundled = readLocalJson('data/daily-intel.json');
  const text = JSON.stringify(bundled || {});
  const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
  return { text, etag: `"${hash}"`, source: 'bundled' };
}
