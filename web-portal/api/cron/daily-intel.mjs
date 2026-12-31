import { GITHUB_BRANCH, GITHUB_OWNER, GITHUB_REPO, safeEqual } from '../_shared.mjs';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const expectedSecret = (process.env.CRON_SECRET || '').trim();
  if (!expectedSecret) {
    res.status(503).json({ error: 'CRON_SECRET environment variable is not configured on Vercel.' });
    return;
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const suppliedSecret = match ? match[1].trim() : '';

  if (!suppliedSecret || !safeEqual(suppliedSecret, expectedSecret)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    res.status(503).json({ error: 'GITHUB_TOKEN environment variable is not configured on Vercel.' });
    return;
  }

  try {
    const dispatchUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/actions/workflows/daily-intel.yml/dispatches`;
    const ghRes = await fetch(dispatchUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'ZRC-Browser-Cron/1.8.1',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: GITHUB_BRANCH }),
    });

    if (!ghRes.ok) {
      const txt = await ghRes.text();
      res.status(ghRes.status).json({
        ok: false,
        error: `GitHub workflow dispatch failed (${ghRes.status}): ${txt.slice(0, 200)}`,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      triggeredAtUtc: new Date().toISOString(),
      workflow: 'daily-intel.yml',
      branch: GITHUB_BRANCH,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Cron trigger failed',
    });
  }
}
