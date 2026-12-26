# Changelog

All notable changes to **Lucifer AstraX** are recorded here. Entries are derived from repository evidence: the release reports in [`updates/`](updates/), package metadata, the manifest files and the published Git history.

The suite uses a coordinated release number alongside per-platform versions:

- **Lucifer AstraX release number** — desktop/overall release line (`1.x`, `2.x`).
- **Android phone** — `com.luciferopensource.iptv`, versioned independently.
- **Android TV, LG webOS and Samsung Tizen** — shared TV release line `0.x`.
- **Windows desktop** — Electron application version.

Dates use ISO 8601 (`YYYY-MM-DD`) and reflect release dates recorded in release IDs or reports. Pre-AstraX releases (`0.1`–`0.4`) of the upstream frontend are recorded in [`lucifer-astrax/CHANGELOG.md`](lucifer-astrax/CHANGELOG.md).

## [0.13.19] - 2026-12-26 (TV live test + player HUD hover fix)

**Platform versions:** Windows desktop **2.1.19** (unchanged) · Android phone **2.2.1 (code 38)** (unchanged) · Android TV **0.13.19 (code 33)** · LG webOS **0.13.19** · Samsung Tizen **0.13.19** (unsigned WGT).

Report: [`updates/ASTRAX-0.13.19-REPORT.md`](updates/ASTRAX-0.13.19-REPORT.md).

### Fixed

- **Player HUD "Back to channels" hover/focus contrast (TV/web shared bundle):** hovering the button with the Magic Remote (or focusing it) produced a white pill with near-white text, leaving the label unreadable. The close button now uses an explicit white pill with dark text and no hover lift/shadow, matching the other HUD controls.

### Verified live on the physical LG webOS TV (0.13.18 sweep, then 0.13.19 final)

- 0.13.18 live sweep: Home, top tabs, unified Search (typing ABP -> 9 results, guide scan, recents), Free TV / HD lists, Quick Guide (preview video, languages English 190, categories News 301, day Tomorrow, Clear All, Most Popular, For You, favourite toggle restored, future programme dialog + reminder set/remove, Blue-key EPG search dialog), Favourites folder dialog, Settings (Appearance, Startup, Account, About, Check for updates, Playback & buffer, UI Language, Diagnostics, Free TV & StreamBox, Home categories, Languages, Source health, TV & Desktop Controls, Profiles & Parental Lock, Phone Remote & Sync, StreamBox sources Add Source/Cancel), live HLS playback, HUD option dialogs (Quality, Subtitles, Aspect, Buffer, Sleep, Recent channels), mini player restore, mute/unmute, Diagnose, Ch+/Ch- zap, digits channel tuning, Red-key Guide from player. Issue found: Back-to-channels hover contrast.
- 0.13.19 final live suite on the same TV: **16/16 PASS** (Home 0.13.19, top pills, Search, Free TV, HD, Guide with preview video, Back closes Guide, live playback ready/playing, OK shows HUD, **Back-to-channels hover white bg rgb(245,246,248) + dark text rgb(10,13,18)**, Red-key Guide focused on playing channel, Back keeps playback, Back to Free TV, Gear Settings, Check for updates reports up to date 0.13.19, zero JS exceptions). Screenshot reviewed; test recents cleaned and TV left on Home.

### Artifacts

- Android TV 0.13.19 (code 33): `Lucifer-AstraX-AndroidTV-0.13.19.apk`, 7,090,899 bytes, SHA-256 `ef5a6f72c0a6743b06c4886562ad8b263d8f4c1f8d3dcd5a19ab12b5bfac26ba`, aapt confirms versionName 0.13.19 / versionCode 33, apksigner debug cert SHA-256 `e707a295...`.
- LG webOS 0.13.19: `Lucifer-AstraX-webOS-0.13.19.ipk`, 680,422 bytes, SHA-256 `677dd1422ae13ac3f14bde3a9454de749f5143f9a8e0fcbb623bd32557902783`.
- Samsung Tizen 0.13.19: `Lucifer-AstraX-Tizen-0.13.19.wgt`, 842,071 bytes, SHA-256 `628b33ea04e1a289de1683955efca70ab8970a74d16f5515e00d2f42f4ce3435` (unsigned).
- Phone 2.2.1 and desktop 2.1.19 packages unchanged. Package IDs, signing keys and user data unchanged; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.
- Limits: Android TV 0.13.19 / Tizen 0.13.19 were built from the same verified bundle but not re-run on an emulator/Tizen hardware for this CSS-only change; remote input was via debug-socket key/pointer events, not physical button presses.

## [2.2.1] — 2026-12-26 (phone audio language fix)

**Platform versions:** Windows desktop **2.1.19** (unchanged) · Android phone **2.2.1 (code 38)** · Android TV / LG webOS / Samsung Tizen **0.13.18 (code 32)** (unchanged).

Release: `updates-20261226-131057` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-131057). Report: [`updates/ASTRAX-2.2.1-REPORT.md`](updates/ASTRAX-2.2.1-REPORT.md).

### Fixed

- **Saved audio language now plays on first open (multi-audio channels):** on channels such as Cartoon Network HD+ Hindi, the saved Hindi audio could be selected yet stay silent until the user tapped English and then Hindi again. Saved track preferences are now re-applied on first READY with the fully resolved track groups, re-applied whenever the available track structure changes (HLS/DASH multi-audio groups arriving or refreshing), and a missing/stale audio override is cleared so default audio always plays until the saved track appears.
- **Real re-selection on first READY:** matching audio overrides are cleared and set again (Media3: a real `TrackSelectionParameters` change instead of an ignored identical override; mpv: `aid=auto` → `aid=<id>`), resetting a silent audio renderer.
- **Robust audio key matching:** exact `language|title` key first, then language-code fallback (`hi` ↔ `hin`, `it` ↔ `ita`, etc.) and title fallback, so old/current preferences saved by Media3 or mpv (`it|Italian` vs `it|`) still resolve. Diagnostics log records which audio preference was applied or fell back to auto.

### Verified

- Multi-audio HLS test stream (English default + Italian): saved Italian preference applied on **first fresh open** on Media3 (APK 2.2.1, API 24: Audio dialog `Italian ✓`, `Audio: mp4a.40.2 · it`, Italian group selected, READY) and on mpv (API 28: `Italian ✓` on first open, audio out audiotrack, 2 audio tracks); English ↔ Italian manual switching and per-channel persistence work on both.
- VOD core regression suite on the 2.2.1 APK: **41/41 PASS**.
- Signed APK: same certificate, package `com.luciferopensource.iptv`, version 2.2.1 (38), size **48,801,941 bytes**, SHA-256 `cfebabe0459b8a3d5f17fe9f573a8c76221c4a8b94f4d9ee8b26fb2a67133f674`.
- Includes all 2.2.0 features (redesigned player UI, Media3 + libmpv engine abstraction, shared volume, swipe seek, gesture settings, diagnostics, PiP). Other platform packages byte-identical; physical LG TV untouched (0.13.14); DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## [2.2.0] — 2026-12-26 (phone player upgrade)

**Platform versions:** Windows desktop **2.1.19** (unchanged) · Android phone **2.2.0 (code 37)** · Android TV / LG webOS / Samsung Tizen **0.13.18 (code 32)** (unchanged).

Release: `updates-20261226-110050` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-110050). Report: [`updates/ASTRAX-2.2.0-REPORT.md`](updates/ASTRAX-2.2.0-REPORT.md).

### Added

- **Engine abstraction + real libmpv:** `PlaybackEngine` contract with `Media3Engine` (ExoPlayer 1.4.1: HLS, DASH, ClearKey, StreamBox headers/token) and `MpvEngine` (native `dev.jdtech.mpv:libmpv:0.5.1` AAR — arm64-v8a, armeabi-v7a, x86, x86_64; mpv v0.40.0-dirty / FFmpeg n7.1.1). `MpvSupport` runtime availability probe; `TrackLabels` shared track naming/keys; `TextureView` video surface for correct control/popup layering.
- **Engine settings & fallback:** `Settings → Player engine` with **Auto** (default: Media3 preferred, mpv only as an eligible fallback for decode/parse failures), **Media3**, and **mpv** (Android 8.0+ only); Auto-fallback toggle; last-used engine memory; real Engine diagnostics; Troubleshooting. mpv ineligible for DASH/ClearKey (Auto uses Media3; manual mpv shows a clear gate message when fallback is off). Changing engine while playing offers controlled restart from the kept position (Restart now / Later).
- **Premium overlay player UI:** subtle top info (title, category/HD, red LIVE prefix, NOW/NEXT guide strip + programme progress line, favourite, watch later, back); compact circular glass centre controls (play/pause + ±10 s for video or prev/next for live); slim bottom strip (thin seek bar for video or LIVE pill, speaker, quality, audio, subtitles, aspect, More). Old oversized panel and permanent volume row removed. New `Ui.playerGlass()` control surface follows the existing Liquid Glass master toggle.
- **More sheet (long-press or ⋮):** playback speed 0.5×–2× (video), Player engine, Engine diagnostics, Troubleshooting, sleep timer, Picture-in-Picture (Android 8+), record, download, retry, fullscreen.
- **Shared volume everywhere:** speaker tap mute/unmute, long-press anchored volume popup (slider + %), hardware volume keys (intercepted for the player, popup feedback), D-pad up/down, keyboard +/−/M, mouse wheel (`ACTION_SCROLL`), vertical right-half swipe; one persisted 0–100 % volume model shared by both engines.
- **Gestures:** single tap controls toggle; double-tap left/right seek ±10 s; **horizontal swipe left/right seeks** (120 s across the screen) with indicator + progress bar and a “Live stream — seeking unavailable” message on live streams; vertical left = brightness / right = volume; long-press = More. `Settings → Player gestures` toggles double-tap seek, vertical swipe and horizontal swipe seek. Keyboard: Left/Right arrows ±10 s, Space/Enter/Media play-pause, F fullscreen, M mute.
- **Live vs VOD polish:** live streams hide seek/speed, show LIVE badge/pill and channel prev/next; VOD/catch-up keep speed, resume prompt, audio/subtitle/quality overrides; diagnostics report LIVE for non-seekable streams even when HLS exposes an internal duration.

### Verified

- API 24 (Android 7.0 x86) signed release: Media3 VOD core **41/41** (final APK), live HLS **10/10** (final APK), menus/diagnostics/engine/speed/sleep **45/45**, engine switch from paused state **11/11**, Settings **29/29**, gesture toggle enforcement **9/9**; mpv option correctly shown as unavailable (Android 8.0+ required).
- API 28 (Android 9 x86) signed release: real mpv VOD suite **29/29** (mpv v0.40.0-dirty, FFmpeg n7.1.1, audiotrack, H.264/AAC, swipe/double-tap/arrow seek, shared volume, audio-track select, quality/aspect/speed, engine round-trip mpv ↔ Auto with position kept); Auto fallback Media3 → mpv on MPEG-PS (fallback count 1, real `ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED`); mpv live HLS; DASH/ClearKey gating with fallback ON and OFF; Settings mpv dialog; Picture-in-Picture pinned window.
- Signed APK: apksigner v2 verified, same certificate (`1e3fcd06…`), package `com.luciferopensource.iptv`, version 2.2.0 (37), minSdk 24, native code for 4 ABIs, size **48,801,453 bytes**, SHA-256 `cfeacb980e4d997506d0c0c5576868895b239ed831bd16a37ea406746906f323`.
- Physical ARM phone/hardware and mouse-wheel input were not available here; details and limits in the report.

### Unchanged

- Desktop 2.1.19 and Android TV / LG webOS / Samsung Tizen 0.13.18 packages are byte-identical. Package IDs, signing keys and user data unchanged; physical LG TV untouched (0.13.14); Tizen WGT/Windows installer still unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording still blocked.

## [2.1.19.1] — 2026-12-26 (phone follow-up)

**Platform versions:** Windows desktop **2.1.19** (unchanged) · Android phone **2.1.19 (code 36)** · Android TV / LG webOS / Samsung Tizen **0.13.18 (code 32)** (unchanged).

Release: `updates-20261226-070336` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-070336). Report: [`updates/ASTRAX-2.1.19.1-REPORT.md`](updates/ASTRAX-2.1.19.1-REPORT.md).

### Added

- **Phone custom download/recording folder (file manager picker):** `Downloads & recordings → Change location` now offers **Custom folder… — choose or create a folder in the file manager**. Opens Android's SAF picker (`ACTION_OPEN_DOCUMENT_TREE`) to browse anywhere, create a new folder and select it; persistable read/write permission stored in prefs (`downloadTreeUri`).
- **SAF writing/listing/deleting:** `DvrRecorder` streams downloads/recordings into the picked folder (`.part` document → final rename, cancel/error cleanup) via new `SafStore`; `DvrActivity` shows the picked path (`Internal storage / AstraX Custom` + `Custom folder (picked in file manager)`) and lists `CUSTOM FOLDER FILES` with Play / Delete; active transfers unchanged.

### Verified

- API 24 emulator (2.1.19 code 36): created `AstraX Custom` in the system file manager picker (New folder → SELECT), prefs `downloadLocation=custom` + `downloadTreeUri` confirmed; injected test VOD downloaded 6,000,000 bytes into the picked folder (`.part` observed, final `.mp4` listed, 5.7 MB row with Play/Delete); Delete removed it from folder + list; **15/15 PASS**, no app FATAL.
- Windows 2.1.19 / TV 0.13.18 packages unchanged (Windows already has Change folder/New folder; TV apps don't store downloads). Physical TV untouched (0.13.14).

## [2.1.19] — 2026-12-26

**Platform versions:** Windows desktop **2.1.19** · Android phone **2.1.18 (code 35)** · Android TV / LG webOS / Samsung Tizen **0.13.18 (code 32)**.

Release: `updates-20261226-055029` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-055029). Report: [`updates/ASTRAX-2.1.19-REPORT.md`](updates/ASTRAX-2.1.19-REPORT.md).

### Changed

- **Unified StreamBox sources flow (PC / Android TV / webOS / Tizen / Android phone):** Settings row, dialog, buttons and editor titles now match on every device — `StreamBox sources` → `StreamBox sources` dialog → `+ Add Source` → `Add StreamBox source` / `Edit StreamBox source` (Add Source / Save changes). Phone's old `Playlist sources` / `Add playlist source` / `Add source` labels are gone.
- **Phone add-source link field** now starts empty with the shared placeholder (`https://... .m3u | .m3u8 | .php | streambox://open/... or 32-character token`) instead of pre-filled `https://` text, matching the PC/TV editor.

### Verified

- PC CDP: `pc-sources.cjs` **8/8** (row wording, dialog title, Add Source, editor, QA Source saved in list + localStorage, Edit title, Remove restores baseline, Cancel, no JS exceptions) and `pc-regression.cjs` **16/16**.
- Android 2.1.18 (code 35) API 24 emulator: source flow **14/14** (Settings row renamed, dialog `StreamBox sources`, `Add Source`, editor `Add StreamBox source` with empty link field, title + 32-char token saved & verified in `lucifer_prefs.xml`, Reset built-in sources removes QA Source and keeps 7 built-ins, Home Source chip opens same titled dialog, no FATAL).
- Builds: desktop 2.1.19 NSIS; phone 2.1.18 code 35; Android TV 0.13.18 code 32 BUILD SUCCESSFUL; webOS 0.13.18 IPK Success; Tizen 0.13.18 WGT unsigned. Physical TV untouched (0.13.14).

## [2.1.18.1] — 2026-12-26 (phone follow-up)

**Platform versions:** Windows desktop **2.1.18** (unchanged) · Android phone **2.1.17 (code 34)** · Android TV / LG webOS / Samsung Tizen **0.13.17 (code 31)** (unchanged).

Release: `updates-20261225-235349` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-235349). Report: [`updates/ASTRAX-2.1.18.1-REPORT.md`](updates/ASTRAX-2.1.18.1-REPORT.md).

### Added

- **Android phone bottom navigation (6 tabs):** `Home · Free TV · HD · Guide · Favourites · Settings` on every screen using the bottom bar, with new `ic_free_tv` / `ic_hd` icons and compact 9sp labels that fit a 360dp phone. Free TV and HD open `BrowseActivity` in free / hd shortcut modes; `onNewIntent` switches modes in place and the active tab stays highlighted. Home chips reuse the same shortcut helper.

### Verified

- API 24 emulator (2.1.17 code 34): bottom-nav automation **24/24 PASS** (tabs present and inside screen on Home, Free TV, HD, Guide, Favourites, Settings, Search; Free TV 1460 channels; HD 158 channels; Guide open/return; no FATAL); screenshots reviewed for fit and active highlight.
- PC/TV shared top nav `Home · Free TV · HD · Guide · Favourites` already present and covered by pc-regression 16/16; unchanged packages reused in this release.
- Physical TV untouched (still 0.13.14).

## [2.1.18] — 2026-12-26

**Platform versions:** Windows desktop **2.1.18** · Android phone **2.1.16 (code 33)** · Android TV / LG webOS / Samsung Tizen **0.13.17 (code 31)**.

Release: `updates-20261225-234142` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-234142). Report: [`updates/ASTRAX-2.1.18-REPORT.md`](updates/ASTRAX-2.1.18-REPORT.md).

### Added

- **Universal Search 2.0 recent searches (PC/TV/webOS/Tizen + Android phone):** empty search box shows focusable recent-query chips + Clear; Enter/Search, preview/result open, guide programme open or voice result records the query.
- **Watch later (watchlist):** Home row on shared PC/TV UI and Android phones; toggles on VOD search cards + player HUD (PC/TV), preview sheet + VOD bookmark icon (phone); Android TV Watch Next sync.
- **Windows Download manager:** persistent multi-download history, live progress bar/percent/speed/size/elapsed/time-left, cancel, completed/cancelled/failed cards, Play file, Show in folder, Remove from list, Clear finished, Change folder; Settings row + TV & Desktop controls row + player HUD awareness.
- **Android Downloads & recordings manager:** in-place live active transfer cards (progress bar/percent/size/speed/elapsed/time-left/Cancel), background VOD downloads after leaving the player, saved files Play/Delete, save-location picker (App storage, Public Downloads on Android ≤ 9 with permission, SD card volumes).
- **Automation:** `updates/tests/pc-search-recents.cjs`, `pc-watchlater.cjs`, `pc-downloads.cjs` + updated tests README.

### Changed

- Leaving the player or switching channels detaches an in-progress VOD download instead of cancelling it (phone).
- Player Download button on Windows starts a download or opens the Download manager when that title/downloads are already active instead of cancelling.
- Settings phone row renamed **Downloads & recordings**.

### Fixed

- App route changes reset document scroll so overlays (Quick Guide) no longer open clipped after scrolling Settings to a low row.

### Verified

- Staged Windows/dev 2.1.18 CDP: pc-regression 16/16, search recent 14/14, watch later 12/12, downloads 24/24.
- Android 2.1.16 (code 33) API 24 emulator: recent searches 9/9, Watch later 11/11, Downloads manager + save location 22/22; no app FATAL.
- androidtv 0.13.17 code 31 `BUILD SUCCESSFUL`; webOS 0.13.17 IPK `Success`; Tizen 0.13.17 WGT unsigned; desktop 2.1.18 NSIS built.
- Physical TV untouched (still 0.13.14).

## [2.1.17] — 2026-12-26

**Platform versions:** Windows desktop **2.1.17** · Android phone **2.1.15 (code 32)** · Android TV / LG webOS / Samsung Tizen **0.13.16 (code 30)**.

Release: `updates-20261225-215856` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-215856). Report: [`updates/ASTRAX-2.1.17-REPORT.md`](updates/ASTRAX-2.1.17-REPORT.md).

### Added

- **Android phone Free TV + HD shortcuts:** Home chips open dedicated browse screens filtered to direct playlist URL sources (Free TV) and HD/4K channels (HD), with the usual filters, preview and bottom nav.
- **Remote-focusable Guide Back chip:** Quick Guide chips end with `‹ Back`; Left wraps from Clear All to it and OK closes the Guide. Top-left Back button, menu Back rows and phone dialog Back remain.
- **Automated regression suite:** `updates/tests/pc-regression.cjs` (16 checks) + README; `updates/SIGNING.md` documents Windows/Tizen signing setup (actual certificates still pending).

### Changed

- **Settings initial focus:** opening Settings focuses the first real row (Appearance) instead of Refresh channels.
- **Refresh status:** launch auto-refresh reports a subtle channel-count delta toast only when an existing catalogue changes; first load shows no false delta.
- **Live verified:** PC auto-updated 2.1.16 → 2.1.17 at 03:39:15 IST; installer EXE deleted after install. Android 2.1.15 verified on API 24 emulator (Free TV 1460 channels, HD 158 channels). Physical TV not touched per request.

## [2.1.16] — 2026-12-26

**Platform versions:** Windows desktop **2.1.16** · Android phone **2.1.14 (code 31)** · Android TV / LG webOS / Samsung Tizen **0.13.15 (code 29)**.

Release: `updates-20261225-182634` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-182634). Full audit report: [`updates/ASTRAX-2.1.16-REPORT.md`](updates/ASTRAX-2.1.16-REPORT.md) (13 issues found, 13 fixed, 0 actionable remaining).

### Fixed

- **Guide controls:** shared Quick Guide adds a visible top-left `‹ Back` button and a `‹ Back` row at the top of every Languages / Categories / Day menu (Back closes an open menu first); the Back button no longer exits the whole guide while a menu is open. Android phone Languages/Categories dialogs now have an explicit `Back` button.
- **Automatic source refresh:** shared Windows/TV/web overlay forces a fresh source/StreamBox refresh on every launch (initial load waits, cached feeds stay as offline fallback, catalog and labels repaint). Android phone refreshes on every process start / install / reinstall and on every return to foreground, with change listeners repainting Home / Browse / Favourites automatically. Desktop main-process warm-up now forces fresh sources too.
- **Settings performance & correctness:** eliminated the self-triggering Settings augment loop that rewrote identical values/attributes at ~60 Hz (Settings idle 3 s: 525 mutations + 175 layouts → 0 + 7 ms); StreamBox sources row no longer leaked into Startup / Account / About; Source health row renders immediately; About → Device shows “Windows Desktop” / “Android TV”; Diagnostics row value updates; HD preview favourite button no longer toggles its class every 500 ms.
- **Updater hygiene:** desktop update script deletes its installer after installing; startup cleanup removes old `lucifer-desktop-update-*.exe` / `lucifer-update-*.cmd` older than 10 minutes.
- **Live verification:** PC auto-updated 2.1.15 → 2.1.16 at 00:01:03 IST on 26 Dec with no prompt; Android 2.1.14 verified on API 24 emulator (launch/foreground/fresh-data auto refresh, Guide Back dialog, Settings toggles). Physical TV not touched per request.

## [2.1.15] — 2026-12-25

**Platform versions:** Windows desktop **2.1.15** · Android TV / LG webOS / Samsung Tizen **0.13.14 (code 28)** · Android phone **2.1.13 (code 30, unchanged)**.

Release: `updates-20261225-170043` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-170043). Report: [`updates/ASTRAX-2.1.15-REPORT.md`](updates/ASTRAX-2.1.15-REPORT.md).

### Fixed

- **Free TV restored as its own tab and screen** on Windows, Android TV, LG webOS and Samsung Tizen. The 2.1.12 top-nav patch had dropped Free TV, and the Quick Guide router intercepted `freetv`; `freetv` now navigates normally again and the Quick Guide router only intercepts `guide`.
- **HD kept as the dedicated HD channel list** in the same navigation; top nav is now `Home · Free TV · HD · Guide · Favourites` (plus `Jio TV` when signed in). Guide stays visible when signed out and still opens as an overlay over Home, Free TV, HD or player.
- **Carries forward all 2.1.14 Guide fixes** (day-aware search, single-Escape search close on desktop, outside-click selector menu dismissal) and **2.1.13 desktop auto-install**; live PC update verified 2.1.14 → 2.1.15.
- **Android phone unchanged at 2.1.13** (shared-web top tabs do not apply there); same APK hash and Guide fixes remain.

## [2.1.14] — 2026-12-25

**Platform versions:** Windows desktop **2.1.14** · Android phone **2.1.13 (code 30)** · Android TV / LG webOS / Samsung Tizen **0.13.13 (code 27)**.

Release: `updates-20261225-132049` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-132049). Report: [`updates/ASTRAX-2.1.14-REPORT.md`](updates/ASTRAX-2.1.14-REPORT.md).

### Fixed

- **Quick Guide programme search now honours the selected day** on Windows, Android TV, LG webOS and Samsung Tizen. The search dialog title/subtitle uses the guide's current day and the scan loads that day's EPG instead of always Today (verified on a real LG TV and Windows desktop).
- **Search dialog closes in one Escape/Back press while typing on desktop** — the focused text field now routes Escape to modal close instead of only blurring.
- **Clicking outside an open Languages / Categories / Day selector menu dismisses it** on shared TV/desktop Quick Guide, including chips, grid tiles, legend and pointer clicks.
- **Android phone TV Guide polish:** removed helper hint text hidden behind the floating bottom navigation bar; the subtitle is now day-first and compact with end ellipsis (`Today · 1338 channels`, `Tomorrow · 33/1338 channels`).
- **Windows auto-install verified live:** publishing 2.1.14 with `autoInstall` armed on the test PC made 2.1.13 check, download, verify SHA-256, silently install and relaunch as 2.1.14 with no prompt.

## [2.1.13] — 2026-12-25

**Platform versions:** Windows desktop **2.1.13** · Android phone 2.1.12 (code 29) · Android TV / LG webOS / Samsung Tizen 0.13.12 (code 26).

Release: `updates-20261225-120405` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-120405). Report: [`updates/ASTRAX-2.1.13-REPORT.md`](updates/ASTRAX-2.1.13-REPORT.md).

### Added

- **Windows automatic update install (test mode):** with `"autoInstall": true` in `update-state.json` (or `LUCIFER_AUTO_INSTALL=1`), the desktop updater checks on every launch and every 2 minutes, downloads the newer installer, verifies size and SHA-256, runs NSIS silently and relaunches without the Later/Update prompt. Without the flag, the existing 12-hour prompt flow is unchanged.
- Desktop-only patch; phone/TV artifacts remain 2.1.12 / 0.13.12. Package IDs and signing keys unchanged.

## [2.1.12] — 2026-12-25

**Platform versions:** Android phone 2.1.12 (code 29) · Windows desktop 2.1.12 · Android TV 0.13.12 (code 26) · LG webOS 0.13.12 · Samsung Tizen 0.13.12.

Release: `updates-20261225-114502` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-114502). Report: [`updates/ASTRAX-2.1.12-REPORT.md`](updates/ASTRAX-2.1.12-REPORT.md).

### Changed

- **Guide-first channel browsing:** shared TV/desktop top navigation is now Home · Guide · HD · Favourites (Jio TV stays when signed in); Guide is always visible without a Jio sign-in and opens the Quick Guide grid directly. `freetv` routes open the same guide with live preview background.
- **Android phone:** bottom navigation is now Home · Guide · Favourites · Settings; Guide opens the full TV Guide one tap away. Java compilation uses UTF-8 so programme-dialog punctuation renders cleanly.

### Verified

- Windows Electron/CDP: signed-out top navigation shows Guide; `guide` and `freetv` both open Quick Guide preview mode; OK on focused channel opens full player; programme dialog punctuation clean.
- Android 7.0 API 24 emulator: bottom navigation shows Home/Guide/Favourites/Settings; Guide opens TV Guide with 1,338 channels, selectors, chips, day chips and timeline.
- Phone 2.1.12 release APK and Android TV 0.13.12 APK built with unchanged signing keys; Windows NSIS 2.1.12, LG webOS IPK 0.13.12 and Tizen WGT 0.13.12 built. Real TV/phone hardware unavailable.

### Included

- Includes 2.1.11 direct playlist URL sources and four PlugX JIO defaults, 2.1.10 cosmic logo and all earlier fixes. Package IDs, signing keys and data are unchanged; Tizen WGT remains unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## [2.1.11] — 2026-12-25

**Platform versions:** Android phone 2.1.11 (code 28) · Windows desktop 2.1.11 · Android TV 0.13.11 (code 25) · LG webOS 0.13.11 · Samsung Tizen 0.13.11.

Release: `updates-20261225-104200` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-104200). Report: [`updates/ASTRAX-2.1.11-REPORT.md`](updates/ASTRAX-2.1.11-REPORT.md).

### Added

- **Playlist URL sources:** shared Windows/Android TV/LG webOS/Tizen source manager and native Android phone source manager now accept direct `http(s)` M3U/M3U8/PHP/STB/JSON playlist URLs alongside StreamBox links and 32-character tokens (add, rename, replace link, remove, merge and select).
- **Premium PlugX JIO defaults:** PlugX JIO TV (OTT/NS), PlugX JIO TV (TiviMate), PlugX JIO STB (OTT/NS) and PlugX JIO TV+ STB (TiviMate) are built-in defaults on new installs and added once to existing source lists (`vistaar.desktop.sources.v5` / phone `sourcesPlugxV1`) without duplicating entries or removing custom sources.
- **Playback plumbing:** M3U `#EXTHTTP` headers/cookies, ClearKey `KID:KEY` pairs and `inputstream.adaptive.manifest_type=mpd` are parsed; extensionless TiviMate `/stream` redirects resolve to the final manifest with `__hdnea__` token propagation on Windows, LG webOS, Android TV and phone.

### Verified

- Windows Electron/CDP: all four PlugX feeds parsed (1,304 / 1,275 / 1,201 / 1,160 channels) and Star Gold HD played on each source; TiviMate redirect resolution, source manager add/replace/remove/duplicate guard and old-profile migration to 7 sources tested.
- Android phone API 24 emulator: release 2.1.11 (code 28) installed over 2.1.0 data; 7 sources migrated and persisted; `.live` PlugX OTT feeds loaded 1,304 + 1,201 channels; `.net` endpoints timed out from the emulator network (loaded/resolved on Windows); Airtel upstream 503. Phone playback of the new PlugX channels was not run on physical hardware.
- Android TV APK 0.13.11 (code 25), LG webOS IPK 0.13.11, Tizen WGT 0.13.11 and Windows NSIS 2.1.11 built; phone release signer and Android TV debug signer unchanged. Real TV/phone hardware unavailable.
- Tizen has no local helper proxy; third-party playlist fetch depends on provider CORS headers.

### Included

- Includes 2.1.10 cosmic logo rollout, 2.1.9 Quick Guide overlay and phone guide redesign, 2.1.8 HD detection and all earlier fixes. Package IDs, signing keys and user data are unchanged; Tizen WGT remains unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## [2.1.10] — 2026-12-25

**Platform versions:** Android phone 2.1.10 (code 27) · Windows desktop 2.1.10 · Android TV 0.13.10 (code 24) · LG webOS 0.13.10 · Samsung Tizen 0.13.10.

Release: `updates-20261224-223040` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-223040). Report: [`updates/ASTRAX-2.1.10-REPORT.md`](updates/ASTRAX-2.1.10-REPORT.md).

### Changed

- **New Lucifer AstraX logo everywhere:** cosmic crown-and-orbit **A** emblem with play-button core, wordmark and tagline replaces the old gold icon on Windows (installer/window/taskbar/tray/in-app header/splash), Android phone (launcher/round/adaptive/splash/in-app header), Android TV (launcher icons + TV banner), LG webOS, Samsung Tizen and the shared Windows/TV web UI overlay brand marks.
- Brand assets are generated from `updates/branding/astraX-logo-source.png` by `updates/branding/build-brand-assets.cjs`; old SVG logo sources and old icon files were deleted. Product names, package IDs and signing keys are unchanged; Tizen WGT remains unsigned.

### Included

- 2.1.9 Quick Guide overlay (Windows/Android TV/webOS/Tizen) and redesigned phone TV Guide; 2.1.8 HD tab name-based fix; 2.1.7 StreamBox source recovery/new-link import/Settings scroll/performance cache; 2.1.6 download folder/Home freeze/loading/EPIPE; 2.1.5 seekable StreamBox downloads/HLS sniffing; earlier fixes.

### Notes

- Verified new logo in desktop header (Electron/CDP) and on Android 7.0 API 24 emulator splash + Home header; Android TV banner/icon, webOS and Tizen staged assets inspected. Real TV/phone hardware verification was not available.

## [2.1.9] — 2026-12-25

**Platform versions:** Android phone 2.1.9 (code 26) · Windows desktop 2.1.9 · Android TV 0.13.9 (code 23) · LG webOS 0.13.9 · Samsung Tizen 0.13.9.

Release: `updates-20261224-220010` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-220010). Report: [`updates/ASTRAX-2.1.9-REPORT.md`](updates/ASTRAX-2.1.9-REPORT.md).

### Added

- **Quick Guide overlay (Windows, Android TV, LG webOS, Samsung Tizen):** Guide buttons/tabs and the player Guide button open a bottom-sheet TV guide over live video with Languages / Categories / Day selectors, quick chips (Clear All, Most Popular, For You, favourite channels, top languages and categories), a 2-hour timeline with 30-minute ticks and NOW marker, channel logo rows (number badge, favourite heart) and rounded programme blocks with the focused block in blue and its time range.
- **Colour keys:** Yellow = Set Favourite, Green = For You (favourites + recently watched), Red = jump to Now / open guide from player, Blue = programme Search. On-screen chips and legend give the same actions without colour keys.
- **Phone TV Guide redesign:** EpgActivity/EpgGridView now have Languages / Categories dialogs, quick filter chips, logo tiles with favourite hearts, blue selected/live blocks with time range and a white NOW triangle + line; reminders, search, catch-up and day chips are kept.

### Fixed

- Desktop TV shortcuts (Space/arrows) no longer intercept arrow keys while Quick Guide is open over the player; Home recent strip/mini-player no longer overlap the overlay; EPG dialog punctuation fixed.

### Included

- 2.1.8 name-based HD detection (HD, HD+, FHD, UHD, 4K, 1080p, 720p); 2.1.7 source recovery/new-link import, Settings refresh scroll/focus and metadata cache; 2.1.6 download folder, Home freeze/loading and EPIPE guard; 2.1.5 seekable StreamBox downloads and HLS sniffing; 2.1.4/2.1.3/2.1.2/2.1.1 fixes.

### Notes

- Verified on Windows via Electron/CDP and the phone guide on Android 7.0 API 24 emulator; shared TV build staged as Chrome 52-compatible bundle. Real TV/phone hardware verification was not available. Language filters depend on feed language tags; Most Popular/For You use favourites and recents only (no view tracking). Package IDs and signing keys unchanged; Tizen WGT remains unsigned.

## [2.1.8] — 2026-12-24

**Platform versions:** Android phone 2.1.8 (code 25) · Windows desktop 2.1.8 · Android TV 0.13.8 (code 22) · LG webOS 0.13.8 · Samsung Tizen 0.13.8.

Release: `updates-20261224-211233` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-211233).

### Fixed

- **HD tab empty:** HD channels are now detected from channel names (`HD`, `HD+`, `FHD`, `UHD`, `4K`, `1080p`, `720p`) when StreamBox/M3U feeds omit resolution metadata; flags are applied during feed merge and in HD tab/player list filters. Verified on a 54-channel Zee feed: HD count 0 → 14 HD channels listed in HD tab.

### Included

- Includes 2.1.7 StreamBox source recovery migration, new-link source import, Settings refresh scroll/focus fix and metadata-cache performance fixes; 2.1.6 download folder, Home freeze/loading and EPIPE fixes; 2.1.5 uploaded/seekable downloads and HLS sniffing; 2.1.4/2.1.3/2.1.2/2.1.1 fixes.

### Notes

- Shared web UI/overlay fix applies to Windows and TV web apps; phone APK was rebuilt with the version bump/previous features. Package IDs and signing keys are unchanged; Tizen WGT remains unsigned.

## [2.1.7] — 2026-12-24

**Platform versions:** Android phone 2.1.7 (code 24) · Windows desktop 2.1.7 · Android TV 0.13.7 (code 21) · LG webOS 0.13.7 · Samsung Tizen 0.13.7.

Release: `updates-20261224-182543` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-182543).

### Fixed

- **StreamBox sources restored:** a one-time migration (`vistaar.desktop.sources.v4`) restores missing built-in default sources when a profile was stuck with only Main StreamBox, without duplicating links; existing main/custom entries are kept.
- **New StreamBox link now appears as a source:** pasting a StreamBox link/token in Free TV & StreamBox adds it as a new StreamBox source (saved and loaded immediately) instead of only overwriting the Main source.
- **Settings refresh no longer jumps upward:** Refresh StreamBox feed keeps the Settings scroll position and restores the focused row after the redraw (`vs-settings-rebuilt`).
- **Home / UI performance:** cached channel metadata (`scBuildMetas` signature cache + `tpMetaMap` cache) and skipped Recents work when empty; measured renderer task time dropped ~14× and Home scroll works as soon as channels appear (~1 s on fresh profile).

### Included

- Includes all 2.1.6 changes: changeable Windows download folder, Home freeze fix, fast Home loading with 12 s source timeout and EPIPE console guard; plus 2.1.5 uploaded/seekable StreamBox downloads and HLS sniffing, 2.1.4 logo/viewport, 2.1.3 theme, 2.1.2 EPG and 2.1.1/audit fixes.

### Notes

- The migration restores built-in defaults only; a custom source whose token was lost must be re-added once. Phone native settings/UI were not changed this cycle beyond the version rebuild; shared overlay fixes apply to Windows and TV web UIs. Package IDs and signing keys are unchanged; Tizen WGT remains unsigned.

## [2.1.6] — 2026-12-24

**Platform versions:** Android phone 2.1.6 (code 23) · Windows desktop 2.1.6 · Android TV 0.13.6 (code 20) · LG webOS 0.13.6 · Samsung Tizen 0.13.6.

Release: `updates-20261224-175720` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-175720).

### Added

- **Changeable download folder (Windows desktop):** TV & Desktop Controls → **Download folder** opens the native Windows folder picker; downloads and Open downloads folder use the selected folder immediately. **Reset download folder** returns to the default `Downloads\Lucifer AstraX`. The setting persists in `desktop-settings.json`.
- **Desktop console-pipe guard:** closed stdout/stderr pipes from a terminal or launcher no longer raise the main-process `EPIPE: broken pipe` error dialog.

### Fixed

- **Home freeze after closing a channel:** removed the focus-scope narrowing to the rebuilt Continue watching row (`scope(sec)`) and fixed the `__luciferSourceApi` typo in the hidden-order apply so keyboard, mouse and D-pad navigation keep working across Home when Continue watching / Recently watched rows exist.
- **Home channels not showing at launch:** base Free TV channels now publish immediately while StreamBox sources load in parallel with a 12-second timeout, instead of Home remaining on “Loading your channels…” behind slow resolver requests.
- Includes all 2.1.5 uploaded/seekable video download and HLS detection improvements, 2.1.4 logo/viewport fixes, 2.1.3 theme fixes, 2.1.2 automatic live TV guide and 2.1.1/audit fixes.

### Notes

- Download folder selection applies to Windows desktop VOD downloads; Android phone downloads stay in Settings → Recordings & Downloads, and TV apps do not store downloads. DRM/ClearKey/license/DASH/encrypted HLS remain blocked.
- Package IDs and signing keys are unchanged; Tizen WGT remains unsigned.

## [2.1.5] — 2026-12-24

**Platform versions:** Android phone 2.1.5 (code 22) · Windows desktop 2.1.5 · Android TV 0.13.5 (code 19) · LG webOS 0.13.5 · Samsung Tizen 0.13.5.

Release: `updates-20261224-131253` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-131253).

### Added

- **Uploaded / seekable video download detection:** uploaded movies and other on-demand videos in StreamBox or Free TV feeds that are not tagged VOD now expose the player **Download** action once playback is finite, seekable and non-live (for example HLS VOD playlists or direct files) — on Windows desktop and Android phone.
- **Robust HLS download sniffing:** downloads now detect HLS from `Content-Type` or an `#EXTM3U` header even when the URL has no `.m3u8` extension or carries tokens, saving assembled `.ts`/`.mp4` files instead of raw playlist text.

### Changed

- **Download save locations:** Windows saves to `Downloads\Lucifer AstraX` (open via TV & Desktop Controls → Open downloads folder); Android phone saves in app storage `Movies/Lucifer AstraX/Downloads`, listed under Settings → Recordings & Downloads for play/delete.
- Includes all 2.1.4 logo/viewport fixes, 2.1.3 theme fixes, 2.1.2 automatic live TV guide and 2.1.1/audit fixes.

### Notes

- DRM/ClearKey, license-protected, DASH and encrypted HLS streams remain blocked. TV apps still do not store downloads; save on Windows desktop or Android phone.
- Package IDs and signing keys are unchanged; Tizen WGT remains unsigned.

## [2.1.4] — 2026-12-24

**Platform versions:** Android phone 2.1.4 (code 21) · Windows desktop 2.1.4 · Android TV 0.13.4 (code 18) · LG webOS 0.13.4 · Samsung Tizen 0.13.4.

Release: `updates-20261224-122244` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-122244).

### Changed

- **Professional logo refresh:** new cleaner gold **A** monogram with a subtle astral star inside an obsidian rounded plate; regenerated SVG/PNG brand assets, desktop installer icon, Android phone launcher/round/splash/adaptive icons, Android TV launcher icons and TV banner, LG webOS/Tizen icons and the shared overlay `ASTRAX_MARK_DATA` brand mark.
- **Viewport background sync:** the letterbox area now uses the active screen background (black behind the video player, active theme colour on menus/custom screens) and updates on screen/theme changes — removes the white strip on the right side in Light theme.

### Fixed

- White right-side strip on Player and other dark screens in Light theme.
- Includes all 2.1.3 theme fixes, 2.1.2 automatic live TV guide and 2.1.1/audit fixes.

## [2.1.3] — 2026-12-24

**Platform versions:** Android phone 2.1.3 (code 20) · Windows desktop 2.1.3 · Android TV 0.13.3 (code 17) · LG webOS 0.13.3 · Samsung Tizen 0.13.3.

Release: `updates-20261224-121023` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-121023).

### Fixed

- **Favourites & Collections and Playback Diagnostics theme:** both screens no longer force a hardcoded dark background; they now use the active Light/Dark theme background and text colours. Titles/descriptions are readable in both themes and change immediately when switching theme.
- **Other custom screens:** TV & Desktop Controls, Profiles/Language and Search & Collections now use theme-aware backgrounds, selected-row/chip colours and text contrast. The white strip on the right side (letterbox mismatch between a dark custom screen and the Light theme page) is removed.
- **Diagnostics details:** status badges and the log panel now use theme-aware surfaces and readable light-theme contrast.
- Includes all 2.1.2 automatic live TV guide features and 2.1.1/audit fixes.

## [2.1.2] — 2026-12-24

**Platform versions:** Android phone 2.1.2 (code 19) · Windows desktop 2.1.2 · Android TV 0.13.2 (code 16) · LG webOS 0.13.2 · Samsung Tizen 0.13.2.

Release: `updates-20261224-115155` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-115155).

### Added

- **Automatic live TV guide on every channel:** current programme titles now appear under Home channel cards and in Browse channel rows, and the guide screen and player NOW/NEXT work for Free TV and StreamBox/JioTV channels. A compact EPG index built from Open-EPG, OTT EPG/JioTV, BDIX and IPTV-EPG India sources (`updates/epg/epg-india.json`) is refreshed daily by the **Refresh EPG index** GitHub Actions workflow; the apps fetch it in the background and cache it for six hours.
- **Android phone:** channel cards (Home, Browse, Search, Favourites, View All), the EPG guide and player NOW/NEXT now include Free TV schedule data; the index is cached in the app's files directory.
- **Windows / Android TV / LG webOS / Samsung Tizen:** the shared overlay loads the compact index, decorates channel cards/rows, and extends the guide, reminders and player EPG engine to free-channel keys.
- **EPG tooling:** `updates/epg/build-epg.cjs` and `.github/workflows/epg-refresh.yml`.

### Changed

- Package versions bumped to phone **2.1.2 (code 19)**, desktop **2.1.2** and TV **0.13.2 (code 16)**; package IDs and signing keys unchanged (in-place updates, data kept).
- Includes all 2.1.1 fixes (Recent channels bar close/Back, See all focus restore, branding and audit hardening).

## [2.1.1] — 2026-12-24

**Platform versions:** Android phone 2.1.1 (code 18) · Windows desktop 2.1.1 · Android TV 0.13.1 (code 15) · LG webOS 0.13.1 · Samsung Tizen 0.13.1.

Release: `updates-20261224-111843` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-111843).

### Fixed

- **Home Recent channels bar:** added a Close (×) button so the bottom strip can be dismissed; Back/Escape closes the bar while focus is inside it, and closing it stays closed until reload or toggling the setting.
- **See all / modal Back navigation:** closing a modal restores focus to the element that opened it (including the Recent channels See all button), so Back/Escape closes the dialog and the next Back closes the recents bar instead of leaving focus lost.
- **Windows/TV controls:** TV & Desktop Controls on Windows now includes a **Recent channels strip** toggle.
- **Branding:** completed the Lucifer AstraX rebrand across the shared TV/desktop web UI, About links, update check feed, install guides and root docs; source directory renamed from `vistaar-desktop` to `lucifer-astrax`.
- Reminders on Android now enforce Parental Lock and Wi-Fi-only policies before opening a channel.
- Choosing a reminder while already watching a channel now loads the requested channel in a fresh player instance instead of closing the player through `singleTop` reuse.
- Reminder notifications no longer get consumed silently when notification permission is unavailable, are skipped for restricted channels or blocked mobile-data playback, and use private lock-screen visibility.
- Manual DVR stops and background VOD download completions now show the saved-file confirmation toast on the phone player.
- The TV & Desktop Controls Diagnostics row opens the current or last-tuned channel rather than the channel captured when the row was first created.
- Desktop update downloads remove partial temporary files on any download or verification failure.
- Desktop VOD and HLS download cancellation now aborts the in-flight request immediately, including before response headers arrive, and HLS write errors are handled without an unhandled stream error.
- Desktop feed, resolver and key fetches now read responses through a bounded stream reader instead of buffering unbounded bodies first.
- The desktop playback proxy buffers JSON-like responses up to a fixed 32 MB limit (including chunked and compressed replies) and streams larger bodies instead of reading them without a limit.
- Desktop source refresh failures are no longer cached as fresh for the full six-hour cache window when every source fails.
- The Android TV updater validates the final URL after redirects, enforces a download size cap, requires a valid SHA-256 digest and removes partial files on failure.

## [2.1.0] — 2026-12-24

**Platform versions:** Android phone 2.1.0 (code 17) · Windows desktop 2.1.0 · Android TV 0.13.0 (code 14) · LG webOS 0.13.0 · Samsung Tizen 0.13.0.

Release: `updates-20261224-091554` — [GitHub release](https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-091554).

### Added

- **Playback diagnostics (“Channel kyu nahi chal raha?”):**
  - Android phone: native diagnostics screen (`DiagnosticsActivity`) with network policy, HTTP status and hints, DNS lookup, TLS handshake and certificate details, HLS playlist summary, DRM/ClearKey detection and recent playback logs; copy the full report to the clipboard. Reachable from Settings → Diagnostics and the **Diagnose** button on the player error panel.
  - Windows desktop: full Node.js checks through `vistaar:diagnose` (DNS, TLS, HTTP with redirects, HLS playlist analysis and DRM/ClearKey inspection) rendered in the shared diagnostics screen; **Copy logs** uses the new `vistaar:copy-text` clipboard bridge.
  - Android TV, LG webOS and Samsung Tizen: shared WebView diagnostics screen with HTTP/HLS/DRM checks and copyable logs (Android TV uses the new `AndroidTV.copyToClipboard` bridge).
- **DVR recording and VOD downloads for clear/free streams only:**
  - Android phone: record clear live streams (direct or followed clear HLS; `.ts` or fMP4 → `.mp4`) and download VOD titles into `Movies/Lucifer AstraX/Recordings` and `Downloads`; new Recordings & Downloads manager with Play and Delete actions. ClearKey/DRM, licence-protected, DASH and encrypted HLS streams are refused with an explanation.
  - Windows desktop: download clear VOD/HLS streams into `Downloads\Lucifer AstraX` with progress, cancellation and an **Open downloads folder** control; DVR recording timer (Off / 15 / 30 / 60 minutes) auto-stops tray recording.
- **Update channel:** Stable/Beta selector on phone Settings, Windows/TV **TV & Desktop Controls** and the TV updater overlay; Beta reads the `updates/beta.json` mirror.
- **Phone data and network controls:** Data saver (caps video to 480p on mobile data), Wi-Fi only guard with Wi-Fi settings / Turn off dialog, and Mobile data quality cap (Off / 480p / 720p / 1080p) applied through Media3 track selection parameters.
- **Accessibility and captions:** Larger text (phone 125%; desktop/TV approximately 120%), High contrast palette and Captions on by default on phone, Windows and TV.
- **Voice search:** microphone action in the phone Search screen using Android speech recognition, with a “Voice search is not available on this device” fallback.

### Changed

- Settings on the phone adds Recordings & Downloads, Diagnostics, Update channel, Data & network and Accessibility & captions rows; the value column is capped to keep row descriptions readable.
- Desktop and TV Controls add Update channel, High contrast, Larger text, Captions on by default and Diagnostics rows (plus the desktop-only DVR recording timer and Open downloads folder actions).
- Desktop HUD and error paths expose Diagnose and clear-stream Download actions; TV builds add the Diagnose HUD action.

### Fixed

- Phone diagnostics no longer opens scrolled past the first result cards.
- The Diagnose action on the player error panel is visible in light and dark themes.
- Separator glyphs in Settings labels, desktop diagnostics reports and download messages render as middle dots instead of placeholder question marks.
- Desktop diagnostics log copying works in Electron through the main-process clipboard bridge.
- Desktop VOD/HLS download filenames use a single timestamp separator; DVR list row actions are aligned.

## [2.0.0] — 2026-12-24

**Platform versions:** Android phone 2.0.0 (code 16) · Windows desktop 2.0.0 · Android TV 0.12.0 (code 13) · LG webOS 0.12.0 · Samsung Tizen 0.12.0.

### Added

- **Android TV:** Google Assistant / voice search, Watch Next cards on the Android TV home screen (Android 8.0+), Auto/Hardware/Software decoder mode, tunneled 4K playback toggle and native quick zapping (Ch+/Ch−, direct channel number, last-channel recall, on-screen OSD).
- **LG webOS, Samsung Tizen and Android TV WebView overlay:** quick channel zapping with numeric OSD, last-channel recall, Recents strip on Home and a floating mini player for native HLS/MP4 streams.
- **Windows desktop:** always-on-top mini player, Picture-in-Picture, multi-window (`Ctrl+Shift+N`), expanded keyboard shortcuts and system-tray WebM recording into `Videos\Lucifer AstraX`.
- **Family and Personal/Kids profiles** with separate favourites, folders, language filters and recently watched history.
- **Parental Lock and Kids Mode** with a 4-digit PIN, adult-content filtering and locked categories/sources.
- **Six-language interface:** English, Hindi, Marathi, Tamil, Telugu and Bengali.
- **TV & Desktop Controls** screen for per-platform feature settings.

### Changed

- Hidden and restricted channels are removed from Home, Browse, Search, Favourites, folders, groups and guide results.
- Opening restricted channels or protected settings requests the parent PIN.

## [1.3.0] — 2026-12-24

**Platform versions:** Android phone 1.10.0 (code 15) · Windows desktop 1.3.0 · Android TV 0.11.0 (code 12) · LG webOS 0.11.0 · Samsung Tizen 0.11.0.

### Added

- **Unified Powerful Search** across live channels, EPG programmes and VOD titles on phone and the TV/desktop overlay.
- **Search filters:** Favourites only, Language, Category, HD/4K/SD, Source and Country.
- **Favourites folders and custom groups** with searchable add/remove pickers.
- **Channel hide and reorder** controls affecting Home, Browse, Search, Favourites, folders, groups and guide results.
- TV Guide programme results in search with Watch channel / Play catch-up actions where available.

## [1.2.0] — 2026-12-24

**Platform versions:** Android phone 1.9.0 (code 14) · Windows desktop 1.2.0 · Android TV 0.10.0 (code 11) · LG webOS 0.10.0 · Samsung Tizen 0.10.0.

### Added

- **Playback quality selector** (Auto / 1080p / 720p / 480p) with nearest-available fallback.
- **Audio track and language selection** with per-channel memory.
- **Subtitles** (Off / Auto / track list) across HLS, DASH and native text tracks.
- **Aspect ratio modes:** Fit / Fill / Zoom / 16:9 / 4:3.
- **Auto-reconnect** and configurable buffer size (15 / 30 / 45 / 60 seconds).
- **Phone gestures:** Picture-in-Picture, double-tap seek, brightness and volume swipes.
- **Sleep timer** with countdown and auto-pause.
- **VOD resume and Continue watching** with resume / start-over prompt.
- **Android TV native playback controls bar** with Quality, Audio, Subtitles, Aspect, Buffer, Sleep and Reconnect options.

## [1.1.0] — 2026-12-24

**Platform versions:** Android phone 1.8.0 (code 13) · Windows desktop 1.1.0 · Android TV 0.9.0 (code 10) · LG webOS 0.9.0 · Samsung Tizen 0.9.0.

### Added

- **Smart Source Failover:** every merged channel keeps all StreamBox sources that carry it; playback automatically switches to the next source or mirror on failure.
- **Source Health dashboard:** latency, channel counts, last success, expired-ID detection and failure reports.
- **Replace StreamBox ID** shortcut when a source expires.
- **Backup file and QR export/import** for sources, favourites, settings and related state.

## [1.0.0] — 2026-12-23

**Platform versions:** Android phone 1.7.0 (code 12) · Windows desktop 1.0.0 · Android TV 0.8.0 (code 9) · LG webOS 0.8.0 · Samsung Tizen 0.8.0.

### Added

- **Lucifer AstraX rebrand:** new gold astral emblem, banner, splash and platform icons; tagline “Your Channels. Your Universe.”.
- **New repositories and update feeds:** `luciferopensource/Lucifer-AstraX` on GitHub with a GitLab mirror; standardised artifact names (`Lucifer-AstraX-Phone.apk`, `Lucifer-AstraX-Desktop-x64.exe`, `Lucifer-AstraX-AndroidTV.apk`, versioned webOS/Tizen packages).
- **User-data migration** for the Windows desktop user-data directory while preserving package IDs, signing keys and preference schemas.

### Changed

- Internal Gradle projects and npm package renamed to `LuciferAstraX`, `LuciferAstraXTV` and `lucifer-astrax-desktop`; all platform UI headers, dialogs and release strings now use the Lucifer AstraX identity.

## [0.7.0] — 2026-12-23

**Platform versions:** Android phone 1.6.0 (code 11) · Windows desktop 0.9.0 · Android TV 0.7.0 (code 8) · LG webOS 0.7.0 · Samsung Tizen 0.7.0.

### Added

- **EPG Mini Guide and Reminders** on TV/desktop and Android: timeline grid, day navigation, programme details, NOW/NEXT strip in the player and programme search.
- **Reminders:** Remind me / Remove reminder, programme-start notification/popup and optional auto-switch; reminders are rescheduled after reboot or app update.
- **Catch-up:** programme catch-up URLs and M3U `catchup` templates, with an explanatory note where Jio catch-up requires a Jio sign-in.

## [0.6.0] — 2026-12-23

**Platform versions:** Android phone 1.5.0 (code 10) · Windows desktop 0.8.9 · Android TV 0.6.0 (code 7) · LG webOS 0.6.0 · Samsung Tizen 0.6.0.

### Added

- **Phone Remote & Sync:** pairing QR and 6-digit code on Android TV, LG webOS and Windows; phone remote controls (D-pad, OK, Back, Home, Menu, volume, channel keys and search typing).
- **StreamBox link/ID push** from phone to TV.
- **Synchronisation and backup:** sources, favourites, appearance sync, JSON backup export/import and backup QR.
- Security controls for the LAN remote: per-device tokens, pairing-code lockout and a private-network client restriction.

## [0.5.0] — 2026-12-23

**Platform versions:** Android phone 1.4.2 (code 9) · Android TV 0.5.0 (code 6) · LG webOS 0.5.0 · Samsung Tizen 0.5.0.

### Added

- **LUCIFER Open Source IPTV television redesign** with Home / Free TV / HD / Favourites / Settings / Appearance screens and a StreamBox source manager with on-screen keyboard, link validation and Later/Update popup.
- **Native Media3 ExoPlayer** on Android TV for ClearKey DASH and HLS playback, with a Chrome 52-downlevelled WebView bundle for older Android TV devices.
- **Phone playback fixes:** StreamBox/JioTv Plus playback through feed `#EXTHTTP` cookie headers and full ClearKey key pairs; the Free TV link dialog accepts a valid StreamBox token even if the resolver is temporarily unavailable.
- **LG webOS and Samsung Tizen packages** rebuilt with updater fixes and the shared web frontend; LG TV installation verified on real hardware.

### Notes

- Samsung Tizen WGT packages remain unsigned and require signing with a Samsung/Tizen certificate profile before installation.
- The TV 0.5.0 packages received a final rebuild on 2026-12-24 after the Android TV 0.5.0 work and updater fixes.

## Pre-AstraX history

Releases `0.1`–`0.4` of the upstream open-source frontend (Android, LG webOS and experimental Samsung Tizen, including the original phone remote, guide grid, favourites and appearance controls) are summarized in [`lucifer-astrax/CHANGELOG.md`](lucifer-astrax/CHANGELOG.md); author attribution is recorded in [`AUTHORS.md`](AUTHORS.md).
