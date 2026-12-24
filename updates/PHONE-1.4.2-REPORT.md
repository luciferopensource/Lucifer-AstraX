# Android phone 1.4.2 - playback fix & StreamBox replacement report

## Artifact

| Field | Value |
| --- | --- |
| File | `LUCIFER-OPEN-SOURCE-IPTV/android/app/build/outputs/apk/release/app-release.apk` (copied to root / OneDrive Desktop / `updates/dist` as `Lucifer-Open-Source-IPTV-release.apk`) |
| Size | 3,997,323 bytes |
| SHA-256 | `09c379dcfc28eaa8e69a064d93c3b9594d026c300b7d5b401d85a22d09e5e3ae` |
| Package | `com.luciferopensource.iptv` |
| Version | 1.4.2 (versionCode 9) |
| Signing | existing LUCIFER release keystore from `LUCIFER_KEYSTORE_PROPS` (in-place update; previous data kept) |

## Fixes in code

- `data/CatalogRepository.java`: M3U parser reads `#EXTHTTP:{...}` JSON
  headers (Cookie/User-Agent/Referer) and parses every ClearKey `KID:KEY` pair
  in `#KODIPROP` whether comma-separated or repeated, plus JSON feed
  `headers`/`clear_keys` arrays. Feed headers are attached to channels.
- `PlayerActivity.java`: request headers are canonicalised (`Cookie`,
  `User-Agent`, `Referer` only when the feed provided one), the previously
  forced Jio `Referer` is removed, ClearKey keys from the feed are all loaded.
- `ui/Dialogs.java`:
  - `sourceEditor` add flow auto-includes a newly added source id in the
    existing active-source filter (otherwise a new source could save but show
    "No channels" until manually selected). Edit keeps the same source id and
    refreshes; duplicate tokens are rejected with a clear error.
  - `freeTvLinkDialog` always saves a syntactically valid
    `streambox://open/<32 hex>` link/token as Main StreamBox source and then
    refreshes in the background, even when resolver validation fails
    (provider offline/rate-limited). Failure is reported as a toast; the link
    is never hard-blocked by a transient resolver error.

## Emulator verification

Device: `lucifer_api24` (Android 7.0, API 24, x86, 720x1280), adb
`emulator-5554`. No physical phone was attached.

1. `adb install -r app-release.apk` succeeded over the previous app; data was
   preserved (Home still showed "Recently watched - 5 channels").
   `dumpsys package com.luciferopensource.iptv` reports versionName `1.4.2`,
   versionCode `9`.
2. Home screenshot: `updates/screenshots/phone-1.4.2-home.png`.
3. Tapped **Watch now** on Cartoon Network HD+ Hindi: ExoPlayer 1.4.1 started,
   `ClearKeyCryptoPlugin` session library instantiated, video frames rendered
   (`phone-1.4.2-playback.png`); earlier Star Sports 2 HD playback was also
   verified with the same fix.
4. Settings -> **Free TV playlist link** (opened from Settings screenshot
   `phone-1.4.2-settings.png`): replaced the Main StreamBox URI with Zee's
   32-character token `ce1698e8ddbe13ce6bb31899df3110a7`; Save kept the dialog
   working, showed "Link saved..." behavior, closed and refreshed. Source
   status changed from 3/3 to 2/3 available (Airtel failure), and reopening the
   dialog showed the stored canonical link
   `streambox://open/ce1698e8ddbe13ce6bb31899df3110a7`
   (`phone-1.4.2-free-tv-link.png`, `phone-1.4.2-link-saved.png`,
   `phone-1.4.2-link-reopened.png`).
5. Restored the original JioTv Plus token
   `7580fe07fe7e827a9e5f71ae4c6d59e0` through the same dialog to leave the
   emulator in its original state.

## Build command

```powershell
$env:JAVA_HOME = 'C:\Users\shank\android-tools\jdk\jdk-17.0.21.1+2'
$env:ANDROID_HOME = 'C:\Users\shank\android-tools\sdk'
$env:LUCIFER_KEYSTORE_PROPS = 'C:\Users\shank\android-tools\keys\lucifer-keystore.properties'
cd LUCIFER-OPEN-SOURCE-IPTV\android
gradle :app:assembleRelease --console=plain
```

## Notes

- Emulator-only verification; physical-phone thermal/audio behavior was not
  re-tested this session (earlier fix set was validated on the same emulator).
- Saving an invalid *syntax* link is still blocked; a valid 32-char token or
  `streambox://open/` link is saved even if the resolver/provider is down.
- The APK was published in release `updates-20261223-200004`; root and
  OneDrive Desktop copies of `Lucifer-Open-Source-IPTV-release.apk` match the
  SHA-256 above.
