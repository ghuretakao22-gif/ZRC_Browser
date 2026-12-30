import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function copyFileVerified(srcPath: string, destPath: string): boolean {
  try {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.copyFileSync(srcPath, destPath);
    const srcSize = fs.statSync(srcPath).size;
    const dstSize = fs.statSync(destPath).size;
    return srcSize === dstSize;
  } catch {
    return false;
  }
}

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

const DB_FILENAMES = ['zrcbrowser.sqlite', 'zrclogin.sqlite', 'multibrowser.sqlite'] as const;

function hasAnyExistingDb(dir: string): boolean {
  return DB_FILENAMES.some((name) => fs.existsSync(path.join(dir, name)));
}

function copyDbWithSidecars(srcDir: string, destDir: string): boolean {
  let copiedAny = false;
  for (const dbBase of DB_FILENAMES) {
    const srcMain = path.join(srcDir, dbBase);
    if (!fs.existsSync(srcMain)) continue;
    const destMain = path.join(destDir, dbBase);
    if (!fs.existsSync(destMain)) {
      const tmpMain = `${destMain}.migrating-${process.pid}`;
      if (copyFileVerified(srcMain, tmpMain)) {
        fs.renameSync(tmpMain, destMain);
        copiedAny = true;
      } else {
        try { fs.rmSync(tmpMain, { force: true }); } catch {}
        continue;
      }
    }
    for (const suffix of ['-wal', '-shm']) {
      const srcSide = `${srcMain}${suffix}`;
      const destSide = `${destMain}${suffix}`;
      if (fs.existsSync(srcSide) && !fs.existsSync(destSide)) {
        copyFileVerified(srcSide, destSide);
      }
    }
  }
  return copiedAny;
}

/**
 * Non-destructive copy-then-verify startup migration from ALL legacy ZRC userData folders
 * (%APPDATA%\zrc-login, %APPDATA%\ZRC Login, %APPDATA%\ZRC Browser, %APPDATA%\multibrowser-pro)
 * into Electron's active userData (%APPDATA%\zrc-browser), plus legacy Browser Core.
 */
export function migrateLegacyZrcLoginData(
  explicitTargetUserDataDir?: string,
  explicitLegacyCandidates?: string[]
): { migratedFrom: string | null } {
  let migratedFrom: string | null = null;
  try {
    const appDataBase = getAppDataBase();
    const targetUserDataDir = explicitTargetUserDataDir || path.join(appDataBase, 'zrc-browser');
    const parentDir = path.dirname(targetUserDataDir);

    const legacyCandidates = explicitLegacyCandidates ?? [
      path.join(parentDir, 'zrc-login'),
      path.join(parentDir, 'ZRC Login'),
      path.join(parentDir, 'ZRC Browser'),
      path.join(parentDir, 'multibrowser-pro'),
    ];

    const targetResolved = path.resolve(targetUserDataDir).toLowerCase();
    if (!hasAnyExistingDb(targetUserDataDir)) {
      for (const candidate of legacyCandidates) {
        if (!candidate) continue;
        if (path.resolve(candidate).toLowerCase() === targetResolved) continue;
        if (!fs.existsSync(candidate) || !hasAnyExistingDb(candidate)) continue;

        fs.mkdirSync(targetUserDataDir, { recursive: true });
        copyDbWithSidecars(candidate, targetUserDataDir);
        for (const folder of ['profiles', 'intel', 'backups']) {
          const sDir = path.join(candidate, folder);
          if (fs.existsSync(sDir)) {
            copyDirMergeNonDestructive(sDir, path.join(targetUserDataDir, folder));
          }
        }
        migratedFrom = candidate;
        break;
      }
    }
  } catch {
    // non-fatal; never crash startup during legacy migration
  }

  migrateLegacyBrowserCore();
  return { migratedFrom };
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
    // non-fatal fallback
  }
}
