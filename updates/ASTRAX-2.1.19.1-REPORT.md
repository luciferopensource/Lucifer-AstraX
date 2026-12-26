# Lucifer AstraX 2.1.19.1 — Phone custom download/recording folder via file manager (SAF)

Released: 2026-12-26
Versions: Windows desktop **2.1.19** (unchanged) · Android phone **2.1.19 (code 36)** · Android TV / LG webOS / Samsung Tizen **0.13.18 (code 32)** (unchanged)

Follow-up to feedback that Android `Downloads & recordings → Change location` only offered Internal (app) storage / SD card / Public Downloads. It now lets you pick **any folder yourself in the file manager, including creating a new folder**.

## What changed (Android phone 2.1.19 / code 36)

- **New location option:** `Downloads & recordings → Change location` lists **`Custom folder… — choose or create a folder in the file manager`** alongside App storage (default), SD card volume(s) and Public Downloads (Android 9 and older).
- **System file manager picker (Storage Access Framework):**
  - Choosing it opens Android's system picker (`ACTION_OPEN_DOCUMENT_TREE`). Browse anywhere on internal storage / SD card, use the overflow menu **New folder** to create a folder (e.g. `AstraX Custom`), open it and press **SELECT**.
  - The app takes a persistable read/write URI permission (`takePersistableUriPermission`) so the folder stays usable after restarts; the choice is stored in prefs (`downloadLocation=custom`, `downloadTreeUri`).
  - The location card shows the human readable path, e.g. **`Internal storage / AstraX Custom`** with **`Custom folder (picked in file manager) · new downloads and recordings save here`**.
- **Direct writes into the custom folder (`SafStore`, `DvrRecorder`):**
  - New `data/SafStore.java` wraps `DocumentsContract` (create document, open output stream, rename, delete, list children, describe tree).
  - Direct and HLS downloads/recordings create a `.part` document in the picked folder, stream into it, then rename it to the final filename on completion; cancel/error deletes the part document. This uses the SAF provider rather than raw file paths, so it is compatible with scoped storage on Android 10–15 too.
  - If the picked folder is missing/unwritable, the download fails with a clear message ("Custom folder is not writable. Change the save location.").
- **Manager UI (`DvrActivity`):**
  - In custom mode files are listed under **`CUSTOM FOLDER FILES`** with size/time, **Play** (content URI opened with the right video MIME + grant) and **Delete** (confirmation → `DocumentsContract.deleteDocument`).
  - Active transfers section (progress %, size, speed, elapsed, time left, Cancel) is unchanged and works in custom mode as well.
  - App storage / SD card / Public Downloads behaviour is unchanged.
- **Other devices:**
  - **Windows 2.1.19** already lets you pick or create any folder via the native Windows folder dialog (Download manager → **Change folder** / TV & Desktop controls → **Download folder**) — no change needed.
  - **Android TV / LG webOS / Samsung Tizen 0.13.18:** TV apps do not store downloads, so download location is not applicable there — packages unchanged.
- No change to package IDs, signing keys, DRM restrictions (DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked), or other data.

## Testing (self-run on Android API 24 emulator)

- **Build:** `gradlew assembleRelease` BUILD SUCCESSFUL; `aapt dump badging`: `com.luciferopensource.iptv versionCode='36' versionName='2.1.19'`.
- **Picker flow (UI automation + screenshots):**
  - Settings → Downloads & recordings → Change location dialog shows App storage, **Custom folder…**, SD card and Public Downloads options.
  - Tapping **Custom folder…** opens `com.android.documentsui` (system file manager). Opened Internal storage, used ⋮ → **New folder**, entered `AstraX Custom`, OK — picker opened the new folder — tapped **SELECT**.
  - App returned to Downloads & recordings showing `Internal storage / AstraX Custom` + `Custom folder (picked in file manager)`.
  - Prefs verified via root: `downloadLocation=custom`, `downloadTreeUri=content://com.android.externalstorage.documents/tree/primary%3AAstraX%20Custom`.
- **Real download into custom folder (local HTTP server on host `10.0.2.2:9470`, injected test VOD, app network blocked except host, same method as earlier download tests):** **15/15 PASS**
  - Search → test VOD → Watch → Download: a `.part` file appeared inside `/storage/emulated/0/AstraX Custom/` while downloading; leaving the player kept it running.
  - Manager showed location card and, on completion, `CUSTOM FOLDER FILES` → `AstraX_Custom_Test_20261226-123238.mp4 · 5.7 MB` with Play / Delete.
  - On disk: final file `6,000,000` bytes, correct final `.mp4` name, no `.part` left.
  - Delete → confirmation `Delete file?` → file removed from the folder and list (`uiHasFile=false`, folder empty).
  - No app FATAL exception in logcat. Screenshot reviewed (location card + file row look correct).
- **Note:** emulator is API 24; SAF (`DocumentsContract`) is the same API used under scoped storage on Android 10–15, but a real Android 14/15 emulator/device run is still pending (system image download needed).
- Emulator test state cleaned afterwards: host firewall rule removed, injected catalogue cache/folder removed, location reset to App storage.

## Release & artifacts

GitHub release: `updates-20261226-070336` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-070336
Manifest mirror commit: `6d10b52`; raw + release manifest HTTP 200 (6,720 chars).
Telegram: summary + 5 files + 3 desktop parts, messages 1778–1785.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop (unchanged) | 2.1.19 | `Lucifer-AstraX-Desktop-x64.exe` | 122,568,208 | `fb4ec21d0e0a2d430c3d8d07b469a92377d6c3d761d283ccb1025f37a98c0395` |
| Android phone (NEW) | 2.1.19 (code 36) | `Lucifer-AstraX-Phone.apk` | 4,495,873 | `1ddbe2e250b7541379b4faf26de0661793f26275e9acdc58420ed11d0b891fb0` |
| Android TV (unchanged) | 0.13.18 (code 32) | `Lucifer-AstraX-AndroidTV.apk` | 7,090,859 | `5d781c168e6af920c053b9f7e54b3c313ed1d5b17be1443237d43d9b290dd663` |
| LG webOS (unchanged) | 0.13.18 | `Lucifer-AstraX-webOS-0.13.18.ipk` | 680,406 | `04edbd3e80f3f40901d235fb99c608e303c1026987cab6578545a3108847891e` |
| Samsung Tizen (unsigned, unchanged) | 0.13.18 | `Lucifer-AstraX-Tizen-0.13.18.wgt` | 842,043 | `b713be9c35b9c4cb0ad305f938904843bda01884dbda3c04e2ffd66dd57e0ab6` |

## Files changed

- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/data/SafStore.java` — new SAF tree storage helper.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/data/DvrRecorder.java` — SAF output stream branch, `.part` → final rename, cleanup, error messages.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/data/Prefs.java` — `downloadTreeUri` getter/setter.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/DvrActivity.java` — Custom folder option, `ACTION_OPEN_DOCUMENT_TREE` picker + persistable permission, custom location card, custom folder file list with Play/Delete.
- `lucifer-astrax-phone/android/app/build.gradle` — phone 2.1.19 (code 36).
- `updates/notes.json`, `README.md`, `updates/README.md`, `CHANGELOG.md`, manifests, `SHA256SUMS.txt`, this report.

## Still pending

Same remaining backlog: Android 14/15 emulator/device verification (image download), physical LG TV install (still untouched on 0.13.14), real Android TV / Tizen hardware, signing certificates, XMLTV/M3U custom EPG source, Mini Guide in player, Sources tab + per-channel Sources (N) comparison, Settings search/reset-all, full localization, etc.
