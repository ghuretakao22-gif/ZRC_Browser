import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import {
  AppSettings,
  CreateProfileInput,
  CreateProxyInput,
  ExtensionView,
  FingerprintConfig,
  MAX_PROFILES,
  MAX_PROXIES,
  ProfileRecord,
  ProxyRecord,
  ProxyTestResult,
  ProxyView,
  UpdateProfileInput,
  UpdateProxyInput,
} from '../shared/types';
import { decryptSecret, encryptSecret, maskSecret } from './crypto';

export const DEFAULT_SETTINGS: AppSettings = {
  browserPath: '',
  browserEngine: 'auto',
  gpuMode: 'real_hardware',
  bypassBridgeForNoAuthProxies: false,
  launchDelayMs: 1500,
  maxConcurrentLaunches: 1,
  defaultWindowWidth: 1200,
  defaultWindowHeight: 680,
  defaultStartupUrl: 'https://iphey.com/',
  autoTileWindows: false,
  windowMode: 'normal',
  preLaunchProxyGuard: true,
  autoSyncProxyGeo: true,
  autoClearHistoryDefault: false,
  dailyAutoRefreshIntel: true,
  autoRotateIdentityOnLaunch: false,
  theme: 'light',
  sidebarCollapsed: false,
};

export class AppDatabase {
  private db: Database.Database;
  public readonly dbPath: string;
  public recoveredFromCorruption = false;
  public recoveryBackupPath: string | null = null;

  constructor(userDataDir: string) {
    fs.mkdirSync(userDataDir, { recursive: true });
    this.dbPath = path.join(userDataDir, 'zrcbrowser.sqlite');
    if (!fs.existsSync(this.dbPath)) {
      for (const legacyName of ['zrclogin.sqlite', 'multibrowser.sqlite']) {
        const legacyDbPath = path.join(userDataDir, legacyName);
        if (fs.existsSync(legacyDbPath)) {
          try {
            fs.renameSync(legacyDbPath, this.dbPath);
            for (const suffix of ['-wal', '-shm']) {
              if (fs.existsSync(`${legacyDbPath}${suffix}`) && !fs.existsSync(`${this.dbPath}${suffix}`)) {
                fs.renameSync(`${legacyDbPath}${suffix}`, `${this.dbPath}${suffix}`);
              }
            }
          } catch {
            this.dbPath = legacyDbPath;
          }
          break;
        }
      }
    }
    this.db = this.openWithIntegrityCheck();
    this.applySsdPragmas();
    this.migrate();
  }

  private openWithIntegrityCheck(): Database.Database {
    let candidate: Database.Database | null = null;
    try {
      candidate = new Database(this.dbPath);
      const integrity = candidate.pragma('integrity_check', { simple: true });
      if (String(integrity).toLowerCase() === 'ok') {
        return candidate;
      }
      candidate.close();
      candidate = null;
      throw new Error(`SQLite integrity check returned: ${String(integrity)}`);
    } catch {
      if (candidate) {
        try {
          candidate.close();
        } catch {
          // ignore close error
        }
        candidate = null;
      }
      const backupPath = `${this.dbPath}.corrupt-${Date.now()}.bak`;
      for (const suffix of ['', '-wal', '-shm']) {
        const src = `${this.dbPath}${suffix}`;
        if (fs.existsSync(src)) {
          try {
            fs.renameSync(src, `${backupPath}${suffix}`);
          } catch {
            // ignore rename lock
          }
        }
      }
      this.recoveredFromCorruption = true;
      this.recoveryBackupPath = backupPath;
      return new Database(this.dbPath);
    }
  }

  private applySsdPragmas(): void {
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('synchronous = NORMAL');
    // SSD-first low-RAM footprint: 2 MB cache cap, file temp store, zero mmap RAM bloat
    this.db.pragma('temp_store = FILE');
    this.db.pragma('cache_size = -2000');
    this.db.pragma('mmap_size = 0');
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS proxies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        protocol TEXT NOT NULL,
        host TEXT NOT NULL,
        port INTEGER NOT NULL,
        username TEXT,
        password_enc TEXT,
        status TEXT NOT NULL DEFAULT 'untested',
        exit_ip TEXT,
        country TEXT,
        country_code TEXT,
        city TEXT,
        timezone TEXT,
        latitude REAL,
        longitude REAL,
        latency_ms INTEGER,
        last_checked_at TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        group_name TEXT NOT NULL DEFAULT 'Default',
        notes TEXT NOT NULL DEFAULT '',
        proxy_id TEXT REFERENCES proxies(id) ON DELETE SET NULL,
        startup_url TEXT NOT NULL DEFAULT 'https://iphey.com/',
        webrtc_mode TEXT NOT NULL DEFAULT 'proxy_only',
        fingerprint_json TEXT NOT NULL,
        window_width INTEGER NOT NULL DEFAULT 1200,
        window_height INTEGER NOT NULL DEFAULT 680,
        is_ephemeral INTEGER NOT NULL DEFAULT 0,
        last_used_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS extensions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT NOT NULL DEFAULT '1.0.0',
        description TEXT NOT NULL DEFAULT '',
        path TEXT NOT NULL UNIQUE,
        icon_data_url TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profile_extensions (
        profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        extension_id TEXT NOT NULL REFERENCES extensions(id) ON DELETE CASCADE,
        PRIMARY KEY (profile_id, extension_id)
      );

      CREATE INDEX IF NOT EXISTS idx_profiles_proxy_id ON profiles(proxy_id);
      CREATE INDEX IF NOT EXISTS idx_profiles_last_used ON profiles(last_used_at);
      CREATE INDEX IF NOT EXISTS idx_proxies_status ON proxies(status);
      CREATE INDEX IF NOT EXISTS idx_profile_ext_profile ON profile_extensions(profile_id);
    `);

    const cols = this.db.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'auto_clear_history')) {
      this.db.exec('ALTER TABLE profiles ADD COLUMN auto_clear_history INTEGER NOT NULL DEFAULT 0');
    }
  }

  public close(): void {
    this.db.close();
  }

  public reopenFromDisk(): void {
    try {
      this.db.close();
    } catch {
      // ignore if already closed
    }
    this.db = new Database(this.dbPath);
    this.applySsdPragmas();
    this.migrate();
  }

  public checkpoint(): void {
    this.db.pragma('wal_checkpoint(TRUNCATE)');
  }

  // ---- SETTINGS ----
  public getSettings(): AppSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
    const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      try {
        merged[row.key] = JSON.parse(row.value);
      } catch {
        // ignore malformed setting
      }
    }
    for (const k of ['updateFeedUrl', 'fallbackUpdateFeedUrl']) {
      if (typeof merged[k] === 'string' && String(merged[k]).toLowerCase().includes('zrcproxy.online')) {
        delete merged[k];
      }
    }
    return merged as unknown as AppSettings;
  }

  public updateSettings(partial: Partial<AppSettings>): AppSettings {
    const upsert = this.db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    const tx = this.db.transaction((entries: Array<[string, unknown]>) => {
      for (const [k, v] of entries) {
        if (v !== undefined) {
          upsert.run(k, JSON.stringify(v));
        }
      }
    });
    tx(Object.entries(partial));
    return this.getSettings();
  }

  // ---- PROXIES ----
  public listProxyRecords(): ProxyRecord[] {
    return this.db.prepare('SELECT * FROM proxies ORDER BY created_at DESC').all() as ProxyRecord[];
  }

  public getProxyRecord(id: string): ProxyRecord | null {
    const row = this.db.prepare('SELECT * FROM proxies WHERE id = ?').get(id) as ProxyRecord | undefined;
    return row ?? null;
  }

  public getProxyCredentials(id: string): {
    id: string;
    protocol: ProxyRecord['protocol'];
    host: string;
    port: number;
    username: string | null;
    password: string | null;
    countryCode: string | null;
    timezone: string | null;
    latitude: number | null;
    longitude: number | null;
  } | null {
    const row = this.getProxyRecord(id);
    if (!row) return null;
    return {
      id: row.id,
      protocol: row.protocol,
      host: row.host,
      port: row.port,
      username: row.username,
      password: decryptSecret(row.password_enc),
      countryCode: row.country_code,
      timezone: row.timezone,
      latitude: row.latitude,
      longitude: row.longitude,
    };
  }

  private toProxyView(row: ProxyRecord, assignments: Map<string, Array<{ id: string; name: string }>>): ProxyView {
    const assigned = assignments.get(row.id) ?? [];
    const hasPassword = Boolean(row.password_enc);
    return {
      id: row.id,
      name: row.name,
      protocol: row.protocol,
      host: row.host,
      port: row.port,
      username: row.username,
      hasPassword,
      maskedPassword: maskSecret(hasPassword),
      status: row.status,
      exitIp: row.exit_ip,
      country: row.country,
      countryCode: row.country_code,
      city: row.city,
      timezone: row.timezone,
      latitude: row.latitude,
      longitude: row.longitude,
      latencyMs: row.latency_ms,
      lastCheckedAt: row.last_checked_at,
      errorMessage: row.error_message,
      assignedProfileIds: assigned.map((a) => a.id),
      assignedProfileNames: assigned.map((a) => a.name),
      createdAt: row.created_at,
    };
  }

  private getProxyAssignmentsMap(): Map<string, Array<{ id: string; name: string }>> {
    const rows = this.db
      .prepare('SELECT id, name, proxy_id FROM profiles WHERE proxy_id IS NOT NULL ORDER BY created_at ASC')
      .all() as Array<{ id: string; name: string; proxy_id: string }>;
    const map = new Map<string, Array<{ id: string; name: string }>>();
    for (const r of rows) {
      const list = map.get(r.proxy_id) ?? [];
      list.push({ id: r.id, name: r.name });
      map.set(r.proxy_id, list);
    }
    return map;
  }

  public listProxies(): ProxyView[] {
    const records = this.listProxyRecords();
    const assignments = this.getProxyAssignmentsMap();
    return records.map((r) => this.toProxyView(r, assignments));
  }

  public getProxyView(id: string): ProxyView | null {
    const record = this.getProxyRecord(id);
    if (!record) return null;
    const assignments = this.getProxyAssignmentsMap();
    return this.toProxyView(record, assignments);
  }

  public getProxyCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM proxies').get() as { cnt: number };
    return row.cnt;
  }

  public createProxies(inputs: CreateProxyInput[]): ProxyView[] {
    if (inputs.length === 0) return [];
    const currentCount = this.getProxyCount();
    if (currentCount + inputs.length > MAX_PROXIES) {
      throw new Error(
        `Proxy limit reached (${currentCount}/${MAX_PROXIES}). Please delete unused proxies from Proxy Manager first.`
      );
    }
    const now = new Date().toISOString();
    const insert = this.db.prepare(`
      INSERT INTO proxies (id, name, protocol, host, port, username, password_enc, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'untested', ?)
    `);
    const ids: string[] = [];
    const tx = this.db.transaction((items: CreateProxyInput[]) => {
      for (const item of items) {
        const id = randomUUID();
        const enc = encryptSecret(item.password ?? null);
        insert.run(
          id,
          item.name ?? `${item.protocol.toUpperCase()} ${item.host}:${item.port}`,
          item.protocol,
          item.host,
          item.port,
          item.username ?? null,
          enc,
          now
        );
        ids.push(id);
      }
    });
    tx(inputs);
    const assignments = this.getProxyAssignmentsMap();
    return ids
      .map((id) => this.getProxyRecord(id))
      .filter((r): r is ProxyRecord => r !== null)
      .map((r) => this.toProxyView(r, assignments));
  }

  public updateProxy(input: UpdateProxyInput): ProxyView | null {
    const existing = this.getProxyRecord(input.id);
    if (!existing) return null;
    const nextPasswordEnc =
      input.password !== undefined ? encryptSecret(input.password) : existing.password_enc;
    this.db
      .prepare(`
        UPDATE proxies
        SET name = ?, protocol = ?, host = ?, port = ?, username = ?, password_enc = ?
        WHERE id = ?
      `)
      .run(
        input.name ?? existing.name,
        input.protocol ?? existing.protocol,
        input.host ?? existing.host,
        input.port ?? existing.port,
        input.username !== undefined ? input.username : existing.username,
        nextPasswordEnc,
        input.id
      );
    return this.getProxyView(input.id);
  }

  public saveProxyTestResult(res: ProxyTestResult): void {
    this.db
      .prepare(`
        UPDATE proxies
        SET protocol = COALESCE(?, protocol),
            status = ?, exit_ip = ?, country = ?, country_code = ?, city = ?,
            timezone = ?, latitude = ?, longitude = ?, latency_ms = ?,
            last_checked_at = ?, error_message = ?
        WHERE id = ?
      `)
      .run(
        res.detectedProtocol ?? null,
        res.status,
        res.exitIp,
        res.country,
        res.countryCode,
        res.city,
        res.timezone,
        res.latitude,
        res.longitude,
        res.latencyMs,
        new Date().toISOString(),
        res.errorMessage,
        res.proxyId
      );
  }

  public deleteProxies(ids: string[]): number {
    if (ids.length === 0) return 0;
    const del = this.db.prepare('DELETE FROM proxies WHERE id = ?');
    let count = 0;
    const tx = this.db.transaction((list: string[]) => {
      for (const id of list) {
        count += del.run(id).changes;
      }
    });
    tx(ids);
    return count;
  }

  // ---- PROFILES ----
  public listProfileRecords(): ProfileRecord[] {
    return this.db.prepare('SELECT * FROM profiles ORDER BY created_at DESC').all() as ProfileRecord[];
  }

  public getProfileRecord(id: string): ProfileRecord | null {
    const row = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as ProfileRecord | undefined;
    return row ?? null;
  }

  public getProfileExtensionIds(profileId: string): string[] {
    const rows = this.db
      .prepare('SELECT extension_id FROM profile_extensions WHERE profile_id = ?')
      .all(profileId) as Array<{ extension_id: string }>;
    return rows.map((r) => r.extension_id);
  }

  public getProfileCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM profiles').get() as { cnt: number };
    return row.cnt;
  }

  public createProfile(input: CreateProfileInput & { fingerprint: FingerprintConfig }): ProfileRecord {
    const currentCount = this.getProfileCount();
    if (currentCount >= MAX_PROFILES) {
      throw new Error(
        `Profile limit reached (${currentCount}/${MAX_PROFILES}). Please delete old profiles from Browser Profiles before creating new ones.`
      );
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    const settings = this.getSettings();

    const tx = this.db.transaction(() => {
      this.db
        .prepare(`
          INSERT INTO profiles (
            id, name, group_name, notes, proxy_id, startup_url, webrtc_mode,
            fingerprint_json, window_width, window_height, is_ephemeral, auto_clear_history, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          id,
          input.name,
          input.groupName ?? 'Default',
          input.notes ?? '',
          input.proxyId ?? null,
          input.startupUrl ?? settings.defaultStartupUrl,
          input.webrtcMode ?? 'proxy_only',
          JSON.stringify(input.fingerprint),
          input.windowWidth ?? settings.defaultWindowWidth,
          input.windowHeight ?? settings.defaultWindowHeight,
          input.isEphemeral ? 1 : 0,
          input.autoClearHistory ? 1 : 0,
          now
        );

      if (input.extensionIds && input.extensionIds.length > 0) {
        const link = this.db.prepare(
          'INSERT OR IGNORE INTO profile_extensions (profile_id, extension_id) VALUES (?, ?)'
        );
        for (const extId of input.extensionIds) {
          link.run(id, extId);
        }
      }
    });
    tx();
    return this.getProfileRecord(id)!;
  }

  public updateProfile(input: UpdateProfileInput): ProfileRecord | null {
    const existing = this.getProfileRecord(input.id);
    if (!existing) return null;
    const tx = this.db.transaction(() => {
      this.db
        .prepare(`
          UPDATE profiles
          SET name = ?, group_name = ?, notes = ?, proxy_id = ?, startup_url = ?,
              webrtc_mode = ?, fingerprint_json = ?, window_width = ?, window_height = ?,
              is_ephemeral = ?, auto_clear_history = ?
          WHERE id = ?
        `)
        .run(
          input.name ?? existing.name,
          input.groupName ?? existing.group_name,
          input.notes ?? existing.notes,
          input.proxyId !== undefined ? input.proxyId : existing.proxy_id,
          input.startupUrl ?? existing.startup_url,
          input.webrtcMode ?? existing.webrtc_mode,
          input.fingerprint ? JSON.stringify(input.fingerprint) : existing.fingerprint_json,
          input.windowWidth ?? existing.window_width,
          input.windowHeight ?? existing.window_height,
          input.isEphemeral !== undefined ? (input.isEphemeral ? 1 : 0) : existing.is_ephemeral,
          input.autoClearHistory !== undefined
            ? input.autoClearHistory
              ? 1
              : 0
            : existing.auto_clear_history ?? 0,
          input.id
        );

      if (input.extensionIds !== undefined) {
        this.db.prepare('DELETE FROM profile_extensions WHERE profile_id = ?').run(input.id);
        const link = this.db.prepare(
          'INSERT OR IGNORE INTO profile_extensions (profile_id, extension_id) VALUES (?, ?)'
        );
        for (const extId of input.extensionIds) {
          link.run(input.id, extId);
        }
      }
    });
    tx();
    return this.getProfileRecord(input.id);
  }

  public touchProfileLastUsed(id: string): void {
    this.db.prepare('UPDATE profiles SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), id);
  }

  public deleteProfiles(ids: string[]): number {
    if (ids.length === 0) return 0;
    const del = this.db.prepare('DELETE FROM profiles WHERE id = ?');
    let count = 0;
    const tx = this.db.transaction((list: string[]) => {
      for (const id of list) {
        count += del.run(id).changes;
      }
    });
    tx(ids);
    return count;
  }

  public assignProxyToProfile(profileId: string, proxyId: string | null): void {
    this.db.prepare('UPDATE profiles SET proxy_id = ? WHERE id = ?').run(proxyId, profileId);
  }

  public listEphemeralProfileIds(): string[] {
    const rows = this.db.prepare('SELECT id FROM profiles WHERE is_ephemeral = 1').all() as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  // ---- EXTENSIONS ----
  public listExtensions(): ExtensionView[] {
    const rows = this.db.prepare('SELECT * FROM extensions ORDER BY created_at DESC').all() as Array<{
      id: string;
      name: string;
      version: string;
      description: string;
      path: string;
      icon_data_url: string | null;
      enabled: number;
      created_at: string;
    }>;
    const links = this.db
      .prepare('SELECT profile_id, extension_id FROM profile_extensions')
      .all() as Array<{ profile_id: string; extension_id: string }>;
    const linkMap = new Map<string, string[]>();
    for (const l of links) {
      const list = linkMap.get(l.extension_id) ?? [];
      list.push(l.profile_id);
      linkMap.set(l.extension_id, list);
    }
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      version: r.version,
      description: r.description,
      path: r.path,
      iconDataUrl: r.icon_data_url,
      enabled: Boolean(r.enabled),
      assignedProfileIds: linkMap.get(r.id) ?? [],
      createdAt: r.created_at,
    }));
  }

  public upsertExtension(ext: {
    name: string;
    version: string;
    description: string;
    path: string;
    iconDataUrl: string | null;
  }): ExtensionView {
    const existing = this.db.prepare('SELECT id FROM extensions WHERE path = ?').get(ext.path) as
      | { id: string }
      | undefined;
    const id = existing?.id ?? randomUUID();
    const now = new Date().toISOString();
    if (existing) {
      this.db
        .prepare('UPDATE extensions SET name = ?, version = ?, description = ?, icon_data_url = ? WHERE id = ?')
        .run(ext.name, ext.version, ext.description, ext.iconDataUrl, id);
    } else {
      this.db
        .prepare(
          'INSERT INTO extensions (id, name, version, description, path, icon_data_url, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
        )
        .run(id, ext.name, ext.version, ext.description, ext.path, ext.iconDataUrl, now);
    }
    return this.listExtensions().find((e) => e.id === id)!;
  }

  public toggleExtension(id: string, enabled: boolean): void {
    this.db.prepare('UPDATE extensions SET enabled = ? WHERE id = ?').run(enabled ? 1 : 0, id);
  }

  public deleteExtension(id: string): void {
    this.db.prepare('DELETE FROM extensions WHERE id = ?').run(id);
  }

  public assignExtensionToProfiles(extensionId: string, profileIds: string[]): void {
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO profile_extensions (profile_id, extension_id) VALUES (?, ?)'
    );
    const tx = this.db.transaction((pids: string[]) => {
      for (const pid of pids) {
        stmt.run(pid, extensionId);
      }
    });
    tx(profileIds);
  }

  public getEnabledExtensionsForProfile(profileId: string): Array<{ id: string; path: string; name: string }> {
    return this.db
      .prepare(`
        SELECT e.id, e.path, e.name
        FROM extensions e
        INNER JOIN profile_extensions pe ON pe.extension_id = e.id
        WHERE pe.profile_id = ? AND e.enabled = 1
      `)
      .all(profileId) as Array<{ id: string; path: string; name: string }>;
  }
}
