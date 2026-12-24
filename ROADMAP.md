# Roadmap

> **Horizon-based engineering roadmap for Lucifer AstraX.** This document is derived from repository evidence at the **2.1.9** release (Android phone 2.1.9, code 26; Windows desktop 2.1.9; Android TV, LG webOS and Samsung Tizen 0.13.9, code 23; webOS helper service 0.13.9). It records verified gaps, technical debt and candidate engineering directions only. **No delivery dates, release dates or feature guarantees are implied**, and proposed priorities are recommendations for maintainer consideration rather than commitments.

## Current Baseline — 2.1.9 (Completed)

| Platform | Version | Package / identity | Verification state (per release reports) |
|---|---|---|---|
| Android phone | 2.1.9 (code 26) | `com.luciferopensource.iptv` | Release APK built with preserved signing key; redesigned TV Guide with Languages/Categories dialogs, quick chips, logo tiles, blue selected/live blocks and NOW marker; verified on Android 7.0 API 24 emulator. |
| Windows desktop | 2.1.9 | `com.vistaar.desktop` | `npm run dist:win` NSIS 2.1.9 build produced; Quick Guide overlay (selectors, chips, timeline, logo rows, colour keys, player live background, program dialog/search) verified in Electron via CDP. |
| Android TV | 0.13.9 (code 23) | `com.vistaar.tv` | Debug APK built with same signing key; shared Quick Guide overlay staged in Chrome 52-compatible bundle; includes 2.1.8 HD fix and 2.1.7/2.1.6 fixes. |
| LG webOS | 0.13.9 | `com.luciferopensource.iptv.webos` | IPK built and validated with `ares-package`; real LG TV hardware verification not available in the latest cycle. |
| Samsung Tizen | 0.13.9 | `LuciferOpenSrc.LuciferTV` | Unsigned WGT built; requires Samsung/Tizen signing and real-device verification. |

Verified capabilities in the current baseline include: playback diagnostics with copyable reports; clear-stream DVR/VOD downloads and a recordings manager; Stable/Beta update channels; phone data controls (Data saver, Wi-Fi only, mobile quality cap); accessibility and caption defaults; voice search microphone; multi-source StreamBox catalogues and Free TV playlists; EPG guide and reminders; Smart Source Failover and Source Health; playback polish (quality, audio, subtitles, aspect, reconnect, buffer, sleep timer, VOD resume); Powerful Search with filters and collections; Phone Remote & Sync; family profiles with Parental Lock/Kids Mode; and the six-language interface.

No in-progress feature branch, unpublished milestone or dated delivery plan is documented in repository metadata.

## Master Overview

Proposed priorities are recommendations only; every initiative is grounded in a verified limitation or gap recorded in the repository.

| Proposed priority | Initiative | Horizon | Area |
|---|---|---|---|
| High | Physical-device verification programme | Next | Quality / Compatibility |
| High | Automated verification and CI foundation | Next | Engineering quality |
| Medium | Android TV WebView and LAN remote hardening review | Next | Security |
| Medium | Native TV DVR and VOD download parity | Later | Feature parity |
| Low | Diagnostics parity on TV (native DNS/TLS checks) | Exploring | Diagnostics |
| Low | Legacy tree rationalisation | Later | Maintainability |

## NOW — Maintenance of the 2.1.9 Baseline

The immediate engineering focus is maintenance of the released 2.1.9 baseline:

- Triage and resolve defect reports against the published 2.1.9 / 0.13.9 artifacts.
- Keep the stable and beta manifest mirrors (`updates/latest.json`, `updates/beta.json`) consistent with published artifacts and checksums.
- Keep release reports under `updates/` up to date when defects are corrected or packages are rebuilt.

No repository evidence indicates an active unreleased feature branch.

## NEXT

### Physical-Device Verification Programme

**Evidence:** the 2.1.0 report states that real LG TV, Samsung TV, physical Android phones and Android 8+ TV hardware verification was not available; the release was verified on an API 24 emulator and Electron only. Android TV Watch Next explicitly requires Android 8.0+ (API 26) and is guarded on older devices.

**Scope:** verify current artifacts on physical hardware across the supported platforms, with particular attention to:

- Android TV on Android 8.0+ devices: voice search, Watch Next cards, decoder/tunnel mode, native zapping and Media3 playback.
- LG webOS and Samsung Tizen televisions: installation/signing flows, remote navigation, overlay rendering, mini player, updater behaviour and diagnostics clipboard support.
- Android phones on current OS versions: DVR recording, VOD downloads, PiP/gestures, Wi-Fi only and data-saver behaviour on real metered networks.
- Windows desktop: installed NSIS build, update flow, tray recording and mini player.

**Dependencies:** access to physical hardware and signed Tizen packages; no code change is required before verification starts, though defects found should be recorded in release reports.

### Automated Verification and CI Foundation

**Evidence:** the repository contains no CI workflow and no automated test suite for the active phone, Android TV, desktop, webOS or Tizen builds. The only tests are the legacy vitest suite under `lucifer-astrax/web/test/`, which is not part of the active build pipeline. Verification is currently manual and documented in release reports.

**Scope (candidate):**

- Add lightweight static checks for the JavaScript build/publish scripts and overlay sections.
- Add unit tests around pure logic such as overlay helpers, version comparison in update code, and release-script manifest generation.
- Add CI jobs that build the desktop stage and Node tooling on every change, with Android/Gradle builds where runners permit.
- Document required secrets (signing keystores, publishing tokens) as protected CI variables rather than repository files.

**Dependencies:** no existing CI conventions or test framework are present for active apps; this initiative needs a tooling decision from maintainers and must not disrupt the existing manual release process.

### Android TV WebView and LAN Remote Hardening Review

**Evidence:** Android TV `MainActivity` enables WebView debugging only when the application is debuggable (the published Android TV APK is debug-signed) and permits file access, file-URL access and mixed content for the local-asset bridge. The LAN phone-remote server binds `0.0.0.0` and transports pairing/token requests over plain HTTP on the private network. These are deliberate compatibility choices, but they warrant a structured security review.

**Scope (candidate):**

- Keep WebView debugging gated on the debuggable flag so non-debuggable builds remain closed; review the remaining permissive file/mixed-content WebView settings against the needs of the local `file://` assets and the Chrome 52-compatible bundle.
- Evaluate whether LAN remote traffic can be hardened while preserving compatibility with the existing phone client and paired-token flow.
- Confirm IP/private-network checks and pairing lockout remain effective across platforms.

**Dependencies:** must be validated against old Android TV WebView versions (Chrome 52) and existing paired phones; any breaking change to the remote protocol affects phone, Windows, webOS and Android TV together. See [`SECURITY.md`](SECURITY.md) for current security boundaries.

## LATER

### Native TV DVR and VOD Download Parity

**Evidence:** the 2.1.0 documentation states that download and DVR storage are not part of the Android TV, LG webOS or Samsung Tizen builds “in this release”; diagnostics, update channels and accessibility were delivered on TV while DVR/VOD downloads remained phone and desktop features. Tizen widgets also cannot host the inbound LAN remote server.

**Scope (candidate):** investigate platform-appropriate recording/download approaches on TV platforms (storage permissions, sandboxed web apps, background limits) without weakening the clear-stream-only restriction (ClearKey/DRM, DASH and encrypted HLS remain refused).

**Dependencies:** platform storage APIs and policy review on webOS/Tizen/Android TV; design must account for the Chrome 52 WebView on older Android TV and the TV overlay architecture.

### Legacy Tree Rationalisation

**Evidence:** the repository contains legacy or superseded trees alongside the active code:

- root `android/` — early native upstream Android prototype (`com.vistaar.android`, 0.1.0) with its own nested Git history;
- `lucifer-astrax/web/` — legacy TypeScript web core (0.4.0) with vitest tests, not used by active build scripts;
- `lucifer-astrax/{webos,tizen,installer,releases,webos-probe}/` — earlier upstream packaging helpers and binary release artefacts.

**Scope (candidate):** decide whether to archive, remove or clearly mark legacy directories, and consolidate documentation references so contributors do not confuse legacy code with the active pipeline.

**Dependencies:** maintainer decision; any removal must preserve the active `updates/` toolchain and the upstream attribution required by the licence.

### Diagnostics Parity on TV (Native DNS/TLS Checks)

**Evidence:** the 2.1.0 report records that WebView diagnostics on TV cannot inspect DNS or TLS certificates directly; the diagnostics screen states this limitation and shows HTTP/HLS/DRM checks plus recent logs. The Android TV bridge (`AndroidTV` JavaScript interface) currently exposes clipboard, voice, updater and player/native operations.

**Scope (candidate):** assess whether Android TV should expose native DNS/TLS probes through the existing bridge for parity with phone and desktop diagnostics. Browser-only platforms (LG webOS, Samsung Tizen) would remain limited by their web runtimes.

**Dependencies:** bridge API design and security review; must not weaken the WebView boundary or fabricate DNS/TLS results when probing is unavailable.

## EXPLORING

- **Shared viewing / real-time sync:** no watch-together, shared-session or real-time synchronisation implementation or design document exists in this repository. The current multi-device feature is LAN Phone Remote & Sync (pairing, remote commands, state/sources/favourites sync and backup). Any shared-viewing feature would be a new initiative requiring a design proposal and is not part of this roadmap.
- **Additional language packs:** the translation pipeline (`updates/i18n/strings.data.js` → `build-i18n.cjs`) currently generates English, Hindi, Marathi, Tamil, Telugu and Bengali. Additional languages are not documented as planned; any proposal must fit the existing translation table format.

## Completed Milestones

| Release | Date | Platform versions | Headline capability |
|---|---|---|---|
| `0.5.0` | 2026-12-23 | phone 1.4.2; Android TV / webOS / Tizen 0.5.0 | LUCIFER redesign (pre-AstraX), native Android TV player, Chrome 52 downlevelled WebView |
| `0.6.0` | 2026-12-23 | phone 1.5.0; Windows 0.8.9; TV 0.6.0 | Phone Remote & Sync, pairing QR/code, backup export |
| `0.7.0` | 2026-12-23 | phone 1.6.0; Windows 0.9.0; TV 0.7.0 | EPG Mini Guide, reminders, catch-up |
| `1.0.0` | 2026-12-23 | phone 1.7.0; Windows 1.0.0; TV 0.8.0 | Lucifer AstraX rebrand, new emblem, repository/update-feed migration |
| `1.1.0` | 2026-12-24 | phone 1.8.0; Windows 1.1.0; TV 0.9.0 | Smart Source Failover, Source Health, Backup QR |
| `1.2.0` | 2026-12-24 | phone 1.9.0; Windows 1.2.0; TV 0.10.0 | Playback Polish: quality, audio, subtitles, aspect, reconnect, buffer, sleep timer, VOD resume, PiP/gestures |
| `1.3.0` | 2026-12-24 | phone 1.10.0; Windows 1.3.0; TV 0.11.0 | Powerful Search across channels/EPG/VOD, filters, folders, groups, hide and reorder |
| `2.0.0` | 2026-12-24 | phone 2.0.0; Windows 2.0.0; TV 0.12.0 | TV-specific features (voice, Watch Next, decoder/tunnel, zapping, mini player), family profiles, Parental Lock/Kids Mode, six-language UI |
| `2.1.0` | 2026-12-24 | phone 2.1.0; Windows 2.1.0; TV 0.13.0 | Playback diagnostics, clear-stream DVR/VOD downloads, update channel, data controls, accessibility/captions, voice mic |

## Dependencies and Sequencing

- **Physical-device verification** comes before any TV feature parity work; it establishes which platform limitations are real and which are emulator artefacts.
- **Security hardening** of the TV WebView and LAN remote must preserve compatibility with the existing Chrome 52 WebView bundle and the phone remote protocol across all LAN-host platforms.
- **Native TV DVR/VOD parity** depends on platform storage and policy review and is likely to be platform-specific rather than a single shared implementation.
- **Automated verification** is a foundation that reduces regression risk for all subsequent TV, overlay and packaging work; it should remain incremental and must not block urgent maintenance releases.
- **Legacy tree rationalisation** depends on a maintainer decision and should not remove upstream attribution or active build inputs.

## Constraints and Permanent Decisions

These constraints are established by the current architecture and must be preserved by future work:

- **Package IDs and signing keys remain unchanged** so existing installations upgrade in place and retain user data.
- **Samsung Tizen WGT packages remain unsigned** in the repository; signing requires an external Samsung/Tizen certificate profile.
- **Tizen widgets cannot host the inbound LAN phone-remote server**; this is a platform limitation communicated in the application.
- **DRM/ClearKey, licence-protected, DASH and encrypted HLS streams are not recorded or downloaded**; DVR/download features operate on clear/free streams only.
- **TV WebView builds must remain compatible with older WebView engines** (the Android TV bundle is downlevelled for Chrome 52-class WebViews).
- **Update manifests and binary assets are distributed through GitHub releases**; TV clients use the CORS-friendly raw manifest mirror in `updates/`.

## Roadmap Principles

1. Every roadmap item must remain traceable to repository evidence or a documented limitation; speculation is labelled as exploratory.
2. No delivery dates, version numbers or staffing commitments are promised by this document.
3. Technical debt and security hardening are prioritised alongside user-facing features.
4. Priorities may change as verification results, defect reports and maintainer capacity evolve.
5. Changes to this roadmap are made through the project's normal review process.
