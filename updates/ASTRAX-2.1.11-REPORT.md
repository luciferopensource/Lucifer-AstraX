# Lucifer AstraX 2.1.11 — Playlist URL Sources & Premium PlugX JIO Playlists

Released: 2026-12-25
Versions: phone **2.1.11 (code 28)** · Windows **2.1.11** · Android TV / LG webOS / Samsung Tizen **0.13.11 (code 25)** · webOS helper service **0.13.11**

## What changed

### Direct playlist URL sources
- The shared **Playlist Sources** manager (Windows, Android TV, LG webOS, Samsung Tizen) and the native phone source manager now accept direct `http(s)` **M3U / M3U8 / PHP / STB / JSON** playlist URLs alongside StreamBox links and 32-character tokens.
- Add, rename, replace a link, remove, merge and per-source selection work as before; the **Free TV playlist link** dialogs accept direct playlist URLs too.
- Four built-in **Premium PlugX JIO** defaults are added on new installs and once to existing source lists without duplicating entries or discarding custom sources:
  - **PlugX JIO TV (OTT/NS)** — `https://premiumplugx.live/jiotv/playlist.php`
  - **PlugX JIO TV (TiviMate)** — `https://premiumplugx.net`
  - **PlugX JIO STB (OTT/NS)** — `https://premiumplugx.live/stb/playlist.php`
  - **PlugX JIO TV+ STB (TiviMate)** — `https://stb.premiumplugx.net/`

### Parsing and playback plumbing
- M3U parsing handles `#EXTHTTP` headers/cookies, `#KODIPROP inputstream.adaptive.manifest_type=mpd` and ClearKey `license_key=KID:KEY` pairs; the existing ClearKey/DASH player remains in use.
- Extensionless TiviMate `/stream?id=…` endpoints resolve to the final manifest URL and propagate the `__hdnea__` token to manifests and segments:
  - **Windows:** existing local playback proxy now exposes `X-Lucifer-Final-Url`; the renderer helper resolves the endpoint before playback. Playlist fetches go through the proxy.
  - **LG webOS:** helper service follows redirects, remembers `__hdnea__` per host, and exposes `X-Lucifer-Final-Url`.
  - **Android TV:** native `LocalProxy` exposes `X-Lucifer-Final-Url` alongside its existing redirect and token handling.
  - **Android phone:** `CatalogRepository` fetches direct playlist URLs with OkHttp; `PlayerActivity` runs the existing redirect/token preflight for extensionless DASH endpoints.
- Source migrations: desktop/TV profile marker `vistaar.desktop.sources.v5`; phone preference marker `sourcesPlugxV1`. Existing StreamBox sources and custom entries are kept.

## Verification

- **Windows (Electron/CDP):** 7 default sources present; all four Premium PlugX feeds parsed with **1,304 / 1,275 / 1,201 / 1,160** channels and **1,084 / 1,061 / 1,031 / 990** ClearKey channels; each PlugX source resolved and played **Star Gold HD** (`readyState=4`, advancing live time, no error). TiviMate `/stream?id=…` resolved to the final `.mpd` with `__hdnea__`. Source manager add Edit/Replace/Remove/duplicate-guard tested; TV-mode dialog showed 7 rows and 6 keyboard rows; old 3-source profile migrated to 7 sources.
- **Android phone (Android 7.0 API 24 emulator):** release APK **2.1.11 (code 28)** installed over 2.1.0 data; `sourcesPlugxV1` migration persisted the four PlugX defaults (7 sources total) while keeping favourites/profiles/parental data. Settings showed **Playlist sources** and the updated Free TV dialog; `All Sources (merged)` rendered; the two `.live` PlugX OTT feeds loaded **1,304 + 1,201** channels and were included in the merged catalogue. The two `.net` TiviMate endpoints timed out from the emulator network (they loaded and resolved on Windows); Airtel Digital returned upstream HTTP 503 during the test. Phone playback of the new PlugX channels was not run on a physical device.
- **Android TV:** `build-androidtv.cjs 0.13.11 --build` **BUILD SUCCESSFUL**; APK `versionCode=25`, `versionName=0.13.11`; Chrome 52-compatible bundle includes `__vsResolveFinalUrl` and `LocalProxy` header changes. Real Android TV hardware unavailable.
- **LG webOS:** `build-tv-ipk.cjs 0.13.11` **Success**; helper service `service.js` staged with token/header changes; `version=0.13.11`. Real LG TV hardware unavailable in this cycle.
- **Samsung Tizen:** unsigned WGT built (`0.13.11`, package `LuciferOpenSrc.LuciferTV`); no helper proxy service exists on Tizen, so third-party playlists depend on provider CORS headers.
- **Windows installer:** `npm run dist:win` **BUILD SUCCESSFUL**; NSIS `2.1.11` installer produced.
- **Phone release build:** `gradlew :app:assembleRelease` **BUILD SUCCESSFUL**; signer certificate SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`; Android TV signer `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`.

## Release & artifacts

GitHub release: `updates-20261225-104200` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-104200
Manifests: `updates/latest.json` + `updates/beta.json` (6,689 chars); raw mirror and release manifest verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.11 (code 28) | `Lucifer-AstraX-Phone.apk` | 4,482,820 | `7f6d1ab80cf2cd241beba3ee3b3795fa17257e796b27be1ee20d5f45689978fa` |
| Windows desktop | 2.1.11 | `Lucifer-AstraX-Desktop-x64.exe` | 122,559,175 | `de27de05c97e4de26fbf5ddfa9521b3d1a2d87d99fe790f937150802ee124d63` |
| Android TV | 0.13.11 (code 25) | `Lucifer-AstraX-AndroidTV.apk` | 7,080,710 | `1f78e98d699fbc415d509005610eb039a3bba977edc4721453d780e728ed1099` |
| LG webOS | 0.13.11 | `Lucifer-AstraX-webOS-0.13.11.ipk` | 673,532 | `46e47aa27b54738c796d36c1ef6ef25f30c7fec1c01dc290624a2e5a8302966d` |
| Samsung Tizen (unsigned) | 0.13.11 | `Lucifer-AstraX-Tizen-0.13.11.wgt` | 832,204 | `59fd2fe16bbe6eccfa7d8a070161154d74c25790b6629266e5fef08bd1d1492a` |

Commits: source **9c76019**, manifest mirror **e1338f0**. GitHub and GitLab `main` carry the source; local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations

- Package IDs, signing keys and user-data schema continuity are unchanged (`com.luciferopensource.iptv`, `com.vistaar.tv`, `com.vistaar.desktop`, `com.luciferopensource.iptv.webos`, `LuciferOpenSrc.LuciferTV`); Tizen WGT remains unsigned.
- DRM/ClearKey/DASH/encrypted-HLS downloads and recordings remain blocked; TV apps still do not store downloads.
- Third-party playlist availability, URLs and CDN tokens are controlled by their providers and can expire or fail; the four PlugX defaults are convenience entries, not a content guarantee.
- Targets without a local helper proxy (notably Tizen) require the provider to allow browser CORS headers for direct playlist fetch.
- Real LG/Samsung TVs, Android TV hardware and a physical phone were not available in this cycle; verification used Electron/CDP and the Android 7.0 API 24 emulator.
