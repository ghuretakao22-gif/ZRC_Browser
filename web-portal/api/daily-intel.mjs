import { loadDailyIntelRaw } from './_shared.mjs';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const { text, etag } = await loadDailyIntelRaw();
    const inm = req.headers['if-none-match'];
    if (etag && inm && String(inm).trim() === etag) {
      res.status(304).end();
      return;
    }
    if (etag) res.setHeader('ETag', etag);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    res.status(200).send(text);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load daily-intel.json' });
  }
}
