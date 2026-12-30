# Lucifer AstraX — Unified Premium Media Player (Web/TV/Desktop) Working Report

## Status
This pass implements the reference media player shell, panels and quick actions for the **shared web frontend** used by Windows desktop, LG webOS, Samsung Tizen and the Android TV WebView shell. **Android phone and the Android TV native Media3 PlayerActivity still use their previous player UIs** — native parity is NOT included in this pass.

## Implemented (shared web player: desktop / webOS / Tizen / Android TV web shell)
- New `updates/player/overlay-astra-player-section.js` (injected by `updates/remote/inject-overlay.cjs` into `desktop/overlay/desktop-overlay.js`):
  - Bottom-left title/badge info, full-width gradient seek bar (VOD) or LIVE row (live), compact 7-control media panel in exact order: Play/Pause, Aspect, Speed, Subtitles, Audio, Sources, Stream Info.
  - Top-right 5 circular quick actions: Watch Together, External Player, PiP, Fullscreen, Close.
  - Compact speaker + gradient volume slider + current/total time; LIVE display for live HLS (HLS.js `details.live` detection).
  - Aspect Ratio: Stretch, Fit, Zoom, Wide (21:9 cinema frame) — each with distinct real transform, persisted.
  - Playback Speed: 0.25x, 0.5x, 0.75x, 1x, 1.25x, 1.5x, 1.75x, 2x — applied to video.playbackRate, persisted; disabled with explanation on live streams.
  - Advanced Subtitle Controller: language list with real track counts, track list with format/source badge, Subtitle Delay (stepped ±50 ms, Reset), Font, Font Size, Bold, 10-colour palette + custom colour picker, Text Opacity, Background Colour, Background Opacity, Outline On/Off, Outline Colour, Outline Opacity, Drop Shadow On/Off, Bottom Offset, Auto Sync (Reload / Capture) and Reset appearance. Captions are rendered by our own overlay (`video.textTracks` with cues kept hidden) so colour/opacity/outline/shadow/offset/delay actually apply on HLS.js VOD and native tracks. Verified with real Apple HLS WebVTT stream (8 tracks, English/Français/Español/日本語 + forced variants) and synthetic multi-language tracks.
  - Audio Tracks: lists all engine-reported tracks with language name, codec (when reported), selected marker; selection switches HLS.js audio track immediately without restart and persists per channel. Supports HLS VOD multi-audio.
  - Sources: lists real configured mirrors from `__srcMap`/`__srcIds`, current marker, source type; switching replaces the channel view URL/headers/UA/keys, reloads playback and restores VOD position when seekable (verified with two mirrors).
  - Stream Info: SOURCE / VIDEO / AUDIO / SUBTITLE / PLAYBACK sections using only real engine/stream data ("Not reported" where unavailable; never fabricated). HLS.js reports codec, resolution, frame rate, bitrate, audio tracks. No stream URLs/headers/tokens exposed.
  - Watch Together (LAN): host creates room via existing remote-server (6-digit code + LAN address), guest joins over HTTP with room code, host-authoritative position/pause state, participant count; endpoints added to `remote-server.cjs` (both copies) with LAN-only access and CORS for `/api/party/*`. Token/code validated; state contains no credentials or URLs.
  - External Player (Windows desktop): main-process IPC launches installed VLC/mpv with `spawn` args (no shell) and transfers UA/headers to mpv where supported.
  - PiP (desktop): native `requestPictureInPicture` when available, otherwise the app's real always-on-top desktop mini window; Android TV native bridge hook `enterPictureInPicture`/`openExternalPlayer` is referenced but Android TV native player was not rebuilt for the new UI.
  - Fullscreen via Electron window fullscreen; Close exits player; Back/Esc/panel navigation handled.
  - Mouse wheel over player adjusts volume (menus scroll instead); click video toggles HUD; double-click fullscreen.
- `updates/playback/overlay-playback-section.js`: new aspect model/migration, speed + subtitle-style persisted in playback prefs, expanded language map (Italian, Spanish, etc.).
- `desktop/main.cjs` + `preload.cjs`: `vistaar:open-external-player`, `vistaar:party-host*` IPC handlers; `sources.cjs` test-only env gate `ASTRAX_TEST_LOCAL_MEDIA=1` allows localhost fixtures (disabled by default).
- `updates/remote/remote-server.cjs` / `desktop/remote-server.cjs`: LAN Watch Together endpoints `/api/party/join`, `/api/party/state`, `/api/party/leave` and host APIs.

## Automated tests (Electron desktop, CDP)
- `scratch/tests/astra-web-player-part1.cjs`: **26/26 PASS** — shell, action/media control order, VOD playback, old HUD hidden, aspect 4 modes distinct + persisted, 8 speeds + apply + reset, info sections/values, honest audio empty state, sources drawer, mute/unmute, volume slider, mouse wheel, click show/hide.
- `scratch/tests/astra-web-player-part2.cjs`: **27/27 PASS** — subtitle controller 3-column, language counts, track selection/persistence, custom caption rendering, delay shift, font size/bold/colour/text opacity/bg opacity/outline/shadow/bottom offset, Auto Sync, reset appearance, None off, multi-audio HLS.js playback + Italian selection + persistence, HLS speed, real multiple-source switch with headers/UA/position restore, live HLS detection + LIVE UI + disabled speed explanation.
- `scratch/tests/astra-web-player-part3.cjs`: **17/17 PASS** — Watch Party host room + HTTP guest join + state safety + wrong code rejection + stop, guest UI join/sync against real remote-server host, fullscreen toggle/back, PiP/mini fallback + restore, real VLC external handoff, Close returns Home, no player JS exceptions. (Part1 recorded one unrelated background source-refresh HTTP 503 unhandled rejection from the compiled app.)
- Manual real HLS subtitle verification: Apple `bipbop_16x9_variant.m3u8` via local relay — selected English WebVTT track, custom overlay rendered cue text, HLS native track forced to hidden, HLS subtitle list showed 4 languages + forced variants.

## Builds produced (local, in `scratch/release/`; NOT published, NOT installed on any TV)
- `Lucifer-AstraX-Desktop-2.2.0-x64.exe` — 122,591,500 bytes — SHA-256 `3394e1eb2e691206196676700725fb278d9a1e90359b56ecbe1dd5cf2f294e01`
- `Lucifer-AstraX-AndroidTV-0.13.20.apk` — 7,115,411 bytes — SHA-256 `0fa7276f53acfbcb2e39eee1cb70934eaf852258a48a9afc736e034013ff0c2b`
- `Lucifer-AstraX-webOS-0.13.20.ipk` — 701,976 bytes — SHA-256 `8cb89cb3b2f36d37a237764ed9c923f107d929597e513893c8d0ae871d23ad49`
- `Lucifer-AstraX-Tizen-0.13.20.wgt` — 869,253 bytes — SHA-256 `b5ef08dce23a908a71e828db310b775c6845a2e52f5946e783b58c929e44ed18`
- Phone APK: unchanged **2.2.1 (code 38)** — not rebuilt.
- Physical LG TV was not touched or installed; no TV input/remote was used.

## Known gaps / unsupported in this pass
- Android phone native player UI and Android TV native `PlayerActivity.kt` were NOT converted to the reference layout/panels; their old UI remains. Consequence: Android TV playback still uses native ExoPlayer UI, not the new web shell. Phone advanced subtitle styling/speed values/sources/info layout are still old.
- Watch Together hosting in TV/browser runtime uses `remoteHostCall('partyHostCreate')` bridge which the webOS helper service does not yet implement; only Windows desktop hosting + web guest join was verified end-to-end. Party guest channel switching maps local catalogue entries by name/tvgId; no remote credential transfer.
- Android TV `enterPictureInPicture`/`openExternalPlayer` JS bridge functions were not added natively in this pass.
- Desktop package was not published to GitHub/Telegram; manifest/docs still reference 2.1.19 / 0.13.19.
