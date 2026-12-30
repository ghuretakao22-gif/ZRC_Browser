import { GITHUB_BRANCH, GITHUB_OWNER, GITHUB_REPO, verifyAdminPassword } from '../_shared.mjs';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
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
  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    res.status(503).json({ error: 'GITHUB_TOKEN is not configured in Vercel Environment Variables.' });
    return;
  }

  try {
    const dispatchUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/daily-intel.yml/dispatches`;
    const ghRes = await fetch(dispatchUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'ZRC-Browser-Portal/1.7',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: GITHUB_BRANCH }),
    });
    if (!ghRes.ok) {
      const txt = await ghRes.text();
      res.status(ghRes.status).json({ error: `Workflow dispatch failed: ${txt.slice(0, 200)}` });
      return;
    }
    res.status(200).json({ ok: true, message: 'Triggered Daily Intelligence workflow on GitHub Actions.' });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Trigger failed' });
  }
}
