import fs from 'node:fs';
import AdmZip from 'adm-zip';
import { AppDatabase } from '../db/database';
import { BackupResult } from '../shared/types';

export async function exportDatabaseBackup(db: AppDatabase, destinationZipPath: string): Promise<BackupResult> {
  db.checkpoint();
  const profiles = db.listProfileRecords();
  const proxies = db.listProxyRecords();
  const extensions = db.listExtensions();

  const metadata = {
    exportedAt: new Date().toISOString(),
    appVersion: '1.0.0',
    profileCount: profiles.length,
    proxyCount: proxies.length,
    extensionCount: extensions.length,
    profiles: profiles.map((p) => ({
      id: p.id,
      name: p.name,
      group_name: p.group_name,
      startup_url: p.startup_url,
      webrtc_mode: p.webrtc_mode,
      created_at: p.created_at,
    })),
  };

  const zip = new AdmZip();
  zip.addLocalFile(db.dbPath, '', 'zrclogin.sqlite');
  zip.addFile('metadata.json', Buffer.from(JSON.stringify(metadata, null, 2), 'utf8'));
  await zip.writeZipPromise(destinationZipPath);

  return {
    filePath: destinationZipPath,
    profileCount: profiles.length,
    proxyCount: proxies.length,
    extensionCount: extensions.length,
  };
}

export function restoreDatabaseBackup(
  zipPath: string,
  targetDbPath: string
): { restored: boolean } {
  const zip = new AdmZip(zipPath);
  const entry = zip.getEntry('zrclogin.sqlite') ?? zip.getEntry('multibrowser.sqlite');
  if (!entry) {
    throw new Error('Backup ZIP does not contain zrclogin.sqlite');
  }
  const data = entry.getData();
  const tmpPath = `${targetDbPath}.restore.tmp`;
  fs.writeFileSync(tmpPath, data);
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${targetDbPath}${suffix}`;
    if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
  }
  fs.renameSync(tmpPath, targetDbPath);
  return { restored: true };
}
