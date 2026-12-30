# Lucifer AstraX 2.8.2 / TV 0.18.2 / phone 2.8.2 — Built-in Hotstar Digital Playlist + Next-Gen Suite

Released: 2026-12-30
Versions: Android phone **2.8.2 (code 54)** · Windows desktop **2.8.2** · Android TV **0.18.2 (code 1802)** · LG webOS **0.18.2** · Samsung Tizen **0.18.2** · webOS helper **0.18.2**

## New built-in playlist: Hotstar Digital Playlist

- Added built-in source **Hotstar Digital Playlist** — `https://premiumplugx.com/notimp/hot/sutu.php?playlist=1` — to the default source list alongside JioTv Plus, the Premium PlugX JIO/STB/SonyLiv playlists, Airtel Digital and Zee Network.
- **New installs:** source list defaults now contain 9 sources including Hotstar Digital Playlist; it loads with the other built-in playlists automatically after install.
- **Existing installs:** one-time migration adds Hotstar Digital Playlist once after the PlugX group:
  - Desktop/TV web config: `lucifer.desktop.sources.v7`; skips if id `plugx-hotstar` or the same URI already exists; preserves custom names, replaced links, removed sources and custom entries.
  - Phone: `sourcesPlugxV3` + `Sources.withPlugxHotstar()`; same duplicate/custom protections.
- The endpoint responds with a direct M3U playlist (`#EXTM3U`, ClearKey `#KODIPROP` + DASH `.mpd` and HLS `.m3u8`) — parsed by the existing M3U/KODIPROP pipeline. Provider availability, channel counts and tokens can change or expire; the app does not bundle channel streams.
- DRM/ClearKey/DASH/encrypted HLS download and recording remain blocked; no DRM bypass was added.

## Included: Next-Gen Suite + 2.8.1 UI Pack

- **Next-Gen Suite (shared Windows/TV overlay):** Smart EPG 2.0 (7-day programme search, category chips, Prime Time planner, reminder clash detection), Watch Party 3.0 control room, Home Personalization 2.0 (per-profile row layout + pinned channels), Universal Search 4.0, Source Health 2.0 (health score/latency/expiry badges, Refresh All, auto-failover gate), Multiview 2.0 (up to 9 tiles/presets), encrypted Backup & Sync 2.0, Profiles/Parental 2.0, Continuity 2.0, DVR 2.0 (allowed non-DRM streams only), Low-RAM/Fast Boot mode, Subtitle & Playback Pro, Diagnostics 2.0, Language Plus (English/Hindi/Hinglish), Copilot+ local planner and URL/M3U risk scanner.
- **Phone native parity:** font sizes 85%–150%, colour-blind-safe palette, local Watch stats, M3U cleanup tool, per-channel memory (volume/mute/aspect/speed) and Guide Quick Info strip.
- **Also includes:** 2.8.1 UI Pack (link expiry/trust UI, Smooth Motion, Home Discovery, Guide NOW clock/Jump to Now, TV polish), 2.8.0 Watch Party 2.0/Sleep Timer 2.0 and earlier features.

## Verification

- **Desktop/TV defaults + migration:** staged `app.js` `__MS_SOURCE_DEFAULTS` contains `plugx-hotstar` with name `Hotstar Digital Playlist` and the Hotstar URI; generated `desktop-config.js` / Android TV / webOS / Tizen staged assets contain the `lucifer.desktop.sources.v7` migration. VM tests: existing profile receives Hotstar once at index after SonyLiv; removing it and rerunning does not re-add (marker); old profile with only main source gets all PlugX defaults including Hotstar; a custom source with the same URI is not duplicated.
- **Phone:** release APK `aapt` shows `com.luciferopensource.iptv`, `versionCode='54'`, `versionName='2.8.2'`; `apksigner` signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`; APK strings/assets contain `plugx-hotstar`, `Hotstar Digital Playlist`, the Hotstar URI and `sourcesPlugxV3`.
- **Android TV:** `aapt` `com.lucifer.tv`, `versionCode='1802'`, `versionName='0.18.2'`; signer debug cert `e707a295...`; staged Chrome-52 assets contain Hotstar name/URI and v7 migration.
- **webOS / Tizen:** packages `com.luciferopensource.iptv.webos` helper `0.18.2` and `LuciferOpenSrc.LuciferTV` unsigned; staged configs include Hotstar + v7.
- **Builds:** phone `gradlew :app:assembleRelease` **BUILD SUCCESSFUL** (48,983,210 bytes); desktop `npm run dist:win` NSIS 2.8.2 (122,802,930 bytes); Android TV 0.18.2 APK (7,471,342 bytes); webOS IPK (925,968 bytes); Tizen WGT (1,150,180 bytes, unsigned).
- Real TV/phone hardware was not re-tested for this quick source addition; PC builds/staged assets and phone APK contents were verified. Physical TV/phone behavior for the bundled Next-Gen overlay remains as previously tested by its own dev suites, not re-run here.

## Release & artifacts

GitHub release: `updates-20261230-112050` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261230-112050
Manifests: `updates/latest.json` + `updates/beta.json` (9,426 chars); raw/release manifest URLs verified HTTP 200. Old 0.18.1 extra assets were removed from the release and `updates/dist`.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.8.2 (code 54) | `Lucifer-AstraX-Phone.apk` | 48,983,210 | `093b122a00a4d72edf50cb09804927d46e7686d9d4a1abd919ca45c2de4db259` |
| Windows desktop | 2.8.2 | `Lucifer-AstraX-Desktop-x64.exe` | 122,802,930 | `2786e3ee2caca6e1560e4d0c549a9f37f7bb1046f0887efbbbcd6cbe4aab7ac1` |
| Android TV | 0.18.2 (code 1802) | `Lucifer-AstraX-AndroidTV.apk` | 7,471,342 | `d18e2533cbca8e5c3c7368acad97b9ff2b771c4891418a1da6426436c5aa2405` |
| LG webOS | 0.18.2 | `Lucifer-AstraX-webOS-0.18.2.ipk` | 925,968 | `4b2d41daf4722b8956b45a6ff4b59fc7376a9cbb9ffe01d7d874f4f0ebf4d89f` |
| Samsung Tizen (unsigned) | 0.18.2 | `Lucifer-AstraX-Tizen-0.18.2.wgt` | 1,150,180 | `21dabf0c91d6ba86c44ae7dd2e9fe1ecde532b4b36c9d6ebf2151cca6ab53d76` |

## Notes / limitations

- Third-party playlists (`premiumplugx.*`) are convenience entries controlled by their provider; URLs, tokens and channel counts can change or expire. Users are responsible for ensuring they have rights to access the content.
- Package IDs, signing keys and user data are unchanged; Windows installer and Tizen WGT remain unsigned. DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked.
- Physical TV/phone hardware verification was not performed for this source addition; Windows/Android TV/webOS/Tizen share the same staged TV bundle.
