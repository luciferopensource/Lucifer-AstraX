# Lucifer AstraX 2.1.18 — Search 2.0 Recent Searches, Watch Later, Download Manager + Phone Save Location

Released: 2026-12-26
Versions: Windows desktop **2.1.18** · Android phone **2.1.16 (code 33)** · Android TV / LG webOS / Samsung Tizen **0.13.17 (code 31)** · webOS helper service **0.13.17**

This cycle worked through the requested feature list one item at a time: each item was implemented, then checked with automation (Electron/CDP suites on Windows and adb/UI automation on an API 24 Android emulator) before moving to the next. Items that are still pending are listed separately at the end.

## 1. Universal Search 2.0 — recent searches (done)

- Added localStorage-backed recent searches (last 8, de-duplicated, 2–80 chars) to the shared Powerful Search screen used by Windows desktop, Android TV, LG webOS and Samsung Tizen.
- Empty search box now shows a **Recent searches** section with focusable query chips (tap/OK re-runs the search) and a **Clear** chip; Enter / Search button / on-screen keyboard Go records the query, plain typing does not.
- Android phone: `Prefs.recentSearches()/pushRecentSearch()/clearRecentSearches()` + a Recent searches row in `SearchActivity` shown while the input is empty, focusable chips and Clear; saved when the user submits (IME Search / Enter), opens a preview/result, opens a guide programme or completes voice search.
- Existing one-box search over channels + TV Guide programmes + VOD, HD/4K + language/category/source/country/favourites filters, tabs and voice search (phone + Android TV bridge) remain unchanged.
- **Automated checks:** Windows staged 2.1.18 CDP suite **14/14 PASS** (`updates/tests/pc-search-recents.cjs`); Android 2.1.16 API 24 emulator **9/9 PASS** (typed `news` → 394 channels + 7456 programmes, Enter/preview recorded it, clear input showed `Recent searches | news | Clear`, chip restored results, Clear removed it and storage).

## 2. Watch later (watchlist) + Continue watching (done)

- **Shared UI (PC / TV / webOS / Tizen):**
  - `vistaar.watchlist.v1` stores `{id,name,at}` entries (newest first, up to 60).
  - Home gets a **Watch later · N videos** row inserted next to Continue watching, with card badge, metadata and a remove (`×`) button; click plays the title.
  - VOD search result cards get a `+ Watch later` / `✓ Watch later` badge toggle; the player HUD gets a Watch later button for VOD titles.
  - Android TV Watch Next sync now includes watch-later entries before favourites.
  - Continue watching (existing VOD resume row on Home + resume prompt + progress bar) stays as before.
- **Android phone:**
  - `Prefs.watchLater()/isWatchLater()/toggleWatchLater()/clearWatchLater()` with version counter.
  - Preview sheet gets a full-width `+ Watch later` / `✓ In Watch later` toggle; VOD player top bar gets a bookmark icon (hidden for live channels).
  - Home gets a **Watch later · N videos** row.
- **Automated checks:** Windows CDP **12/12 PASS** (`updates/tests/pc-watchlater.cjs`: row appears before normal Home rows, title/count update 1→2, localStorage persists, `×` removes card + storage, card click opens player, row survives return, toggle API, row hides when empty, no JS exceptions). Android emulator **11/11 PASS** (preview toggle adds/removes, Home row counts 1→2→1, names, no FATAL).
- Note: `+ Watch later` and player HUD then live behind the search/player states; the desktop player HUD button itself was not exercised against a real VOD stream in this offline dev profile (same code path as the tested toggle).

## 3. Download manager panel — Windows desktop (done)

- **Main process (`main.cjs`):** every download job now carries title, phase, bytes/segments, smoothed rate, ETA, elapsed time, size, folder; progress events are throttled (~300 ms) and include speed/ETA/elapsed; finished jobs (done/cancelled/error) are stored in `download-history.json` (last 30) in userData. New IPC: `download-list`, `download-remove`, `download-clear-history`, `download-open`, `download-reveal`; `download-cancel` sends an immediate `cancelling` snapshot. Direct files stream bytes; HLS playlists report segment progress and bytes; multiple downloads run concurrently.
- **Preload:** `getDownloads`, `removeDownload`, `clearDownloadHistory`, `openDownloadedFile`, `revealDownloadedFile`.
- **Shared overlay (`desktop-overlay.js`):**
  - New **Download manager** modal panel (opened from Settings → **Downloads**, the TV & Desktop controls → **Download manager** row, or the player Download button while a download is active / already downloading that title). The play button no longer cancels silently.
  - Active cards: progress bar (indeterminate while preparing / determinate for direct bytes and HLS segments), percent, size x / y (or "segments i / n"), smoothed speed, elapsed time, time left, Cancel.
  - Completed card: 100% complete, size, time, average speed, filename, **▶ Play file**, **Show in folder**, **Remove from list**; failed cards show the HTTP error; cancelled cards show stopped-at percent/bytes.
  - Header shows the save folder, **Change folder** (same native picker, existing saved folder copied from `desktop-settings.json`), **Open folder**, **Close**; footer has **Clear finished**; Esc or backdrop click closes; live refresh every 650 ms while active.
  - Player HUD download button label becomes `Downloads (N) · P%` while jobs are active.
- **Automated checks:** Windows CDP suite with a local slow HTTP server **24/24 PASS** (`updates/tests/pc-downloads.cjs`): custom folder from test profile; empty state; direct download metrics (e.g. 28%, 832 KB of 2.9 MB, 519 KB/s, elapsed 00:02, 00:05 left), full 3,000,000-byte file on disk, completed card with 100% / 2.9 MB / time / avg speed / filename / 3 actions; concurrent second download cancelled through the panel with no `.part` or final file left; HLS segment progress (1/8, ETA 2 s, 200,000 bytes) completed as `.ts`; 404 error card with HTTP 404; Remove from list; Clear finished → empty state; Esc closes; Settings **Downloads** row shows summary and opens the panel; Close button; no JS exceptions.
- Remaining limitation: Windows installer is still unsigned (no certificate supplied).

## 4. Downloads & recordings manager + save location — Android phone (done)

- **`DvrRecorder`:** static active-job registry (`activeJobs()`), per-job title/start time/total bytes/segment counters, listener detach (`setListener`) so downloads can outlive the player screen; `folder(ctx, download)` now resolves the chosen save location:
  - `App storage` (default): app Movies/Recordings folder;
  - `Public Downloads folder` on Android 9 and older (`Download/Lucifer AstraX/…`, asks for storage permission via runtime dialog; permission declared with `maxSdkVersion=28`), recommended on Android 10+ via app storage/SD card because of scoped storage;
  - `vol:<n>` external SD-card volumes when present.
- **`DvrActivity`** rewritten as **Downloads & recordings**: Save location card (path + label + **Change location** picker), **Active transfers** section with stable in-place updating cards (no flicker/lost taps): title, DOWNLOAD/RECORDING tag, state (`Downloading · 34%`), progress bar, size x / y (or saved bytes + segment i / n), smoothed speed, elapsed, time left, **Cancel**. Saved VOD downloads and DVR recordings list with Play/Delete; hint text; no full rebuild while ticking.
- **Background downloads:** leaving the player (Back or switching channel) detaches the listener instead of cancelling an in-progress VOD download, so it keeps running and can be watched, cancelled or left to finish from the manager. Live recordings still stop with the player as before. Start toast mentions managing them in Downloads.
- **Settings:** row renamed **Downloads & recordings** with updated description.
- **Automated checks:** Android 2.1.16 API 24 emulator **22/22 PASS** (test server on host `10.0.2.2`, temporary VOD entries injected into the cached catalogue with source refresh blocked for the test):
  - injected VODs found in Universal Search (`2 VOD`), preview shows Watch + Watch later;
  - Player download control visible, `.part` file written; leaving player returns to Search and download continues (background detach verified);
  - manager shows save location (App storage default), active card with percent, `x MB / 11.4 MB`, speed, elapsed, time left and Cancel; Cancel hides the active section and removes the `.part` (no leftover);
  - second VOD download completes after leaving player and appears under VOD downloads (`AstraX_Test_Drama_…mp4`, size, Play/Delete); active section cleared;
  - Change location dialog lists App storage + Public Downloads; choosing Public switches the shown path to `/storage/emulated/0/Download/Lucifer AstraX/Downloads` (label `Public Downloads folder (shared)`); switching back restores app path; no app FATAL.
  - Emulator caveat: the API 24 emulator did not add the legacy `sdcard_rw` supplementary gid after `pm grant android.permission.WRITE_EXTERNAL_STORAGE`, so the public folder was pre-created by the test to verify the location switch/path; writing an actual file into the public folder was not verified on a physical phone in this cycle. Scoped storage (Android 10+) intentionally hides the Public Downloads option.
- TV apps (Android TV / webOS / Tizen) still do not store downloads; the download manager is a Windows + Android phone feature.

## 5. Fixes & regression

- **Stale page scroll after navigation:** the overlay's App.go wrapper now resets `window.scrollTo(0, 0)`; previously scrolling Settings down to a low row (e.g. the new Downloads row) left the document scrolled and the Quick Guide opened 38 px clipped, hiding its Back button from automation. Verified: after running the downloads suite (which scrolls Settings to the Downloads row), `pc-regression.cjs` passes the Guide Back check without any manual scroll reset.
- **Shared regression:** `updates/tests/pc-regression.cjs` **16/16 PASS** on staged 2.1.18 after all changes (Home/nav, auto-refresh, Guide Back + chip, menu Back, Settings focus + idle loop 0 mutations / 0 layouts, Source health, no row leaks, no JS exceptions).
- **New automation in repo:** `updates/tests/pc-search-recents.cjs`, `pc-watchlater.cjs`, `pc-downloads.cjs` + updated `updates/tests/README.md`.
- No changes to package IDs, signing keys, user data layout, or DRM blocks. Windows installer unsigned, Tizen WGT unsigned, DRM/ClearKey/DASH/encrypted-HLS download & recording remain blocked.

## Still pending from the full request list (not done this cycle)

- **Universal Search / Guide:** catch-up-specific search grouping; 7-day guide + timezone audit; EPG background auto-refresh; Now/Next row + Live Now filter; reminders 2.0 (advance notifications, auto-switch, snooze); XMLTV/M3U EPG custom URL sources.
- **On-screen Mini Guide in Player** (5–10 channel overlay on channel change).
- **Personalisation:** Settings search, Reset all settings, section collapse, accent colors/more themes, glass presets, Home row reorder/hide per profile, full Hindi/Marathi/Tamil/Telugu/Bengali localization, first-run language + source onboarding, high-contrast/large-text clipping audit.
- **Sources hub:** dedicated **Sources** tab (per-source channel lists + health), per-channel **Sources (N)** comparison sheet, smart health ranking / pin source / expired StreamBox ID replacement / latency history / retry failed, duplicate merge across sources, M3U export / file import, auto-tagging untagged channels, offline logo cache.
- **Player:** playback speed, aspect ratio / quality lock / buffer quick panel, audio-only mode, sleep timer/auto-stop phone & PC parity, live bitrate/resolution/dropped-frames overlay, PiP/background polish, cross-source channel-level failover hardening.
- **PC extras:** global media hotkeys + tray controls, scheduled refresh, splash/source-refresh progress, What's New / changelog in beta update prompt.
- **Phone extras:** Chromecast/DLNA, landscape/tablet layouts, Android 14/15 edge-to-edge insets, share M3U link to app import, offline download queue/resume manager, Kids Mode time limits / bedtime / profile PIN, VOD player bookmark verification on real hardware.
- **Auto-update:** TV/phone "Update now / Later / Skip version" + in-app changelog, actual Windows/Tizen code-signing certificates.
- **Hardware:** physical LG TV untouched (still 0.13.14 per instruction); no real Android TV, Tizen or phone hardware available; only builds + API 24 emulator.

## Release & artifacts

GitHub release: `updates-20261225-234142` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-234142
Manifest mirror commit: `573ca0c` (updates/latest.json); raw manifest + release manifest HTTP 200 (7,579 chars).
Telegram delivery: summary + 5 files + 3 desktop EXE parts, messages 1734–1741.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop | 2.1.18 | `Lucifer-AstraX-Desktop-x64.exe` | 122,568,432 | `057fee9d9b7c7301962814e77309b1255f96ef8c1ad02cab5309c785170eb071` |
| Android phone | 2.1.16 (code 33) | `Lucifer-AstraX-Phone.apk` | 4,491,888 | `ecbd23ec6466893fe1fbcab1b9bf0f3ffb94396f7ec22c8d0bfb69a40bdbbf8f` |
| Android TV | 0.13.17 (code 31) | `Lucifer-AstraX-AndroidTV.apk` | 7,090,859 | `f37b85bcbe863c6b36904a818d6fe616503c75fec27f656a3dae4635c39086b7` |
| LG webOS | 0.13.17 | `Lucifer-AstraX-webOS-0.13.17.ipk` | 680,404 | `04c8f4778d4c7a3b015921e4ff205a8d9bf78a3e70033f5029036fad530afda8` |
| Samsung Tizen (unsigned) | 0.13.17 | `Lucifer-AstraX-Tizen-0.13.17.wgt` | 842,038 | `c1348b9eb4735a45bcb08c900d675afef20b38bd68edff079cdf6011536928d9` |

Artifacts copied to workspace root, `updates/dist`, OneDrive Desktop and Downloads where available; `updates/SHA256SUMS.txt` + root `SHA256SUMS.txt` updated.

## Files changed

- `lucifer-astrax/desktop/overlay/desktop-overlay.js` — search recent searches, Watch later (store, Home row, VOD card badges, HUD button, Watch Next), desktop Download manager panel + HUD/Settings rows, route scroll reset.
- `lucifer-astrax/desktop/main.cjs` — download job metrics (speed/ETA/elapsed/phase), persistent download history, new download-manager IPC.
- `lucifer-astrax/desktop/preload.cjs` — new download-manager APIs.
- `lucifer-astrax/desktop/package.json` — version 2.1.18.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/SearchActivity.java` — recent searches row, IME Search handler, search recording hooks.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/data/Prefs.java` — recent searches, Watch later, download location.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/ui/PreviewSheet.java` — Watch later toggle.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/MainActivity.java` — Watch later Home row, render signature.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/PlayerActivity.java` — Watch later bookmark for VOD, background download detach, start toasts.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/data/DvrRecorder.java` — active registry, progress metrics, location-aware folder, detachable listener.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/DvrActivity.java` — rebuilt Downloads & recordings manager (in-place live cards, saved files, save-location picker).
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/SettingsActivity.java` — Downloads & recordings row.
- `lucifer-astrax-phone/android/app/src/main/AndroidManifest.xml` — `WRITE_EXTERNAL_STORAGE` (maxSdkVersion 28).
- `lucifer-astrax-phone/android/app/src/main/res/drawable/ic_watch_later.xml` — new bookmark icon.
- `lucifer-astrax-phone/android/app/build.gradle` — 2.1.16 (code 33).
- `lucifer-astrax/app/build.gradle.kts`, `updates/tv-app-build.cjs` — 0.13.17 (code 31).
- `updates/tests/pc-search-recents.cjs`, `pc-watchlater.cjs`, `pc-downloads.cjs`, `updates/tests/README.md` — automation.
- `updates/notes.json`, `updates/README.md`, `README.md`, `CHANGELOG.md`, this report.
