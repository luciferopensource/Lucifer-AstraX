# Lucifer AstraX 2.1.4 — Professional Logo Refresh & Viewport Background Fix

Released: 2026-12-24
Versions: phone **2.1.4 (code 21)** · Windows **2.1.4** · Android TV / LG webOS / Samsung Tizen **0.13.4 (code 18)** · webOS helper service **0.13.4**

## What's changed

### Professional logo refresh (all platforms)
- Replaced the busy ringed/star emblem with a cleaner, modern **gold A monogram + astral star inside an obsidian rounded plate**.
- Updated assets:
  - `updates/branding/astraX-icon.svg`, `astraX-icon-1024.png`, `astraX-icon-rounded-1024.png`, `astraX-mark.svg`, `astraX-mark-1024.png`, `astraX-mark-320.png`, `astraX-splash-512.png`, `astraX-adaptive-foreground-432.png`.
  - Shared UI overlay mark (`ASTRAX_MARK_DATA` in `desktop-overlay.js`; new 320px mark base64 is ~27 KB, down from ~73 KB).
  - Windows desktop installer/runtime icon (`lucifer-astrax/desktop/assets/icon.png`, `icon-astraX.svg`).
  - Android phone launcher icons (`mipmap-mdpi`…`xxxhdpi` adaptive/round), splash mark and adaptive foreground.
  - Android TV launcher mipmaps and `drawable-xhdpi/tv_banner.png` (regenerated with new icon by `updates/build-androidtv.cjs`).
  - LG webOS IPK and Samsung Tizen WGT icons (generated from the new desktop icon).
- `updates/branding/build-brand-assets.cjs` now also keeps the overlay `ASTRAX_MARK_DATA` in sync automatically.

### Viewport background / white strip fix
- `desktop-overlay.js` now defines `syncViewportBackground()` which:
  - injects `html,body{background:var(--vs-viewport-bg,var(--bg))!important}`;
  - sets `--vs-viewport-bg` to `#000000` while the player screen is active, otherwise to the active screen's computed background colour (matching the theme);
  - runs from `fit()`, `applyAppearance()` (theme change) and every 700 ms.
- Result: the letterbox margins around the fixed 1920×1080 canvas match the active screen — black beside/under the video player in Light theme, theme background on Home/Browse/settings/custom screens — removing the white strip on the right side.

### Includes previous updates
- 2.1.3 theme-aware Favourites & Collections, Playback Diagnostics, TV & Desktop Controls, Profiles/Language and Search screens with readable Light/Dark text, badges and logs.
- 2.1.2 automatic live TV guide (current programme titles under Home channel cards and Browse rows; guide/player NOW/NEXT for Free TV and StreamBox/JioTV channels; daily GitHub Actions EPG refresh).
- 2.1.1 recents bar/Back/See all focus fixes, complete Lucifer AstraX branding and audit security/reliability fixes.

## Verification

### Windows desktop (Electron dev build + CDP port 9233, Light theme)
- Home: `theme=light`, `--vs-viewport-bg=rgb(242, 244, 248)`, body background `rgb(242, 244, 248)`; brand image is the new 320px mark (base64 length 27,458).
- Player: `--vs-viewport-bg=#000000`, body background `rgb(0, 0, 0)`; screenshot confirmed the right-side area is black (no white bar) and the new logo is displayed in the Home header.
- Visual screenshots reviewed: `%TEMP%\opencode\home-newlogo-light.png`, `%TEMP%\opencode\player-newlogo-light.png`.
- New icon/mark previews reviewed (`astraX-icon-rounded-1024.png`, `astraX-mark-320.png`): clean gold A + astral star on dark rounded plate.
- `npm run dist:win` produced NSIS x64 installer 2.1.4 (122,101,711 bytes).

### Android phone
- `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL** (1m 2s after retrying a transient R8 file lock).
- `aapt dump badging`: `com.luciferopensource.iptv`, `versionCode='21'`, `versionName='2.1.4'`.
- `apksigner verify --print-certs`: signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (release key preserved).
- APK size reduced to 4,453,364 bytes with the new icon assets.

### Android TV
- `node updates\build-androidtv.cjs 0.13.4 --build` — **BUILD SUCCESSFUL** (16s); new launcher icons and TV banner staged into the app.
- `aapt dump badging`: `com.vistaar.tv`, `versionCode='18'`, `versionName='0.13.4'`; `apksigner` signer digest `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1` (same debug key).
- Staged `app.js` / `desktop-overlay.js` verified to include the free EPG engine, theme-aware CSS and updated overlay brand mark.

### LG webOS / Samsung Tizen
- `node updates\build-tv-ipk.cjs 0.13.4` → `Lucifer-AstraX-webOS-0.13.4.ipk` (637,602 bytes), `ares-package` **Success**, package `com.luciferopensource.iptv.webos`.
- `node updates\build-tv-wgt.cjs 0.13.4` → `Lucifer-AstraX-Tizen-0.13.4.wgt` (774,358 bytes, unsigned), package `LuciferOpenSrc.LuciferTV`.
- Real LG TV / Samsung TV hardware verification is not available in this environment.

## Release & artifacts

GitHub release: `updates-20261224-122244` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-122244
Manifests: `updates/latest.json` + `updates/beta.json` (6,543 chars); raw and release manifest URLs verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---|---|
| Android phone | 2.1.4 (code 21) | `Lucifer-AstraX-Phone.apk` | 4,453,364 | `7a495acad0dd460495c70bf5c6e892e94128614d29a03761e309b9724fb69817` |
| Windows desktop | 2.1.4 | `Lucifer-AstraX-Desktop-x64.exe` | 122,101,711 | `4704d97fb2da9d9042f98040da8040050726aa5c999be8400ef8fc0e71cb9aa4` |
| Android TV | 0.13.4 (code 18) | `Lucifer-AstraX-AndroidTV.apk` | 7,102,447 | `03703139cf37f170be6f47fb6631a6e90fc6f25cecc77974a05b464e2a2ffdca` |
| LG webOS | 0.13.4 | `Lucifer-AstraX-webOS-0.13.4.ipk` | 637,602 | `1c0fb5664ff1bce76467e0fa292a3a14b08ea7a209b491840449852ec0401bde` |
| Samsung Tizen (unsigned) | 0.13.4 | `Lucifer-AstraX-Tizen-0.13.4.wgt` | 774,358 | `b73fdefd53d6c07ac5091dc044dc7490bce206fc86b4345ea81112361d83821d` |

Commits: source + logo + viewport `7191064`, manifest mirror `9610e4f`. Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- Real LG/Samsung TV, physical phone and Android 8+ TV hardware verification is not available in this environment; desktop UI was verified with Electron + CDP and Android builds with Gradle/aapt/apksigner.
- Phone native screens already follow the app palette; the shared overlay logo/theme/viewport changes apply to Windows, Android TV, LG webOS and Samsung Tizen, while the new launcher/splash icons also apply to the Android phone app.
- Package IDs and signing keys are unchanged (in-place update, data kept); Tizen WGT remains unsigned and requires a Samsung/Tizen certificate profile. Old release `updates-20261224-121023` was pruned by the publish script.
