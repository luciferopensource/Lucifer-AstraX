# Lucifer AstraX 2.1.2 — Automatic Live TV Guide on Every Channel

Released: 2026-12-24
Versions: phone **2.1.2 (code 19)** · Windows **2.1.2** · Android TV / LG webOS / Samsung Tizen **0.13.2 (code 16)** · webOS helper service **0.13.2**

## What's new

### Automatic live TV guide (all platforms)
- **Home channel cards and Browse/list rows now show the current live programme** under each channel name (for example `Music · HD · Now: Exclusive` on rows and `Now: Sangam` under cards), automatically — no manual EPG setup.
- Covers **Free TV (iptv-org India)** channels and **StreamBox/JioTV** channels by matching normalised `tvg-id` and channel-name keys against a compact EPG index.
- The guide screen, player NOW/NEXT strip, reminders and programme search now work for Free TV channels too (the shared web EPG engine and phone `EpgRepository` route free-channel keys through the compact index).
- **Compact EPG index:** `updates/epg/epg-india.json` — 1,076 channels, 1,850 lookup keys, ~38.8k programmes covering the active window. Built from Open-EPG India, OTT EPG/JioTV, BDIX-IPTV EPG and IPTV-EPG.org India by `updates/epg/build-epg.cjs`.
- **Daily refresh:** `.github/workflows/epg-refresh.yml` runs `build-epg.cjs` daily (and on manual dispatch) and commits the refreshed index to `main`. The workflow was dispatched successfully (HTTP 204) and produced commit `78136df`.
- **App caching:** the shared overlay fetches `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/epg/epg-india.json` in the background with a 6-hour cache (localStorage); Android phone `EpgRepository` fetches and caches the same file in the app files directory (6-hour TTL) with a stale-cache fallback.

### Phone UI
- `ChannelCardView` adds a styled `Now: <programme>` line on Home, Browse, Search, Favourites and View All cards; cards refresh automatically when the EPG index finishes loading.
- The guide screen and player NOW/NEXT strip now display schedules for Free TV channels as well as JioTV/StreamBox numeric EPG ids.

### Included from 2.1.1 / audit
- Closable Recent channels bar (× button, Back/Escape while focused), restored See all dialog focus and Back navigation, Recent channels strip toggle in TV & Desktop Controls.
- Completed Lucifer AstraX branding; source directory `lucifer-astrax`.
- Reminder policy/notification fixes, updater hardening, bounded desktop fetch/proxy reads, download cancellation/cleanup and Diagnostics channel fix.

### Compatibility
- Package IDs and signing keys unchanged: `com.luciferopensource.iptv` (phone), `com.vistaar.desktop` (Windows), `com.vistaar.tv` (Android TV), `com.luciferopensource.iptv.webos` (LG webOS), `LuciferOpenSrc.LuciferTV` (Samsung Tizen).
- Existing installs update in place and keep data; Samsung Tizen WGT remains unsigned and requires signing with a Samsung/Tizen certificate profile.

## Verification

### Shared web / Windows desktop (Electron dev build + CDP port 9233)
- With the generated EPG index loaded, Home cards showed `Now:` lines on 77 of 103 rendered cards, e.g. `Anjan TV → Now: Sangam`, `Alright! TV → Now: Emergency Room`, `Big Magic → Now: Movie To Be Announced`; the hero pane for free channel Anjan TV showed `Sangam` and `Up next: Arogya at 5:15 pm`.
- Free TV list showed `Now:` appended to rows (11 of 13 virtualised rows visible), e.g. `7X Music — Music · HD · Now: Exclusive`, `9X Jalwa — Music · HD · Now: सुपर स्वैग`, `9XM — Music · HD · Now: 9XM Bazillion Views`, `Aaj Tak — News · HD · Now: Dangal`.
- Numeric StreamBox/JioTV channels resolved through the same compact index: `id:156` Star Gold HD → `Mega Star God Father`, `id:1132` Star Plus HD → `Ek Hazaaron Mein Meri Behna Hai`, `Colors` → `Balika Vadhu - Kacchi Umar Ke Pakke Rishte`.
- Opening the Guide screen loaded 1,494 guide channels and rendered free-channel schedules (e.g. ABP News `Hunkar 5:00–5:30 pm`, All Time Movies `Saajan Ki Baahon Mein 4:45–7:30 pm`, Alright! TV `Emergency Room`).
- `updates/epg/build-epg.cjs` ran successfully: playlist 825 channels, 498 matched; index written with 1,076 channels / 1,850 keys / 38,809 programmes (1.69 MB minified JSON, no descriptions to keep it light).
- Raw URL verified HTTP 200 with CORS `*`; workflow dispatch returned HTTP 204 and the scheduled job committed refreshed `updates/epg/epg-india.json` on `main`.

### Android phone
- `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL** (1m 25s after fixing a missing `java.util.Calendar` import); release-signed APK 4,558,716 bytes.
- `aapt dump badging`: `com.luciferopensource.iptv`, `versionCode='19'`, `versionName='2.1.2'`.
- `apksigner verify --print-certs` passed; signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (release key preserved).
- Phone UI uses the same compiled `ChannelCardView`/`EpgRepository` code; no emulator/physical-device UI run was performed in this cycle (see limitations).

### Android TV
- `node updates\build-androidtv.cjs 0.13.2 --build` — **BUILD SUCCESSFUL** (58s); APK 7,147,466 bytes.
- `aapt dump badging`: `com.vistaar.tv`, `versionCode='16'`, `versionName='0.13.2'`.
- `apksigner verify -v --print-certs`: signature verified; signer SHA-256 `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1` (same debug key).
- Staged `desktop-overlay.js` / `app.js` contain the free EPG engine, index URL and `luciferFreeEpg` routing.

### LG webOS / Samsung Tizen
- `node updates\build-tv-ipk.cjs 0.13.2` → `Lucifer-AstraX-webOS-0.13.2.ipk` (672,046 bytes), `ares-package` **Success**, package `com.luciferopensource.iptv.webos`, helper service 0.13.2.
- `node updates\build-tv-wgt.cjs 0.13.2` → `Lucifer-AstraX-Tizen-0.13.2.wgt` (871,174 bytes, unsigned), package `LuciferOpenSrc.LuciferTV`, title `LUCIFER ASTRAX`.
- Both staged web apps include the free EPG engine and index URL; real LG/Samsung TV hardware verification is not available in this environment.

## Release & artifacts

GitHub release: `updates-20261224-115155` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-115155
EPG index: https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/epg/epg-india.json (HTTP 200, CORS `*`)
Manifests: `updates/latest.json` and `updates/beta.json` (both 6,577 chars; raw/release manifest HTTP 200 verified).

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---|---|
| Android phone | 2.1.2 (code 19) | `Lucifer-AstraX-Phone.apk` | 4,558,716 | `c34abba7c8620089c516ccedaa90d2c77712f1902768c939abb3ef9ac5cf8d87` |
| Windows desktop | 2.1.2 | `Lucifer-AstraX-Desktop-x64.exe` | 122,170,853 | `480669029282ebedb4650bb8cd8049a5710ece4388b2a3400b7d1a963a178241` |
| Android TV | 0.13.2 (code 16) | `Lucifer-AstraX-AndroidTV.apk` | 7,147,466 | `35c15f9e3083b8b145ca7d03f2223499b30443225d844fbcffe01f28dbdd1dc8` |
| LG webOS | 0.13.2 | `Lucifer-AstraX-webOS-0.13.2.ipk` | 672,046 | `56ec18ba1b50b2d844cf33bbff8fd92c962b02eb1a2f6372c4e26d2dc4eb18f7` |
| Samsung Tizen (unsigned) | 0.13.2 | `Lucifer-AstraX-Tizen-0.13.2.wgt` | 871,174 | `e279bf932401f83bd3f665732cd34fae9130dcb6428f3199af5970621a38835a` |

Commits: feature `be83edb` (automatic EPG + 2.1.2/0.13.2), workflow refresh `78136df`, manifest mirror `cb9d51a`. Local copies of all five artifacts and manifests were placed in the workspace root, `updates/dist`, the Desktop folder and Downloads.

## Limitations / notes
- Real LG TV, Samsung TV, physical Android phones and Android 8+ TV hardware verification is not available in this environment; desktop web UI was tested with Electron/CDP, and Android builds were checked by Gradle, `aapt`, and `apksigner`.
- EPG coverage depends on public guide sources: 498 of 825 current iptv-org India playlist channels matched, plus 632 JioTV/StreamBox numeric schedules; niche channels without public guide data fall back to their normal category line.
- The EPG index is refreshed by GitHub Actions on GitHub; the GitLab source mirror receives it on the next source push. If Actions is disabled, apps keep using their cached copy or the last committed index.
- Tizen WGT is unsigned; sign before installing. Old release `updates-20261224-111843` was pruned by the publish script.
