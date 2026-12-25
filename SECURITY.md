# Security Policy

Lucifer AstraX is a local-first, multi-platform IPTV client for Windows desktop, Android phones, Android TV, LG webOS and Samsung Tizen. This document describes the project's security reporting process, supported versions, current security architecture and known boundaries. It is written for security researchers, contributors and maintainers.

> **No fabricated contacts:** the repository does not publish a dedicated security email address, bug-bounty programme or security team roster. Do not assume an unpublished channel exists.

## Supported Versions

Security fixes are applied to the current released line. Older releases are not actively supported.

| Platform | Supported version | Released |
|---|---|---|
| Android phone (`com.luciferopensource.iptv`) | **2.1.12** (code 29) | 2026-12-25 |
| Windows desktop (`com.vistaar.desktop`) | **2.1.12** | 2026-12-25 |
| Android TV (`com.vistaar.tv`) | **0.13.12** (code 26) | 2026-12-25 |
| LG webOS (`com.luciferopensource.iptv.webos`) | **0.13.12** | 2026-12-25 |
| Samsung Tizen (`LuciferOpenSrc.LuciferTV`) | **0.13.12** (unsigned WGT) | 2026-12-25 |

The **Beta** update channel is a pre-release preview and is not supported for security-critical deployments.

## Reporting a Vulnerability

**Do not disclose suspected vulnerabilities in public issues, pull requests, discussions, commit messages or release notes.**

Because no dedicated security contact is published in this repository, use the following order of preference:

1. **GitHub private vulnerability reporting / Security Advisories** on the canonical repository `https://github.com/luciferopensource/Lucifer-AstraX`, if the repository's **Security** tab offers private vulnerability reporting.
2. **GitLab mirror confidential reporting**, if the mirror at `https://gitlab.com/luciferopensource/Lucifer-AstraX` provides a confidential issue facility for security reports.
3. If neither private facility is available, open a **minimal public issue** asking the maintainers to establish a private channel. Do **not** include vulnerability details, reproduction steps or affected user data in that public issue.

### What to Include

- Affected component and platform (for example, Android phone 2.1.12, Android TV 0.13.12, desktop 2.1.12, webOS/Tizen 0.13.12, LAN remote server, overlay, build/publish scripts).
- A concise description of the issue and its security impact.
- Reproduction steps or a proof of concept sufficient to confirm the findings, without exploiting third-party systems or other users.
- Whether the issue is already public and any suggested mitigation.
- Redacted logs or diagnostics where useful. **Never send real StreamBox tokens, Jio cookies (`__hdnea__`), headers with credentials, keystore material, bot tokens or personal data.**

### What to Expect

This is a community open-source project. No response-time SLA, bug bounty, payment or absolute-confidentiality guarantee is offered. Maintainers will review reports on a best-effort basis, coordinate a fix and release, and credit the reporter in the release notes where appropriate and desired. Please allow a reasonable period for investigation and patching before any public disclosure.

## Security Architecture Overview

### Build, Release and Update Trust

- **Source of updates:** the stable manifest is fetched over HTTPS from `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json`; the TV raw mirror and Beta channel use `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/{latest,beta}.json`.
- **Integrity checks:** Windows desktop and Android phone update downloads verify the SHA-256 digest from the manifest (desktop refuses an update without a valid 64-hex digest; Android phone also always verifies that the downloaded APK's signer digests match the installed application, even if a manifest omits SHA-256). Android TV `UpdateInstaller` restricts download URLs (including the final URL after redirects) to HTTPS `github.com` / `*.githubusercontent.com` hosts, requires a valid SHA-256 digest and enforces a download size limit. Android's package installer enforces signature continuity on installation.
- **Manifest signing:** update manifests are delivered over HTTPS but are not separately signed. A compromise of the GitHub account, repository `main` branch or release assets could therefore influence update metadata. Maintainers should protect the repository and release tokens accordingly.
- **Desktop installer launch:** after SHA-256 verification, the Windows updater runs the downloaded NSIS installer through a generated command script (`cmd.exe /d /s /c`). Contributing changes in this area requires particular care.
- **Tizen packages are unsigned** in the repository and must be signed externally with a Samsung/Tizen certificate profile before installation.

### Windows Desktop (Electron 2.1.12)

- Renderer windows run with `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` and `webSecurity: true`; DevTools are disabled in packaged builds unless `VISTAAR_DEVTOOLS=1`.
- The app is served from a custom `vistaar://app/` protocol with a path-traversal guard and a restrictive Content-Security-Policy; external navigation and new-window requests are restricted, and HTTPS links open in the system browser.
- A preload script exposes a scoped `vistaarDesktop` API through `contextBridge`. The main process exposes IPC handlers for source resolution, proxy fetches, playback proxying, diagnostics, VOD downloads, updates, remote control, recording and clipboard access. Treat the renderer as a trust boundary: any renderer compromise could call these handlers.
- Fetch helpers are allowlisted: `fetchBytes` accepts HTTPS `*.jio.com` responses up to 64 KB; `proxyFetch` allows the resolver host, configured feed hosts and hosts with remembered cookies, with response-size and timeout limits. In contrast, `download-start` accepts arbitrary HTTP(S) stream URLs but writes only into the dedicated `Downloads\Lucifer AstraX` directory with sanitised filenames, and `diagnose` performs user-invoked HTTP/TLS/DNS probes from the main process. These handlers should remain local-renderer-only and must not be exposed to untrusted remote content.
- The playback proxy binds to `127.0.0.1` on a random port and serves remembered stream URLs with per-session tokens/headers.
- File exports and imports use native save/open dialogs; the remote sync backup import accepts JSON files and should be validated before use.

### Android Phone (2.1.12)

- Packages: `com.luciferopensource.iptv`; `allowBackup=false`; no exported activities other than the launcher activity; `ReminderBootReceiver` is exported only for the required system broadcasts (`BOOT_COMPLETED`, `MY_PACKAGE_REPLACED`, `TIME_SET`, `TIMEZONE_CHANGED`).
- Permissions: `INTERNET`, `ACCESS_NETWORK_STATE`, `CAMERA` (QR pairing scan), `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED` and `REQUEST_INSTALL_PACKAGES` (in-app update installation).
- Network security configuration permits cleartext traffic (`usesCleartextTraffic="true"`) and trusts the system CAs plus bundled ISRG Root X1/X2 certificates in `res/raw/`. Stream and resolver endpoints use HTTPS where provided, but cleartext is not blocked globally.
- Preferences: application state is kept in private `SharedPreferences`. Server-side caches live in app-private storage. The parental PIN is stored as a salted hash in plain preferences (`parentPinSalt`, `parentPinHash`), not as plaintext. The paired TV remote tokens are stored in private `SharedPreferences` (`lucifer_remote_client`). An `EncryptedSharedPreferences` instance is created in `Prefs` but is not currently used as the state store; this is a candidate for hardening.
- Parental controls and Kids Mode are parental-guidance features, not a security boundary against a determined device owner with root access.
- DVR/download files are written to the app's external files directory (`Movies/Lucifer AstraX/`) and shared via `FileProvider` with read permission only where required; DRM/ClearKey/DASH/encrypted HLS recording is refused.

### Android TV (0.13.12)

- WebView loads local assets from `file:///android_asset/web/index.html` only. The WebView has JavaScript enabled, file and content access enabled, file-URL access enabled, mixed content allowed, and WebView remote debugging is gated on the application's debuggable flag in `MainActivity` (the published Android TV APK is a debug-signed build, so remote debugging is available in those packages; non-debuggable builds keep it disabled).
- A JavaScript interface named `AndroidTV` exposes a Luna-style bridge, clipboard copy, voice search, update download, Watch Next sync, native player launch and remote-control operations. `shouldOverrideUrlLoading` restricts navigation to the application's local assets; external URLs are opened via system intents rather than inside the WebView.
- The local WebView HTTP proxy (`LocalProxy`) binds to `127.0.0.1` with a random per-process token in the path and allows only configured hosts; it exists to forward stream headers to the WebView player.
- LAN Phone Remote server and pairing behaviour match the shared remote protocol described below.

### LG webOS / Samsung Tizen (0.13.12)

- Both platforms run the shared TV web bundle. The webOS package includes the helper Node service (`updates/webos-service/service.js`, `remote-server.js`) that provides the LAN remote server and service integration.
- Tizen widgets cannot host the inbound LAN remote server; the application explains this.
- WebView/browser storage (`localStorage`) holds preferences, profile data, update channel and remote/sync state. Diagnostic checks run in the browser runtime subject to CORS; DNS/TLS inspection is not available on these platforms.

### Phone Remote & Sync (LAN Server)

The remote server is implemented in `lucifer-astrax/desktop/remote-server.cjs`, mirrored for webOS (`updates/webos-service/remote-server.js`), and in Kotlin for Android TV (`RemoteServer.kt`).

- **Network exposure:** binds `0.0.0.0` on the home LAN, accepts requests only from private/loopback addresses and serves pairing information only on that interface.
- **Pairing:** a 6-digit pairing code is generated for the QR/URL. New clients pair via `POST /api/pair`; repeated wrong codes (five failures on desktop/webOS) trigger a temporary lockout. Client capacity is capped. Paired clients receive a random 32-hex token.
- **Authentication:** all endpoints after `/pair` and `/api/pair` require a valid `X-Lucifer-Token` header. Tokens are never exposed through phone-facing endpoints.
- **Transport:** HTTP only, not HTTPS. The token is sent as a plain request header, so the design relies on a trusted private LAN. Do not expose the remote port to the public internet.
- **Persistent state:** paired client records are stored in the desktop user-data file `remote-clients.json` or the platform equivalent; remove stale pairings using the Forget option in the app.

### Content and DRM Boundaries

- The applications play third-party streams (HLS, DASH with ClearKey where configured by the source feed) using Media3 ExoPlayer on Android/Android TV and the web player on TV/desktop. They do not provide streams or subscriptions.
- ClearKey keys and `#EXTHTTP` headers may be embedded in configured StreamBox/Free TV feeds and are handled in memory for playback. DVR and download features explicitly refuse ClearKey/DRM, licence-protected, DASH and encrypted HLS streams.
- Contributions must not add DRM circumvention, credential theft, licence bypassing or unauthorised access to third-party services.

## Secrets and Repository Hygiene

Never commit:

- Android signing material: `keystore.properties`, `*.jks`, `*.keystore`, passwords, or the contents of `LUCIFER_KEYSTORE_PROPS`.
- Local machine configuration: `local.properties` (SDK paths and any local token properties).
- Credentials or environment secrets: `GITHUB_TOKEN`, `GH_TOKEN`, Telegram bot tokens, API keys, cookies or session strings.
- User-data backups: `checkpoints/` snapshots (which may contain Local Storage and cached source feeds), diagnostics dumps containing real stream URLs/tokens or `remote-clients.json`.
- Private keys or certificates other than the intentionally committed public trust anchors (`res/raw/isrg_root_x1.pem`, `isrg_root_x2.pem` and Android TV equivalents).

Release-announcement scripts under `updates/` read Telegram credentials from the operator's `%APPDATA%\opencode-telegram-bot\.env` outside the repository; they must never embed tokens. Android phone release builds fail unless signing material is supplied externally via `LUCIFER_KEYSTORE_PROPS` (or an ignored `keystore.properties`).

## Research Guidelines and Out of Scope

Responsible research is welcome. When testing:

- Use your own devices, accounts and test servers; do not test against other users' devices or third-party services without authorisation.
- Do not perform denial-of-service testing, credential stuffing, data exfiltration, destructive actions or persistence mechanisms.
- Keep testing minimal and stop once a vulnerability is confirmed.
- Follow applicable laws and third-party terms.

**Out of scope:** vulnerabilities in third-party stream providers, CDNs, EPG services, JioTV, OS platforms (Android, LG webOS, Samsung Tizen, Windows) or upstream dependencies (report those to the responsible party); issues that require a rooted/compromised local device, physical access or a malicious local administrator; and expected limitations documented in this policy (for example, plain HTTP on a trusted LAN, Tizen WGT signing requirements, or diagnostics DNS/TLS limitations on TV browsers).

## Hardening Candidates

See [`ROADMAP.md`](ROADMAP.md) for candidate engineering work (not commitments), including automated security checks, TV WebView hardening review, LAN remote transport review, and Android phone preference-storage review.

## Related Documents

- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — community conduct, separate from vulnerability disclosure
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — contribution workflow and secret-handling expectations
- [`ROADMAP.md`](ROADMAP.md) — candidate engineering work
- [`CHANGELOG.md`](CHANGELOG.md) — fixed security-relevant changes are recorded there where verified
