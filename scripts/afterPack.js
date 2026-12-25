const fs = require('node:fs');
const path = require('node:path');

function pruneDirectory(dirPath, keepExts = null, removeExts = ['.map', '.d.ts', '.md']) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      pruneDirectory(full, keepExts, removeExts);
    } else {
      const lower = entry.name.toLowerCase();
      if (removeExts.some((ext) => lower.endsWith(ext))) {
        try {
          fs.unlinkSync(full);
        } catch {
          // ignore
        }
      }
    }
  }
}

exports.default = async function afterPack(context) {
  const outDir = context.appOutDir;

  // 1. Keep only en-US.pak inside Chromium/Electron locales/ to cut ~25-35 MB uncompressed
  const localesDir = path.join(outDir, 'locales');
  if (fs.existsSync(localesDir)) {
    for (const file of fs.readdirSync(localesDir)) {
      if (file.toLowerCase() !== 'en-us.pak') {
        try {
          fs.unlinkSync(path.join(localesDir, file));
        } catch {
          // ignore
        }
      }
    }
  }

  // 2. Strip unused source maps, typings, and markdown docs from unpacked resources
  const unpackedDir = path.join(outDir, 'resources', 'app.asar.unpacked');
  pruneDirectory(unpackedDir);

  // 3. Remove unused LICENSE files in root appOutDir other than main LICENSE.electron.txt
  for (const name of ['LICENSES.chromium.html']) {
    const p = path.join(outDir, name);
    if (fs.existsSync(p)) {
      try {
        fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
  }
};
