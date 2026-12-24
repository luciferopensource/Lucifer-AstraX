# Lucifer AstraX 2.1.5 — StreamBox Uploaded-Video Downloads

Released: 2026-12-24
Versions: phone **2.1.5 (code 22)** · Windows **2.1.5** · Android TV / LG webOS / Samsung Tizen **0.13.5 (code 19)** · webOS helper service **0.13.5**

## What's changed

### Download button for uploaded / seekable videos
StreamBox and Free TV feeds sometimes host uploaded movies or other on-demand videos (HLS VOD playlists or direct files) that are not tagged as VOD and are listed like live channels. The player can seek them because they are finite uploads, not live streams.

- **Desktop / TV overlay (`updates/tvpro/overlay-tvpro2-section.js`):**
  - Added `tp2PlaybackSeekable()` which inspects the active player bridge: it rejects live streams (Shaka `isLive()`, hls.js `live`/`levelDetails.live`), requires a finite positive `video.duration` and checks that the seekable range spans the media instead of a small live window.
  - Added `tp2Downloadable(meta)` combining static VOD metadata with runtime seekability.
  - The player HUD Download button is now shown and the download action is allowed for either static VOD titles or any seekable uploaded video on Windows desktop.
- **Android phone (`PlayerActivity.java`):**
  - Added `isSeekablePlayback()` and `isDownloadablePlayback()` using ExoPlayer's `isCurrentMediaItemLive()` and finite duration.
  - The Download button visibility is refreshed when playback becomes `STATE_READY`; the download action accepts static VOD titles or detected seekable uploaded videos.
  - Short clips with a finite duration are also detected; live streams remain excluded.

### Robust HLS detection while saving
- **Windows (`lucifer-astrax/desktop/main.cjs`):** added `sniffHlsUrl()`. When a URL does not end in `.m3u8`/`.m3u`, the downloader probes headers and the first bytes (using a small Range request) for `Content-Type: *mpegurl*` or an `#EXTM3U` header. Such links are now saved as assembled `.ts`/`.mp4` files instead of raw playlist text. Tokenised or extensionless StreamBox links are covered.
- **Android phone (`DvrRecorder.java`):** added `looksLikeHls()` which probes the `Content-Type` header and peeks at the first bytes for `#EXTM3U` before choosing HLS segment download versus direct file download.

### Where downloads are saved
- **Windows desktop:** `Downloads\Lucifer AstraX\` (`app.getPath('downloads') + '\Lucifer AstraX'`). Open it from **TV & Desktop Controls → Open downloads folder**, or from Explorer. The player shows the filename on completion.
- **Android phone:** app-specific external storage `Android/data/com.luciferopensource.iptv/files/Movies/Lucifer AstraX/Downloads/` (`getExternalFilesDir(DIRECTORY_MOVIES)` + `Lucifer AstraX/Downloads`). No storage permission is required. View, play or delete files inside the app from **Settings → Recordings & Downloads**.
- **Android TV / LG webOS / Samsung Tizen:** downloads and DVR storage remain unavailable on TV builds by design; use the Windows desktop app or Android phone.
- **Unchanged limits:** DRM / ClearKey, license-protected, DASH and encrypted HLS streams are refused; only clear/free streams are saved.

## Verification

### Windows desktop (Electron dev build + CDP)
- Opened a local M3U test channel **Uploaded Movie Test** (category `Movies`, no VOD metadata; URL `https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8`, an HLS VOD upload). The static VOD check was false, but runtime playback detection reported `duration = 634.584 s`, `seekable.end = 634.584 s`, and the HUD Download button appeared (`display: ""`) within ~0.6 s of opening the player.
- **Extensionless HLS download test:** `http://127.0.0.1:8123/stream` served `Content-Type: application/vnd.apple.mpegurl` with two clear segments and no `.m3u8` extension. Download completed as `HLS_Test_Movie_...ts` (35 bytes) containing `SEGZERO-0123456789SEGONE-abcdefghij`, confirming header sniffing and segment assembly.
- **Extensionless direct download test:** `http://127.0.0.1:8123/video` served `Content-Type: video/mp4`. Download completed as `Direct_Test_...mp4` (23 bytes) matching the source payload.
- `npm run dist:win` produced NSIS x64 installer 2.1.5 (122,102,240 bytes).

### Android phone
- `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL** (8m 57s).
- `aapt dump badging`: `com.luciferopensource.iptv`, `versionCode='22'`, `versionName='2.1.5'`, label `Lucifer AstraX`.
- `apksigner verify --print-certs`: signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (release key preserved).
- APK size: 4,453,652 bytes. Phone UI was not emulator-tested this cycle; verification is compile, metadata and signing.

### Android TV
- `node updates\build-androidtv.cjs 0.13.5 --build` — **BUILD SUCCESSFUL** (1m 15s); staged Chrome-52-compatible web assets include the updated overlay detection logic.
- `aapt dump badging`: `com.vistaar.tv`, `versionCode='19'`, `versionName='0.13.5'`, label `Lucifer AstraX`; `apksigner` signer digest `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1` (same debug key).

### LG webOS / Samsung Tizen
- `node updates\build-tv-ipk.cjs 0.13.5` → `Lucifer-AstraX-webOS-0.13.5.ipk` (637,854 bytes), `ares-package` **Success**, package `com.luciferopensource.iptv.webos`, helper service 0.13.5.
- `node updates\build-tv-wgt.cjs 0.13.5` → `Lucifer-AstraX-Tizen-0.13.5.wgt` (774,700 bytes, unsigned), package `LuciferOpenSrc.LuciferTV`.
- Real LG TV / Samsung TV hardware verification is not available in this environment.

## Release & artifacts

GitHub release: `updates-20261224-131253` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-131253
Manifests: `updates/latest.json` + `updates/beta.json` (6,392 chars); raw and release manifest URLs verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.5 (code 22) | `Lucifer-AstraX-Phone.apk` | 4,453,652 | `ca4cdabb6489ea3c252a0e3e16941743ddb57ee6e27959c05cbdb32241177bce` |
| Windows desktop | 2.1.5 | `Lucifer-AstraX-Desktop-x64.exe` | 122,102,240 | `5e8b124797287c39f089a8ecf93c9a5873eb9adfe81bd79842294161b22b01ed` |
| Android TV | 0.13.5 (code 19) | `Lucifer-AstraX-AndroidTV.apk` | 7,102,734 | `7f76a66155993fe58df0c644fd5705b39d4ab6769d3314d06be9778ce952157b` |
| LG webOS | 0.13.5 | `Lucifer-AstraX-webOS-0.13.5.ipk` | 637,854 | `05ef59d7d19417f915a203b1bb645424c70692dffd079a29f57d791a91601e6f` |
| Samsung Tizen (unsigned) | 0.13.5 | `Lucifer-AstraX-Tizen-0.13.5.wgt` | 774,700 | `cacc9953f40538527a897a27b6fb4e621a4e63296ca87a5ce3b924b9e4d69069` |

Commits: source + feature + version bumps `3a484e4`, manifest mirror `8956e6e`. Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- Real LG/Samsung TV, physical phone and Android TV hardware verification is not available in this environment; desktop behaviour was verified with Electron + CDP and Android builds with Gradle/aapt/apksigner.
- TV apps receive the updated overlay logic, but saving downloads remains limited to Windows desktop and Android phone.
- Package IDs and signing keys are unchanged (in-place update, data kept); Tizen WGT remains unsigned and requires a Samsung/Tizen certificate profile. Old release `updates-20261224-122244` was pruned by the publish script.
