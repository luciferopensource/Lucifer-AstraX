# Lucifer AstraX 2.1.17 — Phone Free TV/HD Shortcuts, D-pad Guide Back, Settings Focus, Automated Regression

Released: 2026-12-26
Versions: Windows desktop **2.1.17** · Android phone **2.1.15 (code 32)** · Android TV / LG webOS / Samsung Tizen **0.13.16 (code 30)** · webOS helper service **0.13.16**

## What was delivered in this cycle (from the 8-point request list)

### Done & verified

1. **Phone Free TV + HD shortcuts (phone parity)**
   - Home now shows compact **`Free TV`** and **`HD`** shortcut chips below the Source / Language filters.
   - `Free TV` opens a dedicated browse screen listing channels from direct playlist URL sources (PHP / M3U / M3U8 / STB / JSON), with title `Free TV`, subtitle `Direct playlist URL sources · N channels`, normal source/language/category filters, preview and bottom nav.
   - `HD` opens `HD Channels` with HD / 4K channels (`N channels`), same filters/preview.
   - Verified on API 24 emulator with release **2.1.15 (code 32)**: Free TV screen showed `Direct playlist URL sources · 1460 channels`; HD screen showed `HD / 4K channels · 158 channels`; Back returns Home; bottom nav present; Guide still opens with Back + Languages; no fatal exceptions.
   - Files: `MainActivity.java` (`shortcutRow`, `openShortcut`), `BrowseActivity.java` (`EXTRA_SHORTCUT`, shortcut filtering, titles/subtitles).

2. **Quick Guide remote-focusable Back (D-pad)**
   - Added a **`‹ Back` chip at the end of the Quick Guide chip row** on shared Windows / Android TV / webOS / Tizen UI. On the remote, pressing Left at `Clear All` wraps to Back and OK closes the Guide. Top-left Back button and selector-menu Back rows remain.
   - Verified in staged 2.1.17 CDP: chip list ends with `‹ Back`; Left wraps from index 0 to last; Enter closes the Guide (`isOpen false`). The 16-check regression suite also verifies top-left Back and menu Back.

3. **Settings initial focus fixed**
   - Opening Settings now moves focus to the first real row (`Appearance`) instead of `Refresh channels` after overlay rows are inserted (`focusFirstSettingsRow` in `desktop-overlay.js`).
   - Verified in `pc-regression.cjs`: initial focused `.srow .lb` = `Appearance`.

4. **Auto-refresh status + first-load guard**
   - Launch source refresh now records channel count delta and shows a subtle toast only when an **existing** catalogue changed (`Sources refreshed · +N channels`); a zero baseline (fresh install / cold profile) means the forced refresh was the first catalogue load and intentionally shows no false delta.
   - Debug state: `window.__vsAutoRefresh = {started, done, error, delta}`. Verified dev launch: `delta: 0` when no change; no noisy toast.

5. **Automated regression tests added to repo**
   - `updates/tests/pc-regression.cjs` (16 checks) + `updates/tests/README.md`.
   - Checks: catalogue load, nav keeping Free TV/HD/Guide, auto-refresh completion, Guide open + visible Back + Languages + Back chip, selector menu Back row, menu Back closes only menu, Guide Back closes Guide, Settings first-row focus, Settings idle mutation/layout loop, Source health row, no StreamBox sources leak into Account/Startup/About, no JS exceptions.
   - Run: `node updates/tests/pc-regression.cjs 9337`.
   - Result on staged 2.1.17: **16/16 PASS**.

6. **Signing documentation (actual certificates still pending)**
   - Added `updates/SIGNING.md` covering Windows `CSC_LINK`/`CSC_KEY_PASSWORD` electron-builder signing, Samsung Tizen certificate/profile signing commands, Android keystore properties and LG webOS packaging notes.
   - Actual Windows signing / signed Tizen WGT still requires external certificates; builds remain unsigned dev artifacts as before.

### Still pending / not done in this cycle

| Request item | Status |
|---|---|
| Install TV 0.13.16 on the physical LG TV and verify | **Not touched** — per your instruction the TV was left alone for family viewing. TV still runs 0.13.14. |
| Real Android TV / Samsung Tizen hardware run | No physical hardware available; 0.13.16 APK/WGT built + static checks only. |
| Physical Android phone verification | Only API 24 emulator available. |
| Windows installer code-signing (actual) | No certificate present; docs/config path added, signing skipped. |
| Phone landscape/tablet layout + Android 14/15 edge-to-edge insets polish | Not done this cycle. |
| Phone auto-update install download/notification flow polish | Not changed this cycle (existing update mechanism remains). |
| PC glass auto-lite/off tuning, Settings search, Reset all settings, section collapse, updater progress/notes UI | Not done (2.1.16 fixed the main Settings loop; glass already has FPS auto-probe). |
| EPG background auto-refresh, Now/Next jump, search history, reminders UI, XMLTV/M3U EPG sources | Not done this cycle. |
| Guide D-pad Back | **Done** (Back chip). |
| Source health one-tap refresh-all / retry failed / latency history | Existing `Check sources` already refreshes all; no extra buttons/history added. Refresh delta status **done**. |
| Playback quick controls refinements, mini/PiP stability, failover edge tests | Not changed this cycle. |
| Full Hindi/Marathi/Tamil/etc localization + high-contrast clipping fixes | Not done this cycle. |

## Testing

- **Staged Windows/dev shared UI 2.1.17 (Electron/CDP)** — `node updates/tests/pc-regression.cjs 9337`: 16/16 PASS (details above). Manual D-pad Back chip wrap test: Left at Clear All reaches `‹ Back`, Enter closes Guide.
- **Android phone 2.1.15 (code 32), API 24 emulator** — installed release APK; Home showed Free TV/HD shortcut chips; Free TV screen `1460 channels`; HD screen `158 channels`; Back to Home; Guide shows Back + Languages; logcat no app FATAL exception.
- **Windows live updater** — installed 2.1.16 was started at 03:37:54 IST; auto poll 03:38:00 downloaded 122,561,393-byte 2.1.17 installer, silently installed and relaunched **2.1.17** at 03:39:15; `autoInstall` remains `true`. The update cmd (316 bytes, includes installer delete line) deleted the EXE after install; only the tiny `.cmd` remains. Old leftover updater files from earlier versions were already removed by the 2.1.16 startup cleanup.
- **Android TV 0.13.16 APK** — `BUILD SUCCESSFUL`; package `com.vistaar.tv` versionCode 30, versionName 0.13.16.
- **webOS 0.13.16 IPK** — `Success`; appinfo 0.13.16.
- **Tizen 0.13.16 WGT** — built unsigned; version 0.13.16.
- **Physical TV** — not connected, not installed, not launched, no test traffic sent.

## Release & artifacts

GitHub release: `updates-20261225-215856` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-215856
Manifests: `updates/latest.json` + `updates/beta.json` (7,351 chars); raw mirror + release manifest verified HTTP 200.
Telegram bot delivery: summary + 5 files + 3 desktop EXE parts, messages 1724–1731.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop | 2.1.17 | `Lucifer-AstraX-Desktop-x64.exe` | 122,561,393 | `db56d2ae30caef1d1beed50acec3cb54d8f97ee2ad0dacda2b095a227bccf5e4` |
| Android phone | 2.1.15 (code 32) | `Lucifer-AstraX-Phone.apk` | 4,484,320 | `387c2943fcbd1d25a7bc07fb53979fc834c30c7506fb057858828f2a12c52b05` |
| Android TV | 0.13.16 (code 30) | `Lucifer-AstraX-AndroidTV.apk` | 7,082,194 | `6c34182f57db76d9dad2c599d1dc739e105b651ab6128bdea815e2b07c3f539d` |
| LG webOS | 0.13.16 | `Lucifer-AstraX-webOS-0.13.16.ipk` | 674,742 | `ab7146c9484610997df46c081bcdc75ee3df8b997a0b6250923b8d2bd773cd2a` |
| Samsung Tizen (unsigned) | 0.13.16 | `Lucifer-AstraX-Tizen-0.13.16.wgt` | 834,619 | `a5dcc34daa76b4b7f1f1fab1b4da7f762c776085874c6fcbf9fcca8538505b91` |

Commits: source `97a8113`, manifest mirror `5896ead`, docs commit added after (this report). GitHub + GitLab `main` updated; local artifact copies in workspace root, `updates/dist`, Desktop and Downloads.

## Files changed

- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/MainActivity.java` — Free TV / HD shortcut chips + `openShortcut`.
- `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/BrowseActivity.java` — `EXTRA_SHORTCUT`, Free TV / HD filters, shortcut titles/subtitles.
- `lucifer-astrax/desktop/overlay/desktop-overlay.js` — Back chip + wrap navigation, `focusFirstSettingsRow`, refresh delta status, first-load guard.
- `updates/guide/overlay-quickguide-section.js` — readable Quick Guide mirror: Back chip/chip wrap.
- `updates/tests/pc-regression.cjs`, `updates/tests/README.md` — automated shared regression suite.
- `updates/SIGNING.md` — Windows/Tizen signing notes.
- Version bumps: desktop 2.1.17, Android phone 2.1.15 (code 32), TV/webOS/Tizen 0.13.16 (code 30); `updates/tv-app-build.cjs`; regenerated Android TV assets.
- `updates/notes.json`, README / updates README / CHANGELOG / this report.
