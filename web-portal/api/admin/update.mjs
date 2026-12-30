import { hashAccessKey, loadControlState, saveControlStateToGitHub, verifyAdminPassword } from '../_shared.mjs';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const auth = verifyAdminPassword(req);
  if (!auth.ok) {
    if (auth.retryAfterSeconds) {
      res.setHeader('Retry-After', String(auth.retryAfterSeconds));
    }
    res.status(auth.status).json({ error: auth.error });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { state: prev } = await loadControlState();

    const rawKeys = Array.isArray(body.accessKeys)
      ? body.accessKeys.map((k) => String(k).trim()).filter(Boolean)
      : Array.isArray(prev.accessKeys)
        ? prev.accessKeys
        : [];
    const hashedKeys = rawKeys.map((k) => hashAccessKey(k)).filter(Boolean);

    const nextState = {
      appEnabled: typeof body.appEnabled === 'boolean' ? body.appEnabled : prev.appEnabled !== false,
      lockMessage:
        typeof body.lockMessage === 'string'
          ? body.lockMessage.trim()
          : (prev.lockMessage || 'Service paused by administrator.'),
      minVersion:
        typeof body.minVersion === 'string' && body.minVersion.trim()
          ? body.minVersion.trim()
          : (prev.minVersion || '1.8.0'),
      notice: typeof body.notice === 'string' ? body.notice.trim() : (prev.notice || ''),
      requireAccessKey:
        typeof body.requireAccessKey === 'boolean'
          ? body.requireAccessKey
          : Boolean(prev.requireAccessKey),
      accessKeys: Array.from(new Set(hashedKeys)),
      updatedAt: new Date().toISOString(),
    };

    await saveControlStateToGitHub(nextState);
    res.status(200).json({ ok: true, state: nextState });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Update failed' });
  }
}
