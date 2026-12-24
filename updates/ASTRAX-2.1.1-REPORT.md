# Lucifer AstraX 2.1.1 — Home Recents Bar Fix, Complete Branding & Security Hardening

Released: 2026-12-24
Versions: phone **2.1.1 (code 18)** · Windows **2.1.1** · Android TV / LG webOS / Samsung Tizen **0.13.1 (code 15)** · webOS helper service **0.13.1**

## Fixes and changes in this update

### All TV/desktop web platforms (Windows, Android TV, LG webOS, Samsung Tizen)
- **Home Recent channels bar can be closed:** added a **×** close button to the bottom Recent channels strip. Closing hides the strip and it stays hidden for the session instead of reappearing on the next overlay tick.
- **Back/Escape closes the bar:** when focus is inside the Recent channels strip, Back/Escape dismisses the bar and returns focus to Home instead of opening the Exit dialog.
- **See all modal fixed:** the **See all** dialog now restores focus to the **See all** button when closed via Close, Escape or Back. Previously the focused row was removed with the dialog, leaving no focused element and breaking subsequent Back/keyboard navigation.
- **Windows/TV & Desktop Controls:** Windows now exposes a **Recent channels strip** toggle (previously only non-desktop TV builds could disable the strip). The setting resets the close state when re-enabled.
- **Complete Lucifer AstraX branding:** the shared TV/desktop web UI, splash/header/disclaimer/helper errors, Settings About links, update check feed (`updates/latest.json`) and install guides now use **Lucifer AstraX** only. Source folder renamed `vistaar-desktop` → `lucifer-astrax`; legacy README/CHANGELOG replaced.

### Included audit hardening (from the 2.1.1 source line)
- **Android phone:** reminders enforce notification permission, Parental Lock, Wi-Fi-only and private lock-screen visibility; reminders are preserved when they cannot be shown; reminder opening enforces parental/Wi-Fi policies and switches channels in a fresh player; DVR/VOD saved-file feedback fixed.
- **Windows desktop:** bounded streamed reads for feeds/resolver/keys; playback proxy JSON buffering capped at 32 MB with streaming fallback; download cancellation aborts in-flight requests; HLS write errors handled; updater removes partial temp files on failure.
- **Android TV:** updater validates the final URL after redirects against GitHub hosts, requires a valid 64-hex SHA-256, enforces size limits and removes partial `.part` files on failure.
- **Diagnostics:** TV & Desktop Controls Diagnostics opens the current or last-tuned channel rather than a stale captured channel.

### Compatibility
- Package IDs and signing keys are unchanged: `com.luciferopensource.iptv` (phone), `com.vistaar.desktop` (Windows), `com.vistaar.tv` (Android TV), `com.luciferopensource.iptv.webos` (LG webOS), `LuciferOpenSrc.LuciferTV` (Samsung Tizen).
- Existing installs update in place and keep data; Samsung Tizen WGT remains unsigned and must be signed with a Samsung/Tizen certificate profile.
- DRM/ClearKey/DASH/encrypted-HLS download and recording restrictions are unchanged.

## Verification

### Windows desktop (Electron dev build + CDP on port 9233)
- Home with an existing recent channel: clicking the new **×** removed the strip and it stayed hidden after the 900 ms overlay tick.
- **See all** opened the Recent channels dialog; Escape restored focus to `#vsRecentsAll`; a second Escape closed the strip with **no Exit dialog**. The same flow passed with Back (keyCode 461): first Back closed the dialog and restored focus, second Back closed the strip.
- TV & Desktop Controls showed the **Recent channels strip** row.
- `npm run dist:win` produced the NSIS x64 installer 2.1.1 (122,169,057 bytes).

### Android phone
- `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL** (2m 51s, JDK 17 + release keystore props).
- `aapt dump badging`: `com.luciferopensource.iptv`, `versionCode='18'`, `versionName='2.1.1'`.
- `apksigner verify --print-certs` passed; signer certificate SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4` (release key preserved).

### Android TV
- `node updates\build-androidtv.cjs 0.13.1 --build` — Chrome-52 web assets staged with `vsRecentsClose` and Lucifer AstraX branding; Gradle `assembleDebug` **BUILD SUCCESSFUL** (50s).
- `aapt dump badging`: `com.vistaar.tv`, `versionCode='15'`, `versionName='0.13.1'`.
- `apksigner verify -v --print-certs` passed; signer certificate SHA-256 `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1` (same key as prior releases).

### LG webOS / Samsung Tizen
- `node updates\build-tv-ipk.cjs 0.13.1` → `Lucifer-AstraX-webOS-0.13.1.ipk` (670,094 bytes), `ares-package` **Success**, package `com.luciferopensource.iptv.webos`.
- `node updates\build-tv-wgt.cjs 0.13.1` → `Lucifer-AstraX-Tizen-0.13.1.wgt` (868,726 bytes, unsigned), package `LuciferOpenSrc.LuciferTV`.
- Staged webOS/Tizen overlays verified to contain `vsRecentsClose`, `LUCIFER ASTRAX`, zero `Vistaar` strings and zero old upstream URLs.
- Real LG TV / Samsung TV hardware verification is not available in this environment.

### Shared code checks
- `buildTVAppJs` generated output for webOS, Tizen and Android TV checked: zero capital `Vistaar`, zero `fortysev-en` / `fortyseven.dev` URLs, 7 `LUCIFER ASTRAX` markers.
- Node regression harness: 8/8 tests passed (remote-server auth/lockout/sync validation + desktop updater version/channel/temp cleanup) and 5/5 sources tests passed (bounded reads, cache policy, playback proxy JSON buffering/streaming).
- Markdown link validation: 0 missing links.

## Release & artifacts

GitHub release: `updates-20261224-111843` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-111843
Raw manifest mirror verified HTTP 200 (6,401 chars): `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json`
Latest release manifest verified HTTP 200 (6,401 chars): `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json`
Manifest mirror commit on GitHub `main`: `29be04a` (release source commit: `6895702`).

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---|---|
| Android phone | 2.1.1 (code 18) | `Lucifer-AstraX-Phone.apk` | 4,555,908 | `85bb61682eba9197ecd7bc7d0f229b71c7e5db9b3b3a27b10f36ab4ae6756f81` |
| Windows desktop | 2.1.1 | `Lucifer-AstraX-Desktop-x64.exe` | 122,169,057 | `3f8e2c8333a2121890982fc25126356af7c7b1329a8da3bd3db0a9292b72fd04` |
| Android TV | 0.13.1 (code 15) | `Lucifer-AstraX-AndroidTV.apk` | 7,145,165 | `651974bede6c0cd889472b6c98ae4a1919ab560cd9d902c8c5606f123171c5f2` |
| LG webOS | 0.13.1 | `Lucifer-AstraX-webOS-0.13.1.ipk` | 670,094 | `1e3aab285fa46accc0786e54cb31929032b39031b359b339a85c639ae69fe284` |
| Samsung Tizen (unsigned) | 0.13.1 | `Lucifer-AstraX-Tizen-0.13.1.wgt` | 868,726 | `7a8bcaf0466d14235795d53550c08c9db5ddaea09cf407d8245c0be54821d79d` |

`updates/latest.json` and `updates/beta.json` contain the same five platforms with the hashes above; `SHA256SUMS.txt` lists all five artifacts. Local copies were placed in the workspace root, `updates/dist`, the Desktop folder and Downloads, matching the prior release workflow.

## Notes
- The Home Recent channels bar close state is per app session; reopening the app or toggling **Recent channels strip** in TV & Desktop Controls brings it back.
- Old release `updates-20261224-091554` was removed by the publish script as designed; the previous 2.1.0/0.13.0 artifacts remain in the local workspace for reference.
