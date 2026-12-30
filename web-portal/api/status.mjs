import {
  PRIMARY_DOMAIN,
  fetchLatestReleaseMeta,
  loadControlState,
  loadDailyIntelRaw,
  verifyAccessKeyAgainstStored,
} from './_shared.mjs';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');

  try {
    const urlObj = new URL(req.url || '/', `https://${PRIMARY_DOMAIN}`);
    const headerKey = req.headers?.['x-access-key'] ? String(req.headers['x-access-key']).trim() : '';
    const suppliedKey = headerKey || (urlObj.searchParams.get('key') || '').trim();

    const [{ state }, release, intelRes] = await Promise.all([
      loadControlState(),
      fetchLatestReleaseMeta(),
      loadDailyIntelRaw(),
    ]);

    let intelSummary = null;
    try {
      const doc = JSON.parse(intelRes.text);
      intelSummary = {
        dailyBuildId: doc.dailyBuildId || null,
        generatedAtUtc: doc.generatedAtUtc || null,
        chromeVersion: doc.chromeStable?.version || null,
        templateCount: Array.isArray(doc.devicePool) ? doc.devicePool.length : 0,
      };
    } catch {
      intelSummary = null;
    }

    const keys = Array.isArray(state.accessKeys) ? state.accessKeys : [];
    const requireAccessKey = Boolean(state.requireAccessKey);
    const accessKeyValid = !requireAccessKey ? true : verifyAccessKeyAgainstStored(suppliedKey, keys);

    res.status(200).json({
      appEnabled: state.appEnabled !== false,
      lockMessage: state.lockMessage || '',
      minVersion: state.minVersion || '1.7.0',
      notice: state.notice || '',
      requireAccessKey,
      accessKeyValid,
      latestVersion: release.latestVersion,
      releaseDate: release.releaseDate,
      fileSizeWin: release.fileSizeWin,
      fileSha256Win: release.fileSha256Win,
      downloadUrlWin: release.downloadUrlWin,
      downloadUrlMac: release.downloadUrlMac,
      releaseReady: release.releaseReady,
      dailyIntelUrl: `https://${PRIMARY_DOMAIN}/api/daily-intel`,
      dailyIntel: intelSummary,
      updatedAt: state.updatedAt || null,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Status check failed' });
  }
}
