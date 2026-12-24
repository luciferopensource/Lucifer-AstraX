# Phone Remote & Sync (0.6.0 / phone 1.5.0 / Windows 0.8.9) - report

## Summary

Added **Phone Remote & Sync** across the LUCIFER phone app (Android) and the
LAN-host platforms (Android TV, LG webOS, Windows desktop):

- TV shows a pairing QR (Settings -> Phone Remote & Sync) plus 6-digit code.
- Phone app scans the QR (ZXing camera scanner) or accepts TV address + code
  manually, confirms pairing over the LAN and stores a per-TV private token.
- Phone remote: D-pad, OK, Back, Home, Menu (opens Settings), channel +/-,
  volume/mute, Search box that opens TV search and types the query.
- Send StreamBox ID/link from phone: paste a 32-char token or
  `streambox://open/<32 hex>` link, optional title, choose **Replace Main
  StreamBox source** or **Add as a new StreamBox source**, and send immediately
  (no TV on-screen keyboard).
- Sync: **Pull from TV -> Phone** / **Push Phone -> TV** for sources,
  favourites and appearance; TV-only settings (`langs`, `genres`, `freeOnly`,
  `startTab`) are carried through the phone when hopping between TVs.
- Export/Import JSON backup (`lucifer.sync.v1`) on phone (SAF file picker) and
  Windows desktop (Electron save/open dialog).
- Tizen: Samsung Tizen web widgets cannot listen for inbound LAN connections
  (no TCP server API in Tizen Web apps without the Wasm Sockets extension), so
  the Tizen widget shows a clear explanation instead of a dead QR. Its LUCIFER
  UI/updater fixes are still included in 0.6.0; signing is still required for
  install.

## Protocol (`lucifer-remote` v1)

HTTP JSON over a private home network; fixed port preference `47831` with
automatic fallback to 47832..47836 then an ephemeral port. QR payload:
`http://<ip>:<port>/pair?c=<6-digit code>`.

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /api/hello` | none | detect LUCIFER TV (`service`, protocol, TV name/platform/version) |
| `GET /pair?c=...` | none | small fallback page with TV address + code |
| `POST /api/pair` `{code,name}` | pairing code | returns 32-hex token + TV info; 5 wrong tries lock pairing 60 s; max 16 clients |
| `GET /api/state` | token | TV + paired clients + renderer state |
| `POST /api/key` `{key}` | token | allowed: up/down/left/right/ok/back/home/menu/chup/chdown/play/pause/volup/voldown/mute |
| `POST /api/search` `{query}` | token | opens TV search and types letters/numbers/spaces |
| `POST /api/streambox` `{uri,name,mode}` | token | `replace-main` or `add`; canonical URI returned |
| `GET /api/sync/export` | token | returns `{sync:{schema:'lucifer.sync.v1',...}}` |
| `POST /api/sync/import` `{sync}` | token | applies sources/favourites/appearance/tvSettings on TV |

Security:
- Servers bind `0.0.0.0` but reject any request whose remote address is not
  private / loopback / link-local.
- Pairing requires the 6-digit code (timing-safe compare, 5-fail 60 s lock).
- All other endpoints require `X-Lucifer-Token` (random 32-hex per phone).
- `/api/state` never returns tokens; owner-side APIs may return tokens so the
  webOS helper can persist paired phones across service restarts.
- Request bodies capped (512 KB); JSON only; no file/path access.
- Server only runs after the user enables/opens Phone Remote & Sync
  (`lucifer.remote.enabled.v1`), then auto-starts on later app launches while
  the TV app runs.

## Per-platform implementation

### Android phone (1.5.0, code 10)

- `remote/RemoteActivity.java` - pairing (Scan QR / manual / saved TVs),
  connected remote pad, volume, search, StreamBox send card, sync card,
  export/import backup. Light/dark + font/glass preferences are respected.
- `remote/QrScanActivity.java` - CAMERA runtime permission, Camera1 preview +
  ZXing QR decoder (NV21 frame rotated for portrait), LUCIFER scan overlay.
- `remote/RemoteTvClient.java` - OkHttp LAN client (4 s connect / 7 s read),
  friendly error mapping for wrong code/locked/duplicate/invalid link.
- `remote/RemoteStore.java` / `RemoteDevice.java` - saved TVs, active TV, last
  sync snapshot (SharedPreferences `lucifer_remote_client`).
- `remote/SyncMapper.java` - maps phone Prefs <-> `lucifer.sync.v1`. Favourites
  travel by **channel name** because phone IDs (`c_...`) differ from TV IDs
  (`f...`/Jio numeric). Sources and appearance map directly (same family
  keys `sf-pro`/`sf-mono`/`sf-compact`/`mono`, styles, 85..115 sizes, glass).
- `SettingsActivity.java` - new Library row **Phone remote & sync** showing
  active TV name / "Pair".
- `AndroidManifest.xml` - CAMERA permission (camera optional) + activities.
- `build.gradle` - `com.google.zxing:core:3.5.3`; version 1.5.0 (code 10);
  same release signing key/config so existing installs update with data kept.

### Android TV (0.6.0, code 7)

- `RemoteServer.kt` - Kotlin HTTP server matching the protocol, persisted
  paired clients in SharedPreferences `lucifer_remote`, LAN IP selection
  (deprioritises virtual/loopback interfaces), private-address filtering,
  pairing lock, sync export via `evaluateJavascript` -> `window.__luciferRemote.exportSync()`.
- `MainActivity.kt` - JS bridge `remoteStart`/`remoteStop`/`remoteInfo`/
  `remoteForgetAll`/`remoteRemoveClient`; attaches server/WebView; foreground
  tracking; `onDestroy` stops server when app finishes.
- `PlayerActivity.kt` - when native ExoPlayer is in front, phone remote routes
  directly to it: OK/play/pause toggle, Left/Right seek 10 s, Back/Home finish,
  Up/Down and volume/mute via system `AudioManager` (also works in WebView).
  Search/StreamBox/Sync commands finish the player and dispatch to the main
  WebView UI.
- `updates/androidtv` / overlay remote section is downlevelled to Chrome 52
  with the existing polyfills.

### LG webOS (0.6.0, LG webOS helper service)

- `updates/remote/remote-server.cjs` copied into the IPK helper service as
  `remote-server.js`; `updates/webos-service/service.js` registers
  `remoteStart`, `remoteStop`, `remoteInfo`, `remoteForgetAll`,
  `remoteRemoveClient`, `remoteSync`, `remoteSetState`, `remotePoll`.
- Helper service listens on `0.0.0.0:47831`, queues phone commands for the app
  polling loop (~380 ms), stores sync snapshot pushed by the app, and the app
  persists paired client tokens in localStorage so they are re-sent on service
  restart; the existing 1.3 s heartbeat keeps the service alive.
- `build-tv-ipk.cjs` copies the shared remote-server file into the service dir.

### Windows desktop (0.8.9, Electron 45)

- `vistaar-desktop/desktop/remote-server.cjs` (copy of shared Node server).
- `main.cjs` creates the server in the main process, dispatches commands by
  `webContents.executeJavaScript('window.__luciferRemote.receive(...)')`,
  exports sync via `exportSync()`, persists paired clients to
  `<userData>/remote-clients.json`, and adds IPC handlers for start/stop/info/
  forget/sync file save/open. `LUCIFER_USER_DATA` env override added for safe
  automated testing.
- `preload.cjs` exposes `remoteStart/Stop/Info/ForgetAll/SaveFile/OpenFile`.
- `electron-builder.yml` packages `remote-server.cjs`; package version 0.8.9.

### Shared TV/desktop overlay

Injected into `vistaar-desktop/desktop/overlay/desktop-overlay.js` by
`updates/remote/inject-overlay.cjs` (between `LUCIFER_REMOTE_BEGIN/END`):

- Vendored QR generator `qrcode-generator` 1.4.4 (MIT, pure browser JS).
- Settings row **Phone Remote & Sync** in Library; dialog with 340 px QR,
  pairing code, TV address, paired phones, Forget all phones, Done, and
  desktop-only Export/Import backup buttons.
- `window.__luciferRemote` API: `receive(cmd)`, `exportSync()`,
  `importSync(json)`, `getState()`, `open/close/forgetAll`.
- Sync apply: sources via `applyManagedSourceList` + active selection,
  favourites matched by channel name against `freeChannels()/playableChannels()`
  and written through `Catalog.toggleFav` + favs/favOrder/favNames, appearance
  through `savePrefs`/`applyAppearance`, TV settings via localStorage keys.
- Command keys dispatch synthetic keydown/keyup to the compiled TV focus
  engine; Home/Menu navigate with `App.go`; Back closes the remote dialog when
  open; search calls `App.go('search')` and types key codes; StreamBox push
  validates/normalizes, rejects duplicates with a toast, replaces
  `main-streambox` or adds new source (auto-selecting in an active filter) and
  triggers `applyManagedSourceList` reload with cached-feed fallback.

## Verification (emulator + real LG TV + Windows)

### Windows desktop

- Dev Electron (temp userData, port 9333): Settings row present; QR dialog
  rendered; HTTP from host paired (`LUCIFER on Lucifer`, port 47831), state and
  sync export returned 3 sources.
- Remote API against desktop: `key back` closed dialog; `search "sony max"`
  opened Search and typed query (5 results); `import` with
  favourites `[Star Gold HD]` + light/glass-off appearance applied and exported
  back (`favourites` 1, theme light, glass false), baseline restored.
- Final packaged `dist/win-unpacked/LUCIFER OPEN SOURCE IPTV.exe` launched with
  temp userData: `__luciferRemote` present, hostKind `desktop`, `remoteStart()`
  returned running server `192.168.0.178:47831` v0.8.9, proving
  `remote-server.cjs` is packaged in the asar.

### Android TV (emulator API 24, WebView Chrome 52)

- Settings shows **Phone Remote & Sync** row; opening it starts native server
  (`LuciferRemote: listening 192.168.100.188:47831`), renders QR + code
  (`592 388`), status `On - no phones` and row value updates.
- Host via adb forward: `/api/hello`, `/api/pair` -> token, `/api/state`
  returns TV + client + screen state. Wrong code -> 401.
- Remote keys: `back` closed remote dialog (focus restored to Home categories);
  `down` moved focus to Free TV & StreamBox.
- Search: `/api/search "star sports"` opened search screen, typed `star sports`,
  rendered 22 result cards.
- StreamBox push: import test sync with only main Jio, then
  `/api/streambox` with Zee token + title replaced `main-streambox` name/URI
  (export verified); duplicate Zee token was rejected; baseline sync restored.
- Sync import/export: importing favourites (Star Gold HD, Sony Max HD) +
  light/mono-like appearance applied on TV and exported back (2 favourites,
  theme light, size 110, glass false); baseline restored.
- Native player remote: launched Star Plus HD in PlayerActivity; phone API
  `ok` + `left` stayed in PlayerActivity, `back` finished it and returned to
  MainActivity.
- Persistence: force-stop + relaunch auto-started server (enabled flag),
  old token still authenticated `/api/state`, 3 clients persisted.

### LG webOS (real TV `vistaar-tv`, 192.168.0.108)

- Deployed final 0.6.0 IPK (495,638 bytes) and launched.
- ares-inspect CDP: `window.__luciferRemote` present, hostKind `webos`; opening
  dialog starts helper service server at `192.168.0.108:47831`.
- From PC: `GET http://192.168.0.108:47831/api/hello` -> 200
  `LUCIFER on LG webOS` 0.6.0. Pair with QR code -> token; `/api/state` and
  `/api/sync/export` returned real TV data (3 sources, appearance).
- `key back` closed the TV remote dialog (CDP confirmed); `/api/search
  "star sports"` opened TV search and typed query (23 cards).
- StreamBox push: import 1-source test, send Zee token replacing main ->
  export showed `main-streambox:Zee Remote Test:...df3110a7`; baseline sync
  restored to JioTv Plus/Airtel/Zee.
- Client tokens persisted in `localStorage['lucifer.remote.clients.v1']`
  (len 32).

### Android phone (emulator API 24, final 1.5.0 APK)

- Installed 1.5.0 release over 1.4.2 (`adb install -r`): data preserved.
- Settings row **Phone remote & sync**; entering screen does not auto-open
  keyboard; Scan TV QR opens camera scanner with LUCIFER overlay (emulated
  camera frames processed, no crash).
- Manual pairing with Android TV server (`127.0.0.1:47831`, code) succeeded:
  TV native server recorded `LUCIFER on unknown Android SDK built for x86`;
  phone switched to connected remote UI.
- Manual pairing with Windows desktop (`10.0.2.2:47831`, code) succeeded;
  desktop status `On - 2 phones`. UI taps: Back moved desktop from Search to
  Home; D-pad Down moved desktop focus from Watch Live to first channel card;
  Search field `star sports` opened desktop Search with 23 results.
- StreamBox card: replaced desktop main source with Zee token; desktop export
  showed `main-streambox` URI ending `...df3110a7` (then restored baseline).
- Sync: desktop exported favourites `[Star Gold HD, Sony Max HD]` +
  appearance mono/bold/105/light/glass-off; phone **Pull from TV** applied it,
  recreated in light mono theme; desktop baseline restored; phone
  **Push Phone -> TV** sent back favourites 2 + appearance mono/bold/105/light.
- Export backup opened Android DocumentsUI with suggested filename
  `lucifer-sync-YYYYMMDD-HHmm.json`; Back returned cleanly (emulator
  DocumentsUI SAVE remained disabled in this bare API 24 image).
- QR round-trip: TV QR generated by `qrcode-generator` decoded by ZXing
  3.5.3 (`QRCodeReader`) to the exact `http://192.168.0.178:47831/pair?c=123456`
  URL used by the phone scanner.

### Tizen

- Final WGT 0.6.0 built (unsigned). Overlay detects Tizen (no LAN host) and
  the Settings row/dialog explains the platform limitation; it does not crash
  or show a dead QR. WGT content has zero `Vistaar` branding. Signing remains
  required before Samsung TV install.

## Final artifacts

| Platform | Version | File | Size | SHA-256 |
| --- | --- | --- | --- | --- |
| Android phone | 1.5.0 (10) | `Lucifer-Open-Source-IPTV-release.apk` | 4,104,267 | `4d95a197bdaaf2e6682fba37d799c3edebd0178f67e3ee5c65cb917aca8df3c4` |
| Windows desktop | 0.8.9 | `LUCIFER-OPEN-SOURCE-IPTV-Desktop-x64.exe` | 121,822,261 | `f92d6a6032d72a2fbf22bd54a8d17f1a1f26705c20900c0f37f8e1d80574749c` |
| Android TV | 0.6.0 (7) | `Lucifer-Open-Source-IPTV-AndroidTV.apk` | 6,783,847 | `e4ee092abd45dc7e3223b3092a185d1e0802949987667173aa14042a381c5c8c` |
| LG webOS | 0.6.0 | `Lucifer-Open-Source-IPTV-webOS-0.6.0.ipk` | 495,638 | `6aa6f09c728f4c0184230fd0365e643f1846862b213941683d4677e8dac69068` |
| Samsung Tizen (unsigned) | 0.6.0 | `Lucifer-Open-Source-IPTV-Tizen-0.6.0.wgt` | 545,285 | `112c45410badda495df63976ef9a16315b0acc60f8036249f57890575405070e` |

Published release: `updates-20261223-211446` in
`luciferopensource/Lucifer-Open-Source`; manifest + raw mirror verified HTTP
200 with matching sizes.

## Screenshots

- TV/desktop dialogs: `updates/screenshots/androidtv-remote-settings-row.png`,
  `androidtv-remote-dialog.png`.
- Phone: `phone-1.5.0-remote-pair.png`, `phone-1.5.0-remote-connected.png`,
  `phone-1.5.0-remote-scroll.png`, `phone-1.5.0-streambox-card.png`,
  `phone-1.5.0-after-pull.png`, `phone-1.5.0-sync-card-final.png`,
  `phone-1.5.0-qr-scan.png`, `phone-1.5.0-pairing-final.png`.
- Earlier phone/tablet TV tests: `phone-1.5.0-remote-pair2.png`,
  `phone-1.5.0-remote-filled.png`, `phone-1.5.0-connected-desktop.png`,
  `phone-1.5.0-streambox-sent.png`, `phone-1.5.0-export-save.png`.
