import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function copyDirMergeNonDestructive(srcDir: string, destDir: string): void {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'SingletonLock' || entry.name === 'SingletonCookie' || entry.name === 'SingletonSocket') {
      continue;
    }
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirMergeNonDestructive(srcPath, destPath);
    } else if (!fs.existsSync(destPath)) {
      try {
        fs.copyFileSync(srcPath, destPath);
      } catch {
        // ignore locked transient cache files
      }
    }
  }
}

function getAppDataBase(): string {
  if (process.platform === 'win32') {
    return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support');
  }
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
}

function getLocalAppDataBase(): string {
  if (process.platform === 'win32') {
    return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  }
  return getAppDataBase();
}

function hasAnyExistingDb(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, 'zrcbrowser.sqlite')) ||
    fs.existsSync(path.join(dir, 'zrclogin.sqlite')) ||
    fs.existsSync(path.join(dir, 'multibrowser.sqlite'))
  );
}

/**
 * Non-destructive startup migration from legacy "ZRC Login" folders to "ZRC Browser"
 * so existing profiles, proxies, cookies, and Browser Core never disappear or re-download.
 */
export function migrateLegacyZrcLoginData(explicitTargetUserDataDir?: string): void {
  try {
    const appDataBase = getAppDataBase();
    const targetUserDataDir = explicitTargetUserDataDir || path.join(appDataBase, 'ZRC Browser');
    const legacyUserDataDir = path.join(path.dirname(targetUserDataDir), 'ZRC Login');

    if (
      path.resolve(legacyUserDataDir).toLowerCase() !== path.resolve(targetUserDataDir).toLowerCase() &&
      fs.existsSync(legacyUserDataDir) &&
      !hasAnyExistingDb(targetUserDataDir)
    ) {
      fs.mkdirSync(path.dirname(targetUserDataDir), { recursive: true });
      let movedAtomically = false;
      if (!fs.existsSync(targetUserDataDir)) {
        try {
          fs.renameSync(legacyUserDataDir, targetUserDataDir);
          movedAtomically = true;
        } catch {
          movedAtomically = false;
        }
      }
      if (!movedAtomically) {
        fs.mkdirSync(targetUserDataDir, { recursive: true });
        for (const dbBase of ['zrclogin.sqlite', 'multibrowser.sqlite']) {
          for (const suffix of ['', '-wal', '-shm']) {
            const s = path.join(legacyUserDataDir, `${dbBase}${suffix}`);
            const d = path.join(targetUserDataDir, `${dbBase}${suffix}`);
            if (fs.existsSync(s) && !fs.existsSync(d)) {
              try {
                fs.copyFileSync(s, d);
              } catch {
                // ignore
              }
            }
          }
        }
        for (const folder of ['profiles', 'intel', 'backups']) {
          const sDir = path.join(legacyUserDataDir, folder);
          if (fs.existsSync(sDir)) {
            copyDirMergeNonDestructive(sDir, path.join(targetUserDataDir, folder));
          }
        }
      }
    }
  } catch {
    // non-fatal; never crash startup during legacy migration
  }

  migrateLegacyBrowserCore();
}

export function migrateLegacyBrowserCore(): void {
  if (process.env.ZRC_BROWSER_CORE_DIR) return;
  try {
    const localBase = getLocalAppDataBase();
    const legacyCoreDir = path.join(localBase, 'ZRC Login', 'browser-core');
    const newCoreDir = path.join(localBase, 'ZRC Browser', 'browser-core');

    if (!fs.existsSync(legacyCoreDir)) return;
    const newCurrent = path.join(newCoreDir, 'current');
    if (fs.existsSync(newCurrent)) return;

    fs.mkdirSync(path.dirname(newCoreDir), { recursive: true });
    let renamed = false;
    if (!fs.existsSync(newCoreDir)) {
      try {
        fs.renameSync(legacyCoreDir, newCoreDir);
        renamed = true;
      } catch {
        renamed = false;
      }
    }
    if (!renamed) {
      copyDirMergeNonDestructive(legacyCoreDir, newCoreDir);
    }
  } catch {
    // ignore non-fatal core migration error
  }
}
