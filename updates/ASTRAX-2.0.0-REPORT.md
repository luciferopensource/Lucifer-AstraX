# Lucifer AstraX 2.0.0 — TV-Specific Features, Family Profiles & Parental Lock, Multi-Language UI

## Delivered features

### Android TV (0.12.0, code 13)
- **Google Assistant / voice search:** Voice button in Powerful Search and remote Search/Assist
  keys call `AndroidTV.startVoiceSearch()` → `RecognizerIntent.ACTION_RECOGNIZE_SPEECH`
  (with `<queries>` for Android 11+ package visibility). `onActivityResult` forwards the
  transcript to `window.__luciferVoiceResult`, which fills and runs unified search. Falls back to
  a toast when no recognizer is installed (e.g. emulator).
- **Watch Next on Android TV home:** favourites and recent channels are sent to native
  `TvWatchNext.sync()` and inserted into `TvContract.WatchNextPrograms` (API 26+; guarded on
  older devices). Cards use `lucifer://watchnext?id=…`; `MainActivity` handles `VIEW` intents and
  opens the channel through `window.__luciferWatchNextOpen`. Manifest adds TV EPG read/write
  permissions, `VIEW`/BROWSABLE intent filter and a `<queries>` speech block.
- **Hardware/software decoder + tunneled playback:** native `PlayerActivity` builds ExoPlayer with
  `DefaultRenderersFactory.setMediaCodecSelector(...)` filtering `MediaCodecInfo.hardwareAccelerated`
  / `softwareOnly` for Auto/Hardware/Software modes, and `DefaultTrackSelector` with
  `setTunnelingEnabled(true)` for the tunneled 4K toggle. Settings pass from the WebView overlay via
  the Android TV hook (`device` JSON) and are stored in TV & Desktop Controls.
- **Native quick zapping:** `android-tv-hook.js` sends a compact `zap` playlist (up to 500 entries
  around current channel, with offset/total) in the player payload. `PlayerActivity` parses it and
  handles Ch+/Ch−, PageUp/PageDown, digits (direct channel number), 0 / `KEYCODE_LAST_CHANNEL`
  recall, Enter commit and an on-screen zapping HUD. `MainActivity.dispatchKeyEvent` forwards
  channel keys, digits, last-channel and voice/search keys to `window.__luciferQuickZap.remoteKey`.

### LG webOS / Samsung Tizen / Android TV WebView overlay
- **Quick channel zapping:** `updates/tvpro/overlay-tvpro-section.js` captures Ch+/Ch− (keyCodes
  33/34/427/428), numeric digits with a 1.5 s commit timeout/OK, and last-channel recall via
  0 / Backspace / L. Top-left OSD shows channel number, name, quality/category and last channel.
- **Recents & mini player:** Recents strip on Home (current/watching channel highlighted, See all
  dialog), plus a floating native `<video>` mini player for direct HLS/MP4 streams with Restore,
  Close and Back-to-restore; Android TV playback remains native.
- **Profiles / Parental Lock / UI language / TV & Desktop Controls:** shared overlay screens.
- **Hidden/restricted channels:** `scBuildMetas` marks blocked channels/VOD hidden; they disappear
  from Search, folders, groups, Reorder, compiled Home/Browse cards and guide results. A global
  `App.go('player')` guard prompts for the parent PIN before playing a blocked channel.

### Windows desktop (2.0.0)
- **Always-on-top mini player (`T`, player HUD, Restore pill / Esc):** Electron main saves normal
  bounds, switches to an always-on-top 16:9 480×270 content-size window near the taskbar corner
  and restores bounds/fullscreen state on exit. Renderer hides player chrome and fills the window
  with the video.
- **Picture-in-Picture (`P`, HUD, controls screen):** Chromium `video.requestPictureInPicture()` /
  `document.exitPictureInPicture()` for the active player. Verified working with a user gesture.
- **Multi-window (`Ctrl+Shift+N`, controls screen, `vistaar:new-window`):** main process tracks all
  windows in a set, re-targets primary `win` for remote/updater when closed, and per-window IPC
  (fullscreen, clipboard, mini, recording) resolves the sender window. Verified two windows loaded.
- **Keyboard shortcuts:** Space play/pause, Left/Right seek 10 s, Up/Down volume, M mute,
  F fullscreen, P PiP, T mini player, R record, digits/PageUp/PageDown zapping, L/Backspace last
  channel, ? shortcut help (15-row modal), Ctrl+1–5 navigation, Ctrl+Shift+N new window.
- **System-tray recording:** HUD/keyboard starts `video.captureStream()` → `MediaRecorder`
  (WebM VP9/VP8); chunks stream over IPC to `vistaar:record-chunk` and are appended to
  `Videos\Lucifer AstraX\LuciferAstraX_<channel>_<timestamp>.webm`. Main creates a tray icon with
  Stop recording / Open recordings folder / Show Lucifer AstraX / Quit; stopping via tray sends
  `vistaar:record-command` back to the renderer. Verified a 3.5 s capture wrote a 5,196,483-byte
  WebM file through the real main-process path.

### Multi-profile & Parental Lock / Kids Mode
- **Overlay (webOS/Tizen/Android TV/Windows):** storage `vistaar.desktop.profiles.v1` holds active
  profile, PIN salt/hash, parental flags/categories/sources and per-profile `compiled`
  (favourites/favOrder/favNames/recent/queries/liveByGenre + tvpro recents) and `library`
  (folders/groups/hidden/order). Switching snapshots the current profile, applies the target and
  reloads. Leaving Kids Mode to a non-Kids profile requires the parent PIN (hashed, salted).
- **Profiles & Parental Lock screen (`vsfamily`):** profile cards with avatars/kinds, Add profile
  (name → Personal/Family/Kids), Rename/Delete, “Use Kids Mode now”, PIN setup/change (numeric
  keypad modal for TV/desktop + physical digit keys), parental enable, block adult content,
  multi-select locked categories and locked sources. Added/edited/removed Kids Mode restriction
  hides adult/News/Sports channels and Titles via DOM + search filters.
- **Phone (2.0.0):** `Prefs` adds profile metadata + per-profile state snapshots
  (`profiles.v1`, `activeProfile`, `profileState.<id>`, profile-scoped favourites/folders/groups/
  hidden/order/recents/VOD progress/languages/sources/category/startup), PIN hash/salt and
  parental settings. New `ProfilesActivity` (cards, add with Personal/Family/Kids radio dialog,
  rename via PIN, delete, switch with PIN when leaving Kids, UI language picker) and
  `ParentalActivity` (set/change/remove PIN, enable lock, block adult content, multi-select locked
  categories/sources, how-it-works). Settings adds Profiles & Kids mode, Parental lock & Kids
  Mode and UI Language rows; source/refresh/reset/clear actions and profile/parental screens are
  PIN-gated in Kids Mode.
- **Enforcement:** `CatalogRepository` filters blocked channels in `channels()`, `channelsFor()` and
  `filtered()`; `ChannelMeta.visibleOrdered` excludes blocked channels; Home/Browse double-check
  profile/parental version in `onResume`; `BaseActivity.openPlayer` plus catch-up launches in
  `SearchActivity`/`EpgActivity` prompt for the parent PIN before opening restricted channels.

### Multi-language UI (English, हिन्दी, Marathi, தமிழ், తెలుగు, বাংলা)
- Master translations: `updates/i18n/strings.data.js` (≈350 entries); generator
  `updates/i18n/build-i18n.cjs` outputs `updates/family/i18n-table.js` for the overlay and
  constant-pool-safe chunked `I18nTable.java` (17 chunks, no >64 KB constants) for Android.
- Overlay `famTr` supports exact entries, count patterns (channels/programmes/videos/results/
  sources/languages/folders/groups/reminders/categories), `·`-segment and `: `-prefix composites.
  A throttled MutationObserver translates new/changed overlay, search, EPG, settings, dialog and
  compiled text nodes + placeholder/title/aria-label attributes; language changes rescan existing
  nodes. `UI Language` picker (`vslanguage`) updates immediately and re-enters the screen.
- Phone `I18n.java` translates `Ui.text` at creation and `Ui.applyTypography` walks every view tree
  (screens, dialogs, checkboxes, hints, content descriptions) with the same exact/dynamic/composite
  logic. `BaseActivity` localizes new content, recreates non-player screens on language change and
  adds the UI Language picker.

## Verification
- **Windows dev Electron 2.0.0 overlay (local 12-channel M3U with Hindi/Telugu/Marathi/Tamil
  metadata, 4K, adult, VOD MP4 and an HLS test stream):**
  - Quick zapping: digits `12` showed OSD `12 · CNN NEWS18 / OK to tune`; Enter opened compiled
    player; PageDown switched to Hot Nights; `L` recalled Bhakti Sagar; OSD and recents updated.
  - Profiles/Parental: set PIN 1234, created Kids profile, locked News + Sports, adult filter on;
    switching to Kids left 4 live channels; `vistaar.desktop.library`/compiled favourites/history
    restored after PIN `1234` to leave Kids; `vs-kids-mode` class and DOM/Home filtering applied.
  - Desktop mini mode: `T` entered mini mode (480×270 inner, always-on-top, `vs-mini-mode`), Esc
    restored 1584×861; PiP activated with a user-gesture click; Ctrl+Shift+N opened a second
    window; `?` opened translated 15-row shortcut help; system-tray recording path wrote a valid
    5.2 MB WebM; multi-profile library/compiled isolation verified through the same APIs.
  - Floating TV mini player tested in the overlay: Restore returned to compiled playback for the
    same channel; recents strip showed `Watching now: Bhakti Sagar SD`.
  - UI language: Tamil home/nav/Guide/Recently watched/recents strip translated; Tamil language
    screen, Hindi Profiles screen and translated shortcut modal screenshots captured.
- **Windows packaged EXE 2.0.0:** launched `dist\win-unpacked\Lucifer AstraX.exe` with CDP; version
  2.0.0, overlay library/family/tvpro/i18n loaded, all new preload bridges exposed.
- **Android phone 2.0.0 (code 16, same signing key):** installed over 1.10.0 on emulator-5554
  (Android 7.0 API 24) keeping data. Settings shows Profiles & Kids mode / Parental lock & Kids
  Mode / UI Language; created `Kids` profile from the new-profile dialog; set PIN `1234` through
  ParentalActivity twice (confirm); switched to Kids; locked `Movies` via multi-select; Home showed
  no Movies channels in Kids Mode; leaving Kids prompted “PIN required to leave Kids Mode” and the
  PIN restored Personal with original favourites/recents; Hindi UI language translated nav,
  headers, rows and responsive layout.
- **Android TV 0.12.0 (code 13, same package/key):** installed over 0.11.0 on emulator-5554.
  WebView `0.12.0` loaded library/family/tvpro/i18n and native bridges (`startVoiceSearch`,
  `syncWatchNext`). Powerful Search shows the Voice button and 7 filter chips (1,253 channels).
  `remoteKey('digit:2')` + OK launched native `PlayerActivity`; `adb shell input keyevent 167`
  (CHANNEL_DOWN) dispatched from `MainActivity` through the overlay and launched native playback.
  API 24 emulator initially exposed `TvContract.WatchNextPrograms` missing (API 26 class); fixed
  with `Build.VERSION.SDK_INT < 26` guard and re-verified no crash. Voice intent call did not crash
  (no recognizer on the emulator); Watch Next insertion, decoder modes and tunneled playback require
  an Android 8+ TV and were compile-verified only.
- **LG webOS 0.12.0 IPK:** helper service 0.12.0, package `com.luciferopensource.iptv.webos`,
  overlay contains Powerful Search, Profiles & Parental Lock and TV & Desktop Controls.
  Real LG TV was unreachable on LAN during this release check; verify on TV when online.
- **Samsung Tizen 0.12.0 WGT:** unsigned package `LuciferOpenSrc.LuciferTV` contains the shared
  overlay (Profiles, Controls, Voice/quick zap strings); sign with your certificate before install.
- **Translation build:** 359 entries generated into overlay + 17 Java chunks; phone compile and
  release package succeeded with the generated table.

## Artifacts

| Platform | Version | Size (bytes) | SHA-256 |
|---|---|---:|---|
| Android phone APK | 2.0.0 (code 16) | 4,530,084 | `ee2e9665dddc78ab6afdb96658b40c808eca61b18348f9d718ea730da84203d3` |
| Windows desktop EXE | 2.0.0 | 122,154,183 | `5075819a4a795a42b892cfd60411ee112f06ab2ff98978eaa27618ff3e47f44d` |
| Android TV APK | 0.12.0 (code 13) | 7,127,852 | `1bc63e1b83165bb2b8657973c8998a88bcb38f1c1df052e0fd3435acd989dbfe` |
| LG webOS IPK | 0.12.0 | 658,582 | `2712813de88e4f0813f18dec993d13d2e4f6ba375382193f65cc9087a83c6b80` |
| Samsung Tizen WGT (unsigned) | 0.12.0 | 855,693 | `be2c303ab673c77558bf844ddab0846557b8940047178efb79b5cb286dd16310` |

## Release & repository
- Source pushed to GitHub and GitLab `luciferopensource/Lucifer-AstraX` (`main`, `092769f`):
  TV/Desktop overlay family+i18n+tvpro sections, Android TV native voice/Watch Next/zapping/decoder
  code, Windows main/preload mini window/PiP/multi-window/tray recording, phone profiles/parental/
  i18n activities, translated README/screenshots/release report/manifest.
- GitHub release:
  `https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-040412`
  (all 5 artifacts + latest.json uploaded, previous 1.3.0 release pruned).
- Manifest mirrors verified HTTP 200:
  `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json`
  and `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json`
  (7,918 bytes; android 2.0.0 / windows 2.0.0 / androidtv 0.12.0 / webos 0.12.0 / tizen 0.12.0).
- Telegram delivery: release note + phone/AndroidTV APKs + webOS IPK + Tizen WGT + 4 screenshots,
  message IDs 1511–1519 (Windows EXE over bot limit; release link supplied).

## Notes
- Android TV Watch Next requires Android 8.0+ (API 26); `PlayerActivity` quick zapping uses the
  channel payload list (max 500 channels around the current channel for very large catalogues).
- Floating mini player on webOS/Tizen works for direct HLS/MP4 streams; DASH/protected streams
  show “Mini player is not available for this stream” and continue in the full player.
- Windows recording captures the current `<video>` element via MediaRecorder (WebM, VP9/VP8);
  protected/DRM streams may not be capturable and show a recording failure toast.
- Old repository `luciferopensource/Lucifer-Open-Source` deletion remains blocked by the GitHub
  token lacking `delete_repo`/admin (HTTP 403). Delete manually or provide a token with scope.
- LG real TV was unreachable during final verification; IPK uses the verified overlay/helper build
  pipeline. Samsung Tizen WGT is unsigned; sign before installing.
- Jio catch-up needs signed-in Jio tokens; generic catch-up URLs work.
