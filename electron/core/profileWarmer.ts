import { WarmUpResult } from '../shared/types';
import { ProfileLauncher } from './profileLauncher';

export const DEFAULT_WARMUP_URLS = [
  'https://www.wikipedia.org/',
  'https://www.bbc.com/',
  'https://weather.com/',
  'https://www.imdb.com/',
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Smart Cookie & Trust Warmer: visits neutral mainstream sites sequentially
 * through the profile's own isolated proxy & fingerprint without CDP attachment.
 */
export async function warmUpProfile(
  launcher: ProfileLauncher,
  profileId: string,
  customUrls?: string[]
): Promise<WarmUpResult> {
  const start = Date.now();
  const urls = (customUrls && customUrls.length > 0 ? customUrls : DEFAULT_WARMUP_URLS)
    .map((u) => u.trim())
    .filter((u) => u.length > 0)
    .slice(0, 6);

  if (urls.length === 0) {
    return { profileId, visitedCount: 0, durationMs: 0 };
  }

  const wasRunning = launcher.getRuntimeState(profileId).status === 'running';
  if (!wasRunning) {
    await launcher.launchProfile(profileId, { overrideUrl: urls[0] });
  } else {
    await launcher.openUrlsInProfiles([profileId], [urls[0]]);
  }

  launcher.setProfileStage(profileId, `Warming 1/${urls.length}`);
  await sleep(4200);

  for (let i = 1; i < urls.length; i++) {
    if (launcher.getRuntimeState(profileId).status !== 'running') break;
    launcher.setProfileStage(profileId, `Warming ${i + 1}/${urls.length}`);
    await launcher.openUrlsInProfiles([profileId], [urls[i]]);
    await sleep(3600);
  }

  if (!wasRunning) {
    // Stop cleanly so fresh cookies & local storage flush to disk
    await launcher.stopProfile(profileId);
  } else {
    launcher.setProfileStage(profileId, 'Live');
  }

  return {
    profileId,
    visitedCount: urls.length,
    durationMs: Date.now() - start,
  };
}
