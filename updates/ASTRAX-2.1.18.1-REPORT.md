# Lucifer AstraX 2.1.18.1 — Phone bottom navigation: Free TV, HD and Guide on every screen

Released: 2026-12-26
Versions: Windows desktop **2.1.18** (unchanged) · Android phone **2.1.17 (code 34)** · Android TV / LG webOS / Samsung Tizen **0.13.17 (code 31)** (unchanged)

Follow-up to the 2.1.18 cycle after feedback that the Android phone bottom bar only carried **Guide** while Free TV and HD were only Home-screen chips.

## What changed (Android phone 2.1.17 / code 34)

- **Six-tab bottom navigation on every phone screen:** `Home · Free TV · HD · Guide · Favourites · Settings` (replacing the previous 4 tabs Home / Guide / Favourites / Settings). Every screen that calls `BaseActivity.addBottom(...)` now shows all six destinations: Home, Browse/Free TV/HD, Guide, Favourites, Settings, Search, View All, Collections, Profiles, Parental, Appearance, Remote.
- **Icons + compact labels:** new `ic_free_tv.xml` (live TV / play glyph) and `ic_hd.xml` (HD badge) drawables; tab icons 21dp, labels 9sp with tight padding so all six tabs (icon + label) fit inside a 360dp-wide phone without truncation. Tab items are 108px wide at 320dpi and stay inside the 0..720px screen (verified from UI hierarchy + screenshots).
- **Free TV and HD tabs open the existing shortcut screens:**
  - `Free TV` → `BrowseActivity` with `EXTRA_SHORTCUT="free"` → title **Free TV**, subtitle `Direct playlist URL sources · N channels`.
  - `HD` → `BrowseActivity` with `EXTRA_SHORTCUT="hd"` → title **HD Channels**, subtitle `HD / 4K channels · N channels`.
  - `Ui.openShortcut(a, mode)` launches/reorders the single `BrowseActivity` with `FLAG_ACTIVITY_REORDER_TO_FRONT`; `BrowseActivity.onNewIntent()` updates the intent and recreates only when the mode changes, so switching Free TV ↔ HD reuses the same screen and refreshes the highlighted tab. Home's Free TV / HD chips call the same helper and remain as quick shortcuts.
- **Active tab highlight:** Home tab is active on MainActivity; Free TV tab on Free TV mode; HD tab on HD mode; Guide on EpgActivity; Favourites on FavouritesActivity; Settings on Settings and its sub-screens (Appearance, Collections, Profiles, Parental, Remote). Browse (normal), Search and View All keep no tab highlighted as before.
- All 2.1.16 features stay intact (Universal Search recent searches, Watch later, Downloads & recordings manager with live progress/background downloads, save-location picker). Package ID, signing key and data unchanged.

## Other devices

- **Windows desktop 2.1.18, Android TV / webOS / Tizen 0.13.17** already render the shared top navigation `Home · Free TV · HD · Guide · Favourites` (Guide visible even without Jio sign-in; verified again by `pc-regression.cjs` top-nav check and present in the staged web bundle copied into Android TV / webOS / Tizen packages). No rebuild was needed for them in this follow-up; the release manifest reuses the same 2.1.18 / 0.13.17 packages.
- **Physical LG TV** was not touched (still on 0.13.14 per instruction) — its installed version predates the 0.13.15+ top navigation; the published 0.13.17 webOS/Tizen/TV packages already contain Free TV, HD and Guide.

## Testing (API 24 Android emulator)

- `phone-nav-test` (adb UI automation on 2.1.17 code 34): **24/24 PASS**
  - Home shows all six bottom tabs in order with bounds inside the screen: Home@x80, Free TV@x192, HD@x304, Guide@x416, Favourites@x528, Settings@x640 (each 108px wide, 108px tall).
  - Free TV tab → `BrowseActivity` "Free TV · Direct playlist URL sources · 1460 channels"; six tabs still visible.
  - HD tab from Free TV → `BrowseActivity` "HD Channels · HD / 4K channels · 158 channels" (in-place mode switch).
  - Guide tab from HD → `EpgActivity` (TV Guide with Back, Reminders, Search, Languages, categories, days); six tabs visible.
  - Free TV tab from Guide → Free TV screen; Home tab → MainActivity.
  - Favourites tab → FavouritesActivity; Settings tab → SettingsActivity; Guide tab from Settings → EpgActivity; Home tab from Guide → MainActivity.
  - No app FATAL exception in logcat.
- Screenshots reviewed (`phone-nav-home`, `phone-nav-freetv`, `phone-nav-hd`, `phone-nav-guide`): icons + labels legible, active tab pill on Home / HD respectively, no clipping.
- Search screen smoke: six tabs present above the keyboard; tapping HD tab from Search opens HD Channels; Home tab returns to MainActivity.
- `aapt dump badging`: `com.luciferopensource.iptv versionCode='34' versionName='2.1.17'`.

## Release & artifacts

GitHub release: `updates-20261225-235349` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-235349
Manifest mirror commit: `605436d`; raw + release manifest HTTP 200 (6,934 chars).
Telegram: summary + 5 files + 3 desktop parts, messages 1745–1752.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop (unchanged) | 2.1.18 | `Lucifer-AstraX-Desktop-x64.exe` | 122,568,432 | `057fee9d9b7c7301962814e77309b1255f96ef8c1ad02cab5309c785170eb071` |
| Android phone (NEW) | 2.1.17 (code 34) | `Lucifer-AstraX-Phone.apk` | 4,493,361 | `67a146aa3555a3eb4518478480a455f3ec1a0153f6374c4b0b3564b5f0f33edc` |
| Android TV (unchanged) | 0.13.17 (code 31) | `Lucifer-AstraX-AndroidTV.apk` | 7,090,859 | `f37b85bcbe863c6b36904a818d6fe616503c75fec27f656a3dae4635c39086b7` |
| LG webOS (unchanged) | 0.13.17 | `Lucifer-AstraX-webOS-0.13.17.ipk` | 680,404 | `04c8f4778d4c7a3b015921e4ff205a8d9bf78a3e70033f5029036fad530afda8` |
| Samsung Tizen (unsigned, unchanged) | 0.13.17 | `Lucifer-AstraX-Tizen-0.13.17.wgt` | 842,038 | `c1348b9eb4735a45bcb08c900d675afef20b38bd68edff079cdf6011536928d9` |

## Files changed

- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/ui/Ui.java` — 6-tab bottom bar, icon-only fallback sizing, `openShortcut`, active-state handling.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/BrowseActivity.java` — `shortcutMode()` getter + `onNewIntent()` mode switching.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/MainActivity.java` — Home chips reuse `Ui.openShortcut`.
- `lucifer-astrax-phone/android/app/src/main/res/drawable/ic_free_tv.xml`, `ic_hd.xml` — new tab icons.
- `lucifer-astrax-phone/android/app/build.gradle` — phone version 2.1.17 (code 34).
- `updates/notes.json`, `README.md`, `updates/README.md`, `CHANGELOG.md`, this report, manifests/SHA256SUMS.

## Still pending

Same larger backlog as `updates/ASTRAX-2.1.18-REPORT.md` (XMLTV custom EPG, Mini Guide in player, Sources tab + Sources (N) comparison, Settings search/reset-all, full localization, phone landscape/edge-to-edge, physical TV install, real TV/Tizen hardware tests, signing certificates, etc.).
