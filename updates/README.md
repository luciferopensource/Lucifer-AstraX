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
- Tagline: **Your Channels. Your Universe.**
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

## Powerful Search + Filters, Favourites folders, custom groups, hide & reorder (1.3.0 / TV 0.11.0 / phone 1.10.0)

- **One search for everything:** a single query searches live channels,
  today's TV Guide programmes (EPG scan across all EPG-capable channels) and
  VOD / movie titles. Result tabs show All / Channels / TV Guide / VOD counts.
- **Filters:** Language, Category, HD/4K/SD quality, Source, Country and
  Favourites-only — combinable and resetable; filters apply to channels, VOD
  and guide results. M3U `tvg-country`, JSON `country` / `language` and VOD
  JSON arrays are parsed and cached; quality/language/country fallbacks are
  derived from channel names, URLs and brands.
- **Favourites folders:** create named folders on phone/TV/desktop, add
  favourites to folders, open a folder as its own channel grid/list and drag
  (phone) or use Up/Down (TV/desktop) to order channels inside it.
- **Custom groups:** named groups that can contain any channels (not only
  favourites), with a searchable multi-select channel picker on phone and a
  searchable add/remove modal on TV/desktop.
- **Hide channels:** hide from channel preview (phone) or Favourites/Reorder
  screen (TV/desktop); hidden channels disappear from Home rows, Browse,
  Search, Favourites, folders, groups and guide results and can be unhidden in
  Favourites & Collections / Hidden channels.
- **Reorder channels:** drag ≡ or ↑ ↓ buttons on phone, Up/Down + paginated
  list on TV/desktop; the order applies to Home rows, Browse, Search,
  Favourites, folders and groups. Reset restores alphabetical order.
- **TV/Desktop:** compiled `search` and `favs` screens are re-registered by
  `updates/search/overlay-search-section.js` — header Search and Favourites
  tabs open the new UI with a TV on-screen keyboard, filter chips and
  D-pad/pointer friendly dialogs. Hidden/order are also applied to compiled
  Home cards.

## Playback Polish (1.2.0 / TV 0.10.0 / phone 1.9.0)

- **Quality selector:** Auto / 1080p / 720p / 480p. HLS uses the adaptive
  levels, DASH uses Shaka variants (Auto re-enables ABR), and native Media3
  ExoPlayer pins the closest available height. Falls back to the nearest
  available resolution when the exact one is missing.
- **Audio track & language:** pick audio tracks by language/name; phone and
  Android TV remember the choice per channel. TV/desktop shows HLS and DASH
  audio tracks.
- **Subtitles:** Off / Auto / track list for HLS, DASH (Shaka text tracks) and
  native video. Subtitles render through the native video text tracks.
- **Aspect ratio modes:** Fit / Fill / Zoom / 16:9 / 4:3. 16:9 and 4:3 force a
  centred frame with that ratio; Fit/Fill/Zoom use contain/cover/zoom.
- **Auto-reconnect on network drop:** retries the same source up to 3 times
  (phone up to 5) on network errors and stalls, shows a reconnect banner, then
  falls through to Smart Source Failover. `navigator.onLine`/Android network
  callbacks resume immediately when connectivity returns.
- **Buffer size setting:** 15s (Data saver), 30s (Balanced), 45s (Smooth) or
  60s (Maximum) in Settings → **Playback & buffer** and the in-player Buffer
  button. Applies to HLS.js `maxBufferLength`, Shaka `bufferingGoal` and
  ExoPlayer `DefaultLoadControl`.
- **Phone gestures:** Picture-in-Picture button and automatic PiP when leaving
  the app (Android 8+), double-tap left/right to seek ±10s (centre =
  play/pause), vertical swipe on the left half adjusts brightness, right half
  adjusts player volume, with on-screen bubbles.
- **Sleep timer:** 15 / 30 / 45 / 60 / 90 minutes, countdown label (`Sleep 29m`)
  in the HUD; pauses playback when the timer ends.
- **VOD resume / Continue watching:** finite VOD streams (≥ 3 minutes) save
  progress every 5 seconds. A **Continue watching** row appears on Home with a
  progress bar; reopening a VOD shows a **Resume from mm:ss / Start over**
  prompt. Finished videos clear their resume point.
- **Android TV native player:** press **Menu** (TV remote or phone remote
  Menu) to open the Playback controls bar; Left/Right chooses Quality / Audio /
  Subtitles / Aspect / Buffer / Sleep / Reconnect, OK opens the picker. Prefs
  and resume points sync both ways with the WebView UI.

## Smart Source Failover, Source Health & Backup QR (1.1.0 / TV 0.9.0 / phone 1.8.0)

- **Channel mirror failover:** every merged channel keeps all StreamBox sources
  that carry it. Phones try active sources first, then remaining configured
  sources ordered by health; Android TV native ExoPlayer receives the full
  mirror list from the WebView bridge and automatically switches on playback
  errors; TV/desktop web player switches source views on error.
- **Source health dashboard:** Settings → **Source health** (phone) / Library →
  **Source health** (TV/desktop) shows per-source latency, channel count, last
  success, last failure/error and **EXPIRED ID** detection.
- **Replace StreamBox ID shortcut:** expired/offline source rows expose
  **Replace ID / Replace StreamBox ID**, editing only the link/token.
- **Backup file / QR:** phone JSON backup file export/import plus **Export
  backup QR / Import backup QR** (`ASTRAX-BACKUP1:` / `ASTRAX-BACKUP1Z:`
  compact deflate + URL-safe base64). TV/desktop Phone Remote & Sync adds a
  **Backup QR** toggle scannable by the phone.

## Features

- **Multi-source StreamBox** library: merged channel catalogues from multiple
  StreamBox feeds plus Free TV playlists, source manager, free TV playlist link,
  source health/counts, language and category filters, favourites, recents.
- **EPG Mini Guide & Reminders**: timeline grid with live Jio EPG schedule for
  StreamBox + Free channels with numeric Jio ids, programme details, full
  programme search, reminders, auto-switch toggle, show-start popup +
  notification, player NOW / NEXT strip.
- **Catch-up**: programme catch-up URLs and M3U `catchup` / `catchup-source` /
  `catchup-days` templates. Jio-only catch-up needs Jio sign-in and shows a note.
- **Playback:** native Media3 ExoPlayer on Android phone / Android TV with
  ClearKey DASH, HLS, `#EXTHTTP` cookies, resilient source selection; Windows
  and TV playback via the proven web player + localhost proxy.
- **Phone Remote & Sync**: LAN pairing QR + 6-digit code on Android TV, LG webOS
  and Windows; phone remote (D-pad, OK, Back/Home/Menu, volume, channel keys,
  search typing), StreamBox link/ID push, sources/favourites/appearance sync,
  JSON backup export/import, Backup QR. Tizen widgets cannot host the inbound LAN
  server (explained in-app).
- **Appearance**: Light/Dark, fonts/font size, Liquid Glass (glass, liquid,
  blur) on supported devices.
- **Auto-updates**: shared `latest.json`, native Android/Android TV/SHA-256
  installers, Windows NSIS updater and TV updater popup.

## Versions in this release

| Platform | Version | Artifact |
|---|---|---|
| Android phone | 1.10.0 (code 15) | `Lucifer-AstraX-Phone.apk` |
| Windows desktop | 1.3.0 | `Lucifer-AstraX-Desktop-x64.exe` |
| Android TV | 0.11.0 (code 12) | `Lucifer-AstraX-AndroidTV.apk` |
| LG webOS | 0.11.0 | `Lucifer-AstraX-webOS-0.11.0.ipk` |
| Samsung Tizen (unsigned) | 0.11.0 | `Lucifer-AstraX-Tizen-0.11.0.wgt` |

## Source layout

- `LUCIFER-OPEN-SOURCE-IPTV/android/` — Android phone app (Java, Media3,
  catalog, EPG, reminders, phone remote, updater).
- `vistaar-desktop/app/` — Android TV native app (Kotlin, WebView UI, Media3
  native player, EPG pill + reminder bridge, native LAN remote server, updater).
- `vistaar-desktop/desktop/` — Windows Electron wrapper + shared TV frontend
  staging (`scripts/build-tv-web.cjs`, `overlay/desktop-overlay.js`, `tv-base/`),
  desktop updater and remote server.
- `updates/` — build/publish scripts, TV helper service, Android TV hook and
  bridge, phone remote/EPG overlays, updater overlay, manifests and reports.
  - `updates/search/overlay-search-section.js` — Powerful Search, filters, folders, groups, hide & reorder overlay.
  - `updates/playback/overlay-playback-section.js` — Playback Polish overlay.
  - `updates/failover/overlay-failover-section.js` — Smart Source Failover.
  - `updates/epg/overlay-epg-section.js` — EPG Mini Guide & Reminders.
  - `updates/remote/overlay-remote-section.js` — Phone Remote & Sync + Backup QR.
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
node updates\build-androidtv.cjs 0.11.0 --build
# -> updates\build\Lucifer-AstraX-AndroidTV-0.11.0.apk

# LG webOS IPK
node updates\build-tv-ipk.cjs 0.11.0
# -> updates\build\Lucifer-AstraX-webOS-0.11.0.ipk

# Samsung Tizen WGT (unsigned)
node updates\build-tv-wgt.cjs 0.11.0
# -> updates\build\Lucifer-AstraX-Tizen-0.11.0.wgt

# Publish release manifest + artifacts to GitHub
node updates\publish-update.cjs --github
```

The publish step builds `updates/dist/latest.json`, uploads assets to a new
GitHub release, prunes old generated releases and mirrors `updates/latest.json`
to the repository.
