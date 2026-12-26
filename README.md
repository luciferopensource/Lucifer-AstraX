<p align="center">
  <img src="updates/branding/astraX-promo-1.jpg" alt="Lucifer AstraX — Open Source IPTV" width="100%">
</p>

<p align="center">
  <img src="updates/branding/astraX-promo-2.jpg" alt="Lucifer AstraX — Built with Passion for the Community" width="100%">
</p>

<h1 align="center">Lucifer AstraX</h1>
<p align="center"><b>Your Channels. Your Universe.</b><br>
Premium open-source IPTV for Windows, Android phones, Android TV, LG webOS and Samsung Tizen.</p>

<p align="center">
  <a href="https://github.com/luciferopensource/Lucifer-AstraX/releases/latest"><img alt="Download" src="https://img.shields.io/badge/Download-Latest%20Release-f4d68c?style=for-the-badge"></a>
  <a href="https://gitlab.com/luciferopensource/Lucifer-AstraX"><img alt="GitLab mirror" src="https://img.shields.io/badge/Mirror-GitLab-7c5cff?style=for-the-badge"></a>
  <img alt="Platforms" src="https://img.shields.io/badge/Platforms-Windows%20%7C%20Android%20%7C%20Android%20TV%20%7C%20webOS%20%7C%20Tizen-38e8ff?style=for-the-badge">
</p>

## Download

| Platform | Version | Artifact |
|---|---|---|
| Android phone | 2.2.1 (code 38) | `Lucifer-AstraX-Phone.apk` |
| Windows desktop | 2.1.12 | `Lucifer-AstraX-Desktop-x64.exe` |
| Android TV | 0.13.12 (code 26) | `Lucifer-AstraX-AndroidTV.apk` |
| LG webOS TV | 0.13.12 | `Lucifer-AstraX-webOS-0.13.12.ipk` |
| Samsung Tizen TV (unsigned WGT) | 0.13.12 | `Lucifer-AstraX-Tizen-0.13.12.wgt` |

## Telegram release delivery

`updates/publish-update.cjs --github` sends the release summary and every platform package to the owner Telegram chat via `updates/telegram-release.cjs` (`TELEGRAM_BOT_TOKEN` / `TELEGRAM_ALLOWED_USER_ID` in `%APPDATA%\opencode-telegram-bot\.env`). Because Telegram Bot API multipart uploads are capped at 50 MB, the 122 MB Windows installer is split into three under-45 MB parts with a `copy /b` join command; phone APK, Android TV APK, webOS IPK and Tizen WGT go whole with version, size and SHA-256 captions. Set `LUCIFER_TELEGRAM_AUTO=0` to skip for local publishes.

All builds are published with SHA-256 hashes in
[`updates/latest.json`](updates/latest.json) and
[`updates/SHA256SUMS.txt`](updates/SHA256SUMS.txt).

> Package IDs and signing keys are unchanged so Lucifer AstraX installs over
> the previous Lucifer IPTV builds and keeps your sources, favourites,
> reminders and settings.
>
> Samsung Tizen WGT is unsigned and must be signed with your Samsung/Tizen
> certificate profile before installing. Tizen web widgets cannot host the
> inbound LAN phone-remote server (the app explains this).

## Latest update - TV 0.13.19 (Android TV code 33) · phone 2.2.1 (code 38) · desktop 2.1.19

- **Player HUD fix (Back to channels):** live testing on the real LG webOS TV found that hovering the player HUD's **Back to channels** button with the Magic Remote turned the pill white while its label stayed near-white, making it unreadable. It now uses an explicit white pill with dark text (and no hover lift/shadow), matching the other HUD buttons. Shared TV bundle fix for Android TV, LG webOS and Samsung Tizen 0.13.19; phone 2.2.1 / desktop 2.1.19 unchanged.
- **Live-tested on the physical LG webOS TV (192.168.0.108):** updated from 0.13.14 to 0.13.18 for a full live sweep (Home, Search, Free TV, HD, Quick Guide filters/day/reminders/search modal, Favourites, Settings screens and dialogs, StreamBox sources add/cancel, live HLS playback, mini player, Ch+/Ch- zapping, direct number tuning, HUD option dialogs, Diagnose) and then installed **0.13.19** and ran the final live suite: **16/16 PASS** (Home 0.13.19, top tabs, Search, Free TV, HD, Guide with preview video, live playback, HUD show, Back-to-channels hover contrast white bg + dark text, Red-key Guide from player, Back keeps playback, Settings, Check for updates shows up to date 0.13.19, no JS exceptions). Test recents were cleaned up and the TV was left on Home.
- **Artifacts:** Android TV `Lucifer-AstraX-AndroidTV-0.13.19.apk` (versionCode 33, debug-signed as before, SHA-256 `ef5a6f72…`), LG webOS `Lucifer-AstraX-webOS-0.13.19.ipk` (SHA-256 `677dd142…`), Samsung Tizen `Lucifer-AstraX-Tizen-0.13.19.wgt` (unsigned, SHA-256 `628b33ea…`). Report: [`updates/ASTRAX-0.13.19-REPORT.md`](updates/ASTRAX-0.13.19-REPORT.md).
- **Limits:** only the physical LG webOS TV was live-tested; Android TV 0.13.19 and Tizen 0.13.19 share the same bundle but were not re-run on an Android TV emulator / Tizen hardware for this CSS-only change. Package IDs, signing keys and user data unchanged; Tizen WGT/Windows installer unsigned as before; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — phone 2.2.1 (code 38) · desktop 2.1.19 · TV 0.13.18

- **Audio language fix (multi-audio channels):** saved audio language (e.g. Hindi on Cartoon Network HD+ Hindi, or any multi-language HLS/DASH channel) now actually plays on first open — pehle saved Hindi override apply hone ke baad bhi audio silent reh sakta tha aur English → Hindi retap karne par chalta tha. Ab saved track preferences first READY par phir se apply hoti hain, track groups badalne par re-apply hoti hain, missing/stale override clear ho kar default audio chalti hai, aur language-code/title fallback se purani saved keys (Media3 `hi|Hindi` vs mpv `hin|` / `hi|`) bhi match hoti hain. Audio track clear + select hota hai taaki Media3 ka silent renderer reset ho.
- **Verified on signed release:** multi-audio HLS channel (English + Italian) — Italian preference saved karke fresh open karne par pehle hi open me Italian selected/active (Media3: `Audio: mp4a.40.2 · it`, Italian group selected; mpv: `Italian ✓` first open), English ↔ Italian manual switching + per-channel persistence; VOD core regression **41/41**; mpv multi-audio HLS audio+video playback. Physical phone/real mouse-wheel aur ARM hardware pehle ki tarah test nahi ho sake (report dekhein).
- **Includes all 2.2.0 features:** redesigned premium player overlay UI, shared volume + gestures (including horizontal swipe seek), dual engine Media3 + real libmpv (Android 8.0+), Auto-fallback, diagnostics/troubleshooting, controlled engine restart from last position, PiP, speed/aspect/quality/subtitles, `Settings → Player engine / Player gestures`.
- **Other devices unchanged:** desktop 2.1.19 and Android TV / LG webOS / Samsung Tizen 0.13.18 packages are byte-identical; same phone package ID, signing key and user data. Physical LG TV untouched (0.13.14). Installer/Tizen WGT remain unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — phone 2.2.0 (code 37) · desktop 2.1.19 · TV 0.13.18

- **Premium Astro player redesign (Android phone):** layered full-screen video, subtle top info (channel, category/HD, red LIVE badge, NOW/NEXT guide strip with a programme progress line, favourite, watch later, back), compact glass centre controls (play/pause + ±10s or previous/next channel) and a slim bottom strip (thin seek bar or LIVE pill + speaker + quality / audio / subtitles / aspect / More). The old oversized bottom panel and permanently visible full-width volume slider are gone; sleep timer, PiP, record, download, retry, fullscreen, engine diagnostics and troubleshooting live in the clean More sheet (long-press anywhere or ⋮).
- **Real dual-engine playback:** new engine abstraction with **Media3 / ExoPlayer** and a real **libmpv (native)** adapter (`dev.jdtech.mpv:libmpv:0.5.1` AAR; arm64-v8a, armeabi-v7a, x86, x86_64). `Settings → Player engine` offers **Auto (default, Media3 preferred, mpv only as an eligible fallback)**, Media3, and mpv on Android 8.0+; plus **Auto-fallback** toggle, last-used engine memory, Engine diagnostics (real versions, codecs, tracks, states, fallback count, last error) and Troubleshooting. Switching engine while playing asks first and restarts the same source from the kept position. mpv cannot play DASH/ClearKey streams; Auto uses Media3 for those, and manual mpv shows a clear gate message when fallback is off.
- **Shared volume and gestures:** one volume model (0–100 % + mute + last volume) drives both engines from the speaker icon (tap = mute, long-press = small anchored slider popup), hardware volume keys, D-pad up/down, keyboard +/-/M, mouse wheel (implemented) and vertical right-half gesture. Single tap toggles controls, double-tap left/right seeks ±10 s, **horizontal swipe left/right seeks** with a visible indicator and progress bar (forward/back, 120 s across the screen), vertical left = brightness / right = volume, long-press opens More. `Settings → Player gestures` toggles double-tap seek, vertical brightness/volume swipe and horizontal swipe seek. Keyboard/arrow keys: Left/Right ±10 s, Space/Enter/Media play-pause, F fullscreen, M mute, menu/More on long-press. VOD/catch-up keep speed (0.5×–2×), resume prompt, subtitle/audio/quality overrides; live streams hide seek/speed and show channel skip controls.
- **Verified on signed release builds:** Android TV picture-in-picture on API 28 (pinned PiP window with video), Media3 VOD/live on API 24 (HLS live via local relay) and API 28, real mpv VOD (H.264/AAC, seeking, audio-track pick, speed, aspect, volume, shared controls, engine round-trip mpv ↔ Auto with position kept), Auto fallback Media3 → mpv on an unsupported MPEG-PS file (fallback counter 1, actual `ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED` recorded), mpv live HLS (audio+video), DASH/ClearKey gate with fallback on/off, Settings dialogs/page navigation and gesture toggles. Release automation: Media3 VOD core 41/41, menus/diagnostics/engine switch 45/45 + 11/11, live 10/10, Settings 29/29, gesture toggle 9/9, mpv VOD 29/29 (plus fallback, live HLS and gate checks). Physical phone/ARM hardware and real mouse-wheel input were not available in this environment (see `updates/ASTRAX-2.2.0-REPORT.md`).
- **Other devices unchanged:** desktop 2.1.19, Android TV / LG webOS / Samsung Tizen 0.13.18 packages are byte-identical to the previous release; only the Android phone APK changed (same package ID, signing key and user data). Physical LG TV remains untouched (0.13.14). Installer/Tizen WGT remain unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — desktop 2.1.19 · TV 0.13.18 · phone 2.1.19

- **Phone custom download/recording folder:** Android `Downloads & recordings → Change location` now has **Custom folder… — choose or create a folder in the file manager**. It opens the system file picker (SAF) where you can browse anywhere, create a new folder (⋮ → New folder) and select it. The location card shows e.g. `Internal storage / AstraX Custom` · `Custom folder (picked in file manager)` and the permission persists.
- **Downloads write directly into the picked folder** via SAF DocumentsProvider (scoped-storage safe): `.part` during download → renamed to final `.mp4/.ts`; `CUSTOM FOLDER FILES` lists saved files with Play / Delete; active transfers keep progress/speed/ETA/Cancel. Other options (App storage, SD card volumes, Public Downloads on Android 9 and older) remain.
- **Verified:** API 24 emulator — picker flow created `AstraX Custom` via file manager + SELECT; prefs `downloadLocation=custom` + `downloadTreeUri`; a real 6 MB test download saved in the folder, listed in the UI, Delete removed it; custom-folder automation **15/15 PASS**, no FATAL.
- **Other devices:** Windows 2.1.19 already has Change folder / New folder in the Download manager; Android TV / webOS / Tizen 0.13.18 are unchanged (TV apps do not store downloads). Installer/Tizen WGT remain unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked; physical TV untouched (0.13.14).

## Previous update — desktop 2.1.19 · TV 0.13.18 · phone 2.1.18

- **One StreamBox sources flow on every device:** adding/managing sources now has identical wording everywhere — **Settings → StreamBox sources** (PC/TV: under the Library tab; phone: Settings row or the Home `Source: …` chip) → dialog **StreamBox sources** → **+ Add Source** → **Add StreamBox source** (Title + M3U/M3U8/PHP/JSON URL, `streambox://open/…` link or 32-char token) → **Add Source** / Save changes. Edit = **Edit StreamBox source**; Remove/Apply/Reset unchanged.
- **Phone polish:** old `Playlist sources` / `Add playlist source` / `Add source` names are replaced by the shared wording; the add-source link field now starts empty with the shared hint, so typing or pasting a token no longer needs deleting a pre-filled `https://`.
- **Verified:** PC CDP `pc-sources.cjs` 8/8 and `pc-regression.cjs` 16/16; Android 2.1.18 (code 35) API 24 emulator 14/14 (Settings row, dialog, Add Source, `Add StreamBox source`, QA Source saved in prefs, Edit title, Reset built-in sources, Home chip dialog, no FATAL).
- Includes previous features: Universal Search recent searches, Watch later, Windows + Android download managers with save-location picker, six-tab phone bottom navigation (Home · Free TV · HD · Guide · Favourites · Settings). Installer/Tizen WGT remain unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked; physical TV untouched (0.13.14).

## Previous update — desktop 2.1.18 · TV 0.13.17 · phone 2.1.17

- **Phone bottom navigation parity:** every phone screen now has six tabs — **Home · Free TV · HD · Guide · Favourites · Settings** — with icons and compact labels that fit a 360dp phone. Free TV and HD open the existing shortcut screens (Free TV = direct playlist URL sources, HD = HD/4K channels), the active tab stays highlighted, and switching Free TV ↔ HD reuses the same screen.
- **PC / TV top navigation:** Windows desktop 2.1.18 and Android TV / LG webOS / Samsung Tizen 0.13.17 already keep **Home · Free TV · HD · Guide · Favourites** in the shared top bar (Guide stays visible even without Jio sign-in). Their packages are unchanged in this follow-up release. Physical LG TV is still on 0.13.14 (untouched) — its installed version predates the 0.13.15+ nav; published 0.13.17 has all three.
- **Phone 2.1.17 (code 34)** includes everything from phone 2.1.16: Universal Search recent searches, Watch later, Downloads & recordings manager (background downloads + save-location picker). Verified on API 24 emulator: bottom-nav suite **24/24 PASS** (six tabs on Home/Free TV/HD/Guide/Favourites/Settings/Search, active switching, no FATAL); screenshots confirm labels fit without clipping.
- Package IDs, signing keys and data unchanged; Windows installer/Tizen WGT remain unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — desktop 2.1.18 · TV 0.13.17 · phone 2.1.16

- **Powerful Search 2.0 — recent searches:** PCs/TVs and Android phones now remember the last 8 searches. Chips appear while the search box is empty; tap to search again or Clear to forget. Channels + TV Guide programmes + VOD results, HD/4K + language filters and voice search (phone / Android TV) stay as before.
- **Watch later (watchlist):** new Home row on PC/TV and Android phones. Toggle from VOD search cards and player controls (PC/TV) or the preview sheet and player bookmark (phone); Android TV Watch Next sync includes watch-later items. Continue watching keeps working as before.
- **Download manager panel (Windows):** open from Settings → Downloads or the player Download button. Live progress bar, percent, speed, size, elapsed time and time left; Cancel, completed/cancelled/failed cards, Play file, Show in folder, Remove from list, Clear finished and Change folder. Multiple downloads run at once and continue while you browse; history is persisted.
- **Downloads & recordings manager + save location (Android phone):** active VOD downloads and recordings update live in place (progress bar, percent, size, speed, elapsed, time left, Cancel); VOD downloads continue in the background after leaving the player; completed files list with Play / Delete. Save location picker: App storage (default), SD card volumes, or Public Downloads folder on Android 9 and older (storage permission required; Android 10+ uses app storage because of scoped storage).
- **Fixes & automation:** navigation resets stale page scroll so Quick Guide never clips after scrolling Settings. Added `updates/tests/pc-search-recents.cjs`, `pc-watchlater.cjs`, `pc-downloads.cjs` next to the 16-check `pc-regression.cjs` (all passing: 14/14, 12/12, 24/24, 16/16). Windows installer/Tizen WGT remain unsigned; TV apps do not store downloads; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked; physical TV untouched. Still pending: XMLTV custom EPG, Mini Guide in player, Sources tab + Sources (N) comparison, Settings search/reset-all, full localization, phone landscape/edge-to-edge, more.

## Previous update — desktop 2.1.17 · TV 0.13.16 · phone 2.1.15

- **Phone Free TV + HD shortcuts:** Home now has compact **Free TV** and **HD** chips. Free TV lists channels from direct playlist URL sources (PHP / M3U / M3U8 / STB / JSON); HD lists HD / 4K channels. Both keep source/language/category filters, preview and bottom nav.
- **Guide D-pad Back:** Quick Guide chips now end with a remote-focusable **‹ Back** chip (Left from Clear All wraps to it, OK closes the Guide) alongside the visible top-left Back button, selector-menu Back rows and phone dialog Back button.
- **Settings & refresh polish:** opening Settings focuses the first real row (**Appearance**) instead of Refresh channels; launch auto-refresh now shows a subtle channel-count delta toast only when an existing catalogue actually changes.
- **Release hygiene:** added `updates/tests/pc-regression.cjs` (16 automated shared checks) + README, and `updates/SIGNING.md` for Windows/Tizen signing setup. Actual code-signing certificates, physical TV/Tizen/Android TV testing and larger items (XMLTV EPG, Settings search/reset-all, full localization) remain pending.
- Includes all 2.1.16 fixes (60 Hz Settings loop, auto refresh every open, Guide fixes, updater temp cleanup). Package IDs, signing keys and data unchanged; Tizen WGT unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — desktop 2.1.16 · TV 0.13.15 · phone 2.1.14

- **Guide Back + Language controls:** Quick Guide now shows a visible **‹ Back** button (top-left) and every **Languages / Categories / Day** menu starts with a **‹ Back** row; Back closes an open menu first. Android phone Guide Languages/Categories dialogs include an explicit **Back** button.
- **Automatic source refresh on every open:** every launch, reinstall or foreground open automatically refreshes StreamBox / playlist sources on Windows, Android TV, LG webOS, Samsung Tizen and Android phone (no Settings → Refresh StreamBox click); cached channels remain the offline fallback.
- **Settings & PC performance:** fixed the 60 Hz Settings mutation/re-render loop behind PC lag/glitches (Settings idle 3 s: 525 mutations + 175 layouts → 0 mutations + 7 ms task), stopped the StreamBox sources row leaking into Startup/Account/About, Source health appears immediately, About Device shows Windows Desktop / Android TV, Diagnostics value updates, HD preview DOM churn removed, and updater temp installers are cleaned up.
- Includes 2.1.15 Free TV + HD + Guide navigation, 2.1.14 Guide search/modal fixes and 2.1.13 desktop auto-install (live-verified 2.1.15 → 2.1.16). Package IDs, signing keys and data unchanged; Tizen WGT unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — desktop 2.1.15 · TV 0.13.14 · phone 2.1.13

- **Free TV, HD and Guide all stay in the top navigation:** Windows, Android TV, LG webOS and Samsung Tizen now show **Home · Free TV · HD · Guide · Favourites** (plus **Jio TV** when signed in). **Free TV** opens the full Free TV channel screen again (sources, language/category lists, playlist field), **HD** opens the dedicated HD channel list, and **Guide** still opens the Quick Guide overlay over any screen and stays visible even when signed out. The Guide router no longer hijacks the `freetv` route.
- **Includes 2.1.14 Guide fixes and 2.1.13 desktop auto-install:** day-aware Quick Guide programme search, single-Escape search dialog close on desktop, click-outside selector menu dismissal, compact day-first phone Guide subtitle, automatic silent desktop updates (live-verified 2.1.14 → 2.1.15), 2.1.12 Guide-first navigation features, 2.1.11 playlist URL sources and four PlugX JIO defaults. Android phone stays 2.1.13. Package IDs, signing keys and data unchanged; Tizen WGT remains unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — desktop 2.1.14 · TV 0.13.13 · phone 2.1.13

- **Guide fixes on every device:** Quick Guide programme search on Windows, Android TV, LG webOS and Samsung Tizen now follows the day selected in the guide (previously it always searched Today). On desktop the search dialog closes with one Escape/Back press while typing, and clicking outside an open selector menu dismisses it. On Android phone the TV Guide subtitle shows the selected day with compact counts (`Today · 1338 channels`, `Tomorrow · 33/1338 channels`) and hidden helper text behind the floating bottom bar is removed.
- **Includes 2.1.13 desktop auto-install test mode:** with `autoInstall` in `update-state.json` (or `LUCIFER_AUTO_INSTALL=1`) the desktop app checks on launch and every 2 minutes, verifies size + SHA-256, installs silently and relaunches with no prompt — live-verified on the test PC (2.1.13 → 2.1.14). Also includes 2.1.12 Guide-first navigation, 2.1.11 playlist URL sources and four PlugX JIO defaults, 2.1.10 cosmic logo. Package IDs, signing keys and data unchanged; Tizen WGT remains unsigned; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — desktop 2.1.13 · TV 0.13.12 · phone 2.1.12

- **Windows automatic update install (testing mode):** when `autoInstall` is enabled in the desktop `update-state.json` (or `LUCIFER_AUTO_INSTALL=1`), the app checks on launch and every 2 minutes, downloads the newer installer, verifies size + SHA-256, runs NSIS silently and relaunches without the Later/Update prompt. Default installs keep the 12-hour check and prompt flow.
- **Includes 2.1.12:** Guide-first Quick Guide navigation across Windows, Android TV, LG webOS, Samsung Tizen and Android phone; 2.1.11 playlist URL sources and PlugX defaults; 2.1.10 cosmic logo. TV/phone builds remain 0.13.12 / 2.1.12; package IDs/signing keys/data unchanged; Tizen WGT remains unsigned.

## Previous update ? 2.1.12 / TV 0.13.12 / phone 2.1.12

- **Guide-first channel browsing on every device:** the **Guide** tab is now always visible even without a Jio sign-in and opens the Quick Guide grid directly. Windows / Android TV / LG webOS / Samsung Tizen top navigation shows **Home · Guide · HD · Favourites** (Jio TV stays when signed in); Free TV routes open the same guide and the focused channel preview plays behind the grid. Android phone bottom navigation shows **Home · Guide · Favourites · Settings**, with the full redesigned TV Guide one tap away.
- **Guide layout:** Languages / Categories / Day selectors, quick chips (Clear All, Most Popular, For You, favourite channels, languages, categories), day chips, 2-hour timeline with NOW marker, channel logo rows, blue focused programme block and colour-key legend; programme details keep Remind me / Catch-up / Watch live / Close.
- **Includes 2.1.11:** direct M3U/M3U8/PHP/STB/JSON playlist URL sources with four built-in Premium PlugX JIO playlist defaults, ClearKey/DASH/redirect plumbing, 2.1.10 cosmic logo and all earlier fixes. Package IDs, signing keys and user data unchanged; Samsung Tizen WGT remains unsigned; Tizen third-party playlist fetch depends on provider CORS headers; DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — 2.1.11 / TV 0.13.11 / phone 2.1.11

- **Playlist URL sources:** the source manager now accepts direct http(s) **M3U / M3U8 / PHP / STB / JSON** playlist URLs alongside StreamBox links and 32-character tokens — add, rename, replace a link, remove, merge and pick active sources. Shared web/TV and native phone source managers both support arbitrary playlist URLs; Free TV playlist link fields accept them too.
- **Premium PlugX JIO playlists built in:** four defaults are added on new installs and once to existing source lists without removing custom entries — **PlugX JIO TV (OTT/NS)** (`premiumplugx.live/jiotv/playlist.php`), **PlugX JIO TV (TiviMate)** (`premiumplugx.net`), **PlugX JIO STB (OTT/NS)** (`premiumplugx.live/stb/playlist.php`) and **PlugX JIO TV+ STB (TiviMate)** (`stb.premiumplugx.net`).
- **Playback plumbing:** M3U parsing reads `#EXTHTTP` headers/cookies, `#KODIPROP` ClearKey `KID:KEY` pairs and `inputstream.adaptive.manifest_type=mpd`. Extensionless TiviMate `/stream` redirects resolve to the final manifest with `__hdnea__` token propagation — through the desktop helper proxy, the LG webOS helper service, the native Android TV LocalProxy and the phone `resolveSessionUrl` path.
- **Included from 2.1.10 / earlier:** cosmic crown-and-orbit logo rollout, 2.1.9 Quick Guide overlay and phone guide redesign, 2.1.8 name-based HD detection, 2.1.7/2.1.6/2.1.5 fixes. Package IDs and signing keys unchanged; Samsung Tizen WGT stays unsigned; third-party playlist CORS on Tizen depends on the provider. DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.

## Previous update — 2.1.10 / TV 0.13.10 / phone 2.1.10

- **New Lucifer AstraX logo everywhere:** the cosmic crown-and-orbit **A** emblem (purple play-button core, glowing ring, Earth horizon, **LUCIFER AstraX** wordmark and “YOUR CHANNELS. YOUR UNIVERSE.” tagline) replaces the old gold icon on **every platform** — Windows installer/window/taskbar/tray/in-app header/splash, Android phone launcher/round/adaptive/splash/in-app header, Android TV launcher icon and TV banner, LG webOS icons, Samsung Tizen icon and the shared Windows/TV web UI header/splash brand marks. Old icon files and old SVG logo sources were removed/replaced; all assets regenerate from `updates/branding/astraX-logo-source.png` with `node updates/branding/build-brand-assets.cjs`.
- **Includes 2.1.9:** Quick Guide overlay over live video on Windows / Android TV / LG webOS / Samsung Tizen (Languages / Categories / Day selectors, quick chips, 2-hour timeline with NOW marker, channel logo rows, blue focused programme block, colour-key legend) and the redesigned phone TV Guide (selectors, quick chips, logo tiles with favourite hearts, blue selected/live blocks, NOW line).
- **Includes 2.1.8:** empty HD tab fixed with name-based HD/HD+/FHD/UHD/4K/1080p/720p detection; **2.1.7** StreamBox source recovery/new-link import, Settings refresh scroll/focus and metadata cache; **2.1.6** download folder, Home freeze/loading and EPIPE guard; **2.1.5** seekable StreamBox downloads and HLS sniffing. Package IDs and signing keys unchanged; Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.9 / TV 0.13.9 / phone 2.1.9

- **Quick Guide overlay (Windows, Android TV, LG webOS, Samsung Tizen):** Guide buttons/tabs now open a bottom-sheet TV guide over live video — **Languages / Categories / Day** selectors, quick chips (**Clear All, Most Popular, For You**, favourite channels, top languages and categories), a 2-hour timeline with 30-minute ticks and a live NOW marker, channel logo rows (number badge + favourite heart) and rounded programme blocks with the focused block in blue and its time range. D-pad/OK/Back navigation; **Yellow = Set Favourite, Green = For You, Red = jump to Now, Blue = programme Search**. OK on a live programme switches channel; OK on another programme opens Remind me / Catch-up.
- **Phone TV Guide redesign:** the phone TV Guide now has the same quick-guide controls — Languages / Categories dialogs, quick chips (Clear All, Most Popular, For You, favourite channels, languages, categories), channel logo tiles with favourite hearts, rounded blocks with a blue selected/live block and time range, and a white NOW triangle + line. For You shows favourites + recently watched; Most Popular moves favourites/recents first.
- **Fixes:** desktop shortcuts no longer intercept arrow keys while the guide is open over the player; the Home recents strip and mini player no longer overlap the overlay; EPG program dialog punctuation fixed.
- **Includes 2.1.8:** empty HD tab fixed with name-based HD/HD+/FHD/UHD/4K/1080p/720p detection; **2.1.7** StreamBox source recovery, new-link source import, Settings refresh scroll/focus and metadata cache; **2.1.6** changeable Windows download folder, Home freeze/loading and EPIPE guard; **2.1.5** uploaded/seekable StreamBox downloads and HLS sniffing. Package IDs and signing keys unchanged; Samsung Tizen WGT remains unsigned. Language filters depend on feed language tags; Most Popular orders favourites/recents (no view tracking).

## Previous update — 2.1.8 / TV 0.13.8 / phone 2.1.8

- **HD tab fixed:** HD channels now appear even when StreamBox/M3U feeds omit resolution tags — HD is detected from channel names (**HD, HD+, FHD, UHD, 4K, 1080p, 720p**) during feed merge and in HD tab/player filters. A Zee feed that showed 0 HD channels now lists 14 HD channels.
- **Includes 2.1.7:** restored missing default StreamBox sources, new StreamBox links are added as visible sources, Settings Refresh keeps scroll position/focus, and cached channel metadata cuts idle CPU ~14× with instant Home scroll.
- **Includes 2.1.6:** changeable Windows download folder, Home freeze/loading fixes and EPIPE guard; **2.1.5** uploaded/seekable StreamBox downloads; **2.1.4** logo/viewport, **2.1.3** theme, **2.1.2** EPG and **2.1.1** fixes. Package IDs and signing keys unchanged; Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.7 / TV 0.13.7 / phone 2.1.7

- **StreamBox sources restored:** a one-time migration rebuilds missing built-in default sources when a profile was stuck with only Main StreamBox, without duplicating existing links.
- **Adding a link now adds a source:** pasting a StreamBox link/token in **Free TV & StreamBox** creates a new StreamBox source (e.g. StreamBox 2), visible immediately in **StreamBox sources** and saved across restarts.
- **Settings refresh fixed:** **Refresh StreamBox feed** keeps the Settings scroll position and focused row instead of jumping upward.
- **Performance & Home scroll:** channel metadata is cached until sources/filters/favourites change, removing repeated catalog rebuilds from UI timers; Home responds faster and scroll works as soon as channels load.
- **Includes 2.1.6** changeable Windows download folder, Home freeze/loading fixes and EPIPE guard; **2.1.5** uploaded/seekable StreamBox downloads; **2.1.4** logo/viewport, **2.1.3** theme, **2.1.2** EPG and **2.1.1** fixes. Package IDs and signing keys unchanged; Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.6 / TV 0.13.6 / phone 2.1.6

- **Change download folder (Windows):** **TV & Desktop Controls → Download folder** opens the native folder picker; downloads and Open downloads folder use the chosen folder immediately. **Reset download folder** returns to `Downloads\Lucifer AstraX`. The choice persists across restarts.
- **Home freeze fix:** closing a recently watched/recent channel no longer narrows focus to the Continue watching row; keyboard, mouse and D-pad navigation keep working across Home when Continue watching / Recently watched rows are present.
- **Faster Home loading:** Free TV channels appear immediately while StreamBox sources load in parallel with a 12-second timeout, instead of staying on “Loading your channels…”.
- **Desktop stability:** closed stdout/stderr pipes (terminal/launcher exited) no longer raise the `EPIPE: broken pipe` main-process dialog.
- **Includes 2.1.5** uploaded/seekable StreamBox video downloads and robust HLS saving, plus **2.1.4** logo/viewport, **2.1.3** theme, **2.1.2** EPG and **2.1.1** fixes. Package IDs and signing keys unchanged; Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.5 / TV 0.13.5 / phone 2.1.5

- **StreamBox uploaded-video downloads:** uploaded movies/videos from StreamBox and Free TV that are not tagged VOD now get the player **Download** button as soon as playback is finite, seekable and non-live (e.g. HLS VOD or direct files) — on Windows desktop and Android phone.
- **Smarter HLS saving:** downloads detect HLS from Content-Type or the `#EXTM3U` header even when the URL has no `.m3u8` extension or carries tokens, saving a playable `.ts`/`.mp4` file instead of raw playlist text.
- **Where files save:** Windows → `Downloads\Lucifer AstraX` (TV & Desktop Controls → Open downloads folder); Android phone → **Settings → Recordings & Downloads** (app `Movies/Lucifer AstraX/Downloads`). DRM/ClearKey/license/DASH/encrypted HLS remain blocked; TV apps still do not store downloads.
- **Includes 2.1.4/2.1.3/2.1.2/2.1.1** logo refresh, viewport/white-strip fix, theme fixes, automatic live TV guide and audit fixes. Package IDs and signing keys unchanged; Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.4 / TV 0.13.4 / phone 2.1.4

- **Professional logo refresh:** cleaner gold **A** monogram with an astral star inside a dark rounded plate, applied to the shared desktop/TV header/player brand mark, Windows installer icon, Android phone launcher/round/splash icons, Android TV launcher icon and TV banner, LG webOS and Samsung Tizen packages.
- **Viewport / white strip fix:** letterbox margins now follow the active screen and theme — black behind the video player, active theme background on menus and custom screens — removing the white strip on the right side in Light theme.
- **Includes 2.1.3** theme-aware Favourites/Diagnostics/Controls/Profiles/Search screens, **2.1.2** automatic live TV guide (Now programme titles under channel cards/rows, guide and player NOW/NEXT for Free TV and StreamBox/JioTV channels) and all 2.1.1/audit fixes.
- Package IDs and signing keys are unchanged so existing installs update in place and keep data. Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.3 / TV 0.13.3 / phone 2.1.3

- **Theme & readability fix:** Favourites & Collections, Playback Diagnostics, TV & Desktop Controls, Profiles/Language and Search screens now follow the selected Light/Dark theme instead of using a hardcoded dark background. Titles, descriptions, cards, badges, diagnostics logs and selected rows update immediately when switching theme; the white strip on the right side (theme letterbox mismatch) is fixed.
- **Includes 2.1.2:** automatic live TV guide — current programme titles under Home channel cards and in Browse rows, plus guide/player NOW/NEXT for Free TV and StreamBox/JioTV channels; compact EPG index refreshed daily by GitHub Actions and cached for 6 hours.
- **Includes 2.1.1 / audit fixes:** closable Recent channels bar, See all focus/Back fix, Recent channels strip toggle, complete Lucifer AstraX branding and security/reliability hardening.
- Package IDs and signing keys are unchanged so existing installs update in place and keep data. Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.2 / TV 0.13.2 / phone 2.1.2

- **Automatic live TV guide on every channel:** current programme titles now appear under Home channel cards and in Browse channel rows, and the guide screen and player NOW/NEXT work for Free TV and StreamBox/JioTV channels. A compact EPG index (Open-EPG, OTT EPG/JioTV, BDIX and IPTV-EPG India sources) is refreshed daily by GitHub Actions, fetched in the background and cached for 6 hours — on Windows, Android phones, Android TV, LG webOS and Samsung Tizen.
- **Previous 2.1.1 fixes included:** closable Recent channels bar with Back/Escape support, restored See all focus/Back navigation, Recent channels strip toggle in TV & Desktop Controls, complete Lucifer AstraX branding and the security/reliability audit fixes.
- Package IDs and signing keys are unchanged so existing installs update in place and keep data. Samsung Tizen WGT remains unsigned.

## Previous update — 2.1.1 / TV 0.13.1 / phone 2.1.1

- **Home Recent channels bar:** new close button; Back/Escape closes the bar while focused; closing no longer brings it straight back; **TV & Desktop Controls** adds a **Recent channels strip** toggle; **See all** restores focus to the recents bar so Back/OK navigation keeps working.
- **Complete Lucifer AstraX branding:** desktop/TV web UI, About links, update check and install guides now use Lucifer AstraX everywhere; the source tree is `lucifer-astrax`.
- **Security & reliability:** Android reminder policy/notification fixes, updater SHA-256/redirect/size hardening, bounded desktop fetch/proxy reads, download cancellation/cleanup fixes and the Diagnostics channel fix.
- Package IDs and signing keys are unchanged so existing installs update in place and keep data. Samsung Tizen WGT remains unsigned.

## Features

- **DVR & VOD Downloads, Playback Diagnostics, Data Saver & Accessibility (introduced in 2.1.0 / TV 0.13.0 / phone 2.1.0):**
  - **Playback diagnostics ("Channel kyu nahi chal raha?"):** HTTP status with plain-language hints, DNS lookup, TLS handshake/certificate, HLS playlist analysis, DRM/ClearKey detection and recent playback logs with **Copy logs**. Native checks on Android phones, full Node.js checks on Windows desktop, WebView checks with copyable logs on Android TV / LG webOS / Samsung Tizen. Reachable from Settings/Controls and a **Diagnose** button on the player error panel.
  - **DVR recordings & VOD downloads (clear/free streams only):** Android phones get Record (live clear streams, direct or clear HLS) and Download (VOD titles) with a Recordings & Downloads manager (Play/Delete) in `Movies/Lucifer AstraX`; Windows desktop downloads clear VOD/HLS to `Downloads\Lucifer AstraX` and adds a DVR auto-stop recording timer. DRM/ClearKey, license-protected, DASH and encrypted HLS streams are refused with a clear explanation.
  - **Update channel:** Stable / Beta pre-release builds on phone Settings, TV & Desktop Controls and the TV updater overlay (Beta reads `updates/beta.json`).
  - **Phone data controls:** **Data saver** (480p cap on mobile data), **Wi-Fi only** guard with Wi-Fi settings / Turn off dialog, and **mobile data quality cap** (Off / 480p / 720p / 1080p) applied to Media3 track selection.
  - **Accessibility & captions:** **Larger text** (phone 125%, desktop/TV ~120%), **High contrast** palette, **Captions on by default** and voice search microphone in phone Search.
- **TV-Specific Features, Family Profiles & Multi-Language UI (2.0.0 / TV 0.12.0 / phone 2.0.0):**
  - **Android TV:** Google Assistant / voice search (Voice button + remote Search/Assist key), **Watch Next** cards on the Android TV home screen (Android 8+, deep links back into the app), **Auto / Hardware / Software decoder** toggle, **tunneled playback** for smoother 4K, and **native quick zapping** (Ch+/Ch?, direct channel number, 0 / Last-channel recall, on-screen channel OSD).
  - **LG webOS / Samsung Tizen / Android TV WebView:** **quick channel zapping** (Ch+/Ch?, digits with numeric OSD, 0/Backspace/L last channel), **Recents strip** on Home and a **floating mini player** for native HLS/MP4 streams (Back restores full playback).
  - **Windows desktop:** **always-on-top mini player** (compact 16:9 window, T / HUD / Esc), **Picture-in-Picture**, **multi-window** (Ctrl+Shift+N), **keyboard shortcuts** (Space, arrows, F, P, T, R, digits, ? help, Ctrl+1?5) and **system-tray recording** to WebM in `Videos\Lucifer AstraX`.
  - **Multi-profile:** Family / Personal / Kids profiles with separate favourites, folders, custom groups, hidden/order, language filters and recently watched. Leaving Kids Mode asks for the parent PIN.
  - **Parental Lock / Kids Mode:** 4-digit PIN, block adult content, lock chosen categories and sources; restricted channels/VOD are hidden across Home, Browse, Search, guide results, collections and APIs; playback/protected settings require the PIN.
  - **Multi-language UI:** English, ??????, Marathi, ?????, ?????? and ????? ? pick under **UI Language**; menus, dialogs, chips, counts and new feature screens translate immediately.
  - **TV & Desktop Controls screen:** per-platform toggles for zapping, voice, Watch Next, decoder/tunneled, mini player, PiP, shortcuts, multi-window and recording.
- **Powerful Search + Filters (1.3.0 / TV 0.11.0 / phone 1.10.0):**
  - One search for **Channels + EPG programmes + VOD** with live result counts and tabs.
  - Filters: **Favourites only, Language, Category, HD/4K/SD, Source, Country** (combinable and resetable).
  - **Favourites folders** and **custom groups** (any channels), searchable add/remove pickers.
  - **Hide channels** across Home, Browse, Search, Favourites, folders, groups and guide results.
  - **Reorder channels** (drag / ? ? on phone, paginated Up/Down on TV/desktop) driving Home, Browse, Search and collections.
- **Playback Polish (1.2.0 / TV 0.10.0 / phone 1.9.0):**
  - **Quality selector** — Auto / 1080p / 720p / 480p with nearest-available fallback for HLS, DASH/Shaka and native ExoPlayer.
  - **Audio track & language** — language-aware audio track picker with per-channel memory.
  - **Subtitles** — Off / Auto / track list for HLS, DASH and native text tracks.
  - **Aspect ratio** — Fit / Fill / Zoom / 16:9 / 4:3 with real centred 16:9 and 4:3 frames.
  - **Auto-reconnect & buffer size** — retries the same source on network drops/stalls before Smart Source Failover; 15 / 30 / 45 / 60 second buffer in Settings → Playback & buffer and the in-player Buffer button.
  - **Phone gestures** — Picture-in-Picture (Android 8+), double-tap seek ±10s, left-side brightness swipe, right-side volume swipe.
  - **Sleep timer** — 15 / 30 / 45 / 60 / 90 minutes with countdown and auto-pause.
  - **VOD resume / Continue watching** — Home row with progress, Resume / Start over prompt, periodic progress saving, automatic clear when finished.
  - **Android TV native controls** — Menu opens the Playback controls bar (Quality / Audio / Subs / Aspect / Buffer / Sleep / Reconnect) navigated with the D-pad; prefs and resume points sync with the TV UI.
- **Smart Source Failover & Source Health** — every channel automatically tries its next StreamBox source/mirror when playback fails; Settings → Source health shows latency, channel count, last success, expired-ID detection and a Replace StreamBox ID shortcut. Works on Android phone, Android TV, LG webOS, Windows desktop and Tizen.
- **Backup file & QR** — export/import a JSON backup file or a compact backup QR (phone displays/scans QR; TV/desktop Phone Remote & Sync can show a backup QR for the phone to scan).
- **Multi-source StreamBox + Free TV library** — multiple StreamBox feeds plus
  Free TV playlists in one merged channel catalogue; source manager, free TV
  playlist link, source health, language/category filters, favourites, recents.
- **EPG Mini Guide & Reminders** — full timeline grid for every EPG channel,
  day chips, programme details, full-channel programme search, Remind me /
  Remove reminder, reminders list, auto-switch toggle, show-start popup and
  system notification, player NOW / NEXT strip.
- **Catch-up** — programme catch-up URLs and M3U `catchup` / `catchup-source` /
  `catchup-days` templates (`${start}`, `${end}`, `${duration}`,
  `${timestamp}`, `${lutc}`). Jio-only catch-up that needs a signed-in Jio
  account shows a sign-in note.
- **Playback** — native Media3 ExoPlayer on Android phone and Android TV
  (ClearKey DASH, HLS, `#EXTHTTP` cookies), web player + localhost proxy on
  Windows and TV, resilient source selection.
- **Phone Remote & Sync** — pair a phone by scanning the TV QR (or entering
  TV address + 6-digit code) on Android TV, LG webOS and Windows; D-pad, OK,
  Back/Home/Menu, volume, channel keys, search typing, StreamBox ID/link push,
  sources/favourites/appearance sync and JSON backup export/import.
- **Appearance** — Light/Dark theme, font family/style/size, Liquid Glass
  (glass/liquid/blur) on supported platforms.
- **Auto-updates** — shared `updates/latest.json` manifest, native Android /
  Android TV SHA-256 installers, Windows NSIS updater and TV updater popup.

## Screenshots

| Playback diagnostics (Desktop) | TV & Desktop Controls (2.1.0 rows) |
|---|---|
| ![Desktop diagnostics](updates/screenshots/astrax-2.1.0-desktop-diagnostics.png) | ![Desktop controls](updates/screenshots/astrax-2.1.0-desktop-controls.png) |

| Playback diagnostics (Android phone) | Recordings & Downloads (Android phone) |
|---|---|
| ![Phone diagnostics](updates/screenshots/astrax-2.1.0-phone-diagnostics.png) | ![Phone DVR list](updates/screenshots/astrax-2.1.0-phone-dvr-list.png) |

| DVR recording live (Android phone) | Wi-Fi only guard (Android phone) |
|---|---|
| ![Phone DVR recording](updates/screenshots/astrax-2.1.0-phone-dvr-recording.png) | ![Phone Wi-Fi only](updates/screenshots/astrax-2.1.0-phone-wifi-only.png) |

| Data & network (Android phone) | Data quality cap |
|---|---|
| ![Phone data controls](updates/screenshots/astrax-2.1.0-phone-data-controls.png) | ![Phone data cap](updates/screenshots/astrax-2.1.0-phone-data-cap.png) |

| Update channel | High contrast + larger text |
|---|---|
| ![Update channel](updates/screenshots/astrax-2.1.0-phone-update-channel.png) | ![High contrast](updates/screenshots/astrax-2.1.0-phone-high-contrast.png) |

| Larger text | Voice search (phone) |
|---|---|
| ![Larger text](updates/screenshots/astrax-2.1.0-phone-large-text.png) | ![Voice search](updates/screenshots/astrax-2.1.0-phone-voice-search.png) |

| Diagnose on player error | Profiles & Parental Lock |
|---|---|
| ![Player error Diagnose](updates/screenshots/astrax-2.1.0-phone-error-diagnose.png) | ![Profiles & Parental Lock](updates/screenshots/astrax-profiles-parental.png) |

| Multi-language UI (Tamil home + recents) | Quick zapping OSD |
|---|---|
| ![Tamil home](updates/screenshots/astrax-home-tamil.png) | ![Quick zapping OSD](updates/screenshots/astrax-quick-zap-osd.png) |

| UI Language | Recents strip |
|---|---|
| ![UI Language](updates/screenshots/astrax-ui-language.png) | ![Recents](updates/screenshots/astrax-recents-strip.png) |

| Powerful Search (TV/Desktop) | Favourites & Collections (TV/Desktop) |
|---|---|
| ![Powerful Search](updates/screenshots/astrax-powerful-search.png) | ![Collections](updates/screenshots/astrax-favourites-collections.png) |

| Powerful Search (Android phone) |
|---|
| ![Phone search](updates/screenshots/astrax-phone-powerful-search.png) |

| Source health (Windows/TV) | Source health (Android) |
|---|---|
| ![Source health](updates/screenshots/astrax-source-health.png) | ![Phone source health](updates/screenshots/astrax-phone-source-health.png) |

| Continue watching (TV/Desktop) | Resume prompt |
|---|---|
| ![Continue watching](updates/screenshots/astrax-continue-watching.png) | ![Resume prompt](updates/screenshots/astrax-resume-prompt.png) |

| Playback controls (Android phone) | Native playback controls (Android TV) |
|---|---|
| ![Phone playback controls](updates/screenshots/astrax-phone-playback-controls.png) | ![Android TV playback controls](updates/screenshots/astrax-androidtv-playback-controls.png) |

| Subtitles (TV/Desktop) | Quality selector |
|---|---|
| ![Subtitles](updates/screenshots/astrax-playback-subtitles.png) | ![Quality](updates/screenshots/astrax-playback-quality.png) |

| Backup QR (TV/Desktop) | Backup QR (Phone) |
|---|---|
| ![Backup QR](updates/screenshots/astrax-backup-qr.png) | ![Phone backup QR](updates/screenshots/astrax-phone-backup-qr.png) |

| Windows / TV home | Android TV |
|---|---|
| ![Desktop home](updates/screenshots/astrax-desktop-home.png) | ![Android TV home](updates/screenshots/astrax-androidtv-home.png) |

| Android phone | EPG Mini Guide |
|---|---|
| ![Phone home](updates/screenshots/astrax-phone-home.png) | ![EPG guide](updates/screenshots/desktop-guide-epg.png) |

## Brand & logo

The Lucifer AstraX logo is a cosmic crown-and-orbit emblem: a metallic **A**
with a purple play-button core, jeweled crown, glowing orbital ring over an
Earth horizon, the **LUCIFER AstraX** wordmark and the “YOUR CHANNELS. YOUR
UNIVERSE.” tagline on a deep-space nebula background. The master PNG source
and generated platform assets live in [`updates/branding/`](updates/branding/);
regenerate everything with:

```bash
node updates/branding/build-brand-assets.cjs
```

## Repository layout

| Path | Contents |
|---|---|
| `lucifer-astrax-phone/android/` | Android phone app (Java, Media3, catalog, EPG, reminders, phone remote, updater) |
| `lucifer-astrax/app/` | Android TV native app (Kotlin, WebView UI, Media3 player, EPG pill + reminder bridge, LAN remote server, updater) |
| `lucifer-astrax/desktop/` | Windows Electron wrapper, shared TV frontend staging (`tv-base`, `overlay`, `scripts`) |
| `updates/` | Build/publish scripts, TV helper service, Android TV bridge, phone overlays, manifests, reports, branding |
| `updates/playback/` | Playback Polish overlay section (quality/audio/subtitles/aspect/reconnect/buffer/sleep/resume) |
| `updates/latest.json` | CORS-friendly manifest mirror for TV apps |

## Update feed

```
https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json
https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json
```

```powershell
# Windows installer (stages TV frontend, builds NSIS x64)
cd lucifer-astrax\desktop
npm run dist:win

# Android phone release (JDK 17 + Android SDK + keystore properties)
cd lucifer-astrax-phone\android
gradle :app:assembleRelease

# Android TV (same debug signing key as previous builds)
node updates\build-androidtv.cjs 0.13.12 --build

# LG webOS IPK
node updates\build-tv-ipk.cjs 0.13.12

# Samsung Tizen WGT (unsigned)
node updates\build-tv-wgt.cjs 0.13.12

# Publish manifest + artifacts to GitHub releases and mirror latest.json
node updates\publish-update.cjs --github
```

See [`updates/README.md`](updates/README.md),
[`updates/ASTRAX-2.1.12-REPORT.md`](updates/ASTRAX-2.1.12-REPORT.md),
[`updates/ASTRAX-2.1.11-REPORT.md`](updates/ASTRAX-2.1.11-REPORT.md),
[`updates/ASTRAX-2.1.10-REPORT.md`](updates/ASTRAX-2.1.10-REPORT.md),
[`updates/ASTRAX-2.1.9-REPORT.md`](updates/ASTRAX-2.1.9-REPORT.md),
[`updates/ASTRAX-2.1.8-REPORT.md`](updates/ASTRAX-2.1.8-REPORT.md),
[`updates/ASTRAX-2.1.7-REPORT.md`](updates/ASTRAX-2.1.7-REPORT.md),
[`updates/ASTRAX-2.1.6-REPORT.md`](updates/ASTRAX-2.1.6-REPORT.md),
[`updates/ASTRAX-2.1.5-REPORT.md`](updates/ASTRAX-2.1.5-REPORT.md),
[`updates/ASTRAX-2.1.4-REPORT.md`](updates/ASTRAX-2.1.4-REPORT.md),
[`updates/ASTRAX-2.1.3-REPORT.md`](updates/ASTRAX-2.1.3-REPORT.md),
[`updates/ASTRAX-2.1.2-REPORT.md`](updates/ASTRAX-2.1.2-REPORT.md),
[`updates/ASTRAX-2.1.1-REPORT.md`](updates/ASTRAX-2.1.1-REPORT.md),
[`updates/ASTRAX-2.1.0-REPORT.md`](updates/ASTRAX-2.1.0-REPORT.md),
[`updates/ASTRAX-2.0.0-REPORT.md`](updates/ASTRAX-2.0.0-REPORT.md),
[`updates/ASTRAX-1.3.0-REPORT.md`](updates/ASTRAX-1.3.0-REPORT.md),
[`updates/ASTRAX-1.2.0-REPORT.md`](updates/ASTRAX-1.2.0-REPORT.md) and
[`updates/ASTRAX-1.1.0-REPORT.md`](updates/ASTRAX-1.1.0-REPORT.md) for the full
architecture and verification notes.

## Credits & license

- Based on the open-source IPTV frontend by Pushkar Jadhao (fortyseven) and
  the Lucifer IPTV project; rebranded and extended as **Lucifer AstraX**.
- MIT License — see [`LICENSE`](LICENSE). Channel logos and streams belong to
  their respective providers; this app is a player and does not provide,
  sell or bypass any subscription, authentication or DRM.
