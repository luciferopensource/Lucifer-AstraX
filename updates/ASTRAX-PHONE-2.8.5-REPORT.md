# Lucifer AstraX Phone 2.8.5 (code 57) — Swipe between tabs (Home → Free TV → HD → Guide → Favourites → Settings)

Released: 2026-12-30
Versions: Android phone **2.8.5 (code 57)** · Windows desktop **2.8.7 (unchanged)** · Android TV / LG webOS / Samsung Tizen **0.18.7 (unchanged)**

## Feature request

On mobile, a horizontal swipe should move through the bottom-bar tabs: **Home → Free TV → HD → …** and the opposite swipe should go back (**HD → Free TV → Home**).

## What changed (phone app)

### 1. Horizontal tab swipe (`BaseActivity.java` + `ui/BottomNav.java`)

- New **`BottomNav.handleSwipe(Activity, dir)`**: builds the same tab list as the bottom bar (Home → Jio TV when signed in → Free TV → HD → Guide → Favourites → Settings), finds the active tab (BrowseActivity uses `shortcutMode()`; general Browse counts as Free TV), and opens the next tab (`dir = +1`, finger swiped right-to-left) or previous tab (`dir = -1`, finger swiped left-to-right) using the existing `Ui.start` / `Ui.openShortcut` paths.
- Slide transition: custom `res/anim/tab_in_right.xml`, `tab_out_left.xml`, `tab_in_left.xml`, `tab_out_right.xml` (220 ms translate, decelerate) via `overridePendingTransition` — next tab slides in from the right / old one exits left; previous tab slides in from the left / old one exits right.
- First tab (Home) swiping right and last tab (Settings) swiping left are no-ops.
- **`BaseActivity.dispatchTouchEvent`** observes touches on the five main tab screens only (MainActivity, BrowseActivity, EpgActivity, FavouritesActivity, SettingsActivity); other screens (Player, Search, Appearance, Parental, dialogs, etc.) are untouched.
- Gesture criteria: single pointer, duration ≤ 850 ms, horizontal distance ≥ max(64 dp, 16% of screen width), |dx| > 1.6 × |dy|, vertical movement ≤ 110 dp. The ACTION_UP is swallowed so the view under the finger doesn't receive a stray click; the tab switch is posted right after; haptic feedback (when Haptics is enabled) on switch.
- **Safe exclusions** (swipe starting on these is ignored so existing controls still work): bottom navigation bar itself (tagged `vs-bottom-nav`), `HorizontalScrollView` (channel shelves, category/day chips), horizontal `RecyclerView`, `AbsSeekBar` sliders, native `IosSwitch` controls, EPG timeline `EpgGridView`, `ViewPager`, WebView, SwitchCompat/Slider; multi-touch cancels the gesture.
- Vertical scrolling / pull-to-refresh is unaffected (direction ratio check).

### 2. What's New sheet (`Dialogs.java`)

- Items updated for phone 2.8.5: **Swipe Tabs** (first), iOS Slide Switches (including player subtitle Bold/Outline/Drop shadow), Hotstar Digital Playlist, Next-Gen Tools. Shown once per installed version (2.8.5).

### 3. Unchanged features kept

- iOS slide switches everywhere on phone (Settings 11 rows, Appearance 5 + Liquid Glass, Parental Lock, EPG auto-switch, player dialogs) and native `IosSwitch` rows for player subtitle Bold / Outline / Drop shadow (from 2.8.4).
- Built-in Hotstar Digital Playlist (`Sources` migration `sourcesPlugxV3`), Next-Gen Suite and Watch Party.
- Same package `com.luciferopensource.iptv`, same signing key, same user data.

## Verification on a real Android emulator (release APK, API 28, 720×1280)

Installed the signed release APK (`adb install -r`) on AVD `lucifer_api28`, cleared app data, launched fresh (accepted disclaimer + What's New 2.8.5), then ran `scratch/tests/phone-swipe-tabs-285.cjs` using `adb shell input swipe` and `uiautomator`/`dumpsys`:

| Check | Result | Evidence |
|---|---|---|
| Fresh launch reaches Home; What's New 2.8.5 shows Swipe Tabs | PASS | screenshot `phone-swipe-285/00-whats-new-285.png` |
| Vertical scroll on Home does not switch tabs | PASS | stayed `.MainActivity` |
| Swipe right on Home (first tab) | PASS | stayed `.MainActivity` |
| **Home → Free TV** (swipe left) | PASS | `.BrowseActivity` title "Free TV" |
| **Free TV → HD** (swipe left) | PASS | `.BrowseActivity` title "HD Channels" / "HD / 4K channels · 175 channels" |
| **HD → Free TV** (swipe right) | PASS | title "Free TV" |
| **Free TV → Home** (swipe right) | PASS | `.MainActivity` |
| HD → Guide (swipe left) | PASS | `.EpgActivity` |
| Guide → Favourites (swipe left) | PASS | `.FavouritesActivity` |
| Favourites → Settings (swipe left) | PASS | `.SettingsActivity` |
| Settings → swipe left (last tab boundary) | PASS | stayed `.SettingsActivity` |
| Settings → Favourites → Guide → HD → Free TV → Home (reverse) | PASS | all activities/titles matched |
| **Total** | **17/17 passed** | `scratch/test-artifacts/phone-swipe-285-results.json` |

Screenshots (720×1280): `scratch/test-artifacts/phone-swipe-285/` — `00-whats-new-285.png`, `01-home.png`, `02-freetv.png`, `03-hd.png`, `04-freetv-back.png`, `05-home-back.png`, `06-guide.png`, `07-favourites.png`, `08-settings.png`, `09-home-final.png`.

Notes:
- With a Jio account signed in, the bottom bar (and therefore swipe order) includes the **Jio TV** tab between Home and Free TV; fresh install (not signed in) order is Home → Free TV → HD → Guide → Favourites → Settings as tested.
- On the Guide screen, swipes starting on the horizontally-scrolling EPG timeline grid scroll the timeline; swipe from the header/selector area to change tabs (the test verified this path).
- APK: 48,988,114 bytes, SHA-256 `8ff07ff695b85e3244192b947643104be4a845cd9dcf6109912265373a5ec445`, `aapt`: versionCode 57 / versionName 2.8.5 / `com.luciferopensource.iptv`, `apksigner` cert SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (unchanged). Physical phone not tested; emulator is API 28 x86.

## Release & artifacts

GitHub release: `updates-20261230-164656` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261230-164656
Manifest: `updates/latest.json` = `updates/beta.json` (7,787 chars, SHA-256 `f0ecfe8ac033a4ce0526138182c9fea078fa947452a13a6587d96281e82a9093`), mirrored to GitHub main as commit `89e4a93`; source/docs commit follows it on GitHub + GitLab `main`. Old release `updates-20261230-155901` removed automatically.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | **2.8.5 (code 57)** | `Lucifer-AstraX-Phone.apk` | 48,988,114 | `8ff07ff695b85e3244192b947643104be4a845cd9dcf6109912265373a5ec445` |
| Windows desktop (unchanged) | 2.8.7 | `Lucifer-AstraX-Desktop-x64.exe` | 122,810,021 | `01d1145468168fa5d94fd05ee530217fa8bcdc7bdf568687377086d7a79c99cd` |
| Android TV (unchanged) | 0.18.7 (1807) | `Lucifer-AstraX-AndroidTV.apk` | 7,480,139 | `929df3959d4170fcd5aa54681b5cd2787c4f2addb96fc7c535f1b23cc7b5595c` |
| LG webOS (unchanged) | 0.18.7 | `Lucifer-AstraX-webOS-0.18.7.ipk` | 932,664 | `8f3a32879e21c3015ecf6e2599f38efdbb29b466021e6f0e9cd88cca2f40e803` |
| Samsung Tizen (unchanged) | 0.18.7 | `Lucifer-AstraX-Tizen-0.18.7.wgt` | 1,160,220 | `708684754ce69bc800d86c4e2fb151e8247a28476a6cbf659b2e9b7f7a7fa096` |

GitHub asset digests/sizes match. Local copies + `SHA256SUMS.txt` updated in workspace root, `updates/`, Desktop and Downloads (phone APK replaced; latest/beta manifests updated).

## Limits

- Swipe switching only applies to the five main bottom-bar tab screens; on Guide the EPG timeline grid keeps horizontal swiping for time scrolling; horizontal shelves/chips keep horizontal scrolling; switches/sliders keep their own drag gestures.
- Physical phone not tested this cycle; tested on the Android API 28 emulator (release APK). Jio TV tab appears in the swipe order only when signed in (not exercised on the fresh emulator profile).
- Desktop 2.8.7 / TV 0.18.7 packages are unchanged from the previous release; real LG TV remains on 0.18.5 (not touched). DRM/ClearKey/DASH/encrypted-HLS download/recording stays blocked; Windows installer and Tizen WGT unsigned; package IDs / signing keys / user data unchanged.
