# Lucifer AstraX 2.1.7 — StreamBox Sources Recovery, Add-Link Import, Settings Scroll & Performance

Released: 2026-12-24
Versions: phone **2.1.7 (code 24)** · Windows **2.1.7** · Android TV / LG webOS / Samsung Tizen **0.13.7 (code 21)** · webOS helper service **0.13.7**

## What's changed

### StreamBox sources restored (one-time migration v4)
- Investigation of the affected profile showed `vistaar.desktop.sources.v1` contained only one legacy entry (`Main StreamBox` using a Zee token), so StreamBox Sources showed one configured source instead of the built-in defaults.
- `desktop-config.js` now has a one-time `vistaar.desktop.sources.v4` migration: when a stored list has exactly one `main-streambox` entry, it adds back every missing built-in default source (JioTv Plus, Airtel Digital, Zee Network) by URI, without duplicating links that already exist. Existing main/custom entries are kept; if the main ID is already used, a safe `src-…` ID is generated.
- On a copy of the affected profile this restored `Main StreamBox` (Zee), `JioTv Plus` and `Airtel Digital` (3 configured sources; the earlier custom fourth link was not present in the stored data and cannot be guessed — re-add it once and it persists).

### New StreamBox link becomes a new source
- Previously, pasting a StreamBox link/token in **Settings → Free TV & StreamBox** overwrote the Main StreamBox URI instead of adding a visible source; it could look like nothing was added.
- `switchTo` now calls `__vsImportSource(uri, feed, baseUrl)`:
  - if the URI is new, it appends a new StreamBox source (for example `StreamBox 2`), saves it to `vistaar.desktop.sources.v1`, loads its feed immediately and includes it in the active source filter;
  - if the URI already belongs to an existing source, that source is reused (no duplicate);
  - the main source and free TV base playlist remain intact.
- Verified by removing `JioTv Plus`, pasting its token in Free TV playlist → a new `StreamBox 2` source (`src-…`) appeared in `vistaarSourceApi.list()` and in storage; an Airtel test returned resolver `HTTP 503` and correctly kept the previous sources unchanged.

### Settings refresh no longer jumps up
- The compiled Settings re-render (`E()`) cleared rows before overlay rows were re-appended, clamping `scrollTop` and losing focus.
- The app now captures scroll position and focused row label before the redraw and dispatches `vs-settings-rebuilt`; the overlay synchronously re-appends its rows, restores the exact `scrollTop` and refocuses the row with the same label.
- Verified: Settings scrolled to 900 px, clicked **Refresh StreamBox feed**; scroll stayed at 900 px and focus returned to **Refresh StreamBox feed** through loading and the final 20-row list (previously jumped to 336 px / lost focus).

### Performance & Home scroll responsiveness
- `scBuildMetas()` was rebuilding metadata for every channel on each 450–700 ms timer tick (~2,130 channels including `homeSections()` sorting); now cached by a signature of catalog/source/filter/favourites/library/profile state with a 6 s safety TTL (`__luciferInvalidateMetas()` available).
- `tpMetaMap()` reuses the cached metadata array; Recents strip returns immediately when there are no recent channels.
- Measured with ~1,307 channels / 114 Home cards in Electron:
  - 4 s renderer `TaskDuration`: **0.700 s → 0.050 s** (~14× reduction on the 825-channel comparison; JS `ScriptDuration` **0.368 s → 0.010 s**);
  - `liveMetas` call: **19.7 ms → 2 ms**; profiler after the fix is ~99% idle with no `scBuildMetas`/`C2` hot spots.
- Fresh-profile startup showed 105 cards / 2,130 channels at **940 ms** and the first mouse wheel immediately scrolled Home (`translateY(-640px)`), moving focus into the card row.

### Included from 2.1.6 / 2.1.5 / earlier
- 2.1.6: changeable Windows download folder (`TV & Desktop Controls → Download folder`, Reset row, persisted `desktop-settings.json`), Home freeze fix (focus scope + source API typo), fast Home loading (base channels publish immediately; 12 s source timeout), desktop EPIPE console-pipe guard.
- 2.1.5: seekable/uploaded StreamBox video Download button (Windows + Android phone) and HLS `Content-Type`/`#EXTM3U` sniffing for extensionless links.
- 2.1.4 logo/viewport, 2.1.3 theme, 2.1.2 automatic live TV guide and 2.1.1/audit fixes.

## Verification & builds

- **Phone:** `gradlew.bat :app:assembleRelease` — **BUILD SUCCESSFUL** (3m 51s); `aapt` `com.luciferopensource.iptv`, `versionCode='24'`, `versionName='2.1.7'`; `apksigner` signer SHA-256 `1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`; APK **4,453,648 bytes**. Phone native screens were not emulator-tested this cycle; shared web overlay fixes apply to Windows and TV web UIs, while the phone APK carries the existing 2.1.5/2.1.6 features.
- **Windows:** `npm run dist:win` → NSIS x64 installer **122,104,752 bytes**; Electron/CDP tests above used the staged 2.1.7 source/config/overlay.
- **Android TV:** `build-androidtv.cjs 0.13.7 --build` — **BUILD SUCCESSFUL** (48 s); `aapt` `com.vistaar.tv`, `versionCode='21'`, `versionName='0.13.7'`; signer digest `e707a295ccd9da111dfdc09be491045439320ad918a164bd9141d8816a18e6e1`; APK **7,104,700 bytes**; staged Chrome-52 assets include the new source import, Settings rebuild event, source migration and metadata cache logic.
- **LG webOS:** `ares-package` **Success**; `Lucifer-AstraX-webOS-0.13.7.ipk` **639,258 bytes**, package `com.luciferopensource.iptv.webos`, helper service 0.13.7.
- **Samsung Tizen:** `Lucifer-AstraX-Tizen-0.13.7.wgt` **776,820 bytes**, unsigned, package `LuciferOpenSrc.LuciferTV`.
- Real LG/Samsung TV, physical phone and Android TV hardware verification is not available in this environment.

## Release & artifacts

GitHub release: `updates-20261224-182543` — https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-182543
Manifests: `updates/latest.json` + `updates/beta.json` (7,171 chars); raw and release manifest URLs verified HTTP 200.

| Platform | Version | File | Size (bytes) | SHA-256 |
|---|---|---|---:|---|
| Android phone | 2.1.7 (code 24) | `Lucifer-AstraX-Phone.apk` | 4,453,648 | `a2d8095f2ce3923f71895760987c99b7ecd5d5458b406a0b8100c351b95a2216` |
| Windows desktop | 2.1.7 | `Lucifer-AstraX-Desktop-x64.exe` | 122,104,752 | `4e2e30fb74ef30eb09566f604c9067a35620a6f2126024620b7b87782748ce2b` |
| Android TV | 0.13.7 (code 21) | `Lucifer-AstraX-AndroidTV.apk` | 7,104,700 | `7d87a5b18ffa15cdc08b80a2a2f27509a0159dd0ec3627db88cb65f54864a475` |
| LG webOS | 0.13.7 | `Lucifer-AstraX-webOS-0.13.7.ipk` | 639,258 | `49c83bab70bb3880974431e198ef04b9ac0fd099ed4038e76b00f9d1224c2199` |
| Samsung Tizen (unsigned) | 0.13.7 | `Lucifer-AstraX-Tizen-0.13.7.wgt` | 776,820 | `ccef4f4c47c1649ff38cc4835e95a0616f8ec89ffd5d51b663ed95afd4ee9c25` |

Commits: source + fixes + version bumps `f5c4d47`, manifest mirror `95af630`. Local copies placed in workspace root, `updates/dist`, Desktop and Downloads.

## Notes / limitations
- The one-time migration restores missing **built-in default** sources only; a previously added custom source whose token is no longer stored must be re-added once (new links added via Free TV & StreamBox now appear as separate StreamBox sources and persist).
- Package IDs and signing keys are unchanged (in-place update, data kept); Tizen WGT remains unsigned and requires a Samsung/Tizen certificate profile. Old release `updates-20261224-175720` was pruned by the publish script.
