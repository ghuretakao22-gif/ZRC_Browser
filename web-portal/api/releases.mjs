import { GITHUB_OWNER, GITHUB_REPO, PRIMARY_DOMAIN, loadDailyIntelRaw } from './_shared.mjs';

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
  const encoded = encodeURIComponent(file).replace(/%2F/g, '/');
  const dest = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest/download/${encoded}`;
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(302, dest);
}
