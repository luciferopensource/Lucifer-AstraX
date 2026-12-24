# Lucifer AstraX 2.1.8 — HD Tab Fix

Released: 2026-12-24
Versions: phone **2.1.8 (code 25)** · Windows **2.1.8** · Android TV / LG webOS / Samsung Tizen **0.13.8 (code 22)** · webOS helper service **0.13.8**

## What changed

### HD channels now detected even when feeds omit resolution tags
- **Cause:** the HD tab filters channels with `oe.hd === true`. Many StreamBox/IPTV M3U and JSON feeds do not provide a resolution attribute, so channels such as `&Pictures HD`, `&Tv HD`, `Zee Cinema HD` were stored with `hd: false`. On a 54-channel Zee feed the HD tab showed **0 channels** / “No HD channels found.” The old name regex also used `\bHD\b`, which failed for `HD+` names.
- **App helper:** added `__vsHdName(name)` which matches `HD`, `HD+`, `FHD`, `UHD`, `4K`, `1080p` and `720p` with non-alphanumeric boundaries.
- **Feed merge (`Bt.publish`):** after base + StreamBox feeds are merged, any channel whose name matches is marked `hd = true`.
- **HD tab / player filters:** both the HD category list and the player's HD list fallback to `__vsHdName(name)` in addition to the stored `hd` flag.
- **Parsers:** updated the compiled feed parser `uF` regex and `sources.cjs` `hdRe` to the same HD/HD+/FHD/UHD/4K/1080p/720p pattern.

### Verification (Electron + CDP, affected profile copy)
- Before: 54 channels, `hd=true` count **0**, HD tab showed **0** channels with “No HD channels found.”
- After: 54 channels, `hd=true` count **14**; HD tab rendered **14 HD channels** in the Free TV group including `&Pictures HD`, `&Tv HD`, `Unite8 Sports 1 HD`, `Unite8 Sports 2 HD`, `Zee Bangla HD`, `Zee Cinema HD`, `Zee Tamil HD`, with entries like `Movies · HD`; no JS exceptions.

### Included from 2.1.7 / earlier
- 2.1.7: StreamBox source recovery migration (`sources.v4`), new StreamBox links from Free TV & StreamBox added as visible sources, Settings Refresh scroll/focus preservation (`vs-settings-rebuilt`), cached channel metadata + Recents early return (measured ~14× lower renderer idle task time).
- 2.1.6: changeable Windows download folder, Home freeze fix, fast Home channel loading with 12 s source timeout, EPIPE guard.
- 2.1.5: uploaded/seekable StreamBox downloads and HLS `Content-Type`/`#EXTM3U` detection.
- 2.1.4 logo/viewport, 2.1.3 theme, 2.1.2 EPG and 2.1.1/audit fixes.

## Builds / verification

- **Windows:** `npm run dist:win` → NSIS x64 installer 2.1.8, **122,104,785 bytes**.
- **Android phone:** `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL** (8m 35s); `aapt` `com.luciferopensource.iptv`, `versionCode='25'`, `versionName='2.1.8'`; `apksigner` signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`; APK **4,453,648 bytes**.
- **Android TV:** `build-androidtv.cjs 0.13.8 --build` — **BUILD SUCCESSFUL** (2m 7s); `aapt` `com.vistaar.tv`, `versionCode='22'`, `versionName='0.13.8'`; signer digest `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`; APK **7,104,780 bytes**; staged Chrome-52 assets contain the HD fallback logic.
- **LG webOS:** `ares-package` **Success**; `Lucifer-AstraX-webOS-0.13.8.ipk` **639,376 bytes**, package `com.luciferopensource.iptv.webos`, helper service 0.13.8.
- **Samsung Tizen:** `Lucifer-AstraX-Tizen-0.13.8.wgt` **776,950 bytes**, unsigned, package `LuciferOpenSrc.LuciferTV`.
- Real LG/Samsung TV, physical phone and Android TV hardware verification is not available in this environment; phone native screens were not functionally changed this cycle (shared web UI/overlay fix applies to Windows and TV web apps).

## Release & artifacts

GitHub release: `updates-20261224-211233` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-211233
Manifests: `updates/latest.json` + `updates/beta.json` (6,486 chars); raw and release manifest URLs verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.8 (code 25) | `Lucifer-AstraX-Phone.apk` | 4,453,648 | `ddc2a0b124522d88de827f1a6d94358f3613c429b56facc7d74544b306cd01b2` |
| Windows desktop | 2.1.8 | `Lucifer-AstraX-Desktop-x64.exe` | 122,104,785 | `85887f251ccc5023e3cd170c2047a561e6841943e9ea32f104088fecbb16313a` |
| Android TV | 0.13.8 (code 22) | `Lucifer-AstraX-AndroidTV.apk` | 7,104,780 | `7127c74eeeea6faac7b30edf42ee2dbae44ea1ffe0f65dcf7c13ea3b31c4f44b` |
| LG webOS | 0.13.8 | `Lucifer-AstraX-webOS-0.13.8.ipk` | 639,376 | `8091aaf9d482f568bb9b8ca6f12b21923a04f984a6026eba613e1c25feeea7bc` |
| Samsung Tizen (unsigned) | 0.13.8 | `Lucifer-AstraX-Tizen-0.13.8.wgt` | 776,950 | `dc1f7ae29edb8f61969bebf91b704be88c1120dbc46ae7afcd6484958569daa5` |

Commits: source + HD fix + version bumps `44fa148`, manifest mirror `62802fb`. Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- Package IDs and signing keys are unchanged (in-place update, data kept); Tizen WGT remains unsigned and requires a Samsung/Tizen certificate profile. Old release `updates-20261224-182543` was pruned by the publish script.
