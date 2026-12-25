# Lucifer AstraX Desktop 2.1.13 — Automatic Windows Update Install (Test Mode)

Released: 2026-12-25
Versions: Windows desktop **2.1.13** · Android phone **2.1.12** · Android TV / LG webOS / Samsung Tizen **0.13.12** (unchanged)

## What changed

- Desktop updater now supports an unattended mode controlled by `update-state.json` → `"autoInstall": true` (or environment `LUCIFER_AUTO_INSTALL=1`).
- When auto-install is enabled:
  - The client checks on every launch (about 2.5 s after startup) and then polls the manifest every **2 minutes**, bypassing the normal 12-hour check throttle.
  - When a newer Windows version is found, it downloads the installer, verifies the declared size and SHA-256, launches the NSIS installer silently (`/S`), and the helper relaunches the app — no Later/Update prompt.
  - Download failure keeps the app running and retries on the next poll.
- Default user installs (without the flag) keep the existing 12-hour check and Update/Later popup; the feature is isolated to the test PC flag.
- All other 2.1.12 behavior remains unchanged: Guide-first Quick Guide navigation, playlist URL sources, PlugX defaults, cosmic logo, etc.

## Verification

- Windows NSIS build **BUILD SUCCESSFUL**; packaged version `2.1.13`.
- Auto-install path compiled and reviewed: `check()` detects newer version → `startDownload()` → SHA-256/size verification → `launchSilentInstaller()` → relaunch; polling uses the 2-minute interval when auto mode is enabled.
- TV/phone artifacts unchanged from 2.1.12 / 0.13.12; package IDs and signing keys unchanged.
- Real TV/phone hardware not part of this desktop-only patch.

## Release & artifacts

GitHub release: `updates-20261225-120405` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-120405
Manifests: `updates/latest.json` + `updates/beta.json` (5,971 chars); raw mirror and release manifest verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop | 2.1.13 | `Lucifer-AstraX-Desktop-x64.exe` | 122,559,234 | `f932c6a9eb8793aed8dea198c19a3c398c57426067516052f2c1cda37b0aa434` |
| Android phone | 2.1.12 (code 29) | `Lucifer-AstraX-Phone.apk` | 4,483,404 | `b680d507b81e27a9c071c17f1b763d6844bda29ecaf666ef7e7ca1583b4ba0f0` |
| Android TV | 0.13.12 (code 26) | `Lucifer-AstraX-AndroidTV.apk` | 7,080,725 | `bf048ac8bccbd6e1a52829102f4fb1ccc5e3e46683fa15cb8cd99659ea07f2ff` |
| LG webOS | 0.13.12 | `Lucifer-AstraX-webOS-0.13.12.ipk` | 673,518 | `d78ce62c875cfc0444bd4bbaa0c01a383610f4dacb24787ac8ff5f320af9477e` |
| Samsung Tizen (unsigned) | 0.13.12 | `Lucifer-AstraX-Tizen-0.13.12.wgt` | 832,203 | `2d93843c92ce2c4462ac9c36d7dad15fb387dbb853d4d9acb94ededb8c4c45eb` |

Commits: source `1dba721`, manifest mirror `023361d`. GitHub and GitLab `main` carry the source; local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## How to enable on the test PC

In `%APPDATA%\Vistaar Desktop\update-state.json` (or `%APPDATA%\LUCIFER OPEN SOURCE IPTV\update-state.json` where that folder is used):

```json
{
  "autoInstall": true,
  "channel": "stable"
}
```

Future desktop releases above the installed version are then installed silently and the app relaunches automatically.
