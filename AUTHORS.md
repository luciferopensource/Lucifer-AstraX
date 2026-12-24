# Authors

This document records the attribution of **Lucifer AstraX** using evidence held in the repository: licence notices, package metadata, release reports, documentation credits and the Git history of the published repository. It is an attribution record, not a statement of legal ownership, and it does not replace the [LICENSE](LICENSE).

> **Attribution principle:** only identities supported by repository evidence are listed. Personal contact details and private information are deliberately omitted.

## Project Stewardship

| Identity | Role | Repository evidence |
|---|---|---|
| **Lucifer Open Source** (`luciferopensource`) | Project namespace and publisher | Canonical GitHub and GitLab organisation path used by `publish-update.cjs`, the application update feeds, documentation links and the published repository URL: `luciferopensource/Lucifer-AstraX`. |

The published repository history contains commits authored under the public identities `luciferopensource` and `Lucifer (~Lucifer Open Source)`. Release metadata, manifest mirrors and release notes in `updates/` were produced under this project identity. No separate individual maintainer roster is documented in the repository; none is inferred here.

## Project Contributors

| Identity | Contribution | Evidence |
|---|---|---|
| **Lucifer AstraX contributors** | Collective copyright holder and author attribution for the project | Copyright line in [`LICENSE`](LICENSE): *Copyright (c) 2026 Lucifer AstraX contributors*; `author` field in [`lucifer-astrax/desktop/package.json`](lucifer-astrax/desktop/package.json) (`Lucifer AstraX contributors`). |

Code, translations, overlays, build tooling and documentation were added across the LUCIFER and Lucifer AstraX release lines (`0.5.0` through `2.1.4`), as recorded in [`CHANGELOG.md`](CHANGELOG.md), the release reports under [`updates/`](updates/) and the published Git history. Individual contributor identities beyond the repository author identity are not recorded in repository metadata and are therefore omitted rather than guessed.

## Upstream Heritage

Lucifer AstraX is a rebranded and substantially extended evolution of the open-source IPTV frontend by Pushkar Jadhao (fortyseven) and the LUCIFER Open Source IPTV release line.

| Identity | Contribution | Evidence |
|---|---|---|
| **Pushkar Jadhao (fortyseven)** | Author and copyright holder of the upstream open-source frontend (the shared TV/desktop web frontend is built from the patched upstream base) | Copyright line in [`LICENSE`](LICENSE) and [`lucifer-astrax/LICENSE`](lucifer-astrax/LICENSE): *Copyright (c) 2026 Pushkar Jadhao (fortyseven)*; provenance notes in [`lucifer-astrax/CHANGELOG.md`](lucifer-astrax/CHANGELOG.md) and [`lucifer-astrax/README.md`](lucifer-astrax/README.md). |
| **LUCIFER Open Source IPTV line** | Predecessor release line (`0.5.0`–`0.7.0`) that introduced the LUCIFER television redesign, phone remote, EPG and multi-platform packaging before the `1.0.0` Lucifer AstraX rebrand | [`updates/TV-0.5.0-REPORT.md`](updates/TV-0.5.0-REPORT.md), [`updates/ANDROIDTV-0.5.0-REPORT.md`](updates/ANDROIDTV-0.5.0-REPORT.md), [`updates/PHONE-1.4.2-REPORT.md`](updates/PHONE-1.4.2-REPORT.md), [`updates/REMOTE-0.6.0-REPORT.md`](updates/REMOTE-0.6.0-REPORT.md), [`updates/EPG-0.7.0-REPORT.md`](updates/EPG-0.7.0-REPORT.md) and [`updates/ASTRAX-1.0.0-REPORT.md`](updates/ASTRAX-1.0.0-REPORT.md). |

This attribution does not imply that the upstream author currently maintains or endorses Lucifer AstraX.

## Third-Party and Dependency Acknowledgements

These components are **not** authors of Lucifer AstraX; they are acknowledged third-party works used by or bundled with the applications.

- **qrcode-generator 1.4.4** — Copyright (c) Kazuhiko Arase, MIT licence. Vendored in `updates/remote/qrcode-generator.min.js` for Phone Remote pairing QR generation (noted in `updates/remote/inject-overlay.cjs`).
- **AndroidX, AndroidX Media3 and OkHttp** — Apache License 2.0. Used by the Android phone and Android TV applications.
- **hls.js** — Apache License 2.0. Used by the shared web frontend for HLS playback.
- **Electron, electron-builder, sharp, Glide, ZXing and other dependencies** — see the respective package manifests and lockfiles (`lucifer-astrax/desktop/package.json`, `lucifer-astrax/desktop/package-lock.json`, `LUCIFER-OPEN-SOURCE-IPTV/android/app/build.gradle`, `lucifer-astrax/app/build.gradle.kts`). Each dependency retains its own copyright and licence terms.
- **Channel names, logos and streams** belong to their respective providers. Lucifer AstraX is a player application and does not claim ownership of third-party content.

## Attribution Practices

1. Attribution is derived from repository evidence only: licence files, package metadata, documentation credits, release reports and Git history.
2. Git history remains the authoritative record of individual contributions. This file deliberately does not turn commit volume into leadership claims.
3. If a contributor believes an attribution is missing or inaccurate, they may raise a correction through the repository's issue tracker or a pull/merge request. Any change will be reviewed against repository evidence.
4. No Contributor Licence Agreement (CLA) or Developer Certificate of Origin (DCO) requirement is documented in this repository.
5. This file does not alter the terms of the [MIT License](LICENSE).

## Privacy

No personal email addresses, postal addresses, telephone numbers or other private contact details are published in this document. Contributions are attributed using the public identities recorded in the repository.
