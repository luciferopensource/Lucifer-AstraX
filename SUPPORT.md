# Support

Lucifer AstraX is a community-maintained, open-source IPTV client for Windows desktop, Android phones, Android TV, LG webOS and Samsung Tizen. This document explains where to find help, how to diagnose common problems, what information to include in a report and how support requests are triaged.

> **Support model:** support is provided by the community on a best-effort basis. There is no paid, enterprise or guaranteed support, no uptime commitment and no response-time SLA. No dedicated support email address or chat channel is published in this repository; do not assume one exists.

## Supported Versions

| Platform | Supported version | Notes |
|---|---|---|
| Android phone | **2.1.11** (code 28) | Android 7.0+ (API 24 minimum). Package `com.luciferopensource.iptv`. |
| Windows desktop | **2.1.11** | Windows x64 NSIS installer (`Lucifer-AstraX-Desktop-x64.exe`). |
| Android TV | **0.13.11** (code 25) | Android 6.0+ (API 23 minimum); Watch Next requires Android 8.0+ (API 26+). Package `com.vistaar.tv`. |
| LG webOS | **0.13.11** | Package `com.luciferopensource.iptv.webos`; helper service 0.13.11. |
| Samsung Tizen | **0.13.11** | Unsigned WGT (`LuciferOpenSrc.LuciferTV`); must be signed with a Samsung/Tizen certificate profile before installation. |

Older releases are not actively supported. The **Beta** update channel provides pre-release builds for testing only and may be less stable than Stable.

## Where to Get Help

1. **Documentation first:** [`README.md`](README.md) covers features, architecture, update feeds and build commands. [`CHANGELOG.md`](CHANGELOG.md) lists what changed in each release. The release reports in `updates/ASTRAX-*-REPORT.md` record detailed verification notes and known limitations.
2. **Built-in diagnostics:** version 2.1.11 / TV 0.13.11 includes a playback diagnostics screen with copyable logs. See [Built-in Diagnostics](#built-in-diagnostics) below.
3. **Repository issue tracker:** the canonical project is hosted at `https://github.com/luciferopensource/Lucifer-AstraX` with a GitLab mirror at `https://gitlab.com/luciferopensource/Lucifer-AstraX`. Use the repository issue tracker for reproducible bugs, documentation corrections and feature requests (when the tracker is enabled on the hosting platform).
4. **Security issues:** follow [`SECURITY.md`](SECURITY.md). Never file a public issue containing vulnerability details.
5. **Conduct concerns:** follow [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
6. **Contributing:** see [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`ROADMAP.md`](ROADMAP.md).

## Before You Ask

Please complete these steps; they resolve a large share of reports:

1. **Confirm your version** (phone Settings → About or Android app info; desktop update dialog / About; TV updater or controls screen). Update to the current Stable release from the release page or the in-app updater. If you are on Beta, check whether the problem also occurs on Stable.
2. **Check the source configuration.** StreamBox source tokens can expire; open **Source health** and use **Replace ID** when the source is reported as expired or unhealthy. Verify that the selected source actually contains the channel. Free TV playlists depend on the playlist URL supplied by the user.
3. **Try the built-in diagnostics** for any channel that will not play, and copy the report before sharing it.
4. **Check known limitations** in [`README.md`](README.md), [`CHANGELOG.md`](CHANGELOG.md) and the latest `updates/ASTRAX-*-REPORT.md`. DRM-protected playback, TV download/DVR availability and Tizen signing are documented constraints rather than defects.
5. **Search existing issues** for the same symptom and platform. Add evidence to an existing report rather than opening a duplicate.

## Built-in Diagnostics

Version 2.1.11 / TV 0.13.11 includes the shared diagnostics capability added in 2.1.0 (“Channel kyu nahi chal raha?”). Use it before reporting playback failures:

| Platform | Where to open it | What it checks |
|---|---|---|
| Android phone | Settings → **Diagnostics**, or **Diagnose** on the player error panel | Transport/network policy, HTTP status with plain-language hints, DNS lookup, TLS handshake and certificate, HLS playlist summary, DRM/ClearKey key detection, recent playback logs; **Copy logs** copies the report. |
| Windows desktop | **TV & Desktop Controls** → **Diagnostics**, or **Diagnose** in the player HUD / error box | Full Node.js checks: DNS, TLS certificate/cipher, HTTP status and redirects, HLS playlist analysis, DRM/ClearKey detection, recent logs; **Copy logs** copies the report to the Windows clipboard. |
| Android TV | **TV & Desktop Controls** → **Diagnostics** (and the player error/diagnose action where available) | WebView HTTP, HLS playlist and DRM/ClearKey checks plus recent logs; DNS/TLS cannot be inspected inside the TV WebView and the screen states this. **Copy logs** uses the native clipboard bridge. |
| LG webOS / Samsung Tizen | **TV & Desktop Controls** → **Diagnostics** | WebView HTTP/HLS/DRM checks and recent logs; DNS/TLS are not inspectable in the TV browser runtime; **Copy logs** uses the browser clipboard fallback. |

**Privacy note:** diagnostics reports and playback logs may contain stream hostnames, request details and (for some channels) credential-bearing URLs. Always review and redact tokens, cookies, query strings and personal data before posting a report publicly.

## Troubleshooting by Symptom

### Channel Will Not Play

| Possible cause | What to check / try |
|---|---|
| Expired or unhealthy StreamBox source | Run **Source health**; look for expiry, latency or count anomalies; use **Replace ID** or re-add a fresh source. The player/failover automatically tries the next mirror where one exists. |
| HTTP 403 / 404 / 458 (diagnostics) | The stream URL or source token is rejected or expired. Refresh/replace the source. The diagnostics hint distinguishes `request rejected`, `stream URL not found / expired` and `JioTV session/token rejected`. |
| DNS or TLS failure | Check internet connectivity, DNS resolution, device date/time and any local firewall/VPN/proxy. TV browser diagnostics cannot inspect DNS/TLS; compare with phone/desktop diagnostics for the same source where available. |
| DRM / ClearKey content | Some streams require ClearKey keys or a licence URL from the source feed. Playback may fail if the keys are missing or rejected. DVR and downloads are intentionally blocked for ClearKey/DRM, DASH and encrypted HLS. |
| Catch-up programme | Jio catch-up requires signed-in Jio tokens; the app shows an explanatory note where that applies. Catch-up is only available where the EPG/guide provides a catch-up URL. |
| TV mini player unavailable | The floating mini player works with native HLS/MP4 streams; some streams/DASH show “Mini player is not available for this stream” and continue in the full player. |

### Buffering, Stuttering or Quality Problems

- Open the player’s **Video quality** selector: choose a fixed quality (for example 720p or 480p) if the connection is unstable, or Auto for adaptive bitrate.
- In Settings → **Playback & buffer** (phone) or the playback controls, increase the **buffer size** (15 / 30 / 45 / 60 seconds) and keep **auto-reconnect** enabled; Smart Source Failover handles a failing source where mirrors exist.
- Android phone: check **Data saver**, **Wi-Fi only** and **Mobile data quality cap** under Settings → Data & network. Data saver caps mobile-data video at 480p; Wi-Fi only blocks playback on mobile data until you connect to Wi-Fi or turn the option off.
- Audio/video track selection, subtitles and aspect ratio are available from the player controls/HUD (Fit / Fill / Zoom / 16:9 / 4:3).

### DVR Recording and Downloads

| Symptom | Explanation / action |
|---|---|
| “DRM / ClearKey protected stream — recording and download are not allowed on this platform” | Intended restriction: only clear/free streams can be recorded or downloaded. ClearKey, DRM, licence-protected, DASH and encrypted HLS streams are refused. |
| Download refused for a VOD title on desktop or TV | VOD download is available on Windows desktop and for VOD-style titles on the phone. TV builds do not include DVR/VOD storage downloads. |
| Where are my recordings on Android phone? | `Movies/Lucifer AstraX/Recordings` and `Movies/Lucifer AstraX/Downloads` in the app’s external files directory. Use **Settings → Recordings & Downloads** to play or delete files. `.ts` recordings need a video player that supports MPEG-TS. |
| Where are my downloads on Windows? | `Downloads\Lucifer AstraX`; the controls screen has an **Open downloads folder** action. A DVR recording timer (Off / 15 / 30 / 60 minutes) can auto-stop tray recording on desktop. |
| Recording stops by itself | On Windows check the **DVR recording timer** setting in TV & Desktop Controls. On phone a recording may fail if the stream ends, the source expires or the size limit is reached; tap Record again to stop and finalise manually. |

### Phone Remote & Pairing

| Symptom | Explanation / action |
|---|---|
| Phone cannot find or pair with the TV | Both devices must be on the same private local network. Use the TV’s **Phone Remote & Sync** QR/code, or enter the TV address and 6-digit code manually. Guest Wi-Fi / client isolation, VPNs and firewall rules may block LAN connections. |
| “Wrong pairing code” / “locked” | Repeated wrong codes trigger a temporary lockout; wait for it to expire and use the current code shown on the TV. |
| “Too many clients” | The TV has reached its paired-client limit; remove old phones from the TV’s Phone Remote & Sync screen and retry. |
| Remote commands not working | Re-pair the phone. The TV server must remain running while the app is open. Samsung Tizen widgets cannot host the inbound LAN server, so Tizen cannot act as the TV host. |

### Installation and Updates

| Platform | Common issues and guidance |
|---|---|
| Android phone | If Android blocks installation of the downloaded update, allow the app to install unknown apps in system settings. Updates keep the same signing key; a “package appears to be invalid” error usually indicates a corrupted download, so retry the download from the release page. |
| Android TV | Uses the same debug signing key and package `com.vistaar.tv` as previous releases so it installs in place. Watch Next requires Android 8.0+; voice search needs a speech-recognition service on the device. |
| Windows desktop | Run the NSIS installer. If the update check fails, download the latest installer from the release page; verify SHA-256 against the manifest or `updates/SHA256SUMS.txt`. |
| LG webOS | Install the IPK with the webOS developer tooling (`ares-install` / Developer Mode); keep the helper service at the same version. Real-device installation guides are in `lucifer-astrax/docs/webos-install.md`. |
| Samsung Tizen | The WGT is unsigned and will be rejected until signed with a Samsung/Tizen certificate profile. See `lucifer-astrax/docs/tizen-install.md`. Tizen cannot host the LAN remote server. |
| Update channel | Switch Stable / Beta under Settings (phone), **TV & Desktop Controls** (TV/desktop) or the TV updater. Beta uses `updates/beta.json`; if a beta build regresses, switch back to Stable. |
| TV app refuses to download the update | TV web apps cannot silently install packages; they open the release download link. Android TV downloads the APK through its native installer when the manifest provides a trusted GitHub URL and SHA-256. |

### Accessibility, Language and Profiles

- **Larger text / High contrast / Captions on by default** are available on phone Settings → Accessibility & captions and in TV & Desktop Controls on Windows and TV.
- **Voice search** on Android phone uses the device speech-recognition service; if none is installed, the Search screen shows “Voice search is not available on this device”. On Android TV, voice search also depends on a recogniser being available for the remote.
- **Language:** choose one of the six interface languages (English, Hindi, Marathi, Tamil, Telugu, Bengali) in phone Settings → UI Language or in TV & Desktop Controls on TV/desktop. Channel names and EPG programme titles remain in their original language.
- **Profiles / Kids Mode:** profiles keep separate favourites, folders, filters and history. Leaving Kids Mode or opening protected settings requires the parent PIN. The PIN is stored locally on the device as a salted hash; no account-based PIN recovery service is documented in the repository.

## What to Include in a Bug Report

A useful report allows a maintainer to reproduce the problem without asking follow-up questions. Use this template where applicable:

```text
Platform & version:        e.g. Android phone 2.1.11 (code 28) / Windows 2.1.11 / Android TV 0.13.11 / webOS 0.13.11 / Tizen 0.13.11
Device & OS:               e.g. Onn 4K Android TV, Android 12 / Pixel 7, Android 15 / Windows 11 x64
Update channel:            Stable or Beta
Network type:              Wi-Fi or mobile data (phone)

Problem summary:
Steps to reproduce:
1.
2.
3.

Expected behaviour:
Actual behaviour:
Frequency:                 always / intermittent / once
Recent changes:            update, new source, new playlist, settings change

Diagnostics report excerpt: (redacted — see privacy note below)
Screenshots:                (optional; hide QR codes, tokens and personal data)
```

### Privacy and Redaction Checklist

Before posting logs, diagnostics reports, screenshots or backups:

- Remove or replace **StreamBox share links/tokens**, resolver tokens and playlist URLs containing credentials.
- Remove **Jio session cookies** (`__hdnea__` values), `Cookie` and `Authorization` headers, and any signed query strings.
- Never share **keystore properties**, keystore files, signing passwords, `local.properties`, Telegram bot tokens or `.env` files.
- Do not post **backup QR codes or sync JSON** — they can contain sources, favourites and state; share only minimal excerpts if necessary.
- Blur the TV **pairing QR/code** and any phone remote tokens in screenshots.
- Remove personal file paths, device serials or account identifiers where they are not relevant to the bug.

## Feature Requests and Documentation Issues

- **Feature requests:** check [`ROADMAP.md`](ROADMAP.md) first. Open a request describing the use case, the target platform(s) and any platform constraints. Feature requests are recorded for consideration and are not commitments or delivery promises.
- **Documentation problems:** typos, inaccurate commands or missing explanations can be reported through the issue tracker or a documentation contribution; see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## How Support Requests Are Triaged

Support requests and bug reports are reviewed according to maintainer availability, severity, reproducibility, number of affected users, security impact and platform complexity. The project cannot guarantee response or resolution times.

- **Security vulnerabilities** are redirected to the private disclosure route in [`SECURITY.md`](SECURITY.md) and are not handled in public support threads.
- **Incomplete or unreproducible reports** may receive a request for the version, diagnostics report and reproduction steps listed above; requests without this information may be closed to keep the tracker usable.
- **Known limitations** documented in the repository (for example, Tizen signing requirements, DRM download restrictions, TV browser DNS/TLS diagnostics limits) may be answered by pointing to the relevant documentation rather than a code change.
- **Duplicates** are consolidated into the earliest report containing useful evidence.

## Related Documentation

- [`README.md`](README.md) — features, architecture, update feeds and build commands
- [`CHANGELOG.md`](CHANGELOG.md) — release history
- [`ROADMAP.md`](ROADMAP.md) — verified gaps and candidate directions
- [`SECURITY.md`](SECURITY.md) — vulnerability reporting and security model
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — building and contributing
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — community expectations
- `updates/ASTRAX-*-REPORT.md` — detailed release verification reports
