# Lucifer AstraX 2.1.14 — Guide Fixes on Every Device

Released: 2026-12-25
Versions: Windows desktop **2.1.14** · Android phone **2.1.13 (code 30)** · Android TV / LG webOS / Samsung Tizen **0.13.13 (code 27)** · webOS helper service **0.13.13**

## What was wrong and what changed

### Quick Guide programme search always searched Today (Windows / Android TV / LG webOS / Tizen)
- **Cause:** the Quick Guide keeps its selected day in `qgState.day`, but the shared search dialog read the legacy `window.__luciferGuideDay` value. With the Guide-first Quick Guide that value was never updated, so choosing Tomorrow / a weekday and pressing Search still scanned Today's schedule and the dialog said "for today".
- **Fix:** added `epgActiveGuideDay()` in `desktop-overlay.js`; it prefers the open Quick Guide's `day` and falls back to `__luciferGuideDay`. Programme search and the dialog subtitle now both use it. Quick Guide also mirrors its selected day to `window.__luciferGuideDay` on open / day change / red "showing now".
- **Verified:** on the LG TV (0.13.13), Guide set to **Tomorrow** → Search subtitle read "…for tomorrow", searching "MAARI" returned 0 matches (on Today it returns 2). Same check passed on Windows desktop dev build 2.1.14.

### Desktop search dialog needed two Escape presses, and menus stayed open after clicking elsewhere
- **Cause:** with the desktop text field focused, the overlay text-field guard intercepts Escape/Back and only blurs the field; the first press never reached the modal's close path. Selector menus had no outside-click dismissal.
- **Fix:** the search input now gets `__vsEscape = () => epgCloseModal()` (one press closes the dialog and returns to the guide). The search key handler also handles Escape in capture. Quick Guide adds a capture-phase click listener on its root: clicking outside an open selector menu (chips, grid, legend, empty panel, real mouse or Magic Remote pointer) dismisses the menu first.
- **Verified:** Windows dev build 2.1.14 — Escape sent to the focused search input closed the modal in one press; clicking the English chip closed the open Languages menu and applied the filter (1694 → 190 channels). LG TV 0.13.13 — real mouse-click dispatch on the English chip closed the open menu and filtered 1641 → 190 channels.

### Android phone TV Guide polish
- **Cause:** the helper hint ("Tap a programme for options · Tap a channel logo to watch live") was laid out underneath the floating bottom navigation bar and poked out as clipped stray text. The long subtitle "1338 of 1338 channels · Tomorrow" was clipped on 360dp screens, hiding the selected day.
- **Fix:** removed the hint view; subtitle is now day-first and compact — `Today · 1338 channels`, `Tomorrow · 1338 channels`, `Tomorrow · 33/1338 channels` — with single-line end ellipsis.
- **Verified:** emulator API 24, release APK 2.1.13 (code 30) backed by the 2.1.12 guide flow: Guide → `Today · 1338 channels`; Tomorrow → `Tomorrow · 1338 channels`; Hindi filter → `Tomorrow · 33/1338 channels`; no hint text behind the bottom bar; programme dialog, search, channel playback and tab switching still work.

### Included from 2.1.13 (desktop test mode)
- The desktop updater's `autoInstall` mode stayed enabled on the test PC (`%APPDATA%\Vistaar Desktop\update-state.json` → `"autoInstall": true`). Publishing this release live-verified the whole flow: 2.1.13 checked at 18:53:25 IST, downloaded the 122,559,768-byte installer, verified its size + SHA-256, ran NSIS silently without any prompt and relaunched as **2.1.14**. Normal installs without the flag keep the 12-hour check and Later/Update prompt.

## Device verification summary

| Device / build | What was checked | Result |
|---|---|---|
| Real LG webOS TV — installed 0.13.13 IPK | Remote OK on Guide tab, Quick Guide opens; Day → Tomorrow; Blue search (OSK "MAARI"); Escape closes search once; real pointer click on chip closes open menu; filter; Escape closes guide | Pass |
| Windows desktop — dev build via Electron/CDP (staged from `tv-base` + overlay) | Guide from Home, Tomorrow, search subtitle + result day, single Escape from focused input, click-outside menu dismissal, Today search still finds Maari (2 matches), result dialog → back to guide | Pass |
| Windows desktop — installed EXE on test PC | 2.1.13 auto-installed and relaunched as 2.1.14 with autoInstall armed | Pass (2.1.14 installed) |
| Android phone — API 24 emulator, release 2.1.13 (code 30) | Launch, Guide tab, Today/Tomorrow/filtered subtitles, no clipped hint, search, programme dialog, live channel playback, bottom tabs | Pass |
| Android TV — 0.13.13 APK (code 27) | Built Chrome-52-compatible bundle from the same fixed shared overlay (no Android TV hardware/emulator available) | Built + shared logic verified on TV/web/desktop |
| Samsung Tizen — 0.13.13 WGT (unsigned) | Built from the same fixed shared overlay; no Tizen TV available for live run | Built; Tizen WGT remains unsigned |

Other checks: Windows installer build **electron-builder NSIS success**; phone `gradlew :app:assembleRelease` **BUILD SUCCESSFUL**, signer SHA-256 unchanged `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`; Android TV `build-androidtv.cjs 0.13.13 --build` **BUILD SUCCESSFUL**, signer `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`; webOS `ares-package` **Success**; Tizen unsigned WGT built. DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked; package IDs, signing keys and user data unchanged.

## Release & artifacts

GitHub release: `updates-20261225-132049` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-132049
Manifests: `updates/latest.json` + `updates/beta.json` (6,358 chars); raw mirror and release manifest verified HTTP 200.
Telegram bot delivery: summary + 5 files + 3 desktop EXE parts, messages 1668–1675.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop | 2.1.14 | `Lucifer-AstraX-Desktop-x64.exe` | 122,559,768 | `a0dabc30027d9371676c0381542d91b17aa6e2a6c305e18e94a179030945a192` |
| Android phone | 2.1.13 (code 30) | `Lucifer-AstraX-Phone.apk` | 4,483,360 | `4a2535ac828d1c321a86b2c6d96141387f6bfdf86e6e8a6fad04a870e07c726e` |
| Android TV | 0.13.13 (code 27) | `Lucifer-AstraX-AndroidTV.apk` | 7,080,851 | `26eb9844c27a4503bae883a289578aaa5e2dd9ee387cfc65eb111b1e433c1d16` |
| LG webOS | 0.13.13 | `Lucifer-AstraX-webOS-0.13.13.ipk` | 673,628 | `583fb36714dfecd1e9d8d764e91283c3057e02c8af97d3887ef4fe9875e2a781` |
| Samsung Tizen (unsigned) | 0.13.13 | `Lucifer-AstraX-Tizen-0.13.13.wgt` | 832,743 | `fe0b2ab7571112d9b330cb24c0f23bb37e861bac6ea3bb96891c89996e39d749` |

Commits: source `cd29230`, manifest mirror `21570b5`, docs commit added after (this report). GitHub and GitLab `main` carry the source; local artifact copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Files changed for the fixes

- `lucifer-astrax/desktop/overlay/desktop-overlay.js` — day-aware search helper, Escape handling for native search input, click-outside menu dismissal, Quick Guide day mirror.
- `updates/guide/overlay-quickguide-section.js` — readable Quick Guide source mirror updated with the same menu/day changes.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/EpgActivity.java` — removed hidden hint, compact day-first subtitle with ellipsis.
- Version bumps: `lucifer-astrax/desktop/package.json` + lock, `lucifer-astrax/app/build.gradle.kts`, `lucifer-astrax-phone/android/app/build.gradle`, `updates/tv-app-build.cjs`, regenerated Android TV assets.
- `updates/notes.json`, README / updates README / CHANGELOG / this report.

## Notes / limitations

- Android TV APK and Tizen WGT were built but could not be run on real hardware in this cycle; they ship the same fixed shared overlay verified on the LG TV, Windows desktop and the direct web test path.
- Tizen still has no helper proxy (third-party playlist CORS depends on the provider); TV apps still do not store downloads; Samsung Tizen WGT is unsigned.
