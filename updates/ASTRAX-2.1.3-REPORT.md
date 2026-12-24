# Lucifer AstraX 2.1.3 — Theme & Readability Fix for Favourites, Diagnostics and Custom Screens

Released: 2026-12-24
Versions: phone **2.1.3 (code 20)** · Windows **2.1.3** · Android TV / LG webOS / Samsung Tizen **0.13.3 (code 17)** · webOS helper service **0.13.3**

## What's fixed

- **Favourites & Collections (`vs-lib-screen`):** removed the hardcoded dark background. The screen now uses `var(--bg)` and `var(--text)`, so in Light theme the background is light, the title/descriptions are dark and readable, and all cards/side items use the active theme colours. Selected sidebar item and filter chips have dedicated Light-theme contrast colours.
- **Playback Diagnostics (`vs-diag-screen`):** removed the hardcoded dark background; title, back button, channel heading, cards and buttons now follow the active Light/Dark theme. Diagnostics cards/badges have Light-theme status colours, and the log panel uses theme surface/text colours instead of always-dark `#06080c` with light text.
- **TV & Desktop Controls, Profiles/Language and Search screens:** replaced their hardcoded dark radial-gradient backgrounds with theme-aware `var(--bg)`/`var(--text)` plus Light-theme contrast overrides for profile badges, banners, selected cards/chips and icons.
- **White strip on the right side:** the page letterboxes the fixed 1920×1080 canvas to the window aspect ratio and fills the margins with the page background. Custom screens previously rendered a dark background in Light theme (while the page background was light), exposing the right-side letterbox strip as a white line. With all custom screens now using the same theme background, the margins blend seamlessly in both themes.
- **Live theme switching:** the custom screens use CSS variables, so changing Light/Dark in Appearance updates them immediately without reloading.

### Verification (Electron dev build, CDP port 9233)
- **Light theme:** Favourites screen computed `screen bg rgb(242,244,248)` matching `body bg rgb(242,244,248)`, title color `rgb(18,22,29)`, selected item `#0c4da8` on `rgba(31,111,229,.12)`. Diagnostics screen matched (`bg rgb(242,244,248)`, card `rgb(231,235,242)`, logs `rgb(231,235,242)` with text `rgb(45,53,66)`). Screenshots captured (`%TEMP%\opencode\fav-light.png`, `diag-light.png`) and visually confirmed readable.
- **Dark theme:** Favourites/Diagnostics stayed dark (`bg rgb(7,8,10)`, text `rgb(245,246,248)`, cards/logs `rgb(14,16,20)` / `rgb(215,219,225)`), confirming no regression in dark mode.
- Staged webOS/Tizen/Android TV overlay assets verified to contain `background:var(--bg)!important;color:var(--text)` and the Light-theme Diagnostics badge rules.

## Builds & release

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---|---|
| Android phone | 2.1.3 (code 20) | `Lucifer-AstraX-Phone.apk` | 4,558,716 | `3cbd4976480477211bf4fcc0b6a14064fd265a8268f0652568fa9d69969880a7` |
| Windows desktop | 2.1.3 | `Lucifer-AstraX-Desktop-x64.exe` | 122,170,994 | `8a4cebf2966b62be7079995171e0ce6240368c40ee8449f573094c71402903c5` |
| Android TV | 0.13.3 (code 17) | `Lucifer-AstraX-AndroidTV.apk` | 7,147,588 | `d30733ffef5a13e8a42d261280340b282a1a41e78c52352c5a5d7065e3615018` |
| LG webOS | 0.13.3 | `Lucifer-AstraX-webOS-0.13.3.ipk` | 672,108 | `1d25cc51ff8697275231edcbd51de4df3e723ead46d670f37785c0e656324468` |
| Samsung Tizen (unsigned) | 0.13.3 | `Lucifer-AstraX-Tizen-0.13.3.wgt` | 871,270 | `ba673e927805d0b1c3cd0dc3cd574ee75475d0c4ac84850a689de8c39a5157e6` |

- Phone: `gradlew :app:assembleRelease` **BUILD SUCCESSFUL** (1m 17s); `aapt` confirms `com.luciferopensource.iptv` versionName 2.1.3 code 20; `apksigner` confirms signer SHA-256 `1e3fcd06…b9b4` (release key preserved).
- Android TV: `node updates\build-androidtv.cjs 0.13.3 --build` **BUILD SUCCESSFUL** (21s); `aapt` confirms `com.vistaar.tv` 0.13.3 code 17; signature verified with same debug key `e707a295…e6e1`.
- Desktop: `npm run dist:win` NSIS x64 build produced (`lucifer-astrax-desktop@2.1.3`).
- webOS: `node updates\build-tv-ipk.cjs 0.13.3` → `ares-package` **Success** (672,108 bytes).
- Tizen: `node updates\build-tv-wgt.cjs 0.13.3` → unsigned WGT (871,270 bytes).

- GitHub release: `updates-20261224-121023` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-121023
- Manifests `updates/latest.json` and `updates/beta.json` updated to 6,583 chars; raw/release manifest HTTP 200 verified.
- Commits: source fix + version bump `b4d47d8`, manifest mirror `a653563`. (Feature history: 2.1.2 live EPG `be83edb` / workflow `78136df`, 2.1.1 recents/branding `5d32cda`/`fc28253`/`6895702`.)
- Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- Custom screens now match the theme background; old white letterbox appearance in Light theme is resolved. The fixed 1920×1080 canvas still scales proportionally to fit the window (letterbox margins now use the active theme background).
- Real LG/Samsung TV and physical Android device verification is not available in this environment; desktop UI checks used Electron + CDP, and Android builds were verified with Gradle, `aapt` and `apksigner`.
- Phone 2.1.3 carries the 2.1.2 automatic live EPG feature; native phone screens already use the app palette, so this release's theme CSS changes apply to the shared TV/desktop/webOS/Tizen overlay.
- Package IDs and signing keys are unchanged (in-place update, data kept); Samsung Tizen WGT remains unsigned and requires a Samsung/Tizen certificate profile. Old release `updates-20261224-115155` was pruned by the publish script.
