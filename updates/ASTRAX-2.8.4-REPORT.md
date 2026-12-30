# Lucifer AstraX 2.8.4 / TV 0.18.4 / phone 2.8.3 — iOS-style slide switches + Remote Keys legend fix

Released: 2026-12-30
Versions: Windows desktop **2.8.4** · Android TV **0.18.4 (code 1804)** · LG webOS **0.18.4** (helper **0.18.4**) · Samsung Tizen **0.18.4** · Android phone **2.8.3 (code 55)**

## iOS-style slide switches on every device

All Settings On/Off controls now use an iOS-style switch: **green `#34C759` track when ON**, neutral gray track when OFF, and a white round knob that slides across with a 260ms ease animation. Tapping the row or the switch toggles it; on desktop/phone the knob can also be dragged.

- **Shared desktop/TV overlay** (new `updates/ui/overlay-ios-switch-section.js`, injected into `desktop-overlay.js`):
  - Settings rows converted from old `On`/`Off` text into real switches: **Chameleon & Ambient** (Chameleon Glass, Ambient Mode, Now Playing wall), **Appearance** (Who's watching? at start, Reduce motion, Liquid Glass master switch), **Playback** (Auto-reconnect, Captions on by default). Panel-opening status rows (e.g. Low-RAM) stay text and are not turned into fake switches.
  - Existing toggles restyled with the same iOS look: **NextGen Suite** (`vs-ng-switch`, 54x32), **Lucifer Labs / Parental** (`vs-lab-toggle`), **Family / TV & Desktop Controls** (`vs-fam-toggle`), **Liquid Glass** (58x34), **QuickWins accessibility** (`#vsQwCard .sw`). Re-rendered toggles animate from their previous state to the new state.
  - On TV, the remote OK key on a focused row toggles the switch and the knob slides; on desktop, pointer drag on the knob snaps to on/off and toggles once.
- **Phone native `IosSwitch`** (`com.luciferopensource.iptv.ui.IosSwitch`, custom Canvas view + ValueAnimator + drag + accessibility Checkable):
  - Settings rows: Auto-rotate player, Data saver, Wi-Fi only, Larger text, High contrast, Captions on by default, Dynamic colour, Haptic feedback, Edge-to-edge, Hero motion, Colour-blind palette.
  - Appearance screen: Colour-blind palette, Dynamic colour, Haptics, Edge-to-edge, Hero motion and **Liquid Glass** (replaced the old Android `Switch`).
  - Parental Lock rows (Enable Parental Lock, Block adult content), Reminders dialog **Auto-switch to reminder channel**, **Player gestures** dialog and **Playback & buffer / Player engine** dialogs (Auto-reconnect, Picture-in-Picture, Auto-fallback).

## Remote Keys legend fix (the "Home / Remote Keys" glitch that looked like a hang)

The bottom-left **🎮 Remote Keys** button opens the TV remote shortcut legend. On 0.18.3 it collapsed into a ~34px strip showing only the "🏠 Home" row stacked over the Remote Keys button — looking like a corrupted/frozen screen.

Root causes found on the real TV:

1. The app's channel-list CSS `.row{position:absolute;left:8px;right:8px;height:96px;...}` also matched the legend's `.row` items, so all 10 legend rows were absolutely positioned on top of each other.
2. The Motion Pack added `vs-mv-rail` / `vs-mv-stagger` classes to every `.row`, including legend rows.
3. The TV-polish CSS block's first rule was missing a closing `}`, so the legend's own `position:fixed` / grid rules were dropped by the browser's CSS parser.

Fixed in `updates/tvpolish/overlay-tv-polish-section.js` and `updates/motion/overlay-motion-section.js`:

- Legend rows are scoped with `.vs-tv-legend .row{position:static;height:auto;...}` and Motion Pack skips `.vs-tv-legend` subtrees.
- Missing CSS brace fixed; legend is now a readable 2-column panel (~700px wide) with a "Remote Keys" header + "Back / Remote Keys se band karein" hint, green active Remote Keys button and proper z-index above the app.
- **TV Back key (461 / 10009 / 27 / Esc) closes the legend first** (without navigating the app); clicking the Remote Keys button toggles it open/closed.

## Verification

| Test | Result | Coverage |
|---|---|---|
| Live LG webOS TV 0.18.4 — iOS switches + Remote Keys | **14/14 passed** | iOS module/TV polish loaded; Chameleon rows (enabled/ambient/poster) 54x32 switches + remote OK toggles with slide; Appearance (Who's watching, Reduce motion surviving motion tick, Liquid Glass 58x34 green); Playback switches; Labs, NextGen, Family switches; Remote Keys legend opens via button as 10-row 2-column panel 700x354, rows static, no stray motion classes after ticks; Back (461) closes legend and stays on Home; button toggles open/closed; no uncaught exceptions |
| Live LG webOS TV 0.18.4 — core suite | **27/27 passed** | Boot 0.18.4, Hotstar 146 channels + playback, Source Health 100/100 + Refresh all, DVR block, NG 17 panels / 43 tabs, remote D-pad hub navigation, no exceptions |
| Electron desktop 2.8.4 — iOS switches + legend | **16/16 passed** | Same checks in Electron at desktop viewport + screenshots |
| Electron desktop 2.8.4 — NextGen Suite | **61/61 passed** | All NG modules, panels, APIs, no regressions from tab/switch work |
| Phone release build | **BUILD SUCCESSFUL** (8m19s) | `compileReleaseJavaWithJavac` OK; R8 mapping includes `IosSwitch` (`-> G1.p0`); APK `com.luciferopensource.iptv` versionCode 55 / versionName 2.8.3; signer SHA-256 `1e3fcd…` same release key; new labels present in dex. UI not run on physical phone/emulator this cycle |
| Android TV / webOS / Tizen packages | built | ATV `com.lucifer.tv` 1804 / 0.18.4, same debug signer `e707a2…`; webOS appinfo + helper 0.18.4; Tizen 0.18.4 unsigned; assets contain iOS switch + legend fix markers |

Screenshots from the real TV run are in `scratch/test-artifacts/tv-0.18.4/` (`07-remote-keys-legend-tv.png`, `01-chameleon-ios-switches.png`, `02-appearance-ios-switches.png`).

## Release & artifacts

GitHub release: updates-20261230-144125 — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261230-144125
Manifest: `updates/latest.json` = `updates/beta.json` (7,883 chars), mirrored to GitHub main as commit `4e56b38`. Source main: GitHub + GitLab `the source/docs commit after 4e56b38 (GitHub + GitLab)`.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.8.3 (code 55) | `Lucifer-AstraX-Phone.apk` | 48,985,658 | `5bc636fead688a96d035a6f9439d04abb9109f3f5064a0b2762db244e4ba165f` |
| Windows desktop | 2.8.4 | `Lucifer-AstraX-Desktop-x64.exe` | 122,807,949 | `b882e2b3e368b0f894c5476cefa4973e4ba76b749e469cb84e62c98179721e6a` |
| Android TV | 0.18.4 (code 1804) | `Lucifer-AstraX-AndroidTV.apk` | 7,477,517 | `994a37b5b6eca960c8bb22f482bf1d4d042f59327bc62056bb7e14317c89feae` |
| LG webOS | 0.18.4 | `Lucifer-AstraX-webOS-0.18.4.ipk` | 930,560 | `cf7c99bf9864778c28fb20b358f618f2ac4429c50e18d767c3e61a5f1d0ca036` |
| Samsung Tizen (unsigned) | 0.18.4 | `Lucifer-AstraX-Tizen-0.18.4.wgt` | 1,157,344 | `1fb513542d33f45bdf6a7060872dc3fc7de60a44208c86977232e38bc622f459` |

## Limits / notes

- iOS switches on TV were verified on one real LG webOS TV (43UA83006LA, webOS SDK 11.2.0, firmware 43.22.74, Chromium 132) with CDP-dispatched remote keys; Windows/Android TV/Tizen builds were structurally verified and not run on separate hardware.
- Phone `IosSwitch` compiled and was built into the signed release APK (confirmed in R8 mapping + dex labels); physical phone/emulator UI interaction (tap/drag animation) was not run this cycle.
- Hotstar Digital Playlist remains a third-party playlist; provider availability, tokens and channel counts can change or expire. Its `livetv.hotstar.com` unencrypted URLs returned 403 during testing while `jcevents.hotstar.com` HLS played.
- DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked. Package IDs/signing keys/user data preserved. Windows installer and Tizen WGT remain unsigned.
