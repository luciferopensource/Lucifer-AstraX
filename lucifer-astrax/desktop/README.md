# Lucifer AstraX Desktop (Windows)

Electron wrapper around the Lucifer AstraX TV frontend (`tv-base/` patched by
`scripts/build-tv-web.cjs` + `overlay/desktop-overlay.js`), with the AstraX
branding, premium logo, EPG Mini Guide & Reminders overlay, Phone Remote & Sync
LAN server and the Windows auto-updater.

## Features

- Built-in JioTv Plus, Airtel Digital and Zee Network StreamBox sources plus
  four Premium PlugX JIO playlist sources; editable direct M3U/M3U8/PHP/JSON
  playlist URLs in the multi-source manager and merged catalogue.
- Lucifer AstraX EPG Mini Guide & Reminders, player NOW/NEXT HUD, reminder
  popup + auto-switch, catch-up URLs/templates.
- Phone Remote & Sync LAN server (QR + 6-digit pairing, token auth, D-pad,
  StreamBox push, sync export/import).
- Appearance controls (fonts, Light/Dark, Liquid Glass) and in-app updater.

## Auto-update

Checks `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json`
on launch (at most every 12 h, `update-state.json` in app data) and via
**Settings -> Library -> Check for updates**. Shows the in-app Update / Later
popup, downloads `Lucifer-AstraX-Desktop-x64.exe` to temp, verifies SHA-256,
runs the NSIS installer silently and relaunches. Existing app data is migrated
from legacy user-data folders automatically.

Test overrides: `LUCIFER_UPDATE_URL=http://host/latest.json`,
`LUCIFER_UPDATE_CHECK_DELAY_MS=1500`.

## Build

```powershell
cd desktop
npm.cmd ci
npm.cmd run dist:win
# -> dist\Lucifer-AstraX-Desktop-x64.exe
```

`scripts/make-icon.cjs` refreshes `assets/icon.png` from the brand logo master
PNG; `node updates/branding/build-brand-assets.cjs` (from the repo root)
regenerates all platform icons, banners and overlay brand marks.

Shared publisher/test server lives in `updates/` (`publish-update.cjs`,
`serve-updates.cjs`); see `updates/README.md`.
