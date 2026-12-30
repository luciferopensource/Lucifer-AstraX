# Lucifer AstraX 2.8.3 / TV 0.18.3 — TV test hotfix (phone 2.8.2 unchanged)

Released: 2026-12-30
Versions: Windows desktop **2.8.3** · Android TV **0.18.3 (code 1803)** · LG webOS **0.18.3** (helper **0.18.3**) · Samsung Tizen **0.18.3** · Android phone **2.8.2 (code 54) — unchanged**

This is a follow-up to 2.8.2 / TV 0.18.2 after a full live test on a real LG webOS TV. The test found real TV usability bugs in the shared Next-Gen Suite overlay; those are fixed here. The built-in **Hotstar Digital Playlist** source and all earlier features stay as shipped in 2.8.2. The phone APK was not changed (same 2.8.2 / code 54 / same SHA-256).

## What the real-TV test found (and what was fixed)

1. **Next-Gen Suite panels were not remote-operable on TV.** Opening the hub gave no focus inside the panel: D-pad arrows moved focus in Settings behind the modal, OK did nothing, and the TV Back key (keyCode 461) did not close the panel (only an `Escape` key string did).
   - Fixed in `updates/nextgen/overlay-ng-core-section.js`: clickable rows and toggle switches are now focusable (`data-f`, `tabindex`), native inputs/buttons/textarea inside panels are auto-tagged, panel opens with focus on the first body control, D-pad moves focus by geometry (with linear fallback), OK/Enter activates the focused control, and Back (461 / 10009 / 27 / Escape / GoBack) closes the panel and restores focus to the Settings row that opened it. Focus outline is visible on TV.
2. **Next-Gen tabs always rendered the first tab's content on every platform.** Panel bodies read `#vsNgBg .vs-ng-tab.on` while the rebuilt card was not yet in the DOM, so the active tab always resolved to the default (first) tab. Clicking Smart EPG 2.0 Prime Time/Reminders, Source Health Auto-Failover, DVR tabs, Backup tabs, etc. showed the first tab body.
   - Fixed: `NG.refreshPanel()` now attaches the card (header + tab strip) before calling the panel's `body()`. All 43 tabs across 17 panels render their real content and focus stays on the activated control after refresh.
3. **Source Health 2.0 could stay stuck on "expired" after one channel playback error.** A single 403 channel from Hotstar's mixed-host playlist marked the whole `plugx-hotstar` source as `error / expired / 10 score`; because plain playlist URLs are not covered by the StreamBox fetch observer, neither later good playback nor Refresh all cleared it.
   - Fixed in `updates/failover/overlay-failover-section.js`: playback failures are flagged as playback-only, Refresh all clears playback-only errors for loaded feeds with channels, and a successful single-source playback clears the stale error. On the TV, Hotstar went from 10/expired to **100/100 healthy** and stayed healthy after Refresh all.
4. **Diagnostics 2.0 showed `dev-2.8.1` instead of the real version.** It now reads `window.__v.version` first (shows 0.18.3 on TV, 2.8.3 on desktop).
5. **What's New sheet updated** for this hotfix (`updates/feedback/overlay-feedback-section.js`).

## Live TV test results (real LG webOS TV)

Device: LG `43UA83006LA.DTRFLJL`, webOS SDK 11.2.0, firmware 43.22.74, Chromium 132.0.6834.207, 1920x1080, connected over LAN. Installed and inspected with `ares-install` / `ares-launch` / `ares-inspect` (CDP). Remote input was simulated with the TV's key codes in the webOS runtime. Final build **0.18.3** installed and verified.

| Suite | Result | Coverage |
|---|---|---|
| Core TV suite on final 0.18.3 | **27/27 passed** | Version/boot, TV mode 1920x1080 online, 16 NG modules/17 panels, Hotstar migration + source list + 146 channels loaded, DASH ClearKey + HLS split, StreamBox sources dialog, Hotstar HLS real playback, DVR DRM block, Source Health 2.0, Universal Search 4.0, Smart EPG 7 days, Settings NG rows, real D-pad to Next-Gen row, hub focus, D-pad move + OK open module, Back close + focus restore, all 17 panels + 43 tabs smoke, Diagnostics version, Health2 panel hotstar row, Health2 remote tab/toggle navigation, Refresh all reload keeping Hotstar loaded, no uncaught exceptions |
| Labs live suite (fixed build) | **11/11 passed** | Lucifer Labs 10 toggles + 4 skins, defaults, Mood Rows on Home, Labs rows in Settings, Multiview gating, Neon skin live switch, Back close, API presence |
| Deep features live suite (fixed build) | **34/34 passed** | Chameleon/Now Playing, Doctor HUD + Fix My Stream, Tuner keypad/1508 table + OSD digits, Colour buttons, Universal Search 3.0, Mood Rows, Mini player/restore/close, Sleep Timer 2.0 expire/wake, Parental APIs/screen, Watch Party 2.0 host + LAN guest reactions + guest remote control, no exceptions |
| Chameleon / Ambient live suite (fixed build) | **37/38 passed** | Chameleon palette, 8 themes/packs, profile override, Now Playing poster wall + remote nav + play, Ambient flip clock/weather/mosaic, Copilot, Settings D-pad scroll. Only miss: 6-tile Ambient mosaic live frame decode within 26s (see limitations) |
| Phone Remote pairing / handoff live suite (fixed build) | **15/15 passed** | QR + 6-digit pairing, 401/400 paths, token + TV info version, queued search poll, play URL, channel handoff "DD Sports HD", cast/stopcast, unknown channel URL fallback, paired count, no exceptions |
| Desktop Electron Next-Gen suite (new overlay) | **61/61 passed** | All NG modules APIs + panels open, no exceptions; Diagnostics shows 2.8.2/2.8.3 correctly |

### Key verified values on the TV

- Source list: 9 sources; `plugx-hotstar` = **Hotstar Digital Playlist** with URI `https://premiumplugx.com/notimp/hot/sutu.php?playlist=1`, exactly once, at index 8 after the PlugX group; `lucifer.desktop.sources.v7=1`.
- Hotstar feed loaded on TV: **146 channels** (2651 merged total); **91 DASH ClearKey** (`clearKeys` present, `dash=true`) + **55 HLS** (hosts `jcevents.hotstar.com`, `livetv.hotstar.com`).
- Real playback: **STAR SPORTS 2 Hindi HD** (HLS, `jcevents.hotstar.com`) decoded in the TV player (`readyState 4`, 640x360, MSE `blob:` playback, currentTime advancing).
- DVR policy: Hotstar `.mpd` ClearKey URL → `dash_drm_blocked`; plain HLS allowed by policy; existing download/recording DRM block unchanged.
- Sources dialog: Hotstar row ticked, sub "Playlist link … healthy · 146 ch"; 10 rows total (All Sources + 9).
- Health2: summary total 9, Hotstar 100/100 healthy; Refresh all reloaded feeds, Hotstar stayed loaded 146 channels and healthy.
- Next-Gen: 17 Settings rows; D-pad reached "Next-Gen Suite" in 17 presses; OK opened hub with focus on Smart EPG 2.0 row; Down → Universal Search 4.0; OK opened it; Back (461) closed and restored Settings focus to Next-Gen Suite; all 17 panels / 43 tabs rendered without "Panel error".
- What's New sheet on 0.18.3 lists this hotfix and dismisses with "Got it".

### Test scripts corrected (expectation drift, not product bugs)

The older 0.18.0/0.18.2 scripts had a few stale expectations that were updated for the current APIs: theme pack id is `season:winter` (not `winter`); Doctor `fix()` returns an object `{ok:true,...}`; Tuner `numberOf()` expects a channel **id** (not channel name); Mini Player needs ~2–5s (not 1.6s) to reach `readyState>=1` on this TV; the TV sources UI is the overlay `StreamBox sources` manager (not the web `Select Sources` dialog); Search4 defaults to the last selected tab so the test passes `filter:'all'`; the Remote dialog shows paired count rather than device names; Search4 smoke tabs change module filtering state (test isolation only).

## Limitations / not verified

- Physical remote button presses were not used; remote keys were dispatched inside the TV runtime (the same key codes the webOS app handles). One real LG TV was tested; Android TV, Tizen and Windows packaged artifacts were built and structurally checked, not run on separate hardware.
- 6-tile Ambient mosaic: tiles fetched metadata and advanced currentTime on this TV, but none reached `readyState >= 2` / `is-live` within the 26–30s window (likely concurrent-decode/bandwidth limit on this TV). Left unchanged and reported honestly; it is the one failure in the Chameleon/Ambient script.
- Hotstar playlist quality depends on the provider: `livetv.hotstar.com` "hls_unencrypted" URLs returned `manifestLoadError 403` during testing while `jcevents.hotstar.com` HLS played; tokens/counts/hosts can change or expire. Users are responsible for content rights.
- DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked. No DRM bypass was added.
- Package IDs, signing keys and user data unchanged. Windows installer and Tizen WGT remain unsigned. Tizen web widgets cannot host the local pairing/party server.

## Release & artifacts

GitHub release: `updates-20261230-125342` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261230-125342
Manifest (`updates/latest.json` = `updates/beta.json`, 8,560 chars) mirrored to GitHub main as commit `57f8f9e`; raw/release manifest verified HTTP 200. Previous release `updates-20261230-112050` removed.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone (unchanged) | 2.8.2 (code 54) | `Lucifer-AstraX-Phone.apk` | 48,983,210 | `093b122a00a4d72edf50cb09804927d46e7686d9d4a1abd919ca45c2de4db259` |
| Windows desktop | 2.8.3 | `Lucifer-AstraX-Desktop-x64.exe` | 122,804,935 | `02b28207d43d2e15cc99333bba90e02792bfadd61fd801470e8bc1a8ab95021d` |
| Android TV | 0.18.3 (code 1803) | `Lucifer-AstraX-AndroidTV.apk` | 7,473,502 | `8322bd2eb7b6f6f4c89defb70b94ed97071d13f36aab970b1c260c0a01d46596` |
| LG webOS | 0.18.3 | `Lucifer-AstraX-webOS-0.18.3.ipk` | 927,478 | `90c07cb69d5edbad318739057229634c56b352083ac56b4d1b25926af7a0e87a` |
| Samsung Tizen (unsigned) | 0.18.3 | `Lucifer-AstraX-Tizen-0.18.3.wgt` | 1,152,993 | `6f29f8138480b0a866561408dd596ab2895b826f85ee8e473078232bc319ca53` |

Package identity checks: Android TV `com.lucifer.tv` versionCode 1803 / versionName 0.18.3, signer SHA-256 `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1` (same debug key); webOS package `com.luciferopensource.iptv.webos` 0.18.3 + helper 0.18.3; Tizen `LuciferOpenSrc.LuciferTV` 0.18.3 unsigned; desktop installer ProductVersion 2.8.3 unsigned; phone APK unchanged (signer `1e3fcd…`).
