export const PRIMARY_DOMAIN = process.env.ZRC_PRIMARY_DOMAIN?.trim() || 'coremail.shop';
export const PRIMARY_BASE_URL = `https://${PRIMARY_DOMAIN}`;

export const BRAND_NAME = 'ZRC Browser';
export const BRAND_SUBTITLE = 'Anti-Detect Engine';

export const GITHUB_REPO_OWNER = process.env.ZRC_GITHUB_OWNER?.trim() || 'ghuretakao22-gif';
export const GITHUB_REPO_NAME = process.env.ZRC_GITHUB_REPO?.trim() || 'ZRC_Browser';

export const DEFAULT_UPDATE_FEED_URL =
  process.env.ZRC_UPDATE_FEED_URL?.trim() || `${PRIMARY_BASE_URL}/api/releases/`;

export const DEFAULT_DAILY_INTEL_URL =
  process.env.ZRC_DAILY_INTEL_URL?.trim() || `${PRIMARY_BASE_URL}/api/daily-intel`;

export const DEFAULT_REMOTE_STATUS_URL =
  process.env.ZRC_REMOTE_STATUS_URL?.trim() || `${PRIMARY_BASE_URL}/api/status`;

export const DEFAULT_FALLBACK_FEED_URL =
  process.env.ZRC_FALLBACK_FEED_URL?.trim() ||
  `https://raw.githubusercontent.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/main/automation/daily-intel/daily-intel.json`;

export function normalizeFeedUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed.toLowerCase().includes('zrcproxy.online')) {
    return DEFAULT_UPDATE_FEED_URL;
  }
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}
