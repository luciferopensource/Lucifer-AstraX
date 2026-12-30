# Lucifer AstraX 2.8.7 / TV 0.18.7 / phone 2.8.4 — iOS slide switches everywhere (tap + drag)

Released: 2026-12-30
Versions: Windows desktop **2.8.7** · Android TV **0.18.7 (code 1807)** · LG webOS **0.18.7** (helper **0.18.7**) · Samsung Tizen **0.18.7** · Android phone **2.8.4 (code 56)**

## What was wrong

Settings already had iOS-styled switches on whitelisted rows (Chameleon, Appearance, Playback) and restyled copies on NextGen/Labs/TVPro/Family/QuickWins, but the "slide" gesture was incomplete and a few On/Off controls were still tap-only text/pills:

1. Only the whitelisted `.srow` switches (`.vs-ios-sw`) had pointer-drag handlers. The restyled custom switches (`.vs-ng-switch`, `.vs-lab-toggle`, `.vs-fam-toggle`, `.vs-switch` Liquid Glass, `#vsQwCard .sw`) only responded to taps — dragging the knob did nothing.
2. **EPG auto-switch** was still a text button (`Auto-switch: On/Off` in the Reminders modal and `Auto: On/Off` in the guide toolbar).
3. **Astra player → Subtitles → Style**: Bold, Outline and Drop shadow were two-button `On` / `Off` pills in desktop/TV overlay and in the phone player subtitle sheet.
4. **NextGen bug**: `NG.row()` only rendered its switch when the toggle was truthy (`if (opts.toggle)`), so any NextGen toggle that was turned OFF lost its switch entirely (the row showed no switch until re-enabled from storage).
5. NextGen **Playback Pro** Bold control was a `Bold On / Bold Off` text button.

## Fixes in 2.8.7 / 0.18.7 / phone 2.8.4

### 1. Shared overlay — real draggable iOS switches everywhere (`updates/ui/overlay-ios-switch-section.js`)

- Added `armCustomDrag(el)` for `.vs-ng-switch`, `.vs-lab-toggle`, `.vs-fam-toggle`, `.vs-switch` and `#vsQwCard .sw`: pointerdown → pointermove follows the knob (drag threshold 3 px), pointerup snaps to the side past half-travel (> 50%) and triggers the original toggle handler, so the underlying setting/callback still updates through each module's own code. Pointer capture + suppressed trailing click prevents double toggles.
- Knob travel: 22 px on 54×32 switches, 24 px on the 58×34 Liquid Glass switch, 18 px on the compact 44×26 variant.
- Smooth slide animation via CSS variables (`--vs-ios-dx`) on the `:after` knobs; `.vs-ios-dragging` removes transition during the drag.
- Added `window.__luciferIosSwitch.create(on, label, onChange, opts)` (standalone 54×32 or compact `.sm` 44×26 switch, tap or drag) and `set(sw, on)` so new switches share the same green `#34C759` ON / gray OFF track, white knob, animation and drag behaviour.
- Existing `.srow` switch drag now uses the same travel helper; `__vsOnChange` hook lets standalone switches report the new state after a drag.

### 2. EPG auto-switch (`updates/epg/overlay-epg-section.js`)

- **Guide toolbar**: `Auto-switch` is now a chip containing a compact **44×26** iOS slide switch (green/gray). Clicking the chip or sliding the knob flips `epgAutoSwitch`, saves to localStorage + native bridge, and notifies.
- **Reminders modal**: new "Auto-switch reminders" row (title + description + **54×32** iOS slide switch) replacing the old ghost text button; focusable row for remote navigation.
- Shared `epgSetAutoSwitch(on)` helper and tick-based refresh keeps the toolbar chip in sync.

### 3. Astra player subtitle style (`updates/player/overlay-astra-player-section.js`)

- Bold, Outline and Drop shadow replaced their `On` / `Off` pill pairs with **54×32 iOS slide switches** in a labelled row (`.vs-ap-swrow`), each with `data-f` + `data-ap-key` (`sub-bold`, `sub-outline`, `sub-shadow`) for TV/remote focus and a white/pink focus ring. Toggling saves via `saveStyle()` without rebuilding the panel, so the knob slides in place.
- Fallback to the old pills only if the iOS switch module is unavailable.

### 4. NextGen fixes

- `overlay-ng-core-section.js`: `NG.row()` now appends the switch when `opts.toggle != null` (was `if (opts.toggle)`), so OFF switches stay visible (and draggable) on every NextGen panel.
- `overlay-playbackpro-section.js`: Playback Pro > Subtitle Style Bold is now a `NG.toggleRow` switch instead of a `Bold On / Bold Off` button.

### 5. Phone 2.8.4 (code 56) — native `IosSwitch` everywhere

- `PlayerActivity.java`: new `sheetSwitchRow(label, checked, IosSwitch.OnCheckedChangeListener)` helper using the native `IosSwitch` view (drag + tap, animated knob). Subtitle style Bold / Outline / Drop shadow in the player sheet now use it instead of the `On` / `Off` text pills.
- Existing native switches stay: SettingsActivity (11 rows), AppearanceActivity (5 + Liquid Glass), ParentalActivity, EpgActivity auto-switch, Dialogs playerGestures / playbackSettings / playerEngine.
- Same signing key (`1e3fcd06…`), same package ID `com.luciferopensource.iptv`, versionCode 56 / versionName 2.8.4.

### 6. Versions & What's New

- Desktop 2.8.7, TV (ATV/webOS/Tizen) 0.18.7, phone 2.8.4; What's New sheet bullets updated; new Astra player Back / Download / Record buttons, HUD spacing, Remote Keys placement, Hotstar Digital Playlist and Next-Gen Suite stay.

## Verification

| Test | Result | Key verified values |
|---|---|---|
| Electron dev build 2.8.7 — `scratch/tests/desktop-ios-slide-all-test.cjs` (1920×1080) | **10/10 passed** | `create`/`set` present; real Chameleon `.vs-ios-sw` drag flips config + text + class (`On`↔`Off`); Liquid Glass `.vs-switch` 58×34 drag flips state; QuickWins `.sw` 54×32 drag flips `highContrast`; Labs `.vs-lab-toggle` 54×32 drag flips Multiview; NextGen `.vs-ng-switch` 54×32 drag flips Auto-failover and stays visible when OFF; EPG toolbar compact 44×26 switch drag flips `epgAutoSwitch`; Reminders modal 54×32 switch drag flips it; Astra Subtitles Bold/Outline/Drop shadow are 54×32 iOS switches with zero old `sub-*:On/Off` pills and drag flips them; no uncaught exceptions |
| Installed desktop 2.8.7 (`%LOCALAPPDATA%\Programs\Lucifer AstraX\Lucifer AstraX.exe`) — `scratch/tests/installed-ios-slide-all-test.cjs` | **10/10 passed** | Same drag/tap assertions run against the installed packaged app after silent in-place upgrade 2.8.6 → 2.8.7; app.asar overlay 2,140,915 chars contains all markers |
| Electron dev 2.8.7 — `scratch/tests/desktop-ios-switch-test.cjs` | **16/16 passed** | Existing iOS switch + Remote Keys legend regression |
| Electron dev 2.8.7 — `scratch/tests/desktop-player-hud-extras-test.cjs` | **9/9 passed** | Back / Download / Record HUD buttons + layout regression |
| Phone APK 2.8.4 | built, checked | `aapt`: versionCode 56, versionName 2.8.4, `com.luciferopensource.iptv`; `apksigner`: cert SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (unchanged); R8 mapping `com.luciferopensource.iptv.ui.IosSwitch -> G1.p0`; no physical phone test |
| Package content checks | passed | Desktop asar, webOS IPK (appinfo 0.18.7 + minified overlay with `vs-ios-dragging`, `Auto-switch reminders`, `sub-bold`, `ngProBold`), Tizen WGT (config version 0.18.7 + overlay) and Android TV APK (overlay with `__vsIosDragArmed`, `vs-epg-autorow`, `vs-ap-swrow`, `ngProBold`, `opts.toggle != null`) all contain the new code |
| Real LG webOS TV | not touched this cycle | TV is still on 0.18.5 per the family-using-TV restriction; 0.18.5 layout/core suites passed earlier (10/10, 27/27). 0.18.7 is built and published but NOT installed on the TV yet. |
| Android TV / Tizen hardware | not tested | Built with existing signing/debug setup; not installed on separate hardware |

## Release & artifacts

GitHub release: `updates-20261230-155901` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261230-155901
Manifest: `updates/latest.json` = `updates/beta.json` (7,985 chars, SHA-256 `9d39e819aa40f22fba79d9e838da162542b14bc81454e7c149e1a9edcafafd52`), mirrored to GitHub main as commit `85150f0`; source/docs commit follows it on GitHub + GitLab `main`. Old release `updates-20261230-152507` removed automatically.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.8.4 (code 56) | `Lucifer-AstraX-Phone.apk` | 48,985,362 | `f91e278e14f93708dd36e782f7e16d7f7f336db8cc19804b5d552d94b366919c` |
| Windows desktop | 2.8.7 | `Lucifer-AstraX-Desktop-x64.exe` | 122,810,021 | `01d1145468168fa5d94fd05ee530217fa8bcdc7bdf568687377086d7a79c99cd` |
| Android TV | 0.18.7 (code 1807) | `Lucifer-AstraX-AndroidTV.apk` | 7,480,139 | `929df3959d4170fcd5aa54681b5cd2787c4f2addb96fc7c535f1b23cc7b5595c` |
| LG webOS | 0.18.7 | `Lucifer-AstraX-webOS-0.18.7.ipk` | 932,664 | `8f3a32879e21c3015ecf6e2599f38efdbb29b466021e6f0e9cd88cca2f40e803` |
| Samsung Tizen (unsigned) | 0.18.7 | `Lucifer-AstraX-Tizen-0.18.7.wgt` | 1,160,220 | `708684754ce69bc800d86c4e2fb151e8247a28476a6cbf659b2e9b7f7a7fa096` |

GitHub asset digests and sizes match the local files above. Local copies + `SHA256SUMS.txt` updated in workspace root, `updates/`, Desktop and Downloads; old 0.18.6 IPK/WGT removed. Installed desktop app silently upgraded in place to 2.8.7 (no user data touched; test runs used temporary `ASTRAX_USER_DATA` profiles).

## Limits

- Real LG TV was not touched this cycle (family using it); the TV remains on 0.18.5. Install `Lucifer-AstraX-webOS-0.18.7.ipk` on the TV when free to get the new switches/buttons there.
- Android TV, Tizen and phone APK were built and structurally checked but not run on separate hardware.
- On TV, remote D-pad OK toggles switches (knob slides with animation); pointer/Magic Remote drag works where the TV emits pointer events. Phone native `IosSwitch` supports both tap and horizontal drag.
- Search-screen filter chips (e.g. "Search this Guide: On/Off" chip) remain filter chips by design; all settings/player toggles are iOS slide switches.
- Download remains desktop-only for supported VOD; DRM/ClearKey/DASH/encrypted-HLS download/recording blocked. Windows installer and Tizen WGT remain unsigned; package IDs, signing keys and user data unchanged.
