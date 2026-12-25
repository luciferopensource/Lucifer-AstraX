# Lucifer AstraX 2.1.12 — Guide-First Channel Browsing on TV, Mobile & PC

Released: 2026-12-25
Versions: phone **2.1.12 (code 29)** · Windows **2.1.12** · Android TV / LG webOS / Samsung Tizen **0.13.12 (code 26)** · webOS helper service **0.13.12**

## What changed

### Guide becomes the primary channel surface
- **Windows / Android TV / LG webOS / Samsung Tizen (shared UI):**
  - Top navigation is now **Home · Guide · HD · Favourites** (plus **Jio TV** when signed in). The Guide tab is always visible — signed out StreamBox/Free TV users are no longer locked out of it.
  - `guide` and `freetv` routes both open the Quick Guide grid; the old plain Free TV list tab is replaced by the guide-first flow.
  - Opening Guide from a menu/preview context renders the full Quick Guide layout over a live preview of the focused channel: Languages / Categories / Day selectors, quick chips (Clear All, Most Popular, For You, favourite channel, language and category chips), 2-hour timeline with 30-minute ticks and NOW marker, channel logo rows, rounded programme blocks with the focused block in blue, and the colour-key legend.
  - Pressing OK on a live/current programme opens the full player; future programmes keep the Remind me / Catch-up / Watch live / Close programme dialog.
- **Android phone:**
  - Bottom navigation is now **Home · Guide · Favourites · Settings**; Browse is replaced by Guide as the second primary tab.
  - Guide opens the full native `EpgActivity` with its own bottom navigation, Languages / Categories selectors, quick chips, day chips, timeline grid, logo tiles and NOW marker.
  - `JavaCompile` now uses UTF-8 so punctuation in programme dialogs (for example `·`, `–`) is not mojibake.

### Compatibility
- Existing Home, HD, Favourites, Settings, Jio TV, player, Quick Guide keyboard/remote controls, reminder, catch-up, playlist URL sources, PlugX defaults and all 2.1.11/earlier features remain in place.
- Package IDs, signing keys and user data are unchanged; Tizen WGT remains unsigned.

## Verification

- **Windows (Electron/CDP):**
  - Top navigation rendered `Home · Guide · HD · Favourites` for a signed-out profile; `Guide` opened the Quick Guide preview mode (`filtered` channels loaded, preview video playing).
  - `App.go('guide')` and `App.go('freetv')` both opened the guide grid. Pressing OK on the focused channel closed the guide and opened the full player (9X Jalwa).
  - Programme dialog opened from a future programme with clean punctuation (`9X Jalwa · 6:00 pm – 6:30 pm`) and Remind me / Close buttons.
- **Android phone (Android 7.0 API 24 emulator):**
  - Debug build installed; bottom navigation rendered **Home / Guide / Favourites / Settings**.
  - Tapping Guide opened **TV Guide** with 1,338 of 1,338 channels, Languages / Categories selectors, chips, day chips, timeline/NOW line, logo tiles and its own bottom navigation.
- **Builds:** phone release `gradlew :app:assembleRelease` **BUILD SUCCESSFUL** (code 29, signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`); Android TV `build-androidtv.cjs 0.13.12 --build` **BUILD SUCCESSFUL** (code 26, signer `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`); Windows `npm run dist:win` **BUILD SUCCESSFUL**; LG webOS IPK `0.13.12` **Success**; Tizen unsigned WGT `0.13.12` built.
- Real LG/Samsung TVs, Android TV hardware and a physical phone were not available in this cycle.

## Release & artifacts

GitHub release: `updates-20261225-114502` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-114502
Manifests: `updates/latest.json` + `updates/beta.json` (6,401 chars); raw mirror and release manifest verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.12 (code 29) | `Lucifer-AstraX-Phone.apk` | 4,483,404 | `b680d507b81e27a9c071c17f1b763d6844bda29ecaf666ef7e7ca1583b4ba0f0` |
| Windows desktop | 2.1.12 | `Lucifer-AstraX-Desktop-x64.exe` | 122,559,176 | `fc7f3bd54e5ccfa49797de7193143c018edbcd29915fe9ff54469cf8142b9f5b` |
| Android TV | 0.13.12 (code 26) | `Lucifer-AstraX-AndroidTV.apk` | 7,080,725 | `bf048ac8bccbd6e1a52829102f4fb1ccc5e3e46683fa15cb8cd99659ea07f2ff` |
| LG webOS | 0.13.12 | `Lucifer-AstraX-webOS-0.13.12.ipk` | 673,518 | `d78ce62c875cfc0444bd4bbaa0c01a383610f4dacb24787ac8ff5f320af9477e` |
| Samsung Tizen (unsigned) | 0.13.12 | `Lucifer-AstraX-Tizen-0.13.12.wgt` | 832,203 | `2d93843c92ce2c4462ac9c36d7dad15fb387dbb853d4d9acb94ededb8c4c45eb` |

Commits: source **c476895**, manifest mirror **b056b73**. GitHub and GitLab `main` carry the source; local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations

- Tizen has no helper proxy service; direct third-party playlist fetching depends on provider CORS headers.
- DRM/ClearKey/DASH/encrypted-HLS downloads and recordings remain blocked; TV apps still do not store downloads.
- The Android phone Guide uses the native full-screen guide without a video-preview background; TV/desktop guide keeps the live preview background.
