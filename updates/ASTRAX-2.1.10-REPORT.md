# Lucifer AstraX 2.1.10 — New Cosmic Logo Rollout

Released: 2026-12-25
Versions: phone **2.1.10 (code 27)** · Windows **2.1.10** · Android TV / LG webOS / Samsung Tizen **0.13.10 (code 24)** · webOS helper service **0.13.10**

## What changed

### New logo everywhere
- Replaced the old gold **A** icon with the new cosmic **crown-and-orbit A** logo: jeweled crown, metallic **A** with a purple play-button core, glowing orbital ring, Earth horizon, **LUCIFER AstraX** wordmark, **YOUR CHANNELS. YOUR UNIVERSE.** tagline and **IPTV** badge on a deep-space nebula background.
- **Windows desktop:** NSIS installer icon, window/taskbar icon, tray recording icon, in-app header brand mark and splash brand mark (`lucifer-astrax/desktop/assets/icon.png`, overlay `ASTRAX_MARK_DATA` + `.vs-brand-mark` / `.vs-splash-mark` CSS). Old vector icons `assets/icon-astraX.svg` and `assets/icon-lucifer.svg` deleted; `scripts/make-icon.cjs` now copies the generated brand icon.
- **Android phone:** legacy square + round launcher icons (`mipmap-*dpi/ic_launcher.png`, `ic_launcher_round.png`), adaptive icon foreground (`drawable-nodpi/ic_launcher_foreground.png`), splash/header mark (`drawable-nodpi/ic_splash_mark.png`), and branding assets (`branding/launcher-icon/lucifer-icon-512.png`, `branding/adaptive-icon/foreground-432.png`, `branding/splash/splash-512.png`). Old `branding/launcher-icon/lucifer-icon.svg` deleted.
- **Android TV:** launcher icons (`mipmap-*dpi/ic_launcher.png`), new 640x360 TV banner (`drawable-xhdpi/tv_banner.png`), and the shared overlay header/splash mark; banner template in `updates/build-androidtv.cjs` updated to the new logo/branding.
- **LG webOS / Samsung Tizen:** packaged icons generated from the new master icon (webOS 80px icon + 130px large icon; Tizen 512px icon) plus staged overlay brand marks; legacy standalone icon sources (`lucifer-astrax/webos`, `webos-probe`, `tizen`) updated too.
- **Shared web UI (Windows, Android TV, webOS, Tizen):** `ASTRAX_MARK_DATA` replaced with the new 320px logo mark (76,472 base64 chars) and `.vs-brand-mark` / `.smark.vs-splash-mark` styled to show the rounded new logo without the old gold border/background.
- **Brand assets:** master source `updates/branding/astraX-logo-source.png`; `updates/branding/build-brand-assets.cjs` regenerated all PNG variants (`astraX-icon-1024.png`, `astraX-icon-rounded-1024.png`, `astraX-mark-1024.png`, `astraX-mark-320.png`, `astraX-splash-512.png`, `astraX-adaptive-foreground-432.png`, `astraX-banner-1280.png` and root `Lucifer-AstraX-banner.png`) and applied them across platforms. Old `astraX-icon.svg`, `astraX-mark.svg` and unused `lucifer-astrax/docs/logo.svg` deleted. Derived PNGs are palette-optimised to keep installer/APK sizes lean.
- Brand name, tagline, package IDs, data folders and signing keys are unchanged.

### Included from 2.1.9 / earlier
- 2.1.9 Quick Guide overlay on Windows/Android TV/LG webOS/Samsung Tizen, redesigned phone TV Guide, desktop shortcut guard, overlay hidden-state fixes and EPG punctuation fix. 2.1.8 name-based HD detection; 2.1.7/2.1.6/2.1.5 features unchanged.

## Verification

- **Brand source & generated files:** master 1254x1254 PNG retained; rounded 1024 icon, 320 mark, adaptive foreground and banner visually checked (transparent rounded corners, crisp logo/wordmark). Old SVG/icon files confirmed removed from the workspace and staging repository.
- **Windows (Electron + CDP):** launched desktop app with test profile; header brand mark rendered `<img>` from the new 76,494-char data URI inside the 48px `.vs-brand-mark` container; no JS errors. Installer rebuilt with the new icon and new overlay CSS/base64.
- **Android phone (API 24 emulator, 720x1280):** installed 2.1.10 release APK over previous data; SplashActivity displayed the new full logo (512px rounded mark) and MainActivity Home header showed the new logo; no crash. Launcher/round/adaptive icon resources rebuilt in the APK.
- **Android TV:** `build-androidtv.cjs 0.13.10 --build` regenerated all mipmaps + `tv_banner.png` (new logo banner, 57,814 bytes) and built the Chrome-52 bundle; banner preview inspected.
- **webOS / Tizen:** packages rebuilt; staged `desktop-overlay.js` contains new 76,472-char mark + new CSS; webOS icons 80/130 and Tizen 512 icon regenerated from the new source; `tv-webos.json` / `tv-tizen.json` report 0.13.10.
- **Phone verification:** `aapt` `com.luciferopensource.iptv`, `versionCode='27'`, `versionName='2.1.10'`; `apksigner` signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`; APK **4,482,088 bytes**.
- **Android TV verification:** `aapt` `com.vistaar.tv`, `versionCode='24'`, `versionName='0.13.10'`; signer digest `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`; APK **7,370,306 bytes**.
- **Builds:** phone `gradlew :app:assembleRelease` **BUILD SUCCESSFUL**; Windows `npm run dist:win` **BUILD SUCCESSFUL** → **122,557,938 bytes**; Android TV **BUILD SUCCESSFUL**; webOS `ares-package` **Success** → **672,392 bytes**; Tizen unsigned WGT → **831,244 bytes**, package `LuciferOpenSrc.LuciferTV`.
- Real LG/Samsung TV hardware, Android TV hardware and physical phone were not available; the phone logo was verified on the API 24 emulator, and the Android TV/webOS/Tizen icon and banner assets were inspected from staged/build outputs.

## Release & artifacts

GitHub release: `updates-20261224-223040` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-223040
Manifests: `updates/latest.json` + `updates/beta.json` (6,303 chars); raw/release manifest URLs verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.10 (code 27) | `Lucifer-AstraX-Phone.apk` | 4,482,088 | `52e6451a5b13ca8131e874c618ac6f408bff6486bf1480bf69251fa506eb7b55` |
| Windows desktop | 2.1.10 | `Lucifer-AstraX-Desktop-x64.exe` | 122,557,938 | `c45e54703ccb9322a0e9122c31b825cd86d44c303fe45c4dbea0695fc9a4b1f7` |
| Android TV | 0.13.10 (code 24) | `Lucifer-AstraX-AndroidTV.apk` | 7,370,306 | `e1142ce8583a743e044aae43984ca38d5abfd58957d29fc6d8cec7a42f1af7fc` |
| LG webOS | 0.13.10 | `Lucifer-AstraX-webOS-0.13.10.ipk` | 672,392 | `52af2ad83ac14d51740fc846b70ac5ee3a664b9aeb399fe307a0b682b756dabb` |
| Samsung Tizen (unsigned) | 0.13.10 | `Lucifer-AstraX-Tizen-0.13.10.wgt` | 831,244 | `549c2dc4362814baf78702310eb04d3c833297198e933562ebe22f6f0c512bbe` |

Commits: logo rollout + version bumps `8371a52`, manifest mirror `b625571`. Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- New logo files replace old assets in all active sources and packages; old 2.1.9 release `updates-20261224-220010` was pruned by the publish script.
- Historical screenshots and old build outputs (previous versions kept in `updates/build` / docs screenshots) still show earlier icons by nature; all current app icons, splash marks, banners and brand sources use the new logo.
- Package IDs and signing keys are unchanged (in-place update, user data kept); Tizen WGT remains unsigned. No DRM/ClearKey/DASH/encrypted-HLS support was added.
