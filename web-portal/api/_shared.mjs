import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PRIMARY_DOMAIN = (process.env.ZRC_PRIMARY_DOMAIN || 'coremail.shop').trim();
export const GITHUB_OWNER = (process.env.GITHUB_OWNER || 'ghuretakao22-gif').trim();
export const GITHUB_REPO = (process.env.GITHUB_REPO || 'ZRC_Browser').trim();
export const GITHUB_BRANCH = (process.env.GITHUB_BRANCH || 'main').trim();

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function verifyAdminPassword(req) {
  const expected = (process.env.ADMIN_PASSWORD || '').trim();
  if (!expected) {
    return { ok: false, status: 503, error: 'ADMIN_PASSWORD environment variable is not configured on Vercel.' };
  }
  const provided =
    (req.headers['x-admin-password'] && String(req.headers['x-admin-password'])) ||
    (req.headers.authorization && String(req.headers.authorization).replace(/^Bearer\s+/i, '')) ||
    '';
  if (!safeEqual(provided.trim(), expected)) {
    return { ok: false, status: 401, error: 'Invalid admin password.' };
  }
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
    'User-Agent': 'ZRC-Browser-Portal/1.7',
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
    minVersion: '1.7.0',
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
  'df680728975b544c30ffc336060ecacb24bba206519f5d8916ff02b3b5994ac5';

export async function fetchLatestReleaseMeta() {
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
  try {
    const res = await fetch(url, { headers: githubHeaders(), cache: 'no-store' });
    if (res.ok) {
      const rel = await res.json();
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const winAsset = assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe'));
      const macAsset = assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.dmg'));
      const ver = String(rel.tag_name || '1.7.0').replace(/^v/i, '');
      const assetDigest =
        winAsset && typeof winAsset.digest === 'string'
          ? winAsset.digest.replace(/^sha256:/i, '').trim()
          : '';
      return {
        latestVersion: ver,
        releaseDate: rel.published_at || new Date().toISOString(),
        fileSizeWin: winAsset ? winAsset.size : 105105416,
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
    latestVersion: '1.7.0',
    releaseDate: '2026-12-25T09:30:42Z',
    fileSizeWin: 105105416,
    fileSha256Win: DEFAULT_WIN_SHA256,
    downloadUrlWin: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/ZRC.Browser.Setup.1.7.0.exe`,
    downloadUrlMac: null,
    releaseReady: false,
  };
}

export async function loadDailyIntelRaw() {
  const rawUrl = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/${encodeURIComponent(GITHUB_BRANCH)}/automation/daily-intel/daily-intel.json`;
  try {
    const res = await fetch(rawUrl, { headers: { 'User-Agent': 'ZRC-Browser-Portal/1.7' }, cache: 'no-store' });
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
