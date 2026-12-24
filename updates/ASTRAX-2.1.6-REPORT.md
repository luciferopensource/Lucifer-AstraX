# Lucifer AstraX 2.1.6 — Changeable Download Folder, Home Freeze & Loading Fixes

Released: 2026-12-24
Versions: phone **2.1.6 (code 23)** · Windows **2.1.6** · Android TV / LG webOS / Samsung Tizen **0.13.6 (code 20)** · webOS helper service **0.13.6**

## What's changed

### Changeable download folder (Windows desktop)
- **TV & Desktop Controls → Download folder** shows the current save path and opens the native Windows folder picker (`dialog.showOpenDialog`, `vistaar:download-dir-choose`).
- Downloads and **Open downloads folder** immediately use the selected folder; the choice is persisted in `desktop-settings.json` in the app's user-data directory and survives restarts.
- A **Reset download folder** row appears when a custom folder is active and restores the default `Downloads\Lucifer AstraX` folder.
- New IPC endpoints in `main.cjs`/`preload.cjs`: `getDownloadFolder`, `chooseDownloadFolder`, `resetDownloadFolder`. `downloadDirectory()` now resolves the configured folder for download jobs and folder opening.

### Home freeze fix
- **Focus-root bug:** when Home rebuilt the Continue watching row after closing a player, `pbEnsureHomeResumeRow` called `sourceApi.scope(sec)`, narrowing the compiled app's focus root to the cloned resume row. Keyboard navigation then stayed inside Continue watching and pointer hover/focus stopped working elsewhere until further notice.
- **Source API typo:** `slApplyDomHiddenOrder` referenced `window.__luciferSourceApi` instead of `window.__vistaarSourceApi`, so its periodic `scope(document)` reset never ran. Fixed in `updates/search/overlay-search-section.js` and rebuilt into the overlay.
- Both the resume row rebuild and hidden-order apply now reset `scope(document)`, keeping the whole Home screen navigable after closing a channel even when the Recent channels bar is closed.

### Home channels not showing at launch
- `Bt.load` previously waited for **all** feed requests (base Free TV + every StreamBox source resolver request) before publishing anything; a slow/hanging resolver left Home on “Loading your channels…” with no timeout.
- Patched in `lucifer-astrax/desktop/scripts/build-tv-web.cjs`:
  - the base Free TV feed publishes **immediately** when available, so channels appear without waiting for StreamBox sources;
  - each feed request is bounded by a **12-second timeout** instead of hanging indefinitely; old cached feed text is still used as a fallback by `TF`.
- `build-tv-web.cjs` continues to generate the desktop and shared TV frontend, so the same fix applies to Android TV, LG webOS and Samsung Tizen web bundles.

### Desktop console-pipe stability (included)
- `main.cjs` guards `process.stdout`/`process.stderr` and console methods so a closed terminal/launcher pipe no longer raises the main-process `Uncaught Exception: Error: EPIPE: broken pipe, write` dialog when `[sources]` or remote logs are written.

### Included from 2.1.5 / earlier
- Seekable/uploaded StreamBox videos show the player **Download** button (Windows + Android phone) and downloads detect HLS from `Content-Type` or `#EXTM3U` even without a `.m3u8` extension.
- 2.1.4 professional logo refresh + viewport/white-strip fix, 2.1.3 theme fixes, 2.1.2 automatic live TV guide and 2.1.1/audit fixes.
- Limits unchanged: DRM/ClearKey, license-protected, DASH and encrypted HLS are blocked; TV apps do not store downloads; package IDs and signing keys are unchanged.

## Verification

### Home freeze (Electron + CDP, user-profile copy)
- Before the fix: with the Recent channels bar closed, playing a channel, returning Home, focusing a Continue watching card and pressing Down left focus stuck on the same resume card; Up cleared focus and mouse hover did not refocus cards.
- After the fix: after closing the player, focus moved from Continue watching down into the Entertainment row and across cards using arrow keys; hovering cards moved focus correctly. No JS exceptions were logged.

### Home launch loading (fresh profile, Electron + CDP)
- Fresh profile after onboarding: **91 cards / 825 base Free TV channels visible in 1,049 ms** while StreamBox sources were still loading (`loading=true`, `box=false`).
- Within a few seconds StreamBox sources finished: **2,130 channels** (base 825 + JioTv Plus/Zee sources) and `loading=false`.
- Source fetch timeout is 12 s; base feed is no longer blocked behind source resolver latency.

### Download folder (Electron + CDP, preset custom setting)
- `getDownloadFolder()` returned the persisted custom folder and `custom=true`.
- Controls screen displayed the full path in the Download folder row, value `Custom`, and a `Reset download folder` row.
- A test download saved as `Custom_Folder_Test_20261224170542.mp4` inside the custom directory.
- Clicking Reset via IPC/UI returned `Downloads\Lucifer AstraX` (`custom=false`); the default download then saved inside `Downloads\Lucifer AstraX`.
- The native folder-picker dialog handler is wired through `vistaar:download-dir-choose`; automated CDP tests covered persisted custom path, reset and actual save locations rather than clicking the OS dialog.

### EPIPE guard
- Electron dev app launched with both stdout and stderr pipes destroyed still loaded `getSources(true)` (JioTv Plus 1253 / Zee 52 channels), answered IPC `version()` and showed no EPIPE dialog.

### Builds / metadata
- **Windows:** `npm run dist:win` → NSIS x64 installer 2.1.6, **122,103,646 bytes**.
- **Android phone:** `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL** (16m); `aapt` `versionCode='23'`, `versionName='2.1.6'`, label Lucifer AstraX; `apksigner` signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (same release key); APK **4,453,644 bytes**.
- **Android TV:** `build-androidtv.cjs 0.13.6 --build` — **BUILD SUCCESSFUL** (2m 9s); `aapt` `com.vistaar.tv`, `versionCode='20'`, `versionName='0.13.6'`; signer digest `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`; APK **7,103,396 bytes**; staged assets contain the new non-blocking load and overlay scope fixes.
- **LG webOS:** `ares-package` **Success**; `Lucifer-AstraX-webOS-0.13.6.ipk` **638,362 bytes**, package `com.luciferopensource.iptv.webos`, helper service 0.13.6.
- **Samsung Tizen:** `Lucifer-AstraX-Tizen-0.13.6.wgt` **775,312 bytes**, unsigned, package `LuciferOpenSrc.LuciferTV`.
- Phone UI was not emulator-tested this cycle; real LG/Samsung TV, physical phone and Android TV hardware verification is not available in this environment.

## Release & artifacts

GitHub release: `updates-20261224-175720` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-175720
Manifests: `updates/latest.json` + `updates/beta.json` (7,293 chars); raw and release manifest URLs verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.6 (code 23) | `Lucifer-AstraX-Phone.apk` | 4,453,644 | `594ed09b17f3620480d533da118689943935015a382a699f9c00712c237fb15e` |
| Windows desktop | 2.1.6 | `Lucifer-AstraX-Desktop-x64.exe` | 122,103,646 | `784bdd83ba8ddb32d8db5b247e8c4317239703cd62a0a1991853dcb93daf89d6` |
| Android TV | 0.13.6 (code 20) | `Lucifer-AstraX-AndroidTV.apk` | 7,103,396 | `37630a94faccc290b2d31510f56cace50c6127c8aad130e757ddaad48d5e9439` |
| LG webOS | 0.13.6 | `Lucifer-AstraX-webOS-0.13.6.ipk` | 638,362 | `36a63be2993d2a85560c8c183bdb11193802d4cdc83e18e1cf867fa974aaea6c` |
| Samsung Tizen (unsigned) | 0.13.6 | `Lucifer-AstraX-Tizen-0.13.6.wgt` | 775,312 | `3400d5055e6aeb7eea9fedc1fc59f4994636d3a0ec4533aee8907a8f6a0dbae2` |

Commits: source + download folder + Home/loading fixes + version bumps `a7d2963`, manifest mirror `203029e`. Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- Windows download-folder selection applies to VOD downloads; phone downloads stay in Settings → Recordings & Downloads (app storage) and TV apps do not store downloads.
- Package IDs and signing keys are unchanged (in-place update, data kept); Tizen WGT remains unsigned and requires a Samsung/Tizen certificate profile. Old release `updates-20261224-131253` was pruned by the publish script.
