import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const PRIMARY_DOMAIN = process.env.ZRC_PRIMARY_DOMAIN?.trim() || 'coremail.shop';
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version;
const releaseDir = path.join(rootDir, 'release');
const bundleDir = path.join(releaseDir, 'deploy-bundle');

fs.rmSync(bundleDir, { recursive: true, force: true });
fs.mkdirSync(bundleDir, { recursive: true });

const exeName = `ZRC Browser Setup ${version}.exe`;
const blockmapName = `${exeName}.blockmap`;

const requiredArtifacts = [
  { src: path.join(releaseDir, exeName), name: exeName },
  { src: path.join(releaseDir, blockmapName), name: blockmapName },
  { src: path.join(releaseDir, 'latest.yml'), name: 'latest.yml' },
  { src: path.join(rootDir, 'automation', 'daily-intel', 'daily-intel.json'), name: 'daily-intel.json' },
];

for (const item of requiredArtifacts) {
  if (!fs.existsSync(item.src)) {
    throw new Error(`Missing release artifact required for deploy bundle: ${item.src}`);
  }
  const dest = path.join(bundleDir, item.name);
  fs.copyFileSync(item.src, dest);
  const sizeMb = (fs.statSync(dest).size / (1024 * 1024)).toFixed(2);
  console.log(`[deploy-bundle] Copied ${item.name} (${sizeMb} MB)`);
}

const deploySh = `#!/usr/bin/env bash
set -euo pipefail

# Override with: DEPLOY_TARGET=user@host:/var/www/${PRIMARY_DOMAIN}/releases ./deploy-to-vps.sh
DEPLOY_TARGET="\${DEPLOY_TARGET:-root@${PRIMARY_DOMAIN}:/var/www/${PRIMARY_DOMAIN}/releases}"
SCRIPT_DIR="\$(cd "\$(dirname "\${BASH_SOURCE[0]}")" && pwd)"

echo "Uploading ZRC Browser v${version} deploy bundle to \${DEPLOY_TARGET}..."
HOST_PART="\${DEPLOY_TARGET%%:*}"
PATH_PART="\${DEPLOY_TARGET#*:}"

ssh "\${HOST_PART}" "mkdir -p '\${PATH_PART}'"
scp "\${SCRIPT_DIR}/${exeName}" "\${SCRIPT_DIR}/${blockmapName}" "\${SCRIPT_DIR}/latest.yml" "\${SCRIPT_DIR}/daily-intel.json" "\${DEPLOY_TARGET}/"
ssh "\${HOST_PART}" "chmod 644 '\${PATH_PART}/${exeName}' '\${PATH_PART}/${blockmapName}' '\${PATH_PART}/latest.yml' '\${PATH_PART}/daily-intel.json'"

echo "Done! Live endpoints:"
echo "  https://${PRIMARY_DOMAIN}/api/status"
echo "  https://${PRIMARY_DOMAIN}/api/daily-intel"
echo "  https://${PRIMARY_DOMAIN}/api/releases/latest.yml"
`;

fs.writeFileSync(path.join(bundleDir, 'deploy-to-vps.sh'), deploySh, { encoding: 'utf8', mode: 0o755 });
console.log(`[deploy-bundle] Wrote ${path.join(bundleDir, 'deploy-to-vps.sh')}`);
