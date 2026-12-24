# Lucifer AstraX — Open Source IPTV

Premium open-source IPTV for **Windows desktop**, **Android phones**, **Android TV**,
**LG webOS** and **Samsung Tizen TV**.

> **Your Channels. Your Universe.**

Repository: https://github.com/luciferopensource/Lucifer-AstraX  
GitLab mirror: https://gitlab.com/luciferopensource/Lucifer-AstraX

## Update manifest

All apps check one release manifest:

```
https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json
```

TV web apps fetch the CORS-friendly raw mirror:

```
https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json
```

TV apps cannot fetch release assets directly (no CORS header); `publish-update.cjs`
mirrors the manifest to the repository `main` branch on every publish.

## Brand

- Name: **Lucifer AstraX**
- Logo: gold astral **A** monogram with an X-shaped starlight core, orbital rings,
  four-point star and obsidian-indigo nebula background
  (`updates/branding/astraX-icon.svg`, generated PNG variants in
  `updates/branding/`).
- Build: `node updates/branding/build-brand-assets.cjs` regenerates all icons
  (Windows/TV source icon, Android phone mipmaps, adaptive foreground, splash).
- Package IDs and signing keys are intentionally unchanged
  (`com.luciferopensource.iptv`, `com.vistaar.tv`,
  `com.luciferopensource.iptv.webos`, `LuciferOpenSrc.LuciferTV`,
  `com.vistaar.desktop`) so new builds update over the previous app and keep
  user data (existing desktop user-data folder is also migrated/kept).

## Smart Source Failover, Source Health & Backup QR (1.1.0 / TV 0.9.0 / phone 1.8.0)

- **Channel mirror failover:** every merged channel keeps all StreamBox sources
  that carry it. Phones try active sources first, then remaining configured
  sources ordered by health; Android TV native ExoPlayer receives the full
  mirror list from the WebView bridge and automatically switches on playback
  errors; TV/desktop web player switches source views on error
  (`__luciferFailoverTake`/`FailoverOk`, patched into `tv-base` player).
- **Source health dashboard:** Settings → **Source health** (phone) / Library →
  **Source health** (TV/desktop) shows per-source latency, channel count, last
  success, last failure/error and **EXPIRED ID** detection. TV/desktop overlay
  observes the app's own resolver/feed `fetch` calls, and native Android TV
  player reports mirror results back via `__luciferSourceHealthReport`.
- **Replace StreamBox ID shortcut:** expired/offline source rows in the
  dashboard and source manager expose **Replace ID / Replace StreamBox ID**
  which edits only the link/token, keeping name and position, then reloads.
- **Backup file / QR:** phone keeps JSON file export/import and adds **Export
  backup QR / Import backup QR** (`BackupQr` compact deflate + URL-safe base64,
  ZXing generator/scanner). TV/desktop Phone Remote & Sync dialog adds a
  **Backup QR** toggle (pairing QR ↔ backup QR) scannable by the phone's Import
  backup QR (`ASTRAX-BACKUP1:` / `ASTRAX-BACKUP1Z:`).

## Features

- **Multi-source StreamBox** library: merged channel catalogues from multiple
  StreamBox feeds plus Free TV playlists, source manager, free TV playlist link,
  source health/counts, language and category filters, favourites, recents.
- **EPG Mini Guide & Reminders**: full timeline grid with live Jio EPG schedule
  for StreamBox + Free channels with numeric Jio ids, programme details,
  full-channel programme search, Remind me / Remove reminder, reminders list,
  auto-switch toggle, show-start popup + notification, player NOW / NEXT strip.
- **Catch-up**: programme catch-up URLs and M3U `catchup` / `catchup-source` /
  `catchup-days` templates. Jio-only catch-up needs Jio sign-in and shows a note.
- **Playback**: native Media3 ExoPlayer on Android phone / Android TV with
  ClearKey DASH, HLS, `#EXTHTTP` cookies, resilient source selection; Windows
  and TV playback via the proven web player + localhost proxy.
- **Phone Remote & Sync**: LAN pairing QR + 6-digit code on Android TV, LG webOS
  and Windows; phone remote (D-pad, OK, Back/Home/Menu, volume, channel keys,
  search typing), StreamBox link/ID push, sources/favourites/appearance sync,
  JSON backup export/import. Tizen widgets cannot host the inbound LAN server
  (explained in-app).
- **Appearance**: Light/Dark, fonts/font size, Liquid Glass (glass, liquid,
  blur) on supported devices.
- **Auto-updates**: shared `latest.json`, native Android/Android TV/SHA-256
  installers, Windows NSIS updater and TV updater popup.

## Versions in this release

| Platform | Version | Artifact |
|---|---|---|
| Android phone | 1.8.0 (code 13) | `Lucifer-AstraX-Phone.apk` |
| Windows desktop | 1.1.0 | `Lucifer-AstraX-Desktop-x64.exe` |
| Android TV | 0.9.0 (code 10) | `Lucifer-AstraX-AndroidTV.apk` |
| LG webOS | 0.9.0 | `Lucifer-AstraX-webOS-0.9.0.ipk` |
| Samsung Tizen (unsigned) | 0.9.0 | `Lucifer-AstraX-Tizen-0.9.0.wgt` |

## Source layout

- `LUCIFER-OPEN-SOURCE-IPTV/android/` — Android phone app (Java, Media3,
  catalog, EPG, reminders, phone remote, updater).
- `vistaar-desktop/app/` — Android TV native app (Kotlin, WebView UI,
  Media3 native player, EPG pill + reminder bridge, native LAN remote server,
  updater).
- `vistaar-desktop/desktop/` — Windows Electron wrapper + shared TV frontend
  staging (`scripts/build-tv-web.cjs`, `overlay/desktop-overlay.js`,
  `tv-base/`), desktop updater and remote server.
- `updates/` — build/publish scripts, TV helper service, Android TV hook and
  bridge, phone remote/EPG overlays, updater overlay, manifests and reports.
- `updates/branding/` — AstraX logo SVG/PNG sources and generator.

## Build commands

```powershell
# Windows installer (stages TV frontend, builds NSIS x64)
cd vistaar-desktop\desktop
npm run dist:win
# -> dist\Lucifer-AstraX-Desktop-x64.exe

# Android phone release APK (needs JDK 17 + Android SDK + keystore props)
cd LUCIFER-OPEN-SOURCE-IPTV\android
gradle :app:assembleRelease
# -> app\build\outputs\apk\release\app-release.apk

# Android TV debug APK (same debug key as old VISTAAR)
node updates\build-androidtv.cjs 0.9.0 --build
# -> updates\build\Lucifer-AstraX-AndroidTV-0.9.0.apk

# LG webOS IPK
node updates\build-tv-ipk.cjs 0.9.0
# -> updates\build\Lucifer-AstraX-webOS-0.9.0.ipk

# Samsung Tizen WGT (unsigned)
node updates\build-tv-wgt.cjs 0.9.0
# -> updates\build\Lucifer-AstraX-Tizen-0.9.0.wgt

# Publish release manifest + artifacts to GitHub
node updates\publish-update.cjs --github
```

The publish step builds `updates/dist/latest.json`, uploads assets to a new
GitHub release, prunes old generated releases and mirrors `updates/latest.json`
to the repository.
