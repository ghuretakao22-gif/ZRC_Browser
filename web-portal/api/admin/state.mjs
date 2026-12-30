import { fetchLatestReleaseMeta, loadControlState, loadDailyIntelRaw, verifyAdminPassword } from '../_shared.mjs';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const auth = verifyAdminPassword(req);
  if (!auth.ok) {
    if (auth.retryAfterSeconds) {
      res.setHeader('Retry-After', String(auth.retryAfterSeconds));
    }
    res.status(auth.status).json({ error: auth.error });
    return;
  }

  try {
    const [{ state, source }, release, intelRes] = await Promise.all([
      loadControlState(),
      fetchLatestReleaseMeta(),
      loadDailyIntelRaw(),
    ]);
    let dailyIntel = null;
    try {
      const doc = JSON.parse(intelRes.text);
      dailyIntel = {
        dailyBuildId: doc.dailyBuildId || null,
        generatedAtUtc: doc.generatedAtUtc || null,
        chromeVersion: doc.chromeStable?.version || null,
        templateCount: Array.isArray(doc.devicePool) ? doc.devicePool.length : 0,
      };
    } catch {
      dailyIntel = null;
    }
    res.status(200).json({ state, source, release, dailyIntel });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load admin state' });
  }
}
