# Lucifer AstraX — TV 0.13.19 (Android TV code 33 · webOS · Tizen) Live-Test & Player HUD Fix Report

**Platform versions:** Windows desktop **2.1.19** (unchanged) · Android phone **2.2.1 (code 38)** (unchanged) · Android TV **0.13.19 (code 33)** · LG webOS **0.13.19** · Samsung Tizen **0.13.19** (unsigned WGT)  
**Date:** 2026-12-26  
**Physical test TV:** LG webOS TV at `192.168.0.108` (LG webOS 6.12.44 kernel, aarch64), previously on 0.13.14, updated to 0.13.18 then 0.13.19 for testing.

---

## 1. What was tested live on the real TV

The TV was turned on for the session and tested through the webOS developer debug socket (`ares-inspect` + CDP) with real remote-style key events, Magic-Remote pointer events and screenshots. JS exceptions were monitored throughout.

### 0.13.18 initial live sweep (pre-fix build)
- **Home:** 0.13.18 loads, top nav pills `Home / Free TV / HD / Guide / Favourites`, Recently watched row, Recent channels strip, hero Watch Live.
- **Free TV / HD:** top-tab switching, channel lists render (1,666 Free TV / 255 HD channels with categories, Source and Language selectors), categories and list preview.
- **Quick Guide:** opens from Guide pill and from player, live preview video plays behind the guide, 5 rows, today/tomorrow, languages (English → 190 channels), categories (News → 301 channels), Clear All, Most Popular, For You, yellow-key favourite toggle (removed and restored test channel), future programme dialog, reminder set/remove, Blue-key EPG search dialog open/close, Escape returns to underlying screen/player.
- **Search:** top search icon opens unified search, on-screen keyboard typing `ABP` filters to 9 channels, Search runs and scans guide, Recents store `ABP`, Clear resets and reveals recent chip.
- **Settings:** Library rows and left nav (`Appearance`, `Startup`, `Account`, `About`), **Appearance** screen (font/glass controls), **About** (`0.13.18`), **Check for updates** → “You’re up to date · v0.13.18”, **Playback & buffer** dialog, **UI Language** screen, **Diagnostics** screen, **Free TV & StreamBox** playlist screen, **Home categories** screen, **Languages** screen, **Source health** dialog, **TV & Desktop Controls** screen, **Profiles & Parental Lock** screen, **Phone Remote & Sync** QR dialog, **StreamBox sources** dialog → **Add StreamBox source** editor → Cancel → dialog closes.
- **Favourites:** screen loads, `+ Folder` opens the New favourites folder keyboard dialog, Escape cancels.
- **Player (live):** real Jio/Free TV HLS channel ABP News plays (`readyState 4`, not paused, time advances), HUD shows on OK with Favourite, Quality, Subtitles, Aspect, Buffer, Sleep, Guide, Controls, Mini player, Recent channels, Diagnose, Watch later/Audio when applicable; option dialogs (Quality, Subtitles, Aspect, Buffer, Sleep, Recent channels) open and close; Mini player creates floating mini player and Back/restore returns to full playback; Diagnose opens playback diagnostics; mute/unmute toggles the video element; Ch+/Ch− zap to the next/previous channel; digit key tunes by channel number; Red-key Guide opens from the player focused on the playing channel and Back returns to playing video; Back exits to the channel list.
- **Issue found:** in the player HUD, hovering **Back to channels** with the Magic Remote turned the pill white while its label stayed near-white (“Back to channels” unreadable). The hovered element also lifts/shadow-shifts via the generic `:hover` rule. Reproduced on the TV with the pointer over the button and captured in screenshots; the same white pill was also seen while the pointer rested on that spot.

## 2. Fix (shared TV/desktop web overlay, TV 0.13.19)

File: `lucifer-astrax/desktop/overlay/desktop-overlay.js` (injected into the shared TV web bundle used by Android TV / LG webOS / Samsung Tizen).

Added one CSS rule in the Player HUD section:

```css
.screen.player .hud .close:hover,
.screen.player .hud .close.focus {
  background: #f5f6f8 !important;
  color: #0a0d12 !important;
  box-shadow: none !important;
  transform: none !important;
}
```

Effect: Back to channels uses the same readable white-pill/dark-text hover & focus treatment as the other HUD buttons, without the lift/shadow that contributed to the washed-out state. No behaviour, markup, playback or other platform changes.

Version bump for the TV trio only:
- `lucifer-astrax/app/build.gradle.kts`: versionName `0.13.19`, versionCode `33`
- `updates/tv-app-build.cjs`: `DEFAULT_VERSION = '0.13.19'`

## 3. Verification of 0.13.19 on the physical LG webOS TV

Installed `updates/build/Lucifer-AstraX-webOS-0.13.19.ipk` on `vistaar-tv` (`ares-install Success`), relaunched, re-attached via `ares-inspect`, and ran a final live suite (`tv-verify-0.13.19.cjs`):

**16/16 PASS**
1. TV updated to 0.13.19, Home loaded.
2. Top nav pills `Home · Free TV · HD · Guide · Favourites`.
3. Search icon opens unified search.
4. Free TV tab opens list.
5. HD tab opens list.
6. Guide tab opens Quick Guide overlay with preview video (readyState ≥ 2).
7. Back closes Guide.
8. OK on Free TV list starts playback (real live HLS, video playing).
9. OK shows player HUD.
10. **HUD Back-to-channels hover is high contrast** — computed background `rgb(245, 246, 248)`, colour `rgb(10, 13, 18)`; screenshot reviewed (`tv-0.13.19-hover-back.png`).
11. Red key in player opens Guide focused on playing channel.
12. Back closes player Guide and playback continues.
13. Back from player returns to Free TV.
14. Gear opens Settings.
15. Settings → Check for updates reports up to date **0.13.19**.
16. No JS exceptions during the session.

Cleanup after testing: temporary recent-channel entries (ABP News, NKR TV, Discovery Science) and the test search recent `ABP` were removed from localStorage; TV recents restored to the original Newz Room Gujarat / Sony Max / Sony Max HD and favourites to the original Bharat Express; TV reloaded and left on Home, app open on 0.13.19.

## 4. Artifacts

| Platform | File | Version | Size | SHA-256 |
|---|---|---|---|---|
| Android TV | `Lucifer-AstraX-AndroidTV-0.13.19.apk` | 0.13.19 (code 33), `com.vistaar.tv`, debug-signed | 7,090,899 bytes | `ef5a6f72c0a6743b06c4886562ad8b263d8f4c1f8d3dcd5a19ab12b5bfac26ba` |
| LG webOS | `Lucifer-AstraX-webOS-0.13.19.ipk` | 0.13.19, `com.luciferopensource.iptv.webos` | 680,422 bytes | `677dd1422ae13ac3f14bde3a9454de749f5143f9a8e0fcbb623bd32557902783` |
| Samsung Tizen | `Lucifer-AstraX-Tizen-0.13.19.wgt` | 0.13.19, unsigned | 842,071 bytes | `628b33ea04e1a289de1683955efca70ab8970a74d16f5515e00d2f42f4ce3435` |
| Windows desktop | `Lucifer-AstraX-Desktop-x64.exe` | 2.1.19 (unchanged) | 122,568,208 bytes | `fb4ec21d0e0a2d430c3d8d07b469a92377d6c3d761d283ccb1025f37a98c0395` |
| Android phone | `Lucifer-AstraX-Phone.apk` | 2.2.1 (code 38) (unchanged) | 48,801,941 bytes | `cfeabe0459b8a3d5f17fe9f573a8c76221c4a8b94f4d9ee8b26fb2a67133f674` |

Android TV APK: aapt confirms `package com.vistaar.tv versionCode 33 versionName 0.13.19`; `apksigner verify` succeeds with the existing debug certificate SHA-256 `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1` (same as prior releases). Tizen WGT remains unsigned as before. Package IDs, signing keys and user data unchanged.

## 5. Limits

- Only the physical LG webOS TV was available for live testing; Android TV 0.13.19 and Tizen 0.13.19 share the same patched bundle but were not re-installed/run on an Android TV emulator or Tizen hardware for this CSS-only change (the prior 0.13.18 Android TV build process and aapt/apksigner checks were used).
- Remote testing used dispatched webOS/browser key events and CDP pointer moves/clicks over the debug socket, not physical button presses on the Magic Remote.
- The exact TV remote pointer cursor graphics are rendered by webOS and are not part of `Page.captureScreenshot`; hover states were verified via screenshots plus computed styles.
- DRM/ClearKey/DASH/encrypted-HLS download and recording remain blocked; no app crashes, FATAL or ANR occurred during the session.
