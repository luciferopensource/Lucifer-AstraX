# LUCIFER OPEN SOURCE IPTV — LG webOS TV 0.5.0 (and Tizen 0.5.0) Report

Date: 2026-12-23
Target tested: LG TV `43UA83006LA.DTRFLJL` (webOS SDK 11.2.0, firmware 43.22.74,
Node 20.12.2), device profile `vistaar-tv` (`192.168.0.108:9922`).
Release: `updates-20261223-141324` in `luciferopensource/Lucifer-Open-Source`.

## Deliverables

| File | Size | SHA-256 |
|---|---:|---|
| `Lucifer-Open-Source-IPTV-webOS-0.5.0.ipk` | 475,454 | `1dcf7915f8c79d0f612a9cf1f96807876180702ff5a65d669cab65f18da59c48` |
| `Lucifer-Open-Source-IPTV-Tizen-0.5.0.wgt` (unsigned) | 526,478 | `1d4e2425d4b0bf4679932593277e6464d007967d38677a585b159602a74fd683` |

Also copied to the workspace root and OneDrive Desktop.

- webOS package id: `com.luciferopensource.iptv.webos`
- webOS helper service id: `com.luciferopensource.iptv.webos.service`
- Title / launcher / splash brand: **LUCIFER OPEN SOURCE IPTV** (LUCIFER mark +
  "OPEN SOURCE IPTV" sub-label; LUCIFER icons 80x80 and 130x130 generated from
  the desktop LUCIFER icon)
- Tizen widget id: `LuciferOpenSrc.LuciferTV` / package `LuciferOpenSrc`
  (unsigned, same as the previous WGT; sign before installing)

## Real TV install (performed)

```
ares-install -d vistaar-tv -r com.vistaar.tv.webos          -> Removed package com.vistaar.tv.webos
ares-install -d vistaar-tv updates\build\Lucifer-Open-Source-IPTV-webOS-0.5.0.ipk -> Success
ares-launch  -d vistaar-tv com.luciferopensource.iptv.webos -> Launched application
ares-launch  -d vistaar-tv -r                               -> com.luciferopensource.iptv.webos
ares-install -d vistaar-tv -l
  app.plugxaura.iptv
  com.luciferopensource.iptv.webos
  org.webosbrew.hbchannel
  space.nuvio.webos
  tv.stremioorigin.app
ares-install -d vistaar-tv -F -> title: LUCIFER OPEN SOURCE IPTV, version 0.5.0, vendor: LUCIFER Open Source
```

The old Vistaar TV app (`com.vistaar.tv.webos`, installed version 0.4.2) was
uninstalled; the other TV apps were left untouched. Final IPK reinstalled after
the last fix; the app is running on the TV, left on Home with English + free
channels ready.

## Features brought to the TV app

- All desktop overlay features from `desktop-overlay.js` run in TV mode
  (`isTV = !window.vistaarDesktop`):
  - **Mouse / Magic Remote hover** CSS effects on cards, rows, buttons, chips,
    tabs; clicking focuses; wheel / hover works; remote focus navigation kept.
  - **StreamBox source manager** from Settings → StreamBox sources: multi-source
    checkboxes (All Sources), Add Source, Edit (rename / replace StreamBox ID),
    Remove (Confirm), Apply, Add Source. On TV the source rows are split into
    sibling focus targets so D-pad Right reaches **Edit** and **Remove**.
  - **TV on-screen keyboard** for Add/Edit source: focusable Title and StreamBox
    ID field boxes, A-Z/0-9/punctuation keys, Space / Backspace / Clear, Cancel
    and Save; a connected USB/Bluetooth keyboard also types into the active
    field. Validation errors focus the URI field.
  - **Appearance controls**: Font Family, Font Style, Font Size, Theme, Player
    controls, Reset Appearance, Liquid Glass toggle and Glass / Liquid / Blur
    sliders (default 60/60/50, ON). On TV: Up/Down moves; Left/Right adjusts a
    focused slider (±5, Shift ±10); the whole Liquid Glass toggle row is
    focusable; slider focus survives a background glass probe rebuild.
  - **Player HUD/audio**: seek bar, mute button and in-app volume bar in the
    glass HUD, no Fullscreen button on TV (already full-screen). D-pad reaches
    the mute button and volume bar; OK on mute toggles mute; Left/Right on the
    volume bar changes volume (±5); Up/Down leaves the volume bar for the HUD;
    Help/Controls panel uses TV remote wording; Close controls/Back semantics
    verified.
  - **Later / Update popup** (`updates/tv-updater.js`): checks
    `platforms.webos` / `platforms.tizen`; Left/Right moves focus, Enter
    activates, Back closes; key-up is swallowed after Enter/Back so closing the
    popup cannot click the element behind it. Update calls Luna
    `luna://com.webos.applicationManager/launch` with
    `{ id: 'com.webos.app.browser', params: { target: url } }` on webOS.
  - View All rows, preview favourite button, rebranding of title/splash/header/
    login/about/GitHub link, settings Check for updates row shows `v0.5.0` and
    calls `LuciferTVUpdater.check(false)`.
- Free TV playlist hint is TV-specific; playlist field is not auto-focused on TV
  so the built-in on-screen keyboard remains usable.
- Rebranded compiled frontend: 4 brand headers/splash/login mark text →
  LUCIFER, disclaimer → LUCIFER OPEN SOURCE IPTV, helper error text, startup
  intro, About update/description/GitHub links, in-app Check for updates reads
  the LUCIFER manifest and opens `LuciferTVUpdater.show(rel)`. No visible
  "Vistaar" text remains (verified in staged `app.js`).
- Helper service renamed to `com.luciferopensource.iptv.webos.service` (service
  directory, `package.json`, `services.json`, `new Service(...)` and app luna URI
  `luna://com.luciferopensource.iptv.webos.service/`).

## Real-TV issues found & fixed during verification

1. **JioTv Plus channels 403 / no Cookie** — the live feed puts CDN auth in
   `#EXTHTTP:{"cookie":"__hdnea__=..."}` which the compiled M3U parser ignored.
   `build-tv-web.cjs` now parses `#EXTHTTP` JSON (merging with pipe headers).
2. **ClearKey pair list** — `license_key` carries two `KID:KEY` pairs (audio +
   video; MPD `default_KID`s `3B45ADE1…` and `83EF4D96…` for Star Sports 2 HD).
   The parser previously kept only the first; now all comma-separated pairs are
   loaded.
3. **Proxy Referer** — `sources.cjs` added `Referer: https://www.jiotv.com/` to
   Jio requests; `jiotvmblive.cdn.jio.com` answers 403 with it (200 without).
   The invented Referer was removed (feed headers are forwarded as given).
4. **webOS kills idle Node services (~3–4 s)** — the helper's proxy server died
   shortly after `proxyInfo`, so playback hit ERR_CONNECTION_REFUSED on stale
   ports (`42683`, `37119`, …). Verified via SSH `ps` monitor: service stayed
   alive while pinged every 2 s, died when idle. Fix: the TV overlay starts a
   1.3 s `PalmServiceBridge` heartbeat (`ping`, every third tick `proxyInfo`);
   if `port:token` changes it calls `window.__v.resetProxy()` (`lv`) so the app
   re-queries the fresh port. Verified the helper process stayed alive >5 s
   idle and reported a stable port.
5. **webOS Node getaddrinfo ENOTFOUND for `jiotvbpkmob.cdn.jio.com`** — Node
   `dns.lookup` returned `ENOTFOUND` (2 s) while `getent`, `curl` and
   `dns.resolve4` (c-ares, 20 A records) succeeded; `jiotvmblive` worked. Helper
   `service.js` now uses `smartLookup` (c-ares `resolve4`/`resolve6` first,
   fallback `dns.lookup`) for `fetchUpstream` and `fetchBytes`. Verified proxy
   fetch of the Star Sports MPD returned HTTP 200 (7,362 bytes).
6. **Option dialog double activation** — the old overlay option keydown handler
   clicked the option on Enter keydown and the compiled `gk` clicked the newly
   focused row on keyup, reopening the dialog. Enter key-up is now swallowed
   after option activation; Back is handled via key codes 27/461/10009.
7. **Source row D-pad reachability** — Edit/Remove were nested inside the
   focusable row, so spatial navigation could not enter them. Reworked to
   `.vs-srcrow > .vs-src-main[data-f] + .vs-src-act(Edit) + .vs-src-act(Remove)`
   with row focus highlight; D-pad Down → row, Right → Edit, Right → Remove,
   Left back works.
8. **Player Back / volume slider traps (TV)** — overlay `showPlayerHud` removed
   the compiled `.hide` state so Back always saw the HUD visible; and volume bar
   Left/Right were intercepted. TV mode now keeps compiled hide in sync,
   first Back hides the glass HUD, second Back exits; Up/Down on the volume bar
   moves focus back to the HUD Controls button.

## Verification evidence

### Real LG TV (via `ares-inspect` WebSocket CDP, 1920x1080)

- App identity: `title=LUCIFER OPEN SOURCE IPTV`, URL
  `file:///media/developer/apps/usr/palm/applications/com.luciferopensource.iptv.webos/index.html`,
  `__v.version=0.5.0`, `LuciferTVUpdater.version=0.5.0`, `isTV=true`,
  `typeof PalmServiceBridge = "function"`.
- Sources loaded through the real helper service: 1,390 channels
  (`main-streambox` 1,260 JioTv Plus + `zee-network` 52 + base Free TV 825 merged;
  Airtel resolver/feed returned HTTP 503/429 provider-side). Star Sports 2 HD and
  Cartoon Network HD+ Hindi channels carried `cookie` header + 2 ClearKey pairs.
- **Star Sports 2 HD** (JioTv Plus, ClearKey DASH): final build on real TV —
  `readyState=4`, `paused=false`, `videoWidth=1280`, `videoHeight=720`,
  `currentTime` advanced **5.08 s in 5 s**, `totalVideoFrames` **+170**.
- **Cartoon Network HD+ Hindi** (JioTv Plus, ClearKey DASH): `readyState=4`,
  `paused=false`, `videoWidth=1920`, `videoHeight=1080`, `currentTime` advanced
  **5.04 s in 5 s**, `totalVideoFrames` **+138**.
- MediaKeys active (`video.mediaKeys` present), no Shaka/DASH error badge,
  buffered range grows; `org.w3.clearkey` and `com.widevine.alpha` both reported
  supported by `requestMediaKeySystemAccess`.
- Note: while the TV panel was in screen-off/background state (app
  `visibilityState=hidden` or TV idle), WAM throttled rendering and telemetry
  stalled; after waking the TV / relaunching the app to foreground both
  channels played normally as measured above.
- Real TV screenshots saved in `updates/screenshots/`:
  `tv-home-lucifer.png`, `tv-settings.png`, `tv-appearance-controls.png`,
  `tv-stream-box-sources.png`, `tv-source-editor-osk.png` (all 1920x1080).
  `tv-update-popup.png` was captured in Electron TV-mode test.

### Electron TV-mode tests (`%TEMP%/opencode/lucifer-tv-test-main.cjs`, 9334)

- Tests: `tv_ui_test.cjs`, `tv_sources_test2.cjs`, `tv_sources_test3.cjs`,
  `tv_player_test.cjs`, `tv_updater_test.cjs`.
- Appearance: Glass toggle ON/OFF, Glass 60→70, Liquid 60→65, Blur 50→45, Light
  ↔ Dark theme via option dialog, Reset Appearance (back to 60/60/50, dark);
  Back → Settings → Home.
- Sources: manager opens with All Sources focused; D-pad path
  `row:* → row:main-streambox → edit:main-streambox → remove:main-streambox`;
  Add Source TV OSK typed `TEST` title + 32-char token and saved (storage updated,
  new row focused); Right → Edit → OK opened editor, connected-keyboard typing
  renamed to `Renamed`; Save updated storage; Remove confirm removed row; JioTv
  Plus-only Apply set `msSource=main-streambox`, settings row `JioTv Plus`;
  restore All Sources set `msSource=all`; Back closed manager.
- Player (VOD MP4 test channel): played `readyState=4`, HUD `.vs-show`, no
  Fullscreen button, Controls button present; D-pad focus reached help/mute/
  volume; OK on mute → muted + `Mute`; OK again → unmuted; Left on volume bar →
  0.95 / `Volume 95%`, Right×2 → 1.0; Up from volume bar moved focus to
  Controls; help panel shows "TV controls"; Back closes panel, Back hides HUD,
  next Back exits to Home.
- Updater (local manifest 9.9.9): popup shows `Version 9.9.9 · 464 KB · you have
  0.5.0`, focus Update; Left → Later; Enter on Later closes without activating
  the Home card behind; reopened, Enter on Update called mocked
  `PalmServiceBridge` with `luna://com.webos.applicationManager/launch` and
  `{"id":"com.webos.app.browser","params":{"target":"https://github.com/.../Lucifer-Open-Source-IPTV-webOS-0.5.0.ipk"}}`,
  status "Download opened in the browser..."; Back closed popup.

### Desktop playback fix verification (v0.8.8)

- Dev app with real `main.cjs`/`sources.cjs`/preload and packaged web bundle:
  Star Sports 2 HD `readyState=4`, live `currentTime` advanced
  `1798031598.68 → 1798031601.47` in 3 s; Cartoon Network HD+ Hindi `readyState=4`,
  `1798031611.04 → 1798031611.75`; frames captured in
  `desktop-star-sports-2-hd.png` / `desktop-cartoon-network.png`.
- Final `app.asar` inspected: `EXTHTTP` + multi-pair parser present, Jio Referer
  removed, version 0.8.8; installer 121,801,606 bytes SHA-256
  `9ff0d067b9df0f8b83799294d7b0e386d5a63937b25e62a9698ef1b4fb3199b6`.

## Known limitations / notes

- TV web apps cannot self-install packages; the Update button opens the download
  link in the webOS browser. Install the downloaded IPK with `ares-install` /
  Developer Mode, or use the auto-update files in the release.
- Airtel Digital feed (`sflex.fun/Artl-Digital/playlist.php`) returned HTTP 503
  from the provider during tests; the built-in source stays configured but shows
  "Unavailable right now" until the provider recovers.
- The Tizen WGT is unsigned and was not tested on Samsung hardware; the
  ClearKey/M3U metadata fix is shared, but Tizen has no webOS helper service
  proxy, so header/CORS-sensitive StreamBox streams depend on Tizen's `access
  origin="*"` behavior.
- Jio login/EPG paths of the original app are unchanged; this release was
  verified with free / StreamBox channels.

## Final 0.5.0 rebuild (2026-12-24)

After the Android TV 0.5.0 work and updater fixes, both TV packages were rebuilt
from the final staged web bundle and the LG webOS IPK was reinstalled and
launched on `vistaar-tv` (`ares-install` Success; `ares-launch` Launched
`com.luciferopensource.iptv.webos`).

Final artifacts:

| Platform | File | Size | SHA-256 |
| --- | --- | --- | --- |
| LG webOS | `Lucifer-Open-Source-IPTV-webOS-0.5.0.ipk` | 475,666 bytes | `f3c819edc9805d29537abd23269d0c44273c2bdc3215fa05814d7854896561bd` |
| Samsung Tizen (unsigned) | `Lucifer-Open-Source-IPTV-Tizen-0.5.0.wgt` | 526,893 bytes | `942cf59a6d7085986a80772a883d2da3a778265a8ecafc10e5838135c29b04fa` |

Final changes folded into TV 0.5.0:

- **Updater popup CSS compatibility**: `updates/tv-updater.js` and the overlay
  update mask now use `top/right/bottom/left` instead of `inset`, `width +
  max-width` instead of `min(920px,82vw)`, and a margin between action buttons
  instead of flex `gap`. This fixes the popup on webOS 5 (Chromium 68) and
  Tizen 5.5 (Chromium 69).
- **Manifest mirror**: `updates/publish-update.cjs --github` now commits
  `updates/latest.json` to the repo default branch and verifies the raw URL.
  Both `tv-updater.js` and Settings -> About -> Check for updates use the
  CORS-safe raw mirror (`https://raw.githubusercontent.com/luciferopensource/Lucifer-Open-Source/main/updates/latest.json`),
  including support for `versionName`/`version` manifest fields.
- Tizen WGT remains **unsigned** - it must be signed with a Samsung/Tizen
  certificate profile before installation on a Samsung TV. If a Tizen TV still
  shows VISTAAR, the old installed widget is still running because the new WGT
  has not been signed/installed yet.
