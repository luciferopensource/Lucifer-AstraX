# Lucifer AstraX 2.8.5 / TV 0.18.5 — Player HUD spacing + Remote Keys placement fix (phone stays 2.8.3)

Released: 2026-12-30
Versions: Windows desktop **2.8.5** · Android TV **0.18.5 (code 1805)** · LG webOS **0.18.5** (helper **0.18.5**) · Samsung Tizen **0.18.5** · Android phone **2.8.3 (code 55, unchanged APK)**

## What looked wrong on the TV screenshot

1. **Top player HUD overlap.** The Labs "🎉 Watch Party" pill was absolutely positioned at `right:42px; top:24px` — the exact same spot as the Astra Player's `.vs-ap-actions` row (party / external / PiP / fullscreen / close circles at `right:42px`). The Watch Party pill sat on top of the right-hand circular buttons, and the clock + source badge were crammed next to them. There was also a duplicate party circle inside `.vs-ap-actions`.
2. **Remote Keys floating button overlapped player controls and the Home recents strip.** The fixed bottom-left `🎮 Remote Keys` pill (z-index 10040) sat over the player's bottom-left control bar (play button / channel name) on the player & error screens, and over the "Recent channels" strip on Home. When the recents strip was open, the key legend also opened over it.
3. The Remote Keys legend collapse (stacked "Home" row + Remote Keys button) visible in the older screenshot was already fixed in 0.18.4 (scoped `.vs-tv-legend .row` CSS + missing CSS brace fix + Motion Pack skip + Back closes legend). 0.18.5 keeps that fix.

## Fixes in 0.18.5 (`updates/tvpolish/overlay-tv-polish-section.js` → injected into `desktop-overlay.js`)

- **Top HUD layout:**
  - Duplicate party circle in `.vs-ap-actions` hidden; remaining 4 circles (external, PiP, fullscreen, close) stay at `right:42px` with `gap:14px`.
  - Watch Party pill moved to `right:282px; top:27px` — 14px left of the action circles.
  - Clock + source badge moved to `right:440px; top:31px` — clear of the Watch Party pill.
  - Tuner group (CH+ / CH− / Last / Keypad) moved to `left:260px`, right after the Fix My Stream + Doctor group (which ends at x=236).
- **Remote Keys placement:**
  - Button hidden via `.vs-tv-legend-hidden` whenever `.screen.player` is open; an open legend is closed when entering the player.
  - On Home, the button (and the legend above it) is positioned dynamically above `.vs-recents-sec` when the Recent channels strip is visible; default bottom is restored when the strip is gone.
  - Tick now runs legend/placement on desktop too (not only TV mode).
- Keeps the 2.8.4 iOS-style slide switches on phone (2.8.3), desktop/TV (2.8.5/0.18.5), plus built-in Hotstar Digital Playlist and the Next-Gen Suite.

## Verification on a real LG webOS TV (0.18.5)

Device: LG `43UA83006LA.DTRFLJL`, webOS SDK 11.2.0, firmware 43.22.74, Chromium 132, 1920x1080. Installed over LAN with `ares-install`; inspected via `ares-inspect` CDP.

| Test | Result | Key verified values |
|---|---|---|
| Live TV 0.18.5 — Player HUD + Remote Keys layout suite | **10/10 passed** | Player error screen HUD visible; top groups non-overlapping: Fix My Stream+Doctor x=42..236, tuner x=260..415, clock/Free TV x=1304..1480, Watch Party x=1529..1638, 4 action circles x=1652..1878; duplicate party circle `display:none`; Remote Keys button `display:none` in player; Home with Recent channels (y=916..1056): Remote Keys button y=866..906, legend top=498 bottom=852, rows static, no stray motion classes; Back (461) closes legend and stays on Home; iOS switches still 54x32; no uncaught exceptions |
| Live TV 0.18.5 — Core TV suite | **27/27 passed** | Boot 0.18.5, Hotstar 146 channels + HLS playback, Source Health 100/100 + Refresh all, DVR DRM block, NextGen 17 panels / 43 tabs + remote D-pad, Diagnostics 0.18.5, no exceptions |
| Electron desktop 2.8.5 — iOS switches + legend suite | **16/16 passed** | Switch sizes/colors, Chameleon/Appearance/Playback rows, motion tick safety, Labs/NextGen/Family/QuickWins switches, Remote Keys panel layout + Back close |
| Phone | unchanged | Same 2.8.3 / code 55 APK as 2.8.4 (`5bc636fe…`), signer `1e3fcd…`; no rebuild needed |
| Packages | built & checked | Desktop exe ProductVersion 2.8.5 (122,808,019 bytes); ATV 0.18.5 / 1805 signed with same debug key `e707a2…`; webOS appinfo + helper 0.18.5; Tizen 0.18.5 unsigned |

Screenshots: `scratch/test-artifacts/tv-0.18.5/01-player-error-hud-fixed.png` and `03-home-recents-legend-above.png`.

## Release & artifacts

GitHub release: `updates-20261230-150804` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261230-150804
Manifest: `updates/latest.json` = `updates/beta.json` (7,687 chars), mirrored to GitHub main as commit `ce50fc7`; source/docs commit follows it on GitHub + GitLab `main`.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone (unchanged) | 2.8.3 (code 55) | `Lucifer-AstraX-Phone.apk` | 48,985,658 | `5bc636fead688a96d035a6f9439d04abb9109f3f5064a0b2762db244e4ba165f` |
| Windows desktop | 2.8.5 | `Lucifer-AstraX-Desktop-x64.exe` | 122,808,019 | `c8f1ec135275c3868224aa1358c211b5d9410737d6912795d987963b9fb80ebc` |
| Android TV | 0.18.5 (code 1805) | `Lucifer-AstraX-AndroidTV.apk` | 7,477,984 | `59a86e5db422f25cdea9f689a6ff4ac8bb6618781b1a952411f14709b2bad291` |
| LG webOS | 0.18.5 | `Lucifer-AstraX-webOS-0.18.5.ipk` | 930,820 | `232149c34e5182c73f29862965738880d86fb5661cafd878bd2f79eaa82c8927` |
| Samsung Tizen (unsigned) | 0.18.5 | `Lucifer-AstraX-Tizen-0.18.5.wgt` | 1,157,741 | `06f11d3d17be28397a89c1371636f9532970b4d9021533c356590411fce3081b` |

## Limits

- Verified on one real LG webOS TV; Android TV / Tizen / Windows packaged builds were structurally checked, not run on separate hardware. Phone APK unchanged from 2.8.3 and not rebuilt.
- Hotstar Digital Playlist is provider-controlled (`livetv.hotstar.com` unencrypted URLs returned 403 while `jcevents.hotstar.com` HLS played); providers may change URLs, tokens and channel counts.
- DRM/ClearKey/DASH/encrypted-HLS recording remains blocked. Windows installer and Tizen WGT remain unsigned; package IDs/signing keys/user data unchanged.
