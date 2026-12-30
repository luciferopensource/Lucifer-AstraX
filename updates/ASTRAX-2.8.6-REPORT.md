# Lucifer AstraX 2.8.6 / TV 0.18.6 — Back, Download & Record buttons in the new Astra player HUD (phone stays 2.8.3)

Released: 2026-12-30
Versions: Windows desktop **2.8.6** · Android TV **0.18.6 (code 1806)** · LG webOS **0.18.6** (helper **0.18.6**) · Samsung Tizen **0.18.6** · Android phone **2.8.3 (code 55, unchanged APK)**

## What was missing

The new Astra player HUD (`.vs-ap`) had the Watch Party / external / PiP / fullscreen / close circles at the top and the Play + aspect / speed / subtitles / audio / sources / info buttons at the bottom, but the legacy **Back**, **Download** and **Recording** actions still only existed in the old `.screen.player .ctl` HUD. On the new player there was no Back button besides Close, and no way to start a VOD download or toggle recording from the HUD.

## Changes in 2.8.6 / 0.18.6

### 1. New Astra player buttons (`updates/player/overlay-astra-player-section.js`)

- **Back** — new arrow-left circle added as the first button in the top `.vs-ap-actions` row (now 5 circles: Back, external, PiP, fullscreen, close). It uses the same 46px `.vs-ap-circle` style and calls `apExitPlayer()` (or closes an open Astra panel first). Matching `back` icon added to `AP_ICON`.
- **Download** — new 46px `.vs-ap-btn` in the bottom bar after Stream info, with a matching download-tray SVG icon (`AP_ICON.download`). Calls the existing `window.__luciferTvPro.downloadVod()` (same platform guards: only direct VOD streams on desktop; DRM/ClearKey/DASH/encrypted-HLS stays blocked; on TV it shows the existing platform message).
- **Recording** — new 46px `.vs-ap-btn` right after Download, with a matching record-circle SVG icon (`AP_ICON.record`). Calls the existing `window.__luciferTvPro.toggleRecording()` (desktop starts/stops recording; TV shows the existing desktop-only message).
- Both new bottom buttons carry `data-ap-key` + `data-f` so TV/remote D-pad focus and Enter activation work the same as the other HUD buttons.

### 2. Active-state sync (`updates/player/overlay-astra-hud-extras-section.js`)

- New small overlay block (injected by `scratch/tools/inject-astra-hud-extras-overlay.cjs` after the Astra player section) polls the existing TVPro state:
  - **Recording active** → `.vs-rec-on` class (red/pink highlight + subtle pulse) and label/title switches from `Record` to `Stop recording`.
  - **Download active** → mirrors the legacy HUD download state (`.vs-rec-on` + `Downloading…` label).
- Exposes `window.__luciferAstraHudExtras.state()` / `.tick()` for tests.

### 3. Top HUD spacing re-balanced (`updates/tvpolish/overlay-tv-polish-section.js`)

With the extra Back circle in `.vs-ap-actions` (5 × 46px circles + 14px gaps = 286px, ending at x=1878), the top row positions were recalculated so nothing overlaps:

| Group | Position |
|---|---|
| Fix My Stream + Doctor (`doc`) | x = 42..258 |
| Tuner group (CH+ / CH− / Last / Keypad) | left = **310px** (x = 310..478) |
| Clock + source badge (`topmeta`) | right = **475px** (x = 1139..1445, width 306) |
| Watch Party pill | right = **342px** (x = 1464..1578, width 114) |
| Action circles (Back, external, PiP, fullscreen, close) | right = 42px (x = 1592..1878) |

The 0.18.5 fixes stay: duplicate party circle hidden, Remote Keys button hidden in the player and moved above the Recent channels strip on Home, clean 2-column Remote Keys legend with Back close.

### 4. What's New sheet (`updates/feedback/overlay-feedback-section.js`)

- Updated bullets to announce the new Back / Download / Record buttons with matching icons, the re-spaced top HUD, Remote Keys placement, and the iOS-style switches.

### 5. Unchanged features kept

- Built-in **Hotstar Digital Playlist** (`plugx-hotstar`, one-time v7 migration) and the **Next-Gen Suite**.
- **iOS-style slide switches** across phone (2.8.3 native `IosSwitch`) and desktop/TV overlay.
- Package IDs, signing keys and user data unchanged; Windows installer unsigned; Tizen WGT unsigned.

## Verification

Build note: this cycle the real LG TV was left untouched because the family was using it (user request). The shared overlay is identical on desktop and TV, and all four packages were checked for the new code.

| Test | Result | Key verified values |
|---|---|---|
| Electron desktop 2.8.6 — `scratch/tests/desktop-player-hud-extras-test.cjs` (1920×1080) | **9/9 passed** | New Astra HUD renders; Back circle 46×46 with SVG as first of 5 top circles (`back,external,pip,fullscreen,close`); Download + Record 46×46 media buttons after Stream info with SVG and labels; top groups non-overlapping: doc x=42..258, tuner x=310..478, topmeta x=1139..1445, party x=1464..1578, actions x=1592..1878; bottom bar last left button ends at x=801 before right volume/time group at x=1553 (controls bar 46..1874); Record click calls `__luciferTvPro.toggleRecording`; Download click calls `__luciferTvPro.downloadVod`; active recording → `.vs-rec-on` + `Stop recording` label/title, then resets; Back click exits player; 0 uncaught renderer exceptions |
| Electron desktop 2.8.5 — `desktop-ios-switch-test.cjs` | 16/16 passed (previous build) | iOS switches + Remote Keys panel layout/Back close still intact; those overlay files changed only by the injectors run after it, and the 2.8.6 HUD test confirms no exceptions |
| Package content checks | passed | Desktop `app.asar` `\web\desktop-overlay.js` (2,134,517 chars) has `apCircle('back', AP_ICON.back, 'Back')`, `apHudAction('download'…)`, `apHudAction('record'…)`, extras block, tuner 310px; webOS IPK appinfo `com.luciferopensource.iptv.webos` 0.18.6 + minified overlay contains `q("back",…,"Back")`, `"download"…"Download"`, `"record"…"Record"`, `vs-rec-on`, extras; Tizen WGT config.xml `version="0.18.6"` + overlay contains the same markers; Android TV APK `assets/web/desktop-overlay.js` (SHA-256 `024ba137…`) contains `we("back",…,"Back")`, `"download"…"Download"`, `"record"…"Record"`, `vs-rec-on` |
| Real LG webOS TV (0.18.5, earlier cycle) | **10/10 layout + 27/27 core passed** (0.18.5 build) | Top HUD non-overlap for 4-circle layout, Remote Keys hidden in player / above recents, legend rows static, Back closes; Hotstar 146 channels + HLS, Source Health, DVR DRM block, NextGen 17 panels |
| Android TV APK | signed with same debug key `e707a295…` (SHA-256 cert digest), versionName 0.18.6, versionCode 1806 | not installed on Android TV hardware this cycle |
| Phone | unchanged | Same 2.8.3 / code 55 APK (`5bc636fe…`), signer `1e3fcd…`; not rebuilt |

Not yet done: install 0.18.6 on the real LG TV when it is free and re-run the layout/core suites against 0.18.6.

## Release & artifacts

GitHub release: `updates-20261230-152507` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261230-152507
Manifest: `updates/latest.json` = `updates/beta.json` (7,391 chars, SHA-256 `7bca0a490fdf006d93f64affa820aa2e1a417ccf0ef45a6c879ef8e278322e10`), mirrored to GitHub main as commit `21d5edf`; source/docs commit follows it on GitHub + GitLab `main`. Old release `updates-20261230-150804` removed automatically.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone (unchanged) | 2.8.3 (code 55) | `Lucifer-AstraX-Phone.apk` | 48,985,658 | `5bc636fead688a96d035a6f9439d04abb9109f3f5064a0b2762db244e4ba165f` |
| Windows desktop | 2.8.6 | `Lucifer-AstraX-Desktop-x64.exe` | 122,808,703 | `1a985683eb013bb9c33a38117f138003edf34100180e5b32237ec6bc9852c704` |
| Android TV | 0.18.6 (code 1806) | `Lucifer-AstraX-AndroidTV.apk` | 7,478,668 | `e8965f2295b8218a6b441b9ae2a22a592db3f3d4f4c5e98b03f918a5352dd61c` |
| LG webOS | 0.18.6 | `Lucifer-AstraX-webOS-0.18.6.ipk` | 931,358 | `cef7f1f6f93da3a18ed9bf9d8b06069f988e8b60de5c2b4e926454c99adab64b` |
| Samsung Tizen (unsigned) | 0.18.6 | `Lucifer-AstraX-Tizen-0.18.6.wgt` | 1,158,671 | `9944cd242c902058e62f80a26bcc4a87002dfa81446eff3356daff853f472c0e` |

GitHub asset digests and sizes match the local files above. Local copies and `SHA256SUMS.txt` updated in workspace root, `updates/`, Desktop and Downloads; old 0.18.5 IPK/WGT removed from those folders.

## Limits

- 0.18.6 was NOT installed on the real LG TV this cycle (family was watching); TV verification is based on the Electron 1920×1080 test of the shared overlay + package content checks, while the 0.18.5 TV layout/core suite remains the last on-device result.
- Android TV / Tizen / Windows packaged builds were structurally checked; Android TV and Tizen were not run on separate hardware.
- Phone APK is unchanged from 2.8.3 (not rebuilt), and no physical phone UI test was done.
- Download is available only for downloadable VOD on desktop; Recording is desktop-only. DRM/ClearKey/DASH/encrypted-HLS recording/download remains blocked. On TV the buttons call the same functions, which show the existing desktop-only toast.
- Hotstar Digital Playlist is provider-controlled; URLs/tokens/channel counts may change on the provider side.
- Windows installer and Tizen WGT remain unsigned; package IDs, signing keys and user data are unchanged.
