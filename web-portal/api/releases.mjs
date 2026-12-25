import {
  GITHUB_OWNER,
  GITHUB_REPO,
  PRIMARY_DOMAIN,
  fetchLatestReleaseMeta,
  loadDailyIntelRaw,
} from './_shared.mjs';

export default async function handler(req, res) {
  const urlObj = new URL(req.url || '/', `https://${PRIMARY_DOMAIN}`);
  const file = (urlObj.searchParams.get('file') || '').replace(/^\/+/, '');
  if (!file || file.includes('..')) {
    res.status(400).json({ error: 'Invalid release asset path' });
    return;
  }
  if (file === 'daily-intel.json') {
    const { text } = await loadDailyIntelRaw();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(text);
    return;
  }

  // GitHub Releases normalizes spaces in uploaded asset filenames to dots (e.g., ZRC.Browser.Setup.1.7.0.exe).
  const dotNormalized = file.replace(/ /g, '.');
  try {
    const meta = await fetchLatestReleaseMeta();
    if (file.endsWith('.exe') && meta.downloadUrlWin) {
      res.setHeader('Cache-Control', 'no-store');
      res.redirect(302, meta.downloadUrlWin);
      return;
    }
    if (file.endsWith('.dmg') && meta.downloadUrlMac) {
      res.setHeader('Cache-Control', 'no-store');
      res.redirect(302, meta.downloadUrlMac);
      return;
    }
  } catch {
    // fallback below
  }

  const encoded = encodeURIComponent(dotNormalized).replace(/%2F/g, '/');
  const dest = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/${encoded}`;
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(302, dest);
}
