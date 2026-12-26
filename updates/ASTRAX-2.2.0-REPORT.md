# Lucifer AstraX — Phone 2.2.0 (code 37) Player Upgrade Report

**Release:** `updates-20261226-110050` · https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-110050  
**Platform versions:** Android phone **2.2.0 (code 37)** · Windows desktop **2.1.19** (unchanged) · Android TV / LG webOS / Samsung Tizen **0.13.18** (unchanged)  
**Date:** 2026-12-26

---

## 1. Existing architecture found before changes

- Android phone module `lucifer-astrax-phone/android` (`com.luciferopensource.iptv`, minSdk 24, compile/target 34, Java 17, R8 release, keystore loaded from `LUCIFER_KEYSTORE_PROPS`).
- Player was a single 2,675-line `PlayerActivity` owning one `ExoPlayer` + Media3 `PlayerView` directly. Stream preparation (Jio/Sflex redirect + `__hdnea__` token resolver, ClearKey licence JSON fetch, ClearKey `DefaultDrmSessionManager`, local KODIPROP keys, HLS/DASH/direct streams), StreamBox source candidates + smart failover, auto-reconnect/network monitor, VOD resume, EPG Now/Next, reminders, DVR recording, VOD download, PiP and sleep timer all lived in that activity.
- UI was a large rounded translucent bottom panel containing seek row + a permanent full-width volume `SeekBar` row + two rows of controls; only a single tap, double-tap seek, vertical brightness/volume swipe existed (horizontal swipe did nothing). No engine abstraction and no mpv dependency existed.
- Existing shared UI helpers (`Ui.Palette`, `Ui.playerPanel`, Liquid Glass `Ui.glassOn` / `Ui.ambient` / `GlassDrawable`) and `Dialogs.options` (Material single-choice list) were reused.

## 2. Files added / changed (phone only)

**Added**
- `player/PlaybackEngine.java` — engine contract: request (url/mime/headers/token/clearKeys/start position/speed/volume/buffer/mobile cap), transport, seek, speed, aspect, volume, unified `TrackInfo` model, track selection/disable/language, capabilities, diagnostics, listener callbacks.
- `player/Media3Engine.java` — Media3/ExoPlayer adapter: HTTP data source factory + `__hdnea__` `ResolvingDataSource`, ClearKey DRM setup, load control, aspect modes, video/audio/text track list with stable ids, `setVideoLimit` for mobile cap, diagnostics.
- `player/MpvEngine.java` — real libmpv adapter: MPVLib JNI (`create`/`init`/`attachSurface`/`observeProperty`/events/properties/commands/destroy), `TextureView` video surface (keeps controls/popups above the video), stream header forwarding (`http-header-fields`/`user-agent`), cache/buffer sizing, `track-list` JSON parsing, audio/video/sub selection + language hints, seek, speed, volume, aspect via mpv properties, load-order handling (wait until surface attached before `loadfile`; fixes video-only streams), error capture from mpv error logs, real diagnostics (mpv version, FFmpeg version, `current-vo`/`current-ao`, codecs, state, tracks).
- `player/MpvSupport.java` — availability probe (Android 8.0+ and bundled ABI) that actually class-loads `dev.jdtech.mpv.MPVLib`; caches failure reason; `tools:overrideLibrary` gate so API 24–25 never touch the library.
- `player/TrackLabels.java` — shared language names/codes, track key (`language|title`) and label helpers used by both engines.
- `res/drawable/ic_replay_10.xml`, `ic_forward_10.xml`, `ic_speed.xml`, `ic_more_vert.xml`.

**Changed**
- `PlayerActivity.java` — major refactor/redesign:
  - engine-independent player (`PlaybackEngine engine`, `videoHost`); engine choice (Auto → Media3 preferred; Auto fallback to mpv only for eligible non-DASH/ClearKey streams on decode/parse errors; manual Media3; manual mpv if available), no loops (`autoFallbackTried` per load), fallback counting, last-engine persistence, controlled restart prompt (current position kept) when engine changes during playback, in-player engine dialog, diagnostics & troubleshooting dialogs.
  - new layered overlay UI (see §3), compact centre controls, bottom strip, volume popup, seek indicator, guide progress line with LIVE meta.
  - shared volume model and input handling (speaker tap/long-press, hardware keys intercepted in `dispatchKeyEvent`, D-pad, keyboard, mouse wheel on `ACTION_SCROLL`, physical UP fallback when DOWN is swallowed by dialog dismissal/touch-mode transition).
  - new gestures: horizontal swipe seek (120 s across screen width) with live indicator/progress bar and live-stream guard, vertical volume/brightness only when enabled, double-tap seek gated by pref, long-press More menu; gesture preference reads from `Prefs`.
  - generic track preferences (video quality nearest height, audio key, subtitle off/auto/specific, captions-always), generic track dialogs, speed dialog, More sheet via new radio-free `Dialogs.actions`.
  - LIVE/VOD handling: live streams hide seek bar & speed, show LIVE pill, channel skip buttons and reject swipe seek; VOD/catch-up use thin timeline + ±10 s, speed, resume.
  - diagnostics use `engine.supportsSeek()` so live HLS with internal timeline still reports **LIVE** and never seeks via gestures.
  - `showError` gained a dedicated friendly gate message for manual mpv on DASH/ClearKey when fallback is off, and shows sanitized mpv/engine-start reasons.
- `data/Prefs.java` — `playerEngine` (auto/media3/mpv), `playerAutoFallback` (default true), `playerLastEngine`, `gestureDoubleTap`, `gestureVertical`, `gestureSeekHorizontal`.
- `SettingsActivity.java` — new rows under Playback: **Player engine** (value: Auto/Media3/mpv + fallback on/off + last used) and **Player gestures** (All on / N of 3). Playback & buffer row unchanged.
- `ui/Dialogs.java` — `actions()` (clean non-radio action list), `playerEngine()` (Auto / Media3 / mpv with availability reason / auto-fallback toggle / Engine diagnostics / Troubleshooting), `playerGestures()`, `engineDiagnostics()`, `troubleshooting()`.
- `ui/Ui.java` — `playerGlass(c, radiusDp, circle)` translucent control surface that follows the existing Liquid Glass master toggle/strength and falls back to a clean dark translucent surface when glass is off.
- `app/build.gradle` — dependency `dev.jdtech.mpv:libmpv:0.5.1`; version 2.2.0 / code 37; `packaging.jniLibs.useLegacyPackaging true` (compresses native libs in APK; extracts on install).
- `app/proguard-rules.pro` — `-keep class dev.jdtech.mpv.** { *; }`, native-method keep.
- `AndroidManifest.xml` — `tools:overrideLibrary="dev.jdtech.mpv"` (app minSdk stays 24; mpv runtime-gated to 26+).
- Docs: `updates/notes.json`, `README.md`, `updates/README.md`, `CHANGELOG.md`, this report.
- No other platform/web overlay/source/header/EPG/download code was modified.

## 3. UI / volume / gesture changes

- **Top info (subtle, gradient only):** back, logo, title, meta with red **LIVE** prefix on live streams, NOW/NEXT guide strip (`NOW … NEXT …`) with a thin programme progress bar, sleep chip when active, watch later (VOD only) and favourite. No solid top panel.
- **Centre transport:** compact floating circular glass buttons — play/pause (68 dp) with ±10 s buttons for video or previous/next channel buttons for live (54 dp), all with content descriptions.
- **Bottom strip:** gradient strip (no bulky rounded panel/elevation). Thin seek row (current time, slim `SeekBar`, duration) for VOD; LIVE pill for live; action row = speaker + spacer + quality, audio, subtitles, aspect, More (⋮).
- **Removed:** oversized translucent bottom panel, permanent volume row and full-width volume slider; secondary actions no longer live in two control rows.
- **More sheet (long-press anywhere or ⋮):** Playback speed (video only), Player engine, Engine diagnostics, Troubleshooting, Sleep timer, Picture-in-Picture (API 26+), Record stream, Download video (when downloadable / active), Retry stream, Fullscreen/Exit fullscreen. Uses clean action list (no radio buttons).
- **Volume:** one shared model across both engines (`playerVolume` 0–100, `muted`, `lastVolume`, persisted). Speaker tap = mute/unmute (brief popup feedback); long-press speaker = small anchored popup above the bottom bar with slider + % (auto-hides, draggable); hardware `VOLUME_UP/DOWN/MUTE` drive the player volume (not the system stream) with a popup; `M` key mute; `+`/`=`/`-` and D-pad up/down step volume; keyboard-only `KEYCODE_SPACE`/Enter/Media play-pause; mouse wheel / touchpad scroll (`ACTION_SCROLL`, `AXIS_VSCROLL`/`AXIS_WHEEL`) steps volume ±5 with popup.
- **Gestures:**
  - Single tap toggles controls (controls still auto-hide after 3.6 s; kept visible while an accessibility service is enabled; popups close when controls hide).
  - Double-tap left/right seeks −10 s / +10 s; double-tap centre toggles play; gated by **Double-tap seek** pref.
  - Vertical swipe: left half = brightness (window brightness), right half = volume; bubble indicator; gated by **Vertical swipe** pref; no duplicate toast.
  - **Horizontal swipe: left = seek backward, right = seek forward** (full width = 120 s), bubble indicator with delta + target time +/ total and progress bar above the centre controls, persists after release ~1.3 s; live/non-seekable streams show “Live stream — seeking unavailable” and never call seek; gated by **Horizontal swipe seek** pref.
  - Long-press opens More.
  - Arrow keys Left/Right = ±10 s (same as double-tap/swipe), Space/Enter/Media = play/pause, F = fullscreen, Menu = More.
- **Dialogs:** Quality / Audio track & language / Subtitles / Aspect ratio / Playback speed / Sleep timer open from the compact bottom strip or More; lists come from the active engine's real tracks and show ✓ on the selected track.
- **Liquid Glass:** `Ui.playerGlass()` follows the existing master toggle + intensity for centre buttons and the seek indicator; `Ui.playerPanel()` (existing glass-aware surface) is used for the small volume popup; dialogs are styled by existing `Ui.styleDialog`; no second glass system and no screenshot blur.

## 4. Engines, fallback, native libraries

- **Auto (default):** Media3 is always used first. mpv is tried **only** when Media3 fails with a decode/parse/container/codec/unsupported-type error, the stream is mpv-eligible (not DASH, no ClearKey/keys/licence), mpv is available on the device, and Auto-fallback is ON. Only one engine fallback per load; decoded from the last position when the media was seekable. Network/HTTP 401/403/DRM/ClearKey errors never trigger engine fallback (they go to auto-reconnect / source failover).
- **Media3:** selection is respected directly (no mpv fallback from manual Media3). Handles HLS, DASH, ClearKey, StreamBox headers/token, all previous behaviour.
- **mpv:** selectable only when `MpvSupport.isAvailable()` (Android 8.0+ and bundled ABI; native library actually loads). If mpv is selected for an ineligible DASH/ClearKey stream: with Auto-fallback ON AstraX uses Media3 and records the reason in diagnostics; with Auto-fallback OFF it shows “mpv cannot play DASH / ClearKey streams. Switch engine to Media3 / Auto, or turn on auto-fallback.” without starting Media3. If mpv fails at runtime and Auto-fallback is ON, Auto/manual mpv falls back once to Media3 from the kept position when applicable; no loops.
- **Switch during playback:** choosing a different engine while an engine is active (More → Player engine, or Settings → Player engine on resume) shows “Switch player engine — Restart playback with … from m:ss?”; **Restart now** rebuilds the engine from the same source and position; **Later** keeps the current session and applies the preference on next playback. Last-used engine (`playerLastEngine`) is remembered.
- **Diagnostics:** Settings → Player engine → Engine diagnostics and in-player More → Engine diagnostics show requested/active engine, last used saved engine, auto-fallback, real mpv availability/reason, Android version + ABI, session fallback count, source/stream kind/host, playback position/duration or LIVE, speed, volume/muted, engine lines (Media3/ExoPlayer 1.4.1, state, video/audio formats, tracks count, raw track groups, buffer target, last error; mpv/libmpv-android 0.5.1, real mpv version, FFmpeg version, current vo/ao, HW decode option, video/audio codec names, state flags, track counts, buffer, last error), last fallback, last engine error. No invented data.
- **Native dependency:** `dev.jdtech.mpv:libmpv:0.5.1` AAR from Maven Central. POM licence: MIT; the AAR bundles native `libmpv.so`, `libplayer.so`, `libavcodec/libavformat/libavutil/libavfilter/libavdevice/libswresample/libswscale/libpostproc.so` and `libc++_shared.so` for **arm64-v8a, armeabi-v7a, x86, x86_64**. Runtime log reported **mpv v0.40.0-dirty** and **FFmpeg n7.1.1** (enabled features list includes `gpl`). mpv/FFmpeg licensing and source-availability obligations should be kept in mind for redistribution.
- **Packaging:** `useLegacyPackaging true` compresses native libraries inside the APK; install extracts them. APK grew from 4,495,873 bytes (2.1.19) to **48,801,453 bytes (46.5 MiB)**. Native libs are kept for all 4 ABIs.
- **R8/ProGuard:** `dev.jdtech.mpv.**` kept (`MPVLib` is called from JNI); engine adapter classes kept by the existing `com.luciferopensource.iptv.player.**` rule. Release APK verified with actual mpv playback.

## 5. Verification (signed release builds, emulators)

No physical phone was available; both AVDs were 720×1280 @320 dpi, x86, headless, software GPU. All playable test media were served from a local HTTP server via `10.0.2.2`; the live HLS test relayed a public live HLS test stream (Unified Streaming test pattern) through the local server; the emulator’s external traffic was blocked by iptables except `10.0.2.2` to keep the injected test catalog deterministic. Emulator catalogs were restored to the real 1,470-channel cache afterwards and both emulators/servers were shut down.

### API 24 (Android 7.0 x86) — Media3 path, Auto/Media3, mpv correctly unavailable
- **VOD core (final signed APK, SHA-256 `cfeacb98…`): 41/41 PASS** — compact layout/no volume row, quality/audio/subtitles/aspect dialogs + persistence, centre ±10 s and play/pause, speaker tap mute/unmute, long-press volume popup + auto-hide, hardware VOLUME_DOWN x2 → 90 %, VOLUME_UP → 95 %, VOLUME_MUTE, D-pad volume, M mute, vertical volume swipe (65→82 %), horizontal swipe right/left seek (33→49→33 s), double-tap left/right seek, keyboard LEFT/RIGHT arrows, single tap controls toggle, SPACE play/pause.
- **Live HLS (final signed APK): 10/10 PASS** — HLS relay plays, live UI (seek bar hidden, LIVE badge visible, live diagnostics, 3 video renditions + 1 audio, 1280×720 H.264), no Playback speed in More, horizontal swipe keeps LIVE state, hardware volume works on live.
- **Menus/diagnostics/engine/speed/sleep (signed release build, Media3 path): 45/45 PASS** — More menu contents, real Media3 diagnostics (ExoPlayer 1.4.1, READY, video 854×480 avc1, audio mp4a, tracks 1 video + 1 audio, mpv “unavailable — Requires Android 8.0 or newer”, device Android 7.0 API 24 x86, stream direct, last error none), Troubleshooting, engine dialog wording, auto-fallback toggle OFF/ON, restart prompt + preference change, speed 1.5x/1x, sleep timer chip/off.
- **Engine switch from paused state (signed release): 11/11 PASS** — prompt shows position, restart on Media3 keeps playing from that position (10 s → 21 s after resume), switch back to Auto keeps position (31 s → 42 s), Later applies preference without restarting.
- **Settings page (signed release): 29/29 PASS** — Player engine row value updates, Media3 choice persists, fallback toggle OFF/ON with dialog reopen, Engine diagnostics/Troubleshooting from Settings, gestures dialog 3 toggles, row “All on / 0 of 3 on”, restore all, Playback & buffer regression dialog.
- **Gesture gate (signed release): 9/9 PASS** — disabling Horizontal swipe seek in Settings makes a real swipe on the VOD screen a no-op (position 9 s → 9 s) while double-tap seek still works (9 s → 19 s); re-enabled via Settings.
- **Visual evidence captured:** VOD controls/seek bar, volume popup (anchored above the bar), hardware volume popup 90 %, volume gesture bubble “Volume 81 %”, brightness gesture bubble “Brightness 61 %”, swipe seek indicator pill “Seek · 0:52”, live UI (red LIVE meta, LIVE pill, prev/next centre buttons, live video).

### API 28 (Android 9 x86) — real libmpv, fallback, gating, PiP
- **mpv VOD suite on signed release: 29/29 PASS** (channel `AstraX Player Short`, 5:00 faststart H.264/AAC MP4):
  - engine dialog exposes real `mpv — libmpv native player (HLS, MP4/MKV/WebM)`; restart prompt names mpv and the current position; after restart diagnostics: requested/active mpv, saved last engine mpv, fallbacks 0, **mpv version `mpv v0.40.0-dirty`**, **FFmpeg `n7.1.1`**, **video out `gpu` · audio out `audiotrack`**, H.264 video codec, AAC audio codec, `started=true · buffering=false · seekable=true`, tracks 1 video + 1 audio.
  - paused mpv seeking: horizontal swipe right +15 s (9→24), left −17 s (24→7), double-tap right +10 s (7→17), LEFT arrow −10 s (17→7), RIGHT arrow +10 s (7→17).
  - shared volume on mpv: normalise 100 %, VOLUME_DOWN → 95 %, mute/unmute, diagnostics volume 75 %, vertical swipe +16 (75→91).
  - audio dialog lists `Auto / default` and `Audio 1 ✓`; selecting the track persists per channel (`playerAudioPrefs.v1`), reset to Auto removes it.
  - subtitles/quality/aspect dialogs open on mpv; quality 480 and aspect Fill/Fit prefs persist; tracks stay 1 video + 1 audio.
  - speed dialog 1.5x reflected in More and diagnostics (`speed 1.5x`), restored 1x.
  - engine round trip while paused: mpv → Auto restarts on Media3 from kept position (17 s → 24 s, READY, playing), Media3 → mpv restarts on real mpv (started, seekable).
- **Auto fallback Media3 → mpv:** `AstraX Fallback MPG` (MPEG-PS/MPEG-2 sample) with pref Auto: diagnostics show Requested Auto, **Active engine mpv (libmpv)**, `Engine fallbacks this session: 1`, `Last fallback: Media3 (ExoPlayer) failed — trying mpv`, `Last engine error: ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED: Source error`, Video codec MPEG-2 video, seekable/started. (AVI test file was actually supported by Media3 1.4.1 and played on Media3, so MPEG-PS was used for a genuine unsupported-container fallback.)
- **mpv live HLS:** pref mpv on the relayed live HLS stream: Active mpv, Stream HLS, `Playback: LIVE`, audio out audiotrack, H.264 + AAC, `started=true · buffering=false · seekable=false · paused=false`, tracks 2 video + 4 audio, live UI (seek bar G, LIVE badge V), video visible in screenshots.
- **DASH/ClearKey gating:**
  - pref mpv + auto-fallback ON on DASH test channel (`.mpd`): Active Media3, Stream DASH, `Last fallback: mpv can't play this stream (DASH/ClearKey) — using Media3`, last engine saved media3; missing test manifest then produced `All sources failed … ERROR_CODE_IO_BAD_HTTP_STATUS: Source error` (expected because the test `.mpd` does not exist locally).
  - pref mpv + auto-fallback OFF on the same DASH channel: immediate gate message `mpv cannot play DASH / ClearKey streams. Switch engine to Media3 / Auto, or turn on auto-fallback.` with Retry/Diagnose, no Media3 request, last-used engine unchanged.
- **Settings on API 28:** Player engine dialog lists real mpv option (not “not available”), selects mpv, auto-fallback OFF/ON, scans/opens Engine diagnostics, Troubleshooting, then restores Auto/fallback via the real UI.
- **Picture-in-Picture (API 28, Media3):** More → Picture-in-Picture entered pinned `Stack mode=pinned` with `PlayerActivity` in PiP and the countdown video visible in the PiP window over the previous screen.
- **Media3 on API 28 (Auto):** VOD 854×480 H.264 + AAC READY/playing; live HLS relayed 1280×720 READY/playing; diagnostics on API 28 show `mpv available: yes`, device Android 9 (API 28) x86.

### Other checks
- Release APK: `apksigner verify` → **Verifies** (APK Signature Scheme v2: true; v1/v3 false), signer DN `CN=LUCIFER OPEN SOURCE IPTV, OU=Release, O=LUCIFER Open Source, L=India, C=IN`, certificate SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (same key as previous release). `aapt2` badging: package `com.luciferopensource.iptv`, versionCode 37, versionName 2.2.0, minSdk 24, targetSdk 34, native-code `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`.
- Previous 2.1.19+ data survived `adb install -r` (same package/uid, prefs/catalog preserved), then test catalog restored to the real 1,470-channel cache.
- No app crash (no FATAL/ANR) was observed during any of the suites; mpv native lifecycle (create → init → attach TextureView surface → load → play live/VOD → switch engine → destroy repeatedly) completed without a crash.

## 6. Limitations / notes

- **mpv on Android 7.x:** the bundled libmpv 0.5.1 AAR declares minSdk 26. The app keeps minSdk 24 via `tools:overrideLibrary` and runtime-gates mpv to API 26+; on API 24–25 the engine dialog shows `mpv — not available: Requires Android 8.0 or newer` and Auto/Media3 continue to work. mpv was executed/verified on API 28 x86.
- **mpv scope:** mpv cannot play DASH or ClearKey/DRM streams (Media3 handles them). mpv playback is verified for live HLS, faststart MP4 with audio/video, and (via Auto fallback) MPEG-PS/MPEG-2. No real ClearKey/DASH provider stream was retested this round; that Media3 code was moved from the previously working player into `Media3Engine` with the same data source/DRM logic.
- **Physical hardware:** tests ran only on x86 emulators (API 24 and API 28). ARM native libraries are packaged and the APK is signed; real ARM phone playback, real hardware decoders and real mouse-wheel input could not be exercised here. The emulator’s MediaCodec H.264 path failed in libmpv (`h264_mediacodec: MediaCodec 0x0 failed to start`) and mpv correctly fell back to software H.264 decoding while still playing video and audio.
- **Mouse wheel:** implemented in `onGenericMotionEvent` (`ACTION_SCROLL` → shared volume ±5 + popup) but not physically testable on the emulator (no mouse/wheel input device; `adb shell input` has no scroll command and `input mouse roll` did not deliver a generic scroll event). Keyboard/D-pad/hardware-key/gesture volume was tested.
- **PiP with mpv** was not specifically exercised; PiP was verified with Media3 on API 28. PiP controls remain in the More sheet.
- **Test-server note:** FFmpeg in libmpv reported a tail-range read quirk (`Stream ends prematurely`) against the local Node/Python test servers for an MP4 whose `moov` atom sits at the end (`sintel.mp4`), causing mpv to see only the video track for that local file; Media3 played the same file fine. mpv audio+video was therefore verified with a faststart MP4 (`movie300.mp4`) and live HLS, and mpv fallback with MPEG-PS. This was not reproduced against a production CDN and is treated as a local test-server/FFmpeg interaction note.
- **APK size:** native libmpv/FFmpeg for four ABIs raises the APK to 46.5 MiB even with compressed native packaging; install extracts them (larger on-disk footprint).
- **Unchanged platforms:** Windows desktop 2.1.19, Android TV / LG webOS / Samsung Tizen 0.13.18 packages are byte-identical to the previous release. Physical LG TV remains at 0.13.14 and was not touched. Windows installer and Tizen WGT remain unsigned. DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## 7. Artifact

- **File:** `Lucifer-AstraX-Phone.apk` (release, signed; source: `lucifer-astrax-phone/android/app/build/outputs/apk/release/app-release.apk`)
- **Size:** 48,801,453 bytes (46.54 MiB)
- **Version:** 2.2.0 (versionCode 37), package `com.luciferopensource.iptv`
- **SHA-256:** `cfeacb980e4d997506d0c0c5576868895b239ed831bd16a37ea406746906f323`
- **Published manifest:** https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json
- **Release:** `updates-20261226-110050` (GitHub; mirrored manifest on `main`)
- Other artifacts unchanged: Desktop 2.1.19 (`fb4ec21d…`), Android TV 0.13.18 (`5d781c16…`), webOS 0.13.18 (`04edbd3e…`), Tizen 0.13.18 (`b713be9c…`).
