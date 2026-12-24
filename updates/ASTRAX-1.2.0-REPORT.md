# Lucifer AstraX 1.2.0 — Playback Polish

## Delivered features
- **Quality selector (Auto / 1080p / 720p / 480p):**
  - Phone: Media3 ExoPlayer track overrides pick the closest available video
    height (prefer highest ≤ target, nearest fallback), saved globally.
  - TV / Desktop web player: HLS.js levels and Shaka DASH variants are switched
    from overlay HUD dialogs; Auto clears the HLS level (adaptive) or re-enables
    Shaka ABR; fixed modes disable ABR and select the nearest variant.
  - Android TV native: HUD controls bar → Quality picker applies the same
    nearest-height track override.
- **Audio track & language:** HLS and DASH audio pickers with per-channel
  memory on phone and Android TV; HUD displays the active audio short label.
- **Subtitles:** Off / Auto / enumerated text tracks for HLS, DASH/Shaka and
  native video, persisted per channel. Verified on the Apple BipBop stream with
  HLS subtitle tracks (Français selected, cues active on video text track).
- **Aspect ratio modes:** Fit / Fill / Zoom / 16:9 / 4:3 with real centred
  16:9 and 4:3 frames (non-fullscreen modes crop/stretch to the frame).
- **Auto-reconnect on network drop + buffer size:** retry the same source up to
  3 times (phone 5) before Smart Source Failover, with reconnect banner and
  network callbacks; buffer 15/30/45/60s configured in Settings → Playback &
  buffer and in-player Buffer dialog; applied to HLS.js, Shaka streaming config
  and ExoPlayer DefaultLoadControl.
- **Phone gestures:** PiP button and auto-PiP on leaving the app (Android 8+,
  API-guarded), double-tap seek ±10s via GestureDetector, vertical left-half
  brightness swipe and right-half volume swipe with HUD bubble.
- **Sleep timer:** Off / 15 / 30 / 45 / 60 / 90 minutes, countdown labels, auto
  pause on expiry; persisted in web/TV prefs and synced with Android TV native.
- **VOD resume / Continue watching:** finite ≥3-minute streams save progress
  every 5s (and on pause/leave), clear near the end, show a **Continue watching**
  row on Home with progress bar and resume overlay, and prompt Resume / Start
  over when reopening a VOD.
- **Android TV native controls:** Menu key (remote or phone remote Menu) opens
  a 7-control Playback bar (Quality / Audio / Subs / Aspect / Buffer / Sleep /
  Reconnect); D-pad Left/Right selects, OK opens the picker. Prefs and resume
  points sync both ways with WebView localStorage through
  `__luciferPlaybackImport` / `__luciferPlaybackExport`.

## Version bumps
- Android phone `1.8.0` (code 13) → **1.9.0** (code 14)
- Windows desktop `1.1.0` → **1.2.0**
- Android TV / LG webOS / Samsung Tizen `0.9.0` → **0.10.0** (Android TV code 11)
- webOS helper service version → `0.10.0`

## Verification
- **Windows dev Electron (TV/Desktop overlay):**
  - HUD replaced with Quality / Audio / Subtitles / Aspect / Buffer / Sleep
    buttons; Quality dialog shows Auto/1080p/720p/480p; selecting 720p pinned
    the HLS level and updated the label.
  - DASH test (Akamai Big Buck Bunny MPD): 720p preference applied at load
    (active variant 720p, ABR off); switching to 480p selected 432p; Shaka
    bufferingGoal followed the buffer pref.
  - Subtitles: Apple BipBop variant listed 8 subtitle tracks; selecting
    Français showed the French subtitle track with active cues.
  - Aspect: 4:3 produced a centred 1440×1080 box; Fit restored contain.
  - Buffer 60s updated HLS `maxBufferLength`/`maxMaxBufferLength` to 60/120.
  - Reconnect hook showed the banner, reloaded the player, cleared the banner
    on first frame; sleep timer expired and paused playback.
  - VOD resume (Mux Big Buck Bunny 635s): progress saved at ~1:16; Home showed
    **Continue watching · 1 video** with RESUME 12% card; reopening showed
    Continue watching prompt and Resume jumped to 1:18.
  - Screenshots: `astrax-playback-settings.png`, `astrax-playback-quality.png`,
    `astrax-playback-subtitles.png`, `astrax-playback-subtitles-active.png`,
    `astrax-playback-reconnect.png`, `astrax-continue-watching.png`,
    `astrax-resume-prompt.png`.
- **Packaged Windows EXE 1.2.0:** launched packaged `Lucifer AstraX.exe` with
  remote debugging; app version 1.2.0, Playback overlay loaded, prefs exposed.
- **Android phone emulator (API 24, x86):** 1.9.0 (code 14) installed over
  1.8.0 with data preserved. Settings → Playback & buffer dialog shows
  Auto-reconnect, Buffer 15/30/45/60s and Picture-in-Picture toggles; player
  controls show 2 rows (6+6 when PiP available; API 24 hides the PiP button).
  Quality / Audio / Subtitles / Aspect / Sleep dialogs opened with expected
  options; 4:3 selected and confirmed by "Aspect: 4:3" toast and 720×540 box.
  Sleep 15 minutes set top-bar "Sleep 15m" chip. Brightness swipe showed
  "Brightness 81%", right-side volume swipe lowered volume to 90%. PiP is
  API 26+ and not available on this API 24 emulator (button hidden by design).
  Screenshots: `astrax-phone-playback-controls.png` (if saved), plus temp
  emulator captures.
- **Android TV emulator (API 24, 1280×720):** 0.10.0 (code 11) installed over
  0.9.0; WebView overlay version 0.10.0 with Playback prefs, Settings row
  "Playback & buffer: Auto · Buffer 30s · Reconnect On", Home Continue watching
  row checked via injected resume entry. Native player: Menu key opened the
  controls bar with all 7 controls visible; D-pad moved to Aspect, OK opened
  the picker, selecting 4:3 pillarboxed the video (960×720 centred) and updated
  the control label; Back returned to WebView and prefs synced to localStorage
  (`aspect: "4:3"`). Setting WebView prefs (720p / Fill / 45s / reconnect OFF)
  and relaunching native player showed those exact values in the controls bar.
- **LG webOS real TV:** 0.9.0 was verified earlier; TV was unreachable
  (`vistaar-tv` 192.168.0.108 ping failed / ares timeout) during the 0.10.0
  verification window. 0.10.0 IPK built (helper 0.10.0, minified overlay
  includes Playback section); verify on TV when it is back online.
- **Samsung Tizen WGT 0.10.0:** built unsigned; WGT overlay contains Playback
  section.
- **Android TV / webOS / Tizen builds:** Android TV 0.10.0 APK debug-signed
  (code 11, same package); webOS IPK control Version 0.10.0; Tizen config
  version 0.10.0.

## Artifacts

| Platform | Version | Size (bytes) | SHA-256 |
|---|---|---:|---|
| Android phone APK | 1.9.0 (code 14) | 4,463,680 | `7fe8f890d62be800845f044d4dfccb23e8e9b366bd4a7a60386a31e9c5863889` |
| Windows desktop EXE | 1.2.0 | 122,098,138 | `1ebfa61db836d543ba83459679c43f87e4860ca0145e4054e3661e965724d4ba` |
| Android TV APK | 0.10.0 (code 11) | 7,123,220 | `e6923ef7091afc08f272c1033ffd9cec796689f2aa0710dd2aa77e890649eb4b` |
| LG webOS IPK | 0.10.0 | 593,620 | `92e01da50c8d638ca275e670d7ad39774a2a917b2212013445cdebfb83d7da10` |
| Samsung Tizen WGT (unsigned) | 0.10.0 | 781,261 | `17f055ce66022a6d3d26279aa06136c0da26f401cf99325a7cfd857176c7c3ad` |

## Release & repository
- Source pushed to GitHub and GitLab `luciferopensource/Lucifer-AstraX`
  (`main`, `af123d4`): Playback Polish overlay, phone/Android TV implementations,
  README/screenshots/reports/manifest.
- GitHub release:
  `https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-014257`
  (previous 1.1.0 release pruned; all 5 artifacts + latest.json uploaded).
- Manifest mirrors verified HTTP 200:
  `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json`
  and `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json`
  (6,927 chars; android 1.9.0 / windows 1.2.0 / androidtv 0.10.0 / webos 0.10.0 / tizen 0.10.0).
- GitLab raw mirror verified HTTP 200 with identical hashes.
- Telegram delivery: release note + phone APK + AndroidTV APK + webOS IPK +
  Tizen WGT + 5 screenshots, message IDs 1487–1496 (Windows EXE over bot limit;
  release link supplied).

## Notes
- Old repository `luciferopensource/Lucifer-Open-Source` deletion remains blocked
  by the GitHub token lacking `delete_repo`/admin (HTTP 403). Delete manually at
  GitHub repo Settings → Danger Zone or provide a token with that scope.
- Tizen WGT remains unsigned; sign with a Samsung/Tizen certificate profile.
- Jio catch-up still needs signed-in Jio tokens; generic programme/M3U catch-up
  URLs work.
