# Android TV 0.5.0 (LUCIFER redesign) - build & verification report

## Artifact

| Field | Value |
| --- | --- |
| File | `updates/build/Lucifer-Open-Source-IPTV-AndroidTV-0.5.0.apk` (published as `Lucifer-Open-Source-IPTV-AndroidTV.apk`) |
| Size | 7,168,061 bytes |
| SHA-256 | `5bca0948ac874080f31e713588ea3951f467e52fb7bf6e6d1935776a4e1ab183` |
| Package / applicationId | `com.vistaar.tv` (kept so it installs over old VISTAAR 0.4.1) |
| Namespace / label | `com.luciferopensource.tv` / `LUCIFER OPEN SOURCE IPTV` |
| Version | 0.5.0 (versionCode 6) |
| Signing cert | Android Debug, SHA-256 `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1` - same cert as old VISTAAR 0.4.1 APK (verified with `apksigner`) |
| Min / target SDK | 23 / 34 |

Old VISTAAR build for comparison: `Lucifer-Open-Source-IPTV-AndroidTV.apk` 0.4.1
(code 5, 6,143,083 bytes) had label `Vistaar`, native Kotlin UI, SHA-256
`63ce4491...f99`. The new APK replaces every user-facing screen with LUCIFER.

## What changed

- **Full LUCIFER TV UI** in a WebView: the same patched TV frontend used by
  LG webOS / Tizen (Home, Free TV, HD, Favourites, Settings, Appearance
  Glass/Liquid/Blur, StreamBox source manager + TV on-screen keyboard,
  Later/Update popup), with LUCIFER icon, TV banner and labels.
- **Chrome 52 compatibility** for Android 7 TV WebViews. `build-androidtv.cjs`
  runs esbuild `transform` (target `chrome52`) over the patched `app.js`,
  `desktop-overlay.js`, `desktop-config.js` and `tv-updater.js`, and replaces
  the BigInt free-list hash with a stable 60-bit pair of 32-bit hashes. The
  injected bridge adds polyfills for `Promise.prototype.finally`,
  `Object.getOwnPropertyDescriptors`, `Object.fromEntries`,
  `Object.entries`/`values`, `Array.prototype.flat`,
  `String.prototype.padStart`/`trimStart`/`trimEnd` and logs JS errors.
- **TLS compatibility**: `LocalProxy` builds an OkHttp client trusting both the
  Android system CA store and bundled Let's Encrypt ISRG Root X1/X2
  (`res/raw/isrgrootx1.pem`, `isrgrootx2.pem`). Android 7.0 failed with
  `Trust anchor for certification path not found` on `anime.omgcreation.in`
  (new Let's Encrypt chain); after this fix the resolver and feeds load.
- **Playback** stays native: `android-tv-hook.js` intercepts
  `App.go('player')`, resolves the stream via `__v.resolve`, and calls
  `AndroidTV.playStream` -> `PlayerActivity` (Media3 ExoPlayer 1.3.1).
  DASH uses embedded ClearKey keys (JWK license callback) or a license URL, HLS
  direct; `DefaultHttpDataSource` sends feed headers (`Cookie` from `#EXTHTTP`,
  `User-Agent`, `Referer` only if the feed had one).
- **Viewport/overlay fixes**: WebView `useWideViewPort` +
  `loadWithOverviewMode` (CSS viewport 1920x1080, no manual scale) and a scroll
  guard in the bridge; updater/overlay CSS no longer relies on `inset`, `min()`
  or flex `gap`.
- **Native Android TV updater**: `UpdateInstaller.kt` downloads the APK from
  the manifest URL with `LocalProxy.downloadClient` (ISRG roots + redirects),
  verifies SHA-256, writes `cache/updates/...apk`, then launches the system
  package installer with FileProvider authority `com.vistaar.tv.files`.
  `tv-updater.js` uses this path on Android TV (`AndroidTV.downloadUpdate`)
  and closes the popup; Update/Fetch failures show native toasts.
- **Permanent StreamBox replacement behaviour** in the shared TV source
  manager: duplicate links are rejected with `That StreamBox link is already
  used by "<name>"`; Edit keeps the same source id, saves title/ID, clears
  cached feeds and reloads fresh with cached-feed fallback; Add Source auto
  keeps the source in the list; Apply preserves selected ids.

## Emulator verification

Device: `lucifer_api24` (Android 7.0, API 24, x86, 1280x720), WebView
`52.0.2743.100`, adb serial `emulator-5554`. No physical Android TV was attached.

1. `adb install -r updates/build/Lucifer-Open-Source-IPTV-AndroidTV-0.5.0.apk`
   succeeded over earlier installs; WebView localStorage (onboarding, sources)
   was preserved.
2. First launch rendered LUCIFER disclaimer; D-pad (`input keyevent 20/22/23`)
   moved focus and activated Accept -> Languages -> Categories screens.
   Screenshots: `updates/screenshots/androidtv-home.png`,
   `androidtv-step1.png`, `androidtv-step2.png`, `androidtv-step3.png`.
3. Home loaded from real StreamBox sources through LocalProxy:
   `anime.omgcreation.in` resolver + `livetvbytg.lovable.app` (JioTv Plus feed)
   and `premiumplugx.me` (Zee Network feed). Airtel's resolver target
   `sflex.fun` was returning HTTP 503 during testing, so it was shown as
   unavailable without blocking the other sources. Merged list: 1,305 channels;
   JioTv Plus alone: 1,253 channels.
4. D-pad test passed for top nav tabs (Up to refresh, Left to Home, Right to
   Free TV, OK opens), Free TV list, Source picker opening and focus movement
   to JioTv Plus. The fixed wide viewport kept the Fixed/overlay modals
   centered; Chrome 52 scroll issue was fixed with the bridge scroll guard.
5. **Playback (native ExoPlayer)**:
   - Free TV Star Plus HD (HLS) launched `PlayerActivity`, rendered video
     (`androidtv-player.png`), Back returned to MainActivity.
   - JioTv Plus only -> Star Gold HD (`jiotvmblive.cdn.jio.com/...mpd`, DASH,
     feed `cookie` header, two ClearKeys) launched `PlayerActivity` and played
     video on emulator. Screenshot: `androidtv-jio-player.png`. CDP inspection
     confirmed the channel object has `dash:true`, `headers:["cookie"]`,
     `keys:[2 KIDs]`; native playback used ExoPlayer 1.3.1 on the same process.
6. **Source edit / replace ID / duplicate validation / add source** using the
   in-app UI + TV OSK:
   - Opened Edit on JioTv Plus; OSK Clear + typed a 32-char token; Save.
   - Entering Zee's existing token in Main showed
     `That StreamBox link is already used by "Zee Network".` and kept the modal
     open (`androidtv-edit-saved.png`).
   - Removed Zee Network (Remove -> Confirm?) and saw toast
     `Removed Zee Network`.
   - Edited Main (`main-streambox`) to Zee token + title `JIOTV ZEE` -> Save:
     52 channels loaded (`&Pictures HD`, `&Tv HD`, `9X Jalwa`, ...), active
     source stayed `main-streambox`. Force-stop + relaunch still showed 52
     Zee channels with `main-streambox` selected (`androidtv-source-replaced-relaunch.png`).
   - Restored Main to Jio token (1,253 channels) and added Zee Network back with
     Add Source using the 32-char token + title (saved list again had 3 sources).
7. **Updater / Later-Update popup**:
   - `LuciferTVUpdater.check(false)` via CDP returned `{"status":"current","version":"0.5.0"}`
     against the raw mirror; `fetch(raw latest.json)` returned platforms
     `android,windows,androidtv,webos,tizen` through the native `httpGet` bridge.
   - Injected a test `0.5.1` popup via `LuciferTVUpdater.show(...)`; popup
     rendered full-screen dim + centered card (`androidtv-update-popup.png`).
     D-pad Left focused Later, Right focused Update; OK on Update called
     native download.
   - `UpdateInstaller` downloaded the real previous Android TV APK
     (6,143,083 bytes), matched its SHA-256, and launched
     `com.android.packageinstaller/.PackageInstallerActivity` with
     `content://com.vistaar.tv.files/updates/...apk` (`androidtv-update-installer.png`).
     Logcat: `LuciferUpdate: update downloaded: 6143083 bytes`.
8. **Back / exit**: Android Back delivered 461 to the web app, closed modals /
   the exit dialog and closed the exit confirmation; Exit calls
   `webOSSystem.close()` -> native `finish()`.

## Notes / caveats

- Tested only on the API 24 emulator; real Android TV hardware (remote key
  repeat, hardware decoder performance, audio) was not available in this
  session.
- The emulator has no browser; Android TV Update uses the native downloader
  and package installer. Android TV may ask once to allow installs from
  LUCIFER (REQUEST_INSTALL_PACKAGES is declared).
- The new APK is debug-signed with the same local debug keystore as old 0.4.1;
  if a TV has an old build signed with a different key, uninstall VISTAAR once
  and install this APK.
- Real Airtel Digital feed failures (`sflex.fun` HTTP 503) are provider-side;
  the app keeps the source listed as unavailable and still mixes other sources.
