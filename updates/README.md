<p align="center">
  <img src="branding/astraX-promo-1.jpg" alt="Lucifer AstraX — Open Source IPTV" width="100%">
</p>

<p align="center">
  <img src="branding/astraX-promo-2.jpg" alt="Lucifer AstraX — Built with Passion for the Community" width="100%">
</p>

# Lucifer AstraX — Open Source IPTV

Premium open-source IPTV for **Windows desktop**, **Android phones**, **Android TV**,
**LG webOS** and **Samsung Tizen TV**.

> **Your Channels. Your Universe.**

Repository: https://github.com/luciferopensource/Lucifer-AstraX  
GitLab mirror: https://gitlab.com/luciferopensource/Lucifer-AstraX

## Update manifest

All apps check one release manifest:

```
https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json
```

TV web apps fetch the CORS-friendly raw mirror:

```
https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json
```

TV apps cannot fetch release assets directly (no CORS header); `publish-update.cjs`
mirrors the manifest to the repository `main` branch on every publish.

## Telegram release delivery

`updates/publish-update.cjs --github` also sends the release summary and every platform package to the owner Telegram chat using `TELEGRAM_BOT_TOKEN` / `TELEGRAM_ALLOWED_USER_ID` from `%APPDATA%\opencode-telegram-bot\.env` (via `updates/telegram-release.cjs`). Telegram Bot API multipart uploads are capped at 50 MB, so the 122 MB Windows installer is split into three under-45 MB parts with a `copy /b` join command; phone APK, Android TV APK, webOS IPK and Tizen WGT are sent whole with version, size and SHA-256 captions. Set `LUCIFER_TELEGRAM_AUTO=0` to skip Telegram for a local/test publish.

## Brand

- Name: **Lucifer AstraX**
- Tagline: **Your Channels. Your Universe.**
- Logo: cosmic crown-and-orbit **A** emblem with a play-button core, glowing
  metallic ring, Earth horizon, **LUCIFER AstraX** wordmark and
  "YOUR CHANNELS. YOUR UNIVERSE." tagline on a deep-space nebula background
  (`updates/branding/astraX-logo-source.png`, generated PNG variants in
  `updates/branding/`).
- Build: `node updates/branding/build-brand-assets.cjs` regenerates every icon
  and brand mark (Windows/TV/phone/webOS/Tizen launchers, splash,
  Android adaptive foreground and the shared overlay header/splash mark).
- Package IDs and signing keys are intentionally unchanged
  (`com.luciferopensource.iptv`, `com.vistaar.tv`,
  `com.luciferopensource.iptv.webos`, `LuciferOpenSrc.LuciferTV`,
  `com.vistaar.desktop`) so new builds update over the previous app and keep
  user data (existing desktop user-data folder is also migrated/kept).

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

## DVR & VOD Downloads, Playback Diagnostics, Data Saver & Accessibility (introduced in 2.1.0 / TV 0.13.0 / phone 2.1.0)

- **Playback diagnostics ("Channel kyu nahi chal raha?"):**
  - **Android phone (`DiagnosticsActivity`):** Settings > Diagnostics or the **Diagnose** button on the player error panel runs native checks: transport/network policy, HTTP status with plain-language hints, DNS lookup, TLS handshake/certificate, HLS playlist summary, DRM/ClearKey key detection and recent playback logs; **Copy logs** copies the full report to the clipboard.
  - **Windows desktop (`vistaar:diagnose`):** the main process runs Node.js DNS lookup, TLS certificate/cipher, HTTP status/redirects, HLS playlist analysis and DRM/ClearKey inspection; the shared diagnostics screen shows cards + logs and **Copy logs** writes the report to the Windows clipboard via `vistaar:copy-text`.
  - **Android TV / LG webOS / Samsung Tizen:** the shared overlay diagnostics screen runs WebView HTTP/HLS/DRM checks (CORS permitting) and shows recent logs; Android TV copies through the `AndroidTV.copyToClipboard` bridge, webOS/Tizen use the browser clipboard/execCommand fallback. DNS/TLS inspection is desktop/phone-only.
- **DVR recordings & VOD downloads (clear/free streams only):**
  - **Android phone (`DvrRecorder`, `DvrActivity`):** the Record button in the player records live clear streams (direct MP4/WebM/MKV or followed clear HLS; `.ts` or fMP4 -> `.mp4`) into `Movies/Lucifer AstraX/Recordings`, and Download saves VOD titles into `Downloads`. DRM/ClearKey, license-protected, DASH and encrypted HLS (`#EXT-X-KEY`) streams are refused with an explanation. Settings > Recordings & Downloads lists saved files with Play/Delete.
  - **Windows desktop:** Download in the player HUD saves clear VOD/HLS into `Downloads\Lucifer AstraX` by default (change it via **TV & Desktop Controls → Download folder**; HLS segments assembled to `.ts`/`.mp4`, progress/cancel events, Open downloads folder row); the DVR recording timer (Off / 15 / 30 / 60 min options in TV & Desktop Controls) auto-stops tray recording.
  - **Android TV / webOS / Tizen:** download and DVR storage are not part of the TV builds in this release (use the phone app or Windows desktop).
- **Update channel:** Stable / Beta selector on phone Settings (Update channel), Windows/TV **TV & Desktop Controls** and the TV updater overlay. Beta reads `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/beta.json`.
- **Phone data controls (`NetworkPolicy`):** Data saver caps video to 480p on mobile data; Wi-Fi only blocks playback on mobile data with a dialog offering Wi-Fi settings or Turn off Wi-Fi only; Mobile data quality cap (Off / 480p / 720p / 1080p) is applied through Media3 `TrackSelectionParameters` (Data saver overrides to 480p).
- **Accessibility & captions:** Larger text (phone 125%; desktop/TV ~120%), High contrast palette and Captions on by default on phone, Windows and TV; phone Search gains a voice microphone using Android speech recognition with a "not available on this device" fallback.
- **Kept from 2.0.0:** Profiles (Family / Personal / Kids), Parental Lock & Kids Mode, 6-language UI, quick zapping, mini player, EPG & reminders, Smart Source Failover, Source Health, Backup QR and Phone Remote & Sync. Package IDs/signing keys are unchanged (data kept); Tizen WGT remains unsigned.

## TV-Specific Features, Family Profiles & Parental Lock, Multi-Language UI (2.0.0 / TV 0.12.0 / phone 2.0.0)

- **Android TV:**
  - **Google Assistant / voice search:** Voice button in Powerful Search and the remote Search/Assist key launch Android speech recognition; recognised text fills the query and runs unified search.
  - **Watch Next:** favourites and recent channels are published as Android TV home-screen Watch Next cards (Android 8.0+), with `lucifer://watchnext?id=?` deep links back into the app.
  - **Decoder mode:** Auto / Hardware / Software video decoder selector (Media3 `MediaCodecSelector`) and **tunneled playback** toggle for smoother 4K, saved under TV & Desktop Controls.
  - **Native quick zapping:** inside `PlayerActivity` Ch+/Ch? or PageUp/PageDown switches channels, digits tune a channel number directly, 0 or Last-channel recalls the previous channel, with an on-screen zapping HUD and a payload zapping playlist.
- **LG webOS / Samsung Tizen / Android TV WebView:**
  - **Quick channel zapping:** overlay key handling for Ch+/Ch? (PageUp/PageDown/33/34/427/428), direct channel number with numeric OSD (OK or 1.5 s timeout tunes), 0 / Backspace / L recalls the last channel.
  - **Recents & mini player:** Recents strip on Home (current channel highlighted, See all dialog), floating mini player while browsing native HLS/MP4 streams with Restore/Close ? Back restores playback. Android TV playback stays native.
- **Windows desktop:**
  - **Always-on-top mini player:** compact 480?270 16:9 always-on-top window, toggled from the player HUD, **T** or the Restore pill / Esc.
  - **Picture-in-Picture:** native Chromium PiP from the HUD, P key or controls screen.
  - **Multi-window:** `vistaar:new-window` IPC opens independent app windows (Ctrl+Shift+N).
  - **Keyboard shortcuts:** Space play/pause, arrows seek/volume, F fullscreen, P PiP, T mini player, R record, M mute, digits/PageUp/PageDown zapping, L last channel, ? shortcut help, Ctrl+1?5 navigation.
  - **System-tray recording:** records the current video stream (MediaRecorder ? WebM chunks streamed over IPC) into `Videos\Lucifer AstraX`; tray menu offers Stop recording, Open folder, Show window and Quit.
- **Multi-profile (all platforms):** Family / Personal / Kids profiles with separate favourites, favourites folders, custom groups, hidden list, channel order, language filters and recently watched. Overlay stores compiled favourites/recent + library state per profile; phone snapshots the profile-scoped SharedPreferences keys. Switching from Kids to a non-Kids profile asks for the parent PIN.
- **Parental Lock / Kids Mode (all platforms):** 4-digit parent PIN (hashed on phone; salted hash in overlay), block adult content, lock chosen categories and sources. In Kids Mode restricted channels/VOD are hidden from Home, Browse, Search, guide results, collections and search APIs; playback and profile/source changes ask for the PIN.
- **Multi-language UI:** English, ??????, Marathi, ?????, ?????? and ?????. Phone translates `Ui.text`/view trees with `I18n.java` + generated `I18nTable.java`; overlay uses generated `updates/family/i18n-table.js` + a MutationObserver DOM translator. UI Language picker is in Settings/Profiles; menus, chips, counts and new screens translate immediately; channel/programme names remain unchanged.
- **TV & Desktop Controls screen:** generated overlay screen with per-platform toggles (decoder/tunneled/voice/Watch Next on Android TV; mini player/shortcuts/recording/new window/PiP on Windows; zapping/recents/mini player on webOS/Tizen) plus quick zapping toggle everywhere.

## Powerful Search + Filters, Favourites folders, custom groups, hide & reorder (1.3.0 / TV 0.11.0 / phone 1.10.0)

- **One search for everything:** a single query searches live channels,
  today's TV Guide programmes (EPG scan across all EPG-capable channels) and
  VOD / movie titles. Result tabs show All / Channels / TV Guide / VOD counts.
- **Filters:** Language, Category, HD/4K/SD quality, Source, Country and
  Favourites-only — combinable and resetable; filters apply to channels, VOD
  and guide results. M3U `tvg-country`, JSON `country` / `language` and VOD
  JSON arrays are parsed and cached; quality/language/country fallbacks are
  derived from channel names, URLs and brands.
- **Favourites folders:** create named folders on phone/TV/desktop, add
  favourites to folders, open a folder as its own channel grid/list and drag
  (phone) or use Up/Down (TV/desktop) to order channels inside it.
- **Custom groups:** named groups that can contain any channels (not only
  favourites), with a searchable multi-select channel picker on phone and a
  searchable add/remove modal on TV/desktop.
- **Hide channels:** hide from channel preview (phone) or Favourites/Reorder
  screen (TV/desktop); hidden channels disappear from Home rows, Browse,
  Search, Favourites, folders, groups and guide results and can be unhidden in
  Favourites & Collections / Hidden channels.
- **Reorder channels:** drag ≡ or ↑ ↓ buttons on phone, Up/Down + paginated
  list on TV/desktop; the order applies to Home rows, Browse, Search,
  Favourites, folders and groups. Reset restores alphabetical order.
- **TV/Desktop:** compiled `search` and `favs` screens are re-registered by
  `updates/search/overlay-search-section.js` — header Search and Favourites
  tabs open the new UI with a TV on-screen keyboard, filter chips and
  D-pad/pointer friendly dialogs. Hidden/order are also applied to compiled
  Home cards.

## Playback Polish (1.2.0 / TV 0.10.0 / phone 1.9.0)

- **Quality selector:** Auto / 1080p / 720p / 480p. HLS uses the adaptive
  levels, DASH uses Shaka variants (Auto re-enables ABR), and native Media3
  ExoPlayer pins the closest available height. Falls back to the nearest
  available resolution when the exact one is missing.
- **Audio track & language:** pick audio tracks by language/name; phone and
  Android TV remember the choice per channel. TV/desktop shows HLS and DASH
  audio tracks.
- **Subtitles:** Off / Auto / track list for HLS, DASH (Shaka text tracks) and
  native video. Subtitles render through the native video text tracks.
- **Aspect ratio modes:** Fit / Fill / Zoom / 16:9 / 4:3. 16:9 and 4:3 force a
  centred frame with that ratio; Fit/Fill/Zoom use contain/cover/zoom.
- **Auto-reconnect on network drop:** retries the same source up to 3 times
  (phone up to 5) on network errors and stalls, shows a reconnect banner, then
  falls through to Smart Source Failover. `navigator.onLine`/Android network
  callbacks resume immediately when connectivity returns.
- **Buffer size setting:** 15s (Data saver), 30s (Balanced), 45s (Smooth) or
  60s (Maximum) in Settings → **Playback & buffer** and the in-player Buffer
  button. Applies to HLS.js `maxBufferLength`, Shaka `bufferingGoal` and
  ExoPlayer `DefaultLoadControl`.
- **Phone gestures:** Picture-in-Picture button and automatic PiP when leaving
  the app (Android 8+), double-tap left/right to seek ±10s (centre =
  play/pause), vertical swipe on the left half adjusts brightness, right half
  adjusts player volume, with on-screen bubbles.
- **Sleep timer:** 15 / 30 / 45 / 60 / 90 minutes, countdown label (`Sleep 29m`)
  in the HUD; pauses playback when the timer ends.
- **VOD resume / Continue watching:** finite VOD streams (≥ 3 minutes) save
  progress every 5 seconds. A **Continue watching** row appears on Home with a
  progress bar; reopening a VOD shows a **Resume from mm:ss / Start over**
  prompt. Finished videos clear their resume point.
- **Android TV native player:** press **Menu** (TV remote or phone remote
  Menu) to open the Playback controls bar; Left/Right chooses Quality / Audio /
  Subtitles / Aspect / Buffer / Sleep / Reconnect, OK opens the picker. Prefs
  and resume points sync both ways with the WebView UI.

## Smart Source Failover, Source Health & Backup QR (1.1.0 / TV 0.9.0 / phone 1.8.0)

- **Channel mirror failover:** every merged channel keeps all StreamBox sources
  that carry it. Phones try active sources first, then remaining configured
  sources ordered by health; Android TV native ExoPlayer receives the full
  mirror list from the WebView bridge and automatically switches on playback
  errors; TV/desktop web player switches source views on error.
- **Source health dashboard:** Settings → **Source health** (phone) / Library →
  **Source health** (TV/desktop) shows per-source latency, channel count, last
  success, last failure/error and **EXPIRED ID** detection.
- **Replace StreamBox ID shortcut:** expired/offline source rows expose
  **Replace ID / Replace StreamBox ID**, editing only the link/token.
- **Backup file / QR:** phone JSON backup file export/import plus **Export
  backup QR / Import backup QR** (`ASTRAX-BACKUP1:` / `ASTRAX-BACKUP1Z:`
  compact deflate + URL-safe base64). TV/desktop Phone Remote & Sync adds a
  **Backup QR** toggle scannable by the phone.

## Features

- **Multi-source StreamBox** library: merged channel catalogues from multiple
  StreamBox feeds plus Free TV playlists, source manager, free TV playlist link,
  source health/counts, language and category filters, favourites, recents.
- **EPG Mini Guide & Reminders**: timeline grid with live Jio EPG schedule for
  StreamBox + Free channels with numeric Jio ids, programme details, full
  programme search, reminders, auto-switch toggle, show-start popup +
  notification, player NOW / NEXT strip.
- **Catch-up**: programme catch-up URLs and M3U `catchup` / `catchup-source` /
  `catchup-days` templates. Jio-only catch-up needs Jio sign-in and shows a note.
- **Playback:** native Media3 ExoPlayer on Android phone / Android TV with
  ClearKey DASH, HLS, `#EXTHTTP` cookies, resilient source selection; Windows
  and TV playback via the proven web player + localhost proxy.
- **Phone Remote & Sync**: LAN pairing QR + 6-digit code on Android TV, LG webOS
  and Windows; phone remote (D-pad, OK, Back/Home/Menu, volume, channel keys,
  search typing), StreamBox link/ID push, sources/favourites/appearance sync,
  JSON backup export/import, Backup QR. Tizen widgets cannot host the inbound LAN
  server (explained in-app).
- **Appearance**: Light/Dark, fonts/font size, Liquid Glass (glass, liquid,
  blur) on supported devices.
- **Auto-updates**: shared `latest.json`, native Android/Android TV/SHA-256
  installers, Windows NSIS updater and TV updater popup.

## Versions in this release

| Platform | Version | Artifact |
|---|---|---|
| Android phone | 2.2.1 (code 38) | `Lucifer-AstraX-Phone.apk` |
| Windows desktop | 2.1.12 | `Lucifer-AstraX-Desktop-x64.exe` |
| Android TV | 0.13.12 (code 26) | `Lucifer-AstraX-AndroidTV.apk` |
| LG webOS | 0.13.12 | `Lucifer-AstraX-webOS-0.13.12.ipk` |
| Samsung Tizen (unsigned) | 0.13.12 | `Lucifer-AstraX-Tizen-0.13.12.wgt` |

## Source layout

- `lucifer-astrax-phone/android/` — Android phone app (Java, Media3,
  catalog, EPG, reminders, phone remote, updater).
- `lucifer-astrax/app/` — Android TV native app (Kotlin, WebView UI, Media3
  native player, EPG pill + reminder bridge, native LAN remote server, updater).
- `lucifer-astrax/desktop/` — Windows Electron wrapper + shared TV frontend
  staging (`scripts/build-tv-web.cjs`, `overlay/desktop-overlay.js`, `tv-base/`),
  desktop updater and remote server.
- `updates/` — build/publish scripts, TV helper service, Android TV hook and
  bridge, phone remote/EPG overlays, updater overlay, manifests and reports.
  - `updates/family/overlay-family-section.js` + `i18n-table.js` ? profiles, parental lock/Kids Mode, UI i18n engine and language screen.
  - `updates/tvpro/overlay-tvpro-section.js` ? quick zapping, recents, floating/desktop mini player, PiP, shortcuts, recording, voice/Watch Next/decoder controls.
  - `updates/i18n/strings.data.js` + `build-i18n.cjs` ? master translations generating overlay and phone tables.
  - `updates/search/overlay-search-section.js` — Powerful Search, filters, folders, groups, hide & reorder overlay.
  - `updates/playback/overlay-playback-section.js` — Playback Polish overlay.
  - `updates/failover/overlay-failover-section.js` — Smart Source Failover.
  - `updates/epg/overlay-epg-section.js` — EPG Mini Guide & Reminders.
  - `updates/tvpro/overlay-tvpro2-section.js` — Playback diagnostics, desktop VOD/HLS download, DVR timer, update channel and accessibility rows.
  - `updates/remote/overlay-remote-section.js` — Phone Remote & Sync + Backup QR.
  - Phone 2.1.0 additions: `data/DvrRecorder.java`, `DiagnosticsActivity.java`, `DvrActivity.java`, `data/NetworkPolicy.java`, `data/DiagLog.java`.
  - Desktop 2.1.0 additions: diagnostics/VOD download/DVR timer IPC in `main.cjs`, clipboard copy (`vistaar:copy-text`), update channel state in `updater.cjs`.
- `updates/branding/` — AstraX logo PNG source and multi-platform brand asset generator.

## Build commands

```powershell
# Windows installer (stages TV frontend, builds NSIS x64)
cd lucifer-astrax\desktop
npm run dist:win
# -> dist\Lucifer-AstraX-Desktop-x64.exe

# Android phone release APK (needs JDK 17 + Android SDK + keystore props)
cd lucifer-astrax-phone\android
gradle :app:assembleRelease
# -> app\build\outputs\apk\release\app-release.apk

# Android TV debug APK (same debug key as previous releases)
node updates\build-androidtv.cjs 0.13.12 --build
# -> updates\build\Lucifer-AstraX-AndroidTV-0.13.12.apk

# LG webOS IPK
node updates\build-tv-ipk.cjs 0.13.12
# -> updates\build\Lucifer-AstraX-webOS-0.13.12.ipk

# Samsung Tizen WGT (unsigned)
node updates\build-tv-wgt.cjs 0.13.12
# -> updates\build\Lucifer-AstraX-Tizen-0.13.12.wgt

# Publish release manifest + artifacts to GitHub
node updates\publish-update.cjs --github
```

The publish step builds `updates/dist/latest.json`, uploads assets to a new
GitHub release, prunes old generated releases and mirrors `updates/latest.json`
to the repository.
