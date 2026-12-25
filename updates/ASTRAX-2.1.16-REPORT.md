# Lucifer AstraX 2.1.16 — Full Audit & Fix Report (Guide, Auto Refresh, Settings, Performance)

Released: 2026-12-25
Versions: Windows desktop **2.1.16** · Android phone **2.1.14 (code 31)** · Android TV / LG webOS / Samsung Tizen **0.13.15 (code 29)** · webOS helper service **0.13.15**

## Audit result

- **Issues found: 13**
- **Issues fixed: 13**
- **Actionable issues remaining: 0** within audited scope
- **Verification gaps (not code bugs):** Android TV and Samsung Tizen hardware were not available; the physical LG TV was **not touched** in this cycle as requested (family was watching), so its 0.13.15 package is verified by shared-code tests + package inspection, not by an install on that TV.

All 13 issues were reproduced/confirmed from source or running apps before fixing. Counts below are the actual logged items, not estimates.

| # | Area | Issue found | Fix | Evidence |
|---|---|---|---|---|
| 1 | Guide UX | Shared Quick Guide (Windows/TV/web) had no on-screen Back control; mouse-only PC users could only leave with Esc. | Added visible top-left `‹ Back` button in the Quick Guide overlay (all shared builds). | Dev 2.1.16 CDP: visible at top-left on Home preview and player-mode guide; real mouse click closes Guide. |
| 2 | Guide UX | Languages / Categories / Day selector menus had no Back entry, and clicking the new Back button while a menu was open would have closed the whole Guide. | Every selector menu now starts with a `‹ Back` row (default selection still All languages / All categories / Today); top-left Back closes an open menu first, then Guide on the next press. | Dev 2.1.16 CDP: Language menu has Back at index 0; menu Back closes menu only; top-left Back closes menu only first, then Guide. |
| 3 | Phone Guide | Phone Guide Languages / Categories dialogs had no explicit Back button (only system Back/outside tap). | Added `Back` negative button to the facet dialog; guide header Back arrow + Languages/Categories selectors remain. | Emulator Android 7 (API 24), release 2.1.14: dialog shows `Back`; tapping it returns to Guide. |
| 4 | Auto refresh | Shared Windows/TV/web app loaded cached playlists (30 min Free TV / 6 h StreamBox) on normal launches; users had to open Settings → Refresh StreamBox manually. | Added one launch-time auto-refresh in `desktop-overlay.js` that waits for the initial load and then forces a fresh refresh of playlists/StreamBox sources, refreshes catalog labels and re-renders; cached feeds remain offline fallback. | Dev 2.1.16 CDP: `__vsAutoRefresh={started:true,done:true,error:""}` after launch; 6 feed cache timestamps written after launch time. |
| 5 | Auto refresh | Android phone only refreshed when the catalogue was empty (`if channels.isEmpty()`); opening an already-populated app never fetched fresh links. | `CatalogRepository` now exposes change listeners; `LuciferApp` auto-refreshes on every process start/install/reinstall and on every return to foreground; Home/Browse/Favourites subscribe and repaint automatically. | Emulator 2.1.14: launch updated `lastRefresh`; Home→background→reopen updated it again; after `pm clear` fresh setup loaded channels automatically (~41 s on emulator) with no manual refresh and no crash. |
| 6 | Desktop sources | Main-process source warm-up called `sources.getSources(false)` at startup, serving up to 6 h cached feeds instead of fresh provider data. | Startup warm-up now uses `getSources(true)` so cookies/feed hosts are fresh for every launch. | Source change `main.cjs`; normal source refresh verified via renderer test (#4). |
| 7 | Performance / Settings | **Major PC glitch/lag:** the Settings augmentation loop rewrote identical row text and attributes on every pass, the MutationObserver immediately queued another pass, creating a ~60 Hz self-sustaining DOM mutation/layout loop on the Settings screen. | Added an `augmenting` guard around augment passes and made Settings row writes idempotent (only write when value/attribute differs). | Dev 2.1.16 Settings idle 3 s: mutations **525 → 0**, layout count **175 → 0**, TaskDuration **271 ms → 7 ms** (earlier 10 s sample 826 ms → ~8× lower CPU). No visual/functional regression in Settings rows. |
| 8 | Settings | The overlay `StreamBox sources` row was injected into the Startup, Account and About tabs (e.g., pushed Startup rows down; appeared between Home and Free TV). | `ensureSourceRow` now runs only when `.set-main` title is `Library`. | Dev 2.1.16: no `[data-vistaar-sources]` row in Account/Startup/About; Startup rows exactly `Home, Free TV, HD, Guide, Favourites`. |
| 9 | Settings | `Source health` row was added only by its 1.8 s interval, causing it to pop into Settings after a visible delay. | `ensureHealthRow()` now runs inside the augment pass too. | Dev 2.1.16: Library has all 20 rows including `Source health` within ~1.2 s of opening. |
| 10 | Settings | About → Device reported `Browser · Chromium ...` in the Windows desktop app and would do the same on Android TV. | Added about-device correction using desktop / Android TV platform detection. | Dev 2.1.16: About Device shows `Windows Desktop · Chromium 156`. Android TV bundle includes the fix. |
| 11 | Settings | Diagnostics row value was written only when the row was created; switching channels left a stale value. | Existing Diagnostics row now updates its value when the current/last channel changes. | Source fix in `tpEnsureDiagSettingsRow`; no syntax/bundle errors in final desktop/TV builds. |
| 12 | Performance / preview | On Browse/HD-style screens the preview Favourite button’s `hide` class was added every 500 ms even when already hidden, producing 6 attribute mutations / 3 s and pointless style invalidation. | Only toggle the class when its state actually changes. | Dev 2.1.16: HD screen idle mutations over 2.5 s = **0**. |
| 13 | Updater hygiene | Successful/attempted desktop updates left 122 MB `lucifer-desktop-update-*.exe` installers and `.cmd` scripts in `%TEMP%` (multiple files were present). | Update cmd now deletes the installer after installing; new startup cleanup removes old `lucifer-desktop-update-*.exe` / `lucifer-update-*.cmd` older than 10 minutes. | Overnight leftovers were removed when the updated staged app launched (cleanup ran at init). The live 2.1.15→2.1.16 update was executed by the old 2.1.15 updater, so its fresh temp copies remain until the 2.1.16 cleanup's 10-minute age threshold on a later launch; future updates started by 2.1.16 delete the installer immediately. |

## What the user asked for — status

- **Guide me Language aur Back option:** Quick Guide shows the Languages selector + new visible Back button; every selector menu has a Back row; phone dialogs have a Back button. Verified on Windows dev build and Android 2.1.14; shared TV bundle carries the same fix (TV device itself untouched).
- **Install/reinstall/open par automatic StreamBox refresh (no Settings click):** implemented and verified on Windows dev build (launch), Android 2.1.14 (cold launch, fresh data, foreground return); shared TV builds include it.
- **Settings bugs + PC glitch/lag:** fixed the 60 Hz Settings loop, row leak, delayed Source health row, Device label, Diagnostics value, preview churn. Measured Settings idle CPU/layout improvement on Windows.
- **TV app:** code fixed and 0.13.15 built, but the physical TV was **not connected, installed on, launched or disturbed** in this cycle.

## Testing performed

### Windows desktop (staged 2.1.16 via Electron/CDP, temp profile)
- 17-point shared regression: all PASS — auto refresh done + fresh feed timestamps; nav `Home · Free TV · HD · Guide · Favourites`; Free TV screen; HD screen; HD idle DOM churn 0; Guide Back button; Languages menu with Back row; menu Back closes menu only; Back button closes menu first then Guide; Settings idle loop metrics (0 mutations, 0 layouts, 7 ms task / 3 s); no StreamBox sources row on Account/Startup/About; Startup rows exact; Library rows no duplicates; zero JS exceptions.
- Player-mode Quick Guide checked: player “Back to channels” HUD hides, new Guide `‹ Back` is the only top-left control; video preview and Languages/Categories/Day selectors visible.
- Additional checks: Free TV/HD tab navigation and Search day logic (Today vs Tomorrow) from 2.1.14 regression remain working; language selector menu opens; real mouse clicks used for tab/Back/menu checks.

### Windows live updater
- Installed test PC started at 2.1.15 with `autoInstall: true`; after publishing, it checked at 00:00:02 IST on 26 Dec, downloaded the 122,561,139-byte installer by 00:00:26, silently installed it and relaunched as **2.1.16** at 00:01:03 — no prompt. `update-state.json` remains `{"autoInstall":true,...}` and the next poll at 00:01:22 kept it current.

### Android phone (API 24 emulator, release 2.1.14 / code 31)
- Upgrade install 2.1.13 → 2.1.14 over existing data: version code 31, versionName 2.1.14.
- Auto refresh on launch and after background→foreground: `lastRefresh` in `lucifer_prefs.xml` changed from old value 1798203534586 → 1798222233310 (launch finish) → 1798222306203 (foreground refresh).
- Fresh data (`pm clear`) then launch: disclaimer accepted, channels loaded automatically, `lastRefresh` updated, no manual refresh, no fatal exception.
- Settings: Wi-Fi only toggle On→Off, Playback & buffer dialog opens/closes; no crash.
- Guide: TV Guide opens with Back arrow + Languages selector; Languages dialog now shows `Back` and returns to Guide; previous 2.1.13 guide tests remain valid.
- Logcat: no `FATAL EXCEPTION` / AndroidRuntime crash for the app.

### LG webOS TV
- **Not touched** in this cycle. Old TV install remains 0.13.14 at Home; family viewing was not interrupted.
- Static package check of new `Lucifer-AstraX-webOS-0.13.15.ipk`: `appinfo.json` version 0.13.15; bundled `desktop-overlay.js` contains `__vsAutoRefresh` and `vs-qg-back`; build `Success`.

### Android TV / Tizen
- No physical hardware available.
- Android TV 0.13.15 APK built **BUILD SUCCESSFUL**; package `com.vistaar.tv` versionCode 29 versionName 0.13.15, same debug signer `e707a2…`; minified overlay contains `__vsAutoRefresh` and `vs-qg-back`.
- Tizen 0.13.15 WGT built (unsigned); overlay contains both fixes.

### Security review
- Reviewed desktop updater (HTTPS manifest + size + SHA-256 verification), temp installer cleanup paths, remote-server pairing/token gate, IPC surface for new changes. No new exploitable defect introduced or identified in the audited changes.

## Release & artifacts

GitHub release: `updates-20261225-182634` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-182634
Manifests: `updates/latest.json` + `updates/beta.json` (7,939 chars); raw mirror + release manifest verified HTTP 200.
Telegram bot delivery: summary + 5 files + 3 desktop EXE parts, messages 1700–1707.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop | 2.1.16 | `Lucifer-AstraX-Desktop-x64.exe` | 122,561,139 | `e0a14e23192c779bef268c6b00e0a722e0891471326b6bed70b5aee8a2d0cb7f` |
| Android phone | 2.1.14 (code 31) | `Lucifer-AstraX-Phone.apk` | 4,483,812 | `c6348d9df7e2a7400fb61380313549fd464fcf569f8e317f25942099e5d87529` |
| Android TV | 0.13.15 (code 29) | `Lucifer-AstraX-AndroidTV.apk` | 7,081,904 | `4cd0c4d789044e22f4ad9ee0c54c90d172f726ea2f2c5ab033dd82a08534e24c` |
| LG webOS | 0.13.15 | `Lucifer-AstraX-webOS-0.13.15.ipk` | 674,500 | `25e16563fb71db3e8a845af947556bd1adbe2a798a2d318e027487f102ae0359` |
| Samsung Tizen (unsigned) | 0.13.15 | `Lucifer-AstraX-Tizen-0.13.15.wgt` | 834,173 | `629ba637892d5bc106b3e6dec0478cfde8fdc1f9ecf498dc3447b87e6e9e2522` |

Commits: source `d07a1a3`, manifest mirror `77460fa`, docs commit added after (this report). GitHub and GitLab `main` updated; artifacts copied to workspace root, `updates/dist`, Desktop and Downloads.

## Files changed

- `lucifer-astrax/desktop/overlay/desktop-overlay.js` — Guide Back button + menu Back rows, launch auto refresh, Settings loop guard/idempotent writes, row leak fix, immediate Source health row, About Device label, Diagnostics value refresh, preview button churn fix.
- `updates/guide/overlay-quickguide-section.js` — readable Quick Guide source mirror updated for Back controls.
- `lucifer-astrax/desktop/main.cjs` — startup source warm-up forced fresh.
- `lucifer-astrax/desktop/updater.cjs` — temp installer cleanup + installer delete in update script.
- `lucifer-astrax-phone/.../LuciferApp.java` — launch/foreground auto refresh lifecycle.
- `lucifer-astrax-phone/.../data/CatalogRepository.java` — change listeners notification.
- `lucifer-astrax-phone/.../MainActivity.java`, `BrowseActivity.java`, `FavouritesActivity.java` — automatic repaint on refresh completion + listener lifecycle.
- `lucifer-astrax-phone/.../EpgActivity.java` — Back button in Languages/Categories dialogs.
- Version bumps: `lucifer-astrax/desktop/package.json` + lock, `lucifer-astrax/app/build.gradle.kts`, `lucifer-astrax-phone/android/app/build.gradle`, `updates/tv-app-build.cjs`; regenerated Android TV assets.
- `updates/notes.json`, README/updates README/CHANGELOG/this report.
