# Contributing to Lucifer AstraX

Lucifer AstraX is an open-source, multi-platform IPTV client for **Windows desktop (Electron)**, **Android phones (Java + Media3)**, **Android TV (Kotlin + WebView + native Media3)**, **LG webOS (IPK)** and **Samsung Tizen (WGT)**. The shared TV/desktop frontend is a patched vanilla JavaScript/CSS application with an injected overlay, built from `lucifer-astrax/desktop/tv-base` and the overlay sections in `updates/`.

This guide describes how to work on the actual repository. Read [`README.md`](README.md) for the feature overview and architecture notes, [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) for community expectations, [`SECURITY.md`](SECURITY.md) for vulnerability disclosure and [`ROADMAP.md`](ROADMAP.md) for known engineering directions.

## Contribution Principles

- **Work from evidence.** Describe the observed defect or verified requirement and link the affected files or release report. Do not guess platform behaviour.
- **Keep the change focused.** Modify only what the task requires. Do not reformat unrelated code or regenerate unrelated assets.
- **Preserve compatibility.** Package IDs, signing keys, preference keys and sync schema names are intentionally stable so existing installs update in place and keep user data:
  - phone: `com.luciferopensource.iptv`
  - Android TV: `com.vistaar.tv`
  - desktop: `com.vistaar.desktop`
  - webOS: `com.luciferopensource.iptv.webos`
  - Tizen: `LuciferOpenSrc.LuciferTV`
- **Respect content boundaries.** DVR recording and downloads must remain limited to clear/free streams. Refuse ClearKey/DRM, licence-protected, DASH and encrypted HLS streams rather than weakening these checks.
- **Write documentation in British English** using the spelling and terminology already present in the repository.

## Before You Begin

1. Read [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
2. Check whether your issue is already documented in [`README.md`](README.md), [`CHANGELOG.md`](CHANGELOG.md) or the release reports in `updates/`.
3. For security issues, **do not open a public issue**; follow [`SECURITY.md`](SECURITY.md).
4. For feature ideas, check [`ROADMAP.md`](ROADMAP.md) first.

## Prerequisites

The build scripts are written for a Windows development host (PowerShell or Command Prompt); the Android and Node tooling itself is cross-platform.

| Tool | Requirement | Evidence in repository |
|---|---|---|
| JDK | 17 | Both Gradle projects set `sourceCompatibility`/`targetCompatibility` to Java 17. |
| Android SDK | Compile/target SDK 34; platform/build tools installed | `compileSdk 34` in phone and Android TV modules. |
| Gradle | Gradle 8.7 wrappers are committed (`gradlew`, `gradlew.bat`); AGP 8.5.2 | `lucifer-astrax-phone/android/gradlew*`, `lucifer-astrax/gradlew*`. |
| Node.js and npm | Node.js 18 or newer (release scripts use global `fetch`, `FormData` and `Blob`); npm with lockfiles | `updates/publish-update.cjs`, `lucifer-astrax/desktop/package-lock.json`. |
| webOS CLI (optional) | `ares-package` on `PATH` or `ARES_PACKAGE_BIN` | `updates/build-tv-ipk.cjs`. |
| Tizen signing profile (optional) | External Samsung/Tizen certificate profile for installing WGT packages | `updates/build-tv-wgt.cjs` (unsigned output). |

There is **no Docker setup, no CI workflow and no configured ESLint/Prettier/ktlint toolchain** in this repository. Do not assume commands or checks that are not documented here.

## Repository Structure

| Path | Contents |
|---|---|
| `lucifer-astrax-phone/android/` | Android phone application: Java 17, Media3 ExoPlayer, OkHttp, Glide, ZXing; `app/src/main/java/com/luciferopensource/iptv/` contains activities, data/prefs/catalogue, DVR recorder, diagnostics, EPG, remote and updater code. |
| `lucifer-astrax/app/` | Android TV application: Kotlin 1.9.24, Media3, OkHttp, WebView UI from `src/main/assets/web/`, native `PlayerActivity`, `LocalProxy`, `RemoteServer`, `TvWatchNext`, `UpdateInstaller`. |
| `lucifer-astrax/desktop/` | Electron application: `main.cjs`, `preload.cjs`, `sources.cjs`, `updater.cjs`, `remote-server.cjs`; `tv-base/` holds the base web UI; `overlay/desktop-overlay.js` is the injected overlay bundle; `scripts/build-tv-web.cjs` stages `web/` (generated, ignored). |
| `updates/` | Shared release tooling: `build-androidtv.cjs`, `build-tv-ipk.cjs`, `build-tv-wgt.cjs`, `tv-app-build.cjs`, `tv-updater.js`, `publish-update.cjs`, `serve-updates.cjs`; overlay sections in `epg/`, `failover/`, `family/`, `playback/`, `remote/`, `search/`, `tvpro/`; `i18n/`, `branding/`, `androidtv/` bridge/hook, `webos-service/`, reports, manifests and screenshots. |
| `lucifer-astrax/web/` | Legacy TypeScript web core (v0.4.0) with vitest tests; not used by the active build pipeline. |
| `lucifer-astrax/{webos,tizen,installer,releases,webos-probe}/` | Legacy upstream build/installer helpers and older release artefacts. |
| `android/` (repository root) | Legacy upstream Android prototype (`com.vistaar.android`, 0.1.0) with its own Git history; superseded by `lucifer-astrax-phone/android`. |

## Local Setup

### Windows desktop (Electron)

```powershell
cd lucifer-astrax\desktop
npm install
npm run stage      # stage web/ from tv-base + overlay/desktop-overlay.js
npm start          # runs npm run stage && electron .
npm run dist:win   # build NSIS installer -> dist\Lucifer-AstraX-Desktop-x64.exe
```

`npm run pack` produces an unpacked Electron build. The desktop build requires no signing certificate; `electron-builder.yml` configures the NSIS x64 installer and app ID `com.vistaar.desktop`.

### Android phone

```powershell
cd lucifer-astrax-phone\android
.\gradlew.bat :app:assembleDebug
```

The debug build uses the `.debug` application ID suffix and requires no release keystore.

```powershell
$env:LUCIFER_KEYSTORE_PROPS = 'C:\path\to\lucifer-keystore.properties'
.\gradlew.bat :app:assembleRelease
```

Release output: `app\build\outputs\apk\release\app-release.apk`. A release build **fails** when `LUCIFER_KEYSTORE_PROPS` (or an external `keystore.properties` file) is missing. The properties file must define `storeFile`, `storePassword`, `keyAlias` and `keyPassword`; it is intentionally kept outside version control. `README.md` also shows the equivalent `gradle :app:assembleRelease` command.

### Android TV

```powershell
node updates\build-androidtv.cjs 0.13.10 --build
```

This stages the TV frontend for the `androidtv` platform, downlevels it for older WebView engines (Chrome 52 compatible), copies the WebView assets/bridge/hook into `lucifer-astrax/app/src/main/assets/web/`, generates launcher assets and runs Gradle to build the debug APK. Outputs:

- `lucifer-astrax/app/build/outputs/apk/debug/app-debug.apk`
- `updates/build/Lucifer-AstraX-AndroidTV-<version>.apk`

The Android TV package uses the existing debug signing key and application ID `com.vistaar.tv` so it upgrades in place. Build tool paths can be overridden with `JAVA_HOME`, `ANDROID_HOME` and `GRADLE_BIN` (the script has machine-specific defaults for the maintainer environment; setting the environment variables is recommended on other machines).

### LG webOS

```powershell
node updates\build-tv-ipk.cjs 0.13.10
```

This stages and rebrands the shared TV web bundle, adds the Node helper service (`updates/webos-service/`) and packages the IPK with `ares-package`. Output: `updates\build\Lucifer-AstraX-webOS-<version>.ipk` and `updates\build\tv-webos.json`. `ares-package` is located through `ARES_PACKAGE_BIN` or the global npm installation.

### Samsung Tizen

```powershell
node updates\build-tv-wgt.cjs 0.13.10
```

This creates an **unsigned** WGT from the shared TV bundle: `updates\build\Lucifer-AstraX-Tizen-<version>.wgt` and `updates\build\tv-tizen.json`. Installing on a Samsung TV requires signing with a Samsung/Tizen certificate profile; Tizen widgets cannot host the inbound LAN phone-remote server.

## Configuration and Environment Variables

| Variable | Scope | Purpose |
|---|---|---|
| `LUCIFER_KEYSTORE_PROPS` | Android phone release build | Absolute path to the external keystore properties file used to sign release APKs. Never commit it. |
| `LUCIFER_UPDATE_URL` | Android phone build / desktop updater | Build-time override for `BuildConfig.UPDATE_MANIFEST_URL` (phone); test override for the desktop update manifest URL. Default phone URL: `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json`. |
| `JAVA_HOME`, `ANDROID_HOME`, `GRADLE_BIN` | Build scripts, Gradle | Override JDK, Android SDK and Gradle executable locations (`build-androidtv.cjs` reads these; Gradle also uses `JAVA_HOME`/`ANDROID_HOME` directly). |
| `ARES_PACKAGE_BIN` | `build-tv-ipk.cjs` | Optional explicit path to `ares-package.js`. |
| `TV_VERSION` | TV build scripts | Optional version fallback when no version argument is supplied. |
| `LUCIFER_USER_DATA` / `ASTRAX_USER_DATA` | Desktop runtime | Point the Electron app at an isolated test user-data directory instead of real application data. |
| `VISTAAR_DEVTOOLS=1` | Desktop runtime | Enable Electron DevTools in the window. Development only. |
| `LUCIFER_UPDATE_CHECK_DELAY_MS` | Desktop runtime | Override the auto-update check delay for testing. |
| `GITHUB_TOKEN` / `GH_TOKEN` | `publish-update.cjs --github` | GitHub authentication for maintainers publishing releases (falls back to the local git credential helper). Never commit tokens. |

Never commit `keystore.properties`, `*.jks`, `*.keystore`, `local.properties`, `.env` files or bot/API tokens. The repository's release-announcement helper scripts under `updates/` read Telegram credentials from the user's `%APPDATA%\opencode-telegram-bot\.env` outside the repository; no token belongs in source control.

## Shared TV and Desktop Frontend Workflow

The TV/desktop web UI is assembled from two layers:

1. **Base frontend:** `lucifer-astrax/desktop/tv-base/app.js` (patched webOS 0.4.2 frontend), `theme.css`, `index.html` and patches applied by `scripts/build-tv-web.cjs`.
2. **Overlay:** `lucifer-astrax/desktop/overlay/desktop-overlay.js`, generated by concatenating the section files into marked regions:

   - `updates/remote/overlay-remote-section.js` + vendored `qrcode-generator.min.js`
   - `updates/epg/overlay-epg-section.js`
   - `updates/failover/overlay-failover-section.js`
   - `updates/playback/overlay-playback-section.js`
   - `updates/search/overlay-search-section.js`
   - `updates/family/overlay-family-section.js` + `updates/family/i18n-table.js`
   - `updates/tvpro/overlay-tvpro-section.js` + `updates/tvpro/overlay-tvpro2-section.js`

After editing a section file, regenerate the overlay bundle and stage the web assets:

```powershell
node updates\remote\inject-overlay.cjs
cd lucifer-astrax\desktop
npm run stage
```

`inject-overlay.cjs` replaces the `LUCIFER_*_BEGIN` / `LUCIFER_*_END` marker blocks and syntax-checks the result with esbuild. Do not hand-edit the injected blocks in `desktop-overlay.js`; edit the section source files. The staged `lucifer-astrax/desktop/web/` output is generated and ignored by Git. Android TV assets under `lucifer-astrax/app/src/main/assets/web/` are regenerated by `build-androidtv.cjs` and are intentionally committed.

### Translations

- Edit the master translations in `updates/i18n/strings.data.js`.
- Run `node updates\i18n\build-i18n.cjs`. It writes:
  - `updates/family/i18n-table.js`
  - `updates/i18n/strings.json`
  - `lucifer-astrax-phone/android/app/src/main/java/com/luciferopensource/iptv/data/I18nTable.java`

### Branding assets

Run `node updates\branding\build-brand-assets.cjs` after changing the master logo `updates/branding/astraX-logo-source.png` to regenerate every launcher icon, splash, banner, adaptive foreground, legacy webOS/Tizen icon and the shared overlay header/splash mark. Old SVG logo files and old generated icons are removed by the script.

## Generated and Tracked Files

Understand the boundary between generated output and committed source:

| Generated but **intentionally tracked** | Why it is committed |
|---|---|
| `lucifer-astrax/desktop/overlay/desktop-overlay.js` | Desktop and TV builds copy this file directly; generated by `inject-overlay.cjs` after editing sections. |
| `lucifer-astrax/app/src/main/assets/web/*` | Android TV WebView consumes these staged, Chrome 52-downlevelled assets at build time; regenerated by `build-androidtv.cjs`. |
| `updates/family/i18n-table.js`, `updates/i18n/strings.json`, `lucifer-astrax-phone/android/.../data/I18nTable.java` | Generated by `build-i18n.cjs`; included so Java compilation and overlay builds work without a prior generation step. |
| `updates/branding/*.png`, `updates/screenshots/*.png` | Brand assets and release documentation screenshots. |
| `updates/latest.json`, `updates/beta.json`, `updates/SHA256SUMS.txt` | Stable/beta manifest mirrors and release checksums used by the in-app updaters. |

Generated output that must **not** be committed is listed in [`.gitignore`](.gitignore): Gradle `build/` directories, `.gradle/`, `node_modules/`, `dist/`, staged `lucifer-astrax/desktop/web/`, `updates/build/`, `updates/dist/`, `local.properties`, keystore files, packaged installers/APKs/IPKs/WGTs, logs and local checkpoints.

## Coding Standards

- **Java (phone):** Java 17, Android SDK 34, 4-space indentation, LF line endings. Follow the existing activity/data-layer style; keep blocking network or file work off the main thread.
- **Kotlin (Android TV):** Kotlin 1.9.24, JVM target 17, 4-space indentation. Preserve the `AndroidTV` JavaScript bridge contract used by the WebView overlay.
- **JavaScript (Electron main/preload and overlay sections):** CommonJS in `main.cjs`, `preload.cjs`, `sources.cjs`, `updater.cjs`, `remote-server.cjs` and build scripts; browser JavaScript in the overlay sections. Keep overlay code compatible with the old WebView engines targeted by Android TV (avoid assuming modern syntax that `build-androidtv.cjs` cannot downlevel safely).
- **JSON / YAML / Markdown:** 2-space indentation; LF line endings (see [`.editorconfig`](.editorconfig) and [`.gitattributes`](.gitattributes)).
- **Security boundaries:** keep `nodeIntegration: false`, `contextIsolation: true` and `sandbox: true` in the Electron window; keep the `vistaar://` protocol path guard and CSP; keep LAN remote token checks and pairing lockout; do not introduce remote content into the Android TV WebView.
- **Persistence compatibility:** preference keys, backup JSON structures, sync schemas and manifest fields are part of the upgrade contract. Additive changes with safe defaults are preferred.

No formatter or linter configuration exists for these languages; match surrounding code and do not introduce a new toolchain as part of an unrelated change.

## Testing and Verification

**Current status:** there is no automated test suite for the active phone, Android TV, desktop, webOS or Tizen applications, and no CI workflow. The only automated tests in the tree belong to the legacy `lucifer-astrax/web` package (`npm test` → `vitest run`), which is not wired into the active build pipeline.

Contributors are expected to verify their changes directly:

1. **Build the affected target(s)** with the commands above; confirm the build completes without new warnings or errors in changed files.
2. **Overlay changes:** run `node updates\remote\inject-overlay.cjs` (includes esbuild syntax validation) and `npm run stage`; exercise the affected screen in Electron (`npm start`) or a TV package.
3. **Phone changes:** install the debug/release APK on an Android emulator (project verification uses API 24, Android 7.0) or device; check changed screens, back navigation and persistence across restart.
4. **Android TV changes:** build with `build-androidtv.cjs`, install on an emulator/device and verify the WebView bridge, native player and overlay flows affected by the change.
5. **Translation changes:** rebuild with `build-i18n.cjs` and confirm the overlay table and `I18nTable.java` are regenerated.
6. **Record evidence:** release verification steps and results are recorded in `updates/ASTRAX-*-REPORT.md`; describe your verification in the pull/merge request and, where a change affects release behaviour, update or add a release report following the existing structure.

Include in your verification notes: platform and version tested, device/emulator API level, exact commands run, and any remaining untested platform (for example, real LG/Samsung TV hardware when unavailable).

## Branching and Commit Guidance

**Observed repository practice:** history is maintained on `main`, with no formal branch naming policy. Commit subjects are descriptive; release commits name the release and feature set (for example `Lucifer AstraX 2.0.0: ...`), and documentation commits use a `docs:` prefix. Generated GitHub releases use timestamp tags (`updates-<YYYYMMDD-HHMMSS>`); there is no requirement for `Changelog:` commit trailers.

**Recommended practice (not an existing enforced policy):**

- Create a short-lived topic branch from `main`, for example `fix/diagnostics-title` or `docs/contributing-guide`.
- Keep commits focused and use an imperative or descriptive summary line; prefix documentation-only commits with `docs:`.
- Rebase or merge `main` before opening a review if your branch diverges.

## Pull and Merge Requests

The canonical project is hosted on GitHub with a GitLab mirror. Use GitHub pull requests (or GitLab merge requests on the mirror) for changes. No issue or merge-request templates, labels or automated checks are configured in the repository.

A good contribution description includes:

- **What changed and why**, referencing affected files and user-visible behaviour.
- **Affected platforms** (phone, Windows, Android TV, LG webOS, Tizen) and version numbers.
- **Verification performed**, including build commands, emulator/device checks and screenshots for UI changes.
- **Risk and compatibility notes**, including any effect on preferences, manifests, package IDs, signing keys or sync/backup formats.
- **Generated-file status**, confirming that committed generated artefacts were regenerated with the scripts above rather than edited by hand.

Contributors should respond to review comments and keep discussions constructive; see [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). Reviews are carried out by maintainers according to availability and complexity; no response-time or merge guarantees are stated.

## Documentation and Changelog

- Update [`README.md`](README.md) when adding or changing user-facing features or build commands.
- Record significant changes in [`CHANGELOG.md`](CHANGELOG.md) under the appropriate release heading; preserve existing released history rather than rewriting it.
- For a release, update `updates/notes.json` (used by the update manifest) and keep `updates/latest.json` / `updates/beta.json` mirrors consistent.
- Release verification notes belong in `updates/ASTRAX-<version>-REPORT.md`, following the existing reports.

## Reporting Bugs and Feature Requests

- **Bugs:** use the repository's issue tracker. Include platform, version/build number (for example phone 2.1.10 code 27, TV 0.13.10, desktop 2.1.10), steps to reproduce, expected and actual behaviour, and relevant logs or diagnostics output with all tokens, cookies and private data redacted. Direct users to [`SUPPORT.md`](SUPPORT.md) for troubleshooting guidance.
- **Feature requests:** check [`ROADMAP.md`](ROADMAP.md); describe the use case, target platform and any platform constraints. Feature requests are not commitments.
- **Security vulnerabilities:** follow [`SECURITY.md`](SECURITY.md); never disclose them publicly.

## Security

By contributing, you agree not to commit secrets or credentials, not to weaken transport, pairing or update-verification controls, and not to add code that bypasses DRM or subscription restrictions. Report vulnerabilities privately as described in [`SECURITY.md`](SECURITY.md). All contributors are expected to follow [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

## Release Considerations (Maintainers)

When preparing a release:

1. Bump versions consistently:
   - phone: `lucifer-astrax-phone/android/app/build.gradle` (`versionCode`, `versionName`)
   - Android TV: `lucifer-astrax/app/build.gradle.kts`
   - desktop: `lucifer-astrax/desktop/package.json`
   - webOS / Tizen: version argument to `build-tv-ipk.cjs` / `build-tv-wgt.cjs` (and defaults in `updates/tv-app-build.cjs` when the TV line advances).
2. Update `updates/notes.json` with release and per-platform notes.
3. Build and verify each artifact; write/extend the release report under `updates/`.
4. Run `node updates\publish-update.cjs` to produce `updates/dist/latest.json` and stage artifacts, then `node updates\publish-update.cjs --github` to create the GitHub release, upload assets, prune older generated releases and mirror `updates/latest.json` to the repository. Publishing requires `GITHUB_TOKEN`/`GH_TOKEN` or a configured git credential helper.
5. `publish-update.cjs` mirrors `updates/latest.json` only; refresh `updates/beta.json` (and the tracked `updates/latest.json` / checksums) so beta-channel clients receive the intended manifest. Update `SHA256SUMS.txt` to match the published artifacts.
6. Never change package IDs or signing keys; Tizen WGT remains unsigned and must be signed externally before installation.

## Contributor Recognition

Attribution is recorded in [`AUTHORS.md`](AUTHORS.md), and individual contributions remain in the Git history. No CLA or DCO requirement is currently documented.
