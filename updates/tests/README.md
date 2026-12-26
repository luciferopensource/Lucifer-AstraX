# Automated regression scripts

Run the shared frontend regression against a running Electron/desktop app
with remote debugging enabled.

## Windows / desktop shared bundle

1. Start the app with a test profile and a CDP port, for example:

   ```powershell
   $env:LUCIFER_USER_DATA="$env:TEMP\astraX-test-profile"
   $exe="$env:LOCALAPPDATA\Programs\Vistaar Desktop\Lucifer AstraX.exe"
   Start-Process $exe -ArgumentList '--remote-debugging-port=9337'
   ```

   For the staged dev build use `electron . --remote-debugging-port=9337` from
   `lucifer-astrax/desktop` with the same `LUCIFER_USER_DATA` override.

2. Run:

   ```powershell
   node updates/tests/pc-regression.cjs 9337
   ```

Suite files (each takes the CDP port as an optional first argument,
default `9337` / `ASTRAX_CDP_PORT`):

- `pc-regression.cjs` — 16 checks: Home catalogue load; top nav keeping
  **Free TV**, **HD**, **Guide**; launch auto-refresh completion; Quick Guide
  visible **Back** button, **Languages** selector and last **Back** chip;
  selector menu **Back** row; Settings initial focus on **Appearance**; idle
  Settings mutation/layout loop; Source health row; StreamBox sources row not
  leaking into Account / Startup / About; no JS exceptions.
- `pc-search-recents.cjs` — 14 checks: search screen, All/Channels/TV Guide/VOD
  tabs, language/quality/source filters, typing does not record, Search/Enter
  records a recent query, empty query shows focusable Recent searches chips,
  chip re-runs the search, Clear removes chips + storage, HD quality filter
  applies, Home button leaves search.
- `pc-watchlater.cjs` — 12 checks: Home Watch later row appears before normal
  rows with title/count, items persist in `localStorage`, remove button deletes
  card + storage, clicking a card opens the player, row survives returning
  Home, toggle API adds/removes, row hides when empty.
- `pc-downloads.cjs` — 24 checks using a local slow HTTP server on port 9451
  and the resolved download folder (set a custom folder in the test profile's
  `desktop-settings.json` to keep test files out of your real Downloads):
  manager panel opens from API with folder + empty state; direct download
  reports bytes/speed/ETA/elapsed and active card stats; completes to a full
  file; completed card shows 100%, size, time, average speed, filename and
  Play/Show in folder/Remove; concurrent cancel removes partial file; HLS
  segment download reports segment progress; failed request records HTTP error;
  remove/clear finished; Escape closes; Settings Downloads row opens manager.
  Only files created by the run are deleted afterwards.

Run the source UI suite too:

```powershell
node updates/tests/pc-sources.cjs 9337
```

The tests expect a dev/staged Electron app with remote debugging enabled and a
disposable `LUCIFER_USER_DATA` profile. Run all five suites after `npm run
stage`:

```powershell
node updates/tests/pc-regression.cjs 9337
node updates/tests/pc-search-recents.cjs 9337
node updates/tests/pc-watchlater.cjs 9337
node updates/tests/pc-downloads.cjs 9337
```

Exit code is `0` only if all checks pass.

## Phone / Android

Phone checks are run against an API 24 emulator using `adb` UI automation
(install `updates/dist/Lucifer-AstraX-Phone.apk`, launch, then drive
`uiautomator dump` / `input tap`). The audit cycle checks Guide Back and
Languages controls, Free TV/HD shortcuts, Settings toggles and automatic
source refresh timestamps in `shared_prefs/lucifer_prefs.xml` (`lastRefresh`).
StreamBox sources flow (Settings ? StreamBox sources ? Add Source ? `Add StreamBox source` ? Save ? Reset built-in sources, 14/14 including prefs check), Universal Search recent searches (9/9), Watch later on preview sheets + Home
row (11/11) and the Downloads & recordings manager (22/22: live progress %
with size/speed/elapsed/time-left, Cancel removing the `.part`, background
VOD download completing after leaving the player, completed file listing and
the App storage / Public Downloads save-location switch) were verified on the
API 24 emulator. For an active-transfer test a slow HTTP server on the host
(`10.0.2.2` from the emulator) and a temporary VOD entry in the cached
catalogue were used; the cache and host firewall rule were removed afterwards.
