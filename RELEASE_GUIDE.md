# ZRC Browser — Customer Release & In-Place Upgrade Guide

ZRC Browser ships with **delta auto-updating** (`electron-updater` + `.blockmap`), **autonomous daily fingerprint intelligence** (`daily-intel.json`), **remote kill-switch/status control**, and a locked NSIS upgrade configuration (`guid: e4b9d1c2-8a7f-4e3b-9c2d-5f6a7b8c9d0e`, `deleteAppDataOnUninstall: false`) so customers upgrade seamlessly **in-place** from previous ZRC Login / ZRC Browser versions without losing a single profile, proxy, or saved login session.

## Config-Driven Update & Control Endpoints
Configured in `electron/updateConfig.ts` via `PRIMARY_DOMAIN = "coremail.shop"`:
- App status & kill-switch: `https://coremail.shop/api/status`
- Daily fingerprint intelligence: `https://coremail.shop/api/daily-intel`
- Auto-updater feed: `https://coremail.shop/api/releases/`

---

## Autonomous Daily Intelligence Automation
- **GitHub Actions:** [.github/workflows/daily-intel.yml](.github/workflows/daily-intel.yml) runs automatically every day at `00:00 UTC` (06:00 AM BD).
- **Cross-Platform Builds:** [.github/workflows/release-builds.yml](.github/workflows/release-builds.yml) builds Windows `.exe` (`x64`) and macOS `.dmg` (`universal`) on tag push `v*`.

---

## Release Build Workflow
Run in `d:\zrcweb`:
```bash
node automation/daily-intel/generate-daily-intel.mjs
npm run dist:release
```
Outputs inside `d:\zrcweb\release\deploy-bundle\`:
1. `ZRC Browser Setup 1.7.0.exe`
2. `ZRC Browser Setup 1.7.0.exe.blockmap`
3. `latest.yml`
4. `daily-intel.json`
5. `deploy-to-vps.sh`

## Non-Destructive Data Migration
On first launch of **ZRC Browser**, legacy `%APPDATA%\ZRC Login` (`zrclogin.sqlite`, `profiles/`, `intel/`, `backups/`) and `%LOCALAPPDATA%\ZRC Login\browser-core` are automatically migrated to `ZRC Browser` without data loss or redundant Browser Core downloads.
