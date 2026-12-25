# Lucifer AstraX 2.1.15 — Free TV, HD and Guide Together Again

Released: 2026-12-25
Versions: Windows desktop **2.1.15** · Android TV / LG webOS / Samsung Tizen **0.13.14 (code 28)** · Android phone **2.1.13 (code 30, unchanged)** · webOS helper service **0.13.14**

## What was wrong and what changed

### Free TV was gone from the top navigation and its route opened Quick Guide instead
- **Cause (2.1.12):** the shared top-navigation patch replaced `Home / Jio TV / Free TV / HD / Guide / Favourites` with `Home / Guide / HD / Favourites`, dropping the **Free TV** tab. The Quick Guide router also intercepted `freetv`, so even links that called `App.go('freetv')` opened the Guide overlay instead of the Free TV channel screen.
- **Fix:**
  - `lucifer-astrax/desktop/scripts/build-tv-web.cjs` — top navigation is now **Home / Free TV / HD / Guide / Favourites** (plus **Jio TV** when signed in). Guide remains visible even when signed out (2.1.12 requirement retained).
  - `lucifer-astrax/desktop/overlay/desktop-overlay.js` (and the readable `updates/guide/overlay-quickguide-section.js` mirror) — Quick Guide router now intercepts **only** the `guide` route again. `freetv` goes back to the full Free TV screen; `guide` still opens the Quick Guide overlay over whatever screen is active (Home, Free TV, HD, player, etc.).
  - **HD** stays as the dedicated HD channel list in the same nav; Free TV and HD screens keep the full top nav so switching between Home / Free TV / HD / Guide / Favourites works with the remote or pointer.
- **Resulting nav (signed out):** `Home · Free TV · HD · Guide · Favourites`
- **Resulting nav (signed in):** `Home · Jio TV · Free TV · HD · Guide · Favourites`
- **Phone note:** the Android phone app never had these shared-web top tabs (its bottom nav is `Home · Guide · Favourites · Settings`); it is unchanged at **2.1.13** and keeps all 2.1.13 Guide fixes.

### Guide fixes from 2.1.14 carried forward
- Day-aware Quick Guide programme search; one-press Escape to close the search dialog on desktop; outside-click to dismiss selector menus. All still verified on this release.

## Verification

### Windows desktop (staged dev build 2.1.15, Electron/CDP; installed EXE auto-updated too)
- Top nav rendered exactly `Home · Free TV · HD · Guide · Favourites` (signed out).
- **Free TV** tab: real click opened `app=freetv`, no Quick Guide overlay; screen showed Source / Language / categories and **1,780 channels**; nav still had Free TV / HD / Guide.
- **HD** tab: real click opened `app=hd`, no overlay; **254 HD channels** (Free TV · HD list); nav intact.
- **Guide** tab from Free TV opened Quick Guide overlay over Free TV (rows 5, filtered 1694, `fromPlayer=false`); Escape closed overlay and stayed on Free TV.
- `App.go('freetv')` opened Free TV screen; `App.go('guide')` still opened Quick Guide.
- **Live auto-update:** installed PC was 2.1.14 with `autoInstall` armed; after publishing, the app fetched the 122,559,556-byte installer, verified it, silently installed and relaunched as **2.1.15** at 22:33:58 IST without any prompt. `autoInstall` still `true` and polling continues every ~2 minutes.

### Real LG webOS TV — installed 0.13.14 IPK
- App version `0.13.14`; top nav `Home · Free TV · HD · Guide · Favourites`.
- Remote D-pad from Home reached the **Free TV** pill; OK opened the real Free TV screen (`app=freetv`, no overlay) with Source / Language / categories and **1,705 channels**.
- Pointer click on **HD** opened the HD screen (`app=hd`, no overlay), **261 HD channels** (`Free TV 261`, ABP News · HD …).
- Pointer click on **Guide** from HD opened Quick Guide overlay over HD; Back closed only the overlay, returning to HD.
- Guide opened over Free TV and Back returned to Free TV; `App.go('freetv')` opened Free TV; `App.go('guide')` still opened Quick Guide.
- Screenshots captured for Free TV and HD screens; no JS exceptions.

### Android TV & Samsung Tizen
- Android TV APK **0.13.14 (code 28, `com.vistaar.tv`, same debug signing key)** built **BUILD SUCCESSFUL**; webOS 0.13.14 IPK `Success`; Tizen 0.13.14 WGT built unsigned. All share the fixed bundled frontend. Real Android TV / Tizen hardware unavailable in this cycle (static/package checks only).

### Phone
- No code change; release still ships **2.1.13 (code 30)** with the same APK hash. Full Guide regression suite from the previous cycle remains valid (36 checks, no AndroidRuntime crashes).

## Release & artifacts

GitHub release: `updates-20261225-170043` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261225-170043
Manifests: `updates/latest.json` + `updates/beta.json` (6,335 chars); raw mirror and release manifest verified HTTP 200.
Telegram bot delivery: summary + 5 files + 3 desktop EXE parts, messages 1687–1694.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Windows desktop | 2.1.15 | `Lucifer-AstraX-Desktop-x64.exe` | 122,559,556 | `86ad631a8a2439237806a0254ad3b77c9e9bbb7f24f5954d4042f9c4e6b21e12` |
| Android phone | 2.1.13 (code 30) | `Lucifer-AstraX-Phone.apk` | 4,483,360 | `4a2535ac828d1c321a86b2c6d96141387f6bfdf86e6e8a6fad04a870e07c726e` |
| Android TV | 0.13.14 (code 28) | `Lucifer-AstraX-AndroidTV.apk` | 7,080,844 | `7745d7ce4fcdb0cfbb3588efc55bd499f68bda9cb8fdbfdc7747c3b2d75266f1` |
| LG webOS | 0.13.14 | `Lucifer-AstraX-webOS-0.13.14.ipk` | 673,626 | `5ee39760e9db7901f39a8dab646177fb248ea722584b88ea17a8261759202cbe` |
| Samsung Tizen (unsigned) | 0.13.14 | `Lucifer-AstraX-Tizen-0.13.14.wgt` | 832,737 | `beff4e0d544c13cb64053025ca28e0eeb7d03a5c57eb48c109d2cb62b68f5f4d` |

Commits: source `0c59b7a`, manifest mirror `2cdcb0a`, docs commit added after (this report). GitHub and GitLab `main` carry the source; local artifact copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Files changed for this fix

- `lucifer-astrax/desktop/scripts/build-tv-web.cjs` — top nav keeps Free TV, HD, Guide, Favourites (+ Jio TV signed in); Guide visible signed out.
- `lucifer-astrax/desktop/overlay/desktop-overlay.js` — Quick Guide router only intercepts `guide`, not `freetv`.
- `updates/guide/overlay-quickguide-section.js` — readable Quick Guide source mirror synced.
- `updates/notes.json`, README / updates README / CHANGELOG / this report.
- Regenerated Android TV WebView assets (`lucifer-astrax/app/src/main/assets/web/*`).
- Version bumps: desktop 2.1.15, Android TV/webOS/Tizen 0.13.14 (code 28); phone unchanged 2.1.13.
