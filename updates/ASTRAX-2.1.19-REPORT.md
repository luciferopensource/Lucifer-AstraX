# Lucifer AstraX 2.1.19 — One StreamBox sources flow on every device

Released: 2026-12-26
Versions: Windows desktop **2.1.19** · Android phone **2.1.18 (code 35)** · Android TV / LG webOS / Samsung Tizen **0.13.18 (code 32)** · webOS helper service **0.13.18**

Follow-up to feedback that adding a new StreamBox source looked different / was hard to find because PC/TV used `StreamBox sources` → `Playlist Sources` while the phone used `Playlist sources` → `Add source` → `Add playlist source`.

## What changed

### Same wording and flow on all five platforms

| Step | Before | Now (same everywhere) |
|---|---|---|
| Settings row | PC/TV: `StreamBox sources` · Phone: `Playlist sources` | **`StreamBox sources`** |
| Row description | different | **`Add, edit or choose active StreamBox & playlist sources`** |
| Dialog title | PC/TV: `Playlist Sources` · Phone: `Playlist sources` | **`StreamBox sources`** |
| Add button | PC/TV: `Add Source` · Phone: `Add source` | **`Add Source`** |
| Add editor title | `Add Source` / `Add playlist source` | **`Add StreamBox source`** |
| Edit editor title | `Edit Source` / `Edit playlist source` | **`Edit StreamBox source`** |
| Save button (new source) | `Add source` | **`Add Source`** |
| Save button (edit) | `Save changes` | `Save changes` (unchanged) |
| Remove | existing confirmation flow | unchanged |

- **Paths:** Windows/TV: `Settings → Library → StreamBox sources`; Android phone: `Settings → StreamBox sources` or the Home/Browse `Source: …` chip. Both open the same dialog: tick sources to merge, `+ Add Source`, `Edit`, `Remove`, `Reset built-in sources` (phone), `Cancel` / `Apply`.
- **Accepted inputs (same on all):** M3U / M3U8 / PHP / JSON playlist URL, `streambox://open/…` link or a 32-character StreamBox token.
- **Phone input polish:** the link field in `Add StreamBox source` now starts **empty** with the hint `https://... .m3u | .m3u8 | .php | streambox://open/... or 32-character token` (previously it contained a pre-filled `https://` text, so typing/pasting a token required deleting it first). This matches the PC/TV editor (empty input + placeholder).
- No change to fetching, playback, active-source selection or stored data layout. Existing source lists and custom links keep working.

## Testing (all run by the assistant)

- **Windows/shared UI (staged dev Electron 2.1.19, CDP):** new `updates/tests/pc-sources.cjs` **8/8 PASS**
  - Settings → Library row is `StreamBox sources` with the unified description and value `All Sources`.
  - Clicking opens dialog titled `StreamBox sources` with `Add Source`, lead text, Cancel/Apply.
  - `Add Source` opens editor titled `Add StreamBox source` with 2 inputs and `Add Source` button.
  - Filled title `QA Source` + 32-char token → saved; appears in the source list, `__vistaarSourceApi.list()` and `localStorage` (`vistaar.desktop.sources.v1`).
  - `Edit` opens `Edit StreamBox source` with `Save changes`; Cancel returns.
  - `Remove` (double confirm) deletes the test source and restores the baseline 7-source list; Cancel closes; no JS exceptions.
  - `updates/tests/pc-regression.cjs` **16/16 PASS** after the change.
- **Android phone 2.1.18 (code 35), API 24 emulator (adb + uiautomator):** **14/14 PASS**
  - Home/Settings load; Settings shows `StreamBox sources` with the unified description, old `Playlist sources` name gone.
  - Tap row → dialog titled `StreamBox sources` with `Add Source` / `Apply` / `Close`.
  - `Add Source` → editor titled `Add StreamBox source`, 2 inputs, empty link field with new hint.
  - Enter title `QA Source` + 32-char token → Save → source appears at the end of the list (`ID: qa-source`); verified in `shared_prefs/lucifer_prefs.xml` (`sources.v1` contains `QA Source`).
  - `Reset built-in sources` → confirm → `QA Source` removed, built-ins (JioTv Plus, PlugX ×4, Airtel, Zee) kept; Settings value back to `All Sources`.
  - Home `Source: …` chip opens dialog titled `StreamBox sources`; no app FATAL exception.
  - `aapt dump badging`: `com.luciferopensource.iptv versionCode='35' versionName='2.1.18'`.
- **TV packages static checks:** Android TV 0.13.18 code 32 `BUILD SUCCESSFUL`; webOS 0.13.18 IPK `Success` (package `com.luciferopensource.iptv.webos`, appinfo 0.13.18); Tizen 0.13.18 WGT unsigned (config.xml 0.13.18); shared staged overlay contains the unified strings and is included in each package.

## Release & artifacts

GitHub release: `updates-20261226-055029` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-055029
Manifest mirror commit: `3cf4a28`; raw + release manifest HTTP 200 (6,443 chars).
Telegram: summary + 5 files + 3 desktop parts, messages 1763–1770.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop | 2.1.19 | `Lucifer-AstraX-Desktop-x64.exe` | 122,568,208 | `fb4ec21d0e0a2d430c3d8d07b469a92377d6c3d761d283ccb1025f37a98c0395` |
| Android phone | 2.1.18 (code 35) | `Lucifer-AstraX-Phone.apk` | 4,493,345 | `43d2b1689a3d0ce090b36ad4ed87760c9d2e9f9789d6051ade20702718e6f023` |
| Android TV | 0.13.18 (code 32) | `Lucifer-AstraX-AndroidTV.apk` | 7,090,859 | `5d781c168e6af920c053b9f7e54b3c313ed1d5b17be1443237d43d9b290dd663` |
| LG webOS | 0.13.18 | `Lucifer-AstraX-webOS-0.13.18.ipk` | 680,406 | `04edbd3e80f3f40901d235fb99c608e303c1026987cab6578545a3108847891e` |
| Samsung Tizen (unsigned) | 0.13.18 | `Lucifer-AstraX-Tizen-0.13.18.wgt` | 842,043 | `b713be9c35b9c4cb0ad305f938904843bda01884dbda3c04e2ffd66dd57e0ab6` |

## Files changed

- `lucifer-astrax/desktop/overlay/desktop-overlay.js` — dialog/editor titles, save button and row description aligned to the unified wording.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/SettingsActivity.java` — row renamed to `StreamBox sources` + unified description.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/ui/Dialogs.java` — dialog/button/editor titles unified; add-source link field starts empty with shared placeholder.
- `lucifer-astrax-phone/android/app/build.gradle` — 2.1.18 (code 35).
- `lucifer-astrax/desktop/package.json` — 2.1.19.
- `lucifer-astrax/app/build.gradle.kts`, `updates/tv-app-build.cjs` — 0.13.18 (code 32).
- `updates/tests/pc-sources.cjs`, `updates/tests/README.md` — source flow automation.
- `updates/notes.json`, `README.md`, `updates/README.md`, `CHANGELOG.md`, manifests, `SHA256SUMS.txt`, this report.

## Still pending

Physical LG TV install (TV untouched on 0.13.14 per instruction; published 0.13.18 has the unified source flow + Free TV/HD/Guide nav), real Android TV / Tizen hardware, signing certificates, and the remaining feature backlog (XMLTV custom EPG, Mini Guide in player, Sources tab + Sources (N) comparison, phone landscape/tablet + Android 14/15 edge-to-edge, Settings search/reset-all, full localization, etc.).
