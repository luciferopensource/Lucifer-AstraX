# Lucifer AstraX 2.1.9 — Quick Guide Overlay & Phone Guide Redesign

Released: 2026-12-25
Versions: phone **2.1.9 (code 26)** · Windows **2.1.9** · Android TV / LG webOS / Samsung Tizen **0.13.9 (code 23)** · webOS helper service **0.13.9**

## What changed

### Quick Guide overlay (Windows, Android TV, LG webOS, Samsung Tizen)
- The Guide buttons/tabs (Home Guide button, Guide tab, Settings **TV Guide & Reminders** row, player **Guide** button) now open a **bottom-sheet TV guide over live video** instead of the old side-panel guide screen.
- **Layout matching the requested reference:** Languages / Categories / Day selectors at the top, quick filter chips (Clear All, Most Popular, For You, favourite channel chips, top languages and categories), a 2-hour timeline with 30-minute tick labels and a white NOW triangle + line, channel logo rows (logo tile, channel number badge, favourite heart), rounded programme blocks with the focused block highlighted in blue and its time range, and the bottom colour-button legend.
- **Controls:** D-pad / arrow keys move between selectors, chips, channels and programmes; OK on a live programme tunes to that channel (or closes back to the player if already watching it); OK on another programme opens the existing **Remind me / Catch-up** dialog; Back closes a menu, then the overlay. Mouse clicks work on selectors, chips, logo tiles, programme blocks and legend actions.
- **Colour keys:** Yellow = Set Favourite (toggles the focused channel), Green = For You (favourites + recently watched), Red = TV Guide (jump to Today/Now), Blue = programme Search (opens the existing EPG search modal above the guide). On the player screen, Red opens the guide, Green opens it with For You active, Yellow toggles the current channel's favourite state and Blue opens programme search. On-screen legend and chips provide the same actions on remotes without colour keys.
- **Background & day:** over the player the live video keeps playing behind the overlay (player HUD hidden while open, restored on close); from Home/Settings the overlay plays a muted preview of the focused channel using the shared preview player. Day selector covers 7 days; timeline shows a 2-hour window and scrolls in 30-minute steps as you move past its edges.
- **Filter semantics:** Languages/Categories lists are built from the current guide channels; **Most Popular** orders favourites and recently watched channels first (no view tracking/analytics); **For You** filters to favourites + recent channels; **Clear All** resets every filter. Language filters depend on feed language metadata (`tvg-language` / Jio language); feeds without tags show only "All languages" with a "No language tags" note.
- **Implementation:** new `updates/guide/overlay-quickguide-section.js`, injected inside `desktop-overlay.js` by `updates/remote/inject-overlay.cjs`; `build-tv-web.cjs` exposes `__v.channelMeta` and `__v.previewPlayer` and suppresses the legacy guide preview while Quick Guide is active; the TVPro desktop keyboard handler ignores keys while `__luciferQuickGuideActive` so arrow keys are not stolen over the player; Home recents strip/mini-player are hidden while the overlay is open.

### Phone TV Guide redesign (Android)
- `EpgActivity` + `EpgGridView` now present the quick-guide look: **Languages / Categories** rounded selectors (single-choice dialogs with channel counts), horizontal quick chips (Clear All, Most Popular, For You, favourite channel chips, top languages and categories), day chips + Now, channel **logo tiles** with channel name and favourite heart, rounded programme blocks, a blue selected/live block with its time range, and a white NOW triangle + line. The ruler is transparent with 30-minute ticks.
- For You shows favourites + recently watched channels from phone prefs; Most Popular moves favourites/recents first. Reminders, programme search, catch-up, day chips, and the existing programme dialog are preserved. Blocks are lazily loaded for visible rows as before; logo tiles load through Glide with a white initials fallback.

### Fixes and included releases
- Desktop TV shortcuts (Space, arrows, etc.) no longer intercept arrow keys while Quick Guide is open over the player.
- Home recent-channels strip/mini-player no longer appear above the overlay; EPG programme dialog punctuation (middle dot / en dash / ellipsis mojibake) fixed.
- Includes **2.1.8** name-based HD detection (empty HD tab) and **2.1.7 / 2.1.6 / 2.1.5 / 2.1.4 / 2.1.3 / 2.1.2 / 2.1.1** fixes.

## Verification

### Desktop (Electron + CDP, test profile copy)
- Opened the guide from Home via `App.go('guide')` with the 54-channel Zee test feed profile (37 EPG-capable channels): preview video played behind the overlay, 5 channel rows rendered with logo tiles, 37 filtered channels, 2-hour timeline ticks and NOW line. No JS errors.
- Selectors/filters: Categories → Entertainment filtered to 22 channels; Day → Tomorrow reloaded the schedule; injected language tags (Hindi 6 / English 4) produced language chips and the Languages menu listed both with counts; selecting Hindi filtered to 6 channels. Clear All reset filters. Languages menu on an untagged feed showed "All languages — No language tags".
- Chips/sorting: Most Popular reordered favourites/recents first (Fakt Marathi, Zee Cinema HD, then remaining channels); For You filtered to 3 favourites/recents; Green key toggled For You on/off; Yellow key/click added Fakt Marathi to favourites, showed its heart, and added the favourite chip. Selecting favourite chip/filters showed empty-filter handling with Clear All focused.
- Player flow: started Zee Cinema HD (video 1920x1080, playing), pressed Red to open Quick Guide over live video; focus started on Zee Cinema HD / Jailer; Down moved to Zee Cinemalu HD and Zee Delhi NCR Haryana; OK on live News switched the player to Zee Delhi NCR Haryana (`params.id` changed). Guide via `App.go('guide')` from player and OK on the current live programme closed the overlay leaving playback running. Back from the overlay returned to Home or Player correctly.
- Programme dialog opened from a future programme; text rendered correctly ("9X Jalwa · 3:34 am – 4:24 am" in the synthetic dialog check) after the punctuation fix; Blue/Search opened the Search TV Guide modal above the guide and Back closed it; menu/overlay Back flows verified. Zero console errors across runs.

### Phone (Android 7.0 API 24 x86 emulator, 720x1280, existing test profile)
- Installed the 2.1.9 release APK over the previous install (profile data kept) and launched TV Guide.
- Guide rendered logo tiles, channel names, rounded blocks, a blue selected/live block with time range, NOW line/triangle, selectors, chips, day chips and Now button (1,238 channels listed in the final run; counts vary with the loaded profile).
- Language dialog selected Hindi and filtered the grid (28-channel result observed in that run), selectors dialog styled and functional; For You chip filtered to favourites + recently watched (4 channels) with favourite hearts visible on tiles; tapping a live block opened the programme dialog with **Watch live now** and **Close**; light theme checked. `gradlew :app:compileReleaseJavaWithJavac` and `assembleRelease` both **BUILD SUCCESSFUL**.

### Builds / verification
- **Windows desktop:** `npm run dist:win` → NSIS x64 installer 2.1.9, **122,116,034 bytes**; staged `app.js` has `channelMeta` + `previewPlayer` + preview guard, staged overlay has Quick Guide, `var kT="2.1.9"`.
- **Android phone:** `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL**; `aapt` `com.luciferopensource.iptv`, `versionCode='26'`, `versionName='2.1.9'`; `apksigner` signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`; APK **4,456,880 bytes**.
- **Android TV:** `build-androidtv.cjs 0.13.9 --build` — **BUILD SUCCESSFUL**; `aapt` `com.vistaar.tv`, `versionCode='23'`, `versionName='0.13.9'`; signer digest `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`; APK **7,119,204 bytes**; downleveled Chrome-52 assets contain `vs-qg-panel`, `__luciferQuickGuide`, `__luciferQuickGuideActive`, `channelMeta`, `previewPlayer`.
- **LG webOS:** `ares-package` **Success**; `Lucifer-AstraX-webOS-0.13.9.ipk` **651,364 bytes**, package `com.luciferopensource.iptv.webos`, helper service 0.13.9; staged app version 0.13.9 contains Quick Guide.
- **Samsung Tizen:** `Lucifer-AstraX-Tizen-0.13.9.wgt` **791,615 bytes**, unsigned, package `LuciferOpenSrc.LuciferTV`; staged app version 0.13.9 contains Quick Guide.
- Real LG/Samsung TV hardware, Android TV hardware and physical phones were not available. The shared TV bundle was syntax/downlevel validated and staged, and the Android TV APK built, but the Quick Guide was not launched on a real TV or Android TV device this cycle; the phone native guide was exercised on the API 24 emulator.

## Release & artifacts

GitHub release: `updates-20261224-220010` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-220010
Manifests: `updates/latest.json` + `updates/beta.json` (8,492 chars); raw/release manifest URLs verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.9 (code 26) | `Lucifer-AstraX-Phone.apk` | 4,456,880 | `640e4491032c997f79f162eaae1b9ef9d8fd0712374cba0b14de1e42070adea9` |
| Windows desktop | 2.1.9 | `Lucifer-AstraX-Desktop-x64.exe` | 122,116,034 | `720809a807c2e40cc9eaa57d08a228a96697e83c2d57aac8c2a94631cbf5f14c` |
| Android TV | 0.13.9 (code 23) | `Lucifer-AstraX-AndroidTV.apk` | 7,119,204 | `4599df17f89837e0235c2ce9addbd1343ca1b7953541aa3af712e370658811df` |
| LG webOS | 0.13.9 | `Lucifer-AstraX-webOS-0.13.9.ipk` | 651,364 | `c6a4c4fbf2e8dbdbed008d9fc42041cc45927cb3d4da1cb6d5ccb4644e0b82b1` |
| Samsung Tizen (unsigned) | 0.13.9 | `Lucifer-AstraX-Tizen-0.13.9.wgt` | 791,615 | `d02552b9da824f61bb19367e9dae2331a5484e774df2c328a8bbd723e933cab2` |

Commits: source + quick guide + phone guide + version bumps `5c5d1f5`, manifest mirror `f5575f9`. Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- Package IDs and signing keys are unchanged (in-place update, user data kept); Tizen WGT remains unsigned and needs a Samsung/Tizen certificate profile. Old release `updates-20261224-211233` was pruned by the publish script.
- Language filters depend on feed language tags; untagged feeds show language selector only with "All languages".
- Most Popular/For You are based on favourites and recents only; there is no cloud popularity telemetry.
- Phone native screens were verified on the API 24 emulator with light theme; dark theme uses the same dark reference palette. No DRM/ClearKey/DASH/encrypted-HLS download or recording support was added.
