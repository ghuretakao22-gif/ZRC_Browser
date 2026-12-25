import fs from 'node:fs';
import path from 'node:path';

export interface ParsedExtensionManifest {
  name: string;
  version: string;
  description: string;
  path: string;
  iconDataUrl: string | null;
}

function resolveLocalizedName(folderPath: string, rawName: string): string {
  const match = rawName.match(/^__MSG_([A-Za-z0-9_@]+)__$/);
  if (!match) return rawName;
  const key = match[1];
  const localesDir = path.join(folderPath, '_locales');
  for (const locale of ['en', 'en_US', 'en_GB']) {
    const msgFile = path.join(localesDir, locale, 'messages.json');
    if (fs.existsSync(msgFile)) {
      try {
        const msgs = JSON.parse(fs.readFileSync(msgFile, 'utf8')) as Record<string, { message?: string }>;
        if (msgs[key]?.message) return msgs[key].message!;
      } catch {
        // ignore
      }
    }
  }
  return rawName;
}

export function validateUnpackedExtension(folderPath: string): ParsedExtensionManifest {
  const normalized = path.resolve(folderPath);
  if (!fs.existsSync(normalized) || !fs.statSync(normalized).isDirectory()) {
    throw new Error(`Extension folder does not exist: ${normalized}`);
  }
  const manifestPath = path.join(normalized, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Selected folder does not contain a manifest.json file');
  }

  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
  } catch {
    throw new Error('manifest.json is corrupted or contains invalid JSON');
  }

  if (typeof manifest.name !== 'string' || typeof manifest.version !== 'string') {
    throw new Error('manifest.json is missing required "name" or "version" fields');
  }

  let iconDataUrl: string | null = null;
  const icons = manifest.icons as Record<string, string> | undefined;
  if (icons && typeof icons === 'object') {
    const preferredKey = ['128', '64', '48', '32', '16'].find((k) => Boolean(icons[k]));
    const iconRel = preferredKey ? icons[preferredKey] : Object.values(icons)[0];
    if (iconRel) {
      const iconAbs = path.join(normalized, iconRel);
      if (fs.existsSync(iconAbs)) {
        try {
          const ext = path.extname(iconAbs).toLowerCase();
          const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
          const b64 = fs.readFileSync(iconAbs).toString('base64');
          iconDataUrl = `data:${mime};base64,${b64}`;
        } catch {
          // ignore icon read errors
        }
      }
    }
  }

  const name = resolveLocalizedName(normalized, manifest.name);
  const rawDesc = typeof manifest.description === 'string' ? manifest.description : '';
  const description = rawDesc ? resolveLocalizedName(normalized, rawDesc) : '';

  return {
    name,
    version: manifest.version,
    description,
    path: normalized,
    iconDataUrl,
  };
}
