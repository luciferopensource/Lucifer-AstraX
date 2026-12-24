# Lucifer AstraX 1.1.0 — Smart Source Failover, Source Health & Backup QR

## Delivered features
- **Smart Source Failover (every channel, multiple sources/mirrors):**
  - Phone: `PlayerActivity` builds a candidate stream list for every channel
    from all configured sources carrying it (active sources first, then healthy
    sources by latency, then remaining mirrors). On prep/licence/player error it
    reports the failed source to `Source health`, shows "X failed — trying Y",
    and automatically starts the next mirror; "All sources failed" opens a
    Source health / Replace ID dialog.
  - TV / Desktop web player (LG webOS, Tizen, Windows): `build-tv-web.cjs`
    patches the compiled player's `onError`/`onFirstFrame` to call overlay
    `__luciferFailoverTake` / `__luciferFailoverOk`; `__msView` now records the
    active source id; failed mirrors are skipped, next healthy mirror is played.
  - Android TV native player: `android-tv-hook.js` sends the full `mirrors`
    array (url, headers, ClearKey keys, license URL, source name/id) with the
    payload; `PlayerActivity.kt` rotates mirrors on licence/player/setup errors,
    shows a toast, and reports mirror results back to the TV UI health store.
- **Source Health dashboard:**
  - Phone: `CatalogRepository.SourceState` records latency, last success,
    expired flag, last failure; resolver/feed 401/403 and invalid/expired
    resolver replies are classified as expired IDs; runtime playback failures
    update health via `reportPlayback`. Settings → **Source health** shows
    latency, channel count, last success, last error/expired badge, Refresh and
    opens automatically when stale.
  - TV / Desktop overlay: fetch observer measures the app's own resolver/feed
    requests (latency, errors, expired detection) on all platforms including
    the desktop proxy; Settings → Library → **Source health** shows status per
    source, **Check sources**, and native Android TV reports add playback data.
- **Replace StreamBox ID shortcut:** visible in the health dashboard and in the
  StreamBox sources dialog (buttons relabel to Replace ID / Replace StreamBox
  ID when a source is expired/offline); phone adds `replaceSourceDialog` which
  only updates the link/token keeping name/position and refreshes.
- **Backup file / QR:**
  - Phone `BackupQr.java`: deflate + URL-safe base64 backup code
    (`ASTRAX-BACKUP1Z:` / `ASTRAX-BACKUP1:`), ZXing QR generator; Remote & Sync
    screen adds **Export backup QR** and **Import backup QR** (camera scanner
    `QrScanActivity` backup mode) alongside JSON file export/import.
  - TV / Desktop Phone Remote & Sync dialog adds **Backup QR** toggle (pairing
    QR ↔ backup QR) for scanning into the phone app's Import backup QR.

## Version bumps
- Android phone `1.7.0` (code 12) → `1.8.0` (code 13)
- Windows desktop `1.0.0` → `1.1.0`
- Android TV / LG webOS / Tizen `0.8.0` → `0.9.0` (Android TV code 10)

## Verification
- Desktop dev Electron: fetch observer recorded health for JioTv Plus (284 ms,
  1253 ch, last success), Zee Network (468 ms, 52 ch, last success) and Airtel
  Digital offline Feed HTTP 503; Settings → Source health dashboard rendered
  all rows/badges and Replace StreamBox ID opened the source editor
  (`updates/screenshots/astrax-source-health.png`); synthetic failover tests
  rotated `__s1` (HTTP 403 → marked expired) → `__s2` → `__s3`; Phone Remote &
  Sync Backup QR rendered a 1101-char backup QR (`astrax-backup-qr.png`).
- Android phone emulator: 1.8.0 installed over 1.7.0 keeping data; Settings
  Source health showed auto-refresh results (JioTv Plus 3117 ms / 1253 ch /
  last success just now, Airtel offline) with Replace ID buttons
  (`astrax-phone-source-health.png`); Remote & Sync Export backup QR dialog
  displayed a scannable QR with instructions (`astrax-phone-backup-qr.png`);
  Import backup QR opened camera scanner titled "Scan backup QR".
- Android TV emulator: 0.9.0 APK installed over 0.8.0; WebView launched
  with version 0.9.0, health summary `1 offline · 2/3 healthy` (3 records),
  `backupCode` helper present and 1239 EPG channels preserved.
- LG webOS real TV (`vistaar-tv`): 0.9.0 IPK installed over 0.8.0 and
  launched; helper `/api/hello` reports `Lucifer AstraX on LG webOS` 0.9.0.
- Samsung Tizen WGT 0.9.0 built unsigned (767,829 bytes) with updated overlay.

## Release & repository
- Source commit pushed to GitHub and GitLab `luciferopensource/Lucifer-AstraX`
  (`main`, `6bdd09d`): Smart Source Failover, Source Health, Replace ID, Backup
  QR, updated README/reports/screenshots.
- Release published:
  `https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-001203`
  (previous generated release pruned); manifest mirror raw + release both
  verified HTTP 200 (6660 chars).
- Telegram delivery: release note + phone/AndroidTV APK + webOS IPK + Tizen
  WGT + source health / backup QR screenshots, message IDs 1475–1483.
- Old repo `luciferopensource/Lucifer-Open-Source` deletion remains blocked by
  GitHub token permissions (403 `Must have admin rights` / missing
  `delete_repo` scope); delete manually from repo Settings → Danger Zone or
  provide a token with `delete_repo`.

## Artifacts (to be published)

| Platform | Version | Size (bytes) | SHA-256 |
|---|---|---:|---|
| Android phone APK | 1.8.0 (code 13) | 4,450,235 | `dfff9b8a8f09327b1fcb6cf24e19bf3a4c9bd2dc19264c0f68e8f09cdd8db848` |
| Windows desktop EXE | 1.1.0 | 122,087,659 | `99d929874ecfc2a86f153ef2fa296fccd3406e92b8b7c3f1497025492240532e` |
| Android TV APK | 0.9.0 (code 10) | 6,971,105 | `a9c0f471cbb450a92de86a2f078568f84957475f0dae455458dd1ebcad256bfd` |
| LG webOS IPK | 0.9.0 | 584,620 | `9f0bcddfe9be5b68d04283e686a4023e2e4c5e042fc05fed2525cb5ed967de10` |
| Samsung Tizen WGT (unsigned) | 0.9.0 | 767,829 | `1ff2e9007894030e4232e7d3dcc157616bb4b26ece1e9c3a2cdc1b17e4a1400f` |
