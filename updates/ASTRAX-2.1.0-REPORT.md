# Lucifer AstraX 2.1.0 — DVR & VOD Downloads, Playback Diagnostics, Data Saver & Accessibility

Released: 2026-12-24
Versions: phone **2.1.0 (code 17)** · Windows **2.1.0** · Android TV / LG webOS / Samsung Tizen **0.13.0 (code 14)** · webOS helper service **0.13.0**

## Delivered features

### Android phone (2.1.0, code 17, `com.luciferopensource.iptv`)
- **DVR recording & VOD downloads (clear/free streams only)** — `data/DvrRecorder.java`
  records live streams (direct MP4/WebM/MKV streaming or followed clear HLS: MPEG-TS segments to `.ts`, fMP4 maps to `.mp4`) and downloads VOD titles. Files are stored in the app's `Movies/Lucifer AstraX/Recordings` and `Movies/Lucifer AstraX/Downloads` folders. `restriction()` refuses ClearKey/DRM, license URLs, DASH (`.mpd`), and encrypted HLS (`#EXT-X-KEY`) with a clear message; progress/errors are written to the shared diagnostics log.
- **Player HUD controls** — `PlayerActivity` adds a **Record** button (clear live streams; stops and finalizes on second tap, cancels on channel switch/destroy) and a **Download** button for VOD-style channels (`.mp4`/`.webm`/`.mkv`/`.mov` style active stream). Both reuse the same recorder with separate folder/extension rules.
- **Recordings & Downloads manager** — `DvrActivity` (Settings → Recordings & Downloads) groups DVR recordings and VOD downloads, shows date/size, opens files in the device video player via `FileProvider` (`update_paths.xml` adds `external-files-path` media dirs), and deletes with confirmation.
- **Playback diagnostics ("Channel kyu nahi chal raha?")** — `DiagnosticsActivity` is reachable from Settings → Diagnostics and from the **Diagnose** button on the player error panel. It runs native checks: transport/network policy, HTTP status with plain-language hints, DNS lookup, TLS handshake + certificate/cipher/expiry, HLS playlist summary, DRM/ClearKey key detection, and recent playback logs. **Copy logs** copies the full report to the clipboard. The error panel's Diagnose button uses a theme-aware chip (visible in light and dark themes).
- **Update channel** — Settings → Update channel (Stable / Beta). `Prefs.updateChannel()` selects `updates/beta.json` for Beta; the updater reads the matching manifest.
- **Data & network (`NetworkPolicy`)** — **Data saver** caps video to 480p on mobile data; **Wi-Fi only** blocks playback on mobile data and shows a dialog with Wi-Fi settings / Cancel / Turn off Wi-Fi only; **Mobile data quality cap** (Off / 480p / 720p / 1080p) is applied through Media3 `TrackSelectionParameters.setMaxVideoSize/setMaxVideoBitrate` (Data saver overrides to 480p). The player logs the applied cap to diagnostics.
- **Accessibility & captions** — **Larger text** (125%), **High contrast** palette, **Captions on by default** (player applies the caption preference when playback starts), plus a **voice search microphone** in `SearchActivity` using `RecognizerIntent.ACTION_RECOGNIZE_SPEECH` (request 991) with a graceful "not available on this device" fallback.
- **Settings polish** — value column capped at 118dp with single-line ellipsis fixing the oversized-row layout bug; fixed separator dots in profile/parental/language labels; new rows: Recordings & Downloads, Diagnostics, Update channel, Data saver / Wi-Fi only / Mobile data quality cap, Accessibility & captions.
- Keeps 2.0.0: Profiles (Family/Personal/Kids), Parental Lock & Kids Mode, 6-language UI, Powerful Search, Favourites folders/groups, Playback Polish, EPG, Smart Source Failover, Source Health, Backup QR, Phone Remote & Sync.

### Windows desktop (2.1.0, `com.vistaar.desktop`)
- **Playback diagnostics (`vistaar:diagnose`)** — `main.cjs` runs Node.js checks: DNS lookup, TLS protocol/cipher/certificate/issuer/expiry, HTTP status with redirects and plain-language hints (401/403/404/458/5xx), HLS playlist analysis (variants/segments/VOD vs live/maps/encryption), DRM/ClearKey key count, license URL and DASH detection. Rendered by the overlay diagnostics screen deck with recent logs.
- **Copy logs** — new `vistaar:copy-text` IPC (main `clipboard.writeText`) exposed as `vistaarDesktop.copyText`; overlay diagnostics prefers it before browser clipboard/execCommand, so copying always works in Electron and shows a "Logs copied" toast.
- **VOD & HLS download (`vistaar:download-start` / `-cancel` / events)** — Download button in the player HUD for VOD titles on desktop saves clear streams into `Downloads\Lucifer AstraX`: direct MP4/WebM/MKV/MOV/TS streaming and HLS assembly (MPEG-TS segments to `.ts`, fMP4 maps to `.mp4`). DRM/ClearKey/DASH/license/encrypted HLS are refused. Single-dot timestamp filenames (`yyyyMMddHHmmss`), progress/cancel events, toast feedback, and an **Open downloads folder** controls row.
- **DVR recording timer** — TV & Desktop Controls adds a DVR recording timer selector (Off / 15 / 30 / 60 min) that auto-stops system-tray WebM recording after the chosen duration.
- **Update channel** — TV & Desktop Controls row toggles Stable ↔ Beta; main persists it via `updater.cjs` (`getChannel`/`setChannel`) and checks the beta manifest for Beta builds.
- **Accessibility & captions** — High contrast (`html.vs-high-contrast`), Larger text (`html.vs-large-text` ~120%), Captions on by default (playback section reads `__luciferTvPro.captionsDefault()`), all persisted in TV & Desktop Controls.
- **Diagnostics HUD button** in the web player + player error panel diagnose hook; shared overlay diagnostics screen registered as `vsdiagnostics`.
- Fixed diagnostic text separators (middle dots) in main-process reports and download toasts.

### Android TV (0.13.0, code 14, `com.vistaar.tv`) / LG webOS (0.13.0, `com.luciferopensource.iptv.webos`) / Samsung Tizen (0.13.0, `LuciferOpenSrc.LuciferTV`)
- **Shared TV build** from `tv-app-build.cjs` (staged web app + overlay, downleveled for Android TV Chrome 52 WebView):
  - **Diagnostics** screen (`vsdiagnostics`) showing channel/stream/DRM/HTTP checks with WebView fetch (CORS permitting), HLS playlist analysis, explicit "WebView cannot inspect DNS directly" note, recent logs, **Copy logs** (Android TV uses the new `AndroidTV.copyToClipboard` JS bridge; webOS/Tizen use navigator.clipboard / execCommand fallback). Entry via a **Diagnostics** row in TV & Desktop Controls and the player HUD **Diagnose** button.
  - **Update channel** (Stable / Beta) in TV & Desktop Controls; `tv-updater.js` honors `localStorage['lucifer.tv.update.channel']` and fetches `updates/beta.json` for Beta.
  - **Accessibility rows** — High contrast, Larger text (~120%) and Captions on by default; playback section honors captions default.
- **Android TV** keeps 0.12.0 features (voice search, Watch Next on Android 8+, decoder/tunneled playback, native quick zapping) and bumps app version/user-agent to 0.13.0 with `MainActivity.copyToClipboard`.
- **webOS/Tizen** keep quick zapping, recents/mini player, Profiles/Parental Lock/Kids Mode, 6-language UI, EPG, failover, remote/sync. VOD download and DVR timer remain desktop-only; phone hosts downloads/recording.

## Verification

### Android phone (emulator `lucifer_api24`, API 24, rooted adbd, real Jio/StreamBox catalog)
- Installed final `app-release.apk` over 2.0.0 (code 17 over 16): package data kept, profiles/PIN preserved.
- **DVR**: recorded a clear 3-segment HLS VOD catch-up (`Test_20261224-102406.ts`, 196,608 bytes exact), recorded live HLS for ~4 min (`TestLive_...ts.part` grew to 354 MB), stopped via Record button (toast "Finishing recording…", finalized `TestLive_20261224-102528.ts`, 354,536,228 bytes). DRM/ClearKey channel recording was refused with the DRM/ClearKey explanation toast.
- **Download**: `TestVOD_20261224-103015.mp4` saved in `Downloads/` exactly 1,228,800 bytes (1.2 MB source) with "Downloaded … · 1.2 MB" toast.
- **Recordings & Downloads**: `DvrActivity` lists 2 recordings and 1 download (338.1 MB / 192 KB / 1.2 MB) with Play/Delete; Play button height aligned with Delete.
- **Diagnostics**: live DNS (`jiotvmblive.cdn.jio.com → 167.82.58.144, …`), TLS handshake/cert, HTTP 404 hint, HLS 7-segment playlist, DRM/ClearKey OK, logs; Copy logs toast "Logs copied"; page now starts at the top (fixed focus auto-scroll).
- **Data & network**: Data saver On + mobile cap 720p + Wi-Fi only On tested. With Wi-Fi disabled and mobile data enabled, opening a channel showed "Wi-Fi only is on" dialog with Wi-Fi settings / Cancel / Turn off Wi-Fi only; "Turn off Wi-Fi only" proceeded to playback over mobile data. Player log showed `cap=480p` and `[network] Mobile data cap 480p (max 1200 kbps) · Mobile data` (Data saver overrides 720p). Network restored afterwards.
- **Update channel** switched Stable → Beta (Settings label "Beta").
- **Accessibility**: Larger text (125%) applied and Settings reflowed; High contrast applied (white background, black text, stronger outlines); Captions on by default toggled On; voice search mic in Search showed "Voice search is not available on this device" fallback on the emulator (no speech recognizer).
- **Error panel**: shows Retry + Diagnose buttons side by side (Diagnose now visible in light theme).

### Windows desktop (Electron dev instance, CDP on port 9333, test profile)
- Diagnostics against a live HLS channel rendered 7 cards: Channel, Stream, DNS, TLS, HTTP 200, HLS playlist (5 variants), DRM/ClearKey OK; Copy logs showed "Logs copied" and the full report was read back from the Windows clipboard (via `vistaar:copy-text`).
- VOD/HLS downloads via `vistaarDesktop.downloadStart`: `Test_VOD_20261224051521.mp4` (1,228,800 bytes) and `Test_HLS_20261224051524.ts` (196,608 bytes) in `C:\Users\shank\Downloads\Lucifer AstraX` with single-dot timestamps and "·" messages.
- TV & Desktop Controls screen shows new rows: Update channel (Stable), High contrast, Larger text, Captions on by default, DVR recording timer.
- `npm run dist:win` produced the NSIS installer 2.1.0 (122,168,518 bytes).

### Android TV (emulator `lucifer_api24`, API 24; app 0.13.0 code 14)
- Installed `app-debug.apk` (7,144,380 bytes) over 0.12.0; WebView loaded overlay at version `0.13.0` with `AndroidTV.copyToClipboard` bridge exposed.
- TV & Desktop Controls contained new rows: Update channel, High contrast, Larger text, Captions on by default, Diagnostics (plus existing Android TV decoder/tunneled/voice/Watch Next/quick-zap rows).
- Tapping Update channel switched to Beta and persisted in `vistaar.desktop.tvpro.v1`; High contrast + Larger text added `vs-high-contrast` / `vs-large-text` classes to `<html>` and toggled back cleanly.
- Tapping Diagnostics opened `vsdiagnostics`: cards for Channel (News 360 · Telugu · JIOTV PLUS), Stream (DASH), DNS note, DRM/ClearKey (2 keys embedded), HTTP 403 from WebView fetch, and logs; Copy logs showed "Logs copied" with no errors in logcat.

### LG webOS / Samsung Tizen packages
- `node updates\build-tv-ipk.cjs 0.13.0` → `Lucifer-AstraX-webOS-0.13.0.ipk` (670,014 bytes), ares-package `Success`, package `com.luciferopensource.iptv.webos`, helper service `0.13.0`.
- `node updates\build-tv-wgt.cjs 0.13.0` → `Lucifer-AstraX-Tizen-0.13.0.wgt` (868,468 bytes, unsigned), package `LuciferOpenSrc.LuciferTV`.
- Real LG TV / Samsung TV hardware verification is not available in this environment (same limitation as previous releases).

## Artifacts

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---|---|
| Android phone | 2.1.0 (code 17) | `Lucifer-AstraX-Phone.apk` | 4,555,236 | `de6e076e75f34d733d843f67347a3e8cfbba5a964b523883b46368b5d88f9d34` |
| Windows desktop | 2.1.0 | `Lucifer-AstraX-Desktop-x64.exe` | 122,168,518 | `4b38a832219dacf67083fd00d7afb266186bb86ede0299e8c5ee61bd226e2047` |
| Android TV | 0.13.0 (code 14) | `Lucifer-AstraX-AndroidTV.apk` | 7,144,380 | `b56d2a46734ddbdc6579265efd28052e36b3a1b7e5e8ae1eb470933e74dd0fd4` |
| LG webOS | 0.13.0 | `Lucifer-AstraX-webOS-0.13.0.ipk` | 670,014 | `ac466a3372920b45614f0dea45ceb3d1604eb59075b56ebeeb7e645c951ae30b` |
| Samsung Tizen (unsigned) | 0.13.0 | `Lucifer-AstraX-Tizen-0.13.0.wgt` | 868,468 | `7040c009f8172dbb44dccc5af3f924467d35acd7ee0721b635c929c62f3e7472` |

`updates/latest.json` (and `updates/beta.json`) contains the same five platforms with download URLs at the latest GitHub release; `SHA256SUMS.txt` lists the five artifact hashes.

## Release & repository

- GitHub release: `updates-20261224-091554` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-091554 (assets: `latest.json`, `Lucifer-AstraX-Phone.apk`, `Lucifer-AstraX-Desktop-x64.exe`, `Lucifer-AstraX-AndroidTV.apk`, `Lucifer-AstraX-webOS-0.13.0.ipk`, `Lucifer-AstraX-Tizen-0.13.0.wgt`). The previous `updates-20261224-040412` release was pruned by the publish script.
- Raw manifest mirrors (verified HTTP 200): `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json` (9,358 chars) and `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/beta.json`; release manifest `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json` (9,358 chars).
- Source: GitHub `luciferopensource/Lucifer-AstraX` and GitLab `luciferopensource/Lucifer-AstraX` `main`, release commit `0b342f1` ("Release 2.1.0: DVR & VOD downloads, playback diagnostics, data saver & accessibility"); manifest mirror commit `307b2bf`.
- Telegram delivery: release note + phone/TV APKs, webOS IPK and Tizen WGT documents + 7 screenshots sent to the update channel (message IDs 1527–1538); the 122 MB desktop EXE is linked from the release page because it exceeds the bot upload limit.
- Local delivery mirrors: workspace root, `updates/dist`, `C:\Users\shank\OneDrive\Desktop` and `C:\Users\shank\Downloads` hold the same artifacts.

## Limitations / notes
- DVR recording/download refuses DRM/ClearKey/license-protected, DASH, and encrypted HLS (`#EXT-X-KEY` with non-NONE method) streams by design.
- TV & Desktop Controls on non-desktop platforms (Android TV/webOS/Tizen) do not expose VOD download or the DVR recording timer; those are desktop/phone features.
- WebView diagnostics on TV cannot inspect DNS or TLS certificates directly; the screen states this and shows HTTP/HLS/DRM checks plus recent logs.
- Tizen WGT is unsigned and must be signed with a Samsung/Tizen certificate profile before installing; Tizen widgets still cannot host the inbound LAN remote server.
- The old repository `luciferopensource/Lucifer-Open-Source` deletion remains blocked by token permissions (no `delete_repo`/admin scope).
- No physical Android phone, Android 8+ TV or LG/Samsung TV is available; phone and Android TV verification used the API 24 emulator, and desktop used the Electron dev build with CDP automation.
