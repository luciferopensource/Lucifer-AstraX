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

The script checks:

- Home catalogue load and top navigation keeping **Free TV**, **HD** and **Guide**.
- Launch auto-refresh completion (`window.__vsAutoRefresh`).
- Quick Guide visible **Back** button, **Languages** selector and last **Back** chip.
- Selector menu **Back** row at the top; closing menu without closing Guide.
- Settings initial focus on the first row (Appearance).
- Settings idle DOM mutation/layout loop and Source health row.
- StreamBox sources row not leaking into Account / Startup / About.
- No JavaScript exceptions during the run.

Exit code is `0` only if all checks pass.

## Phone / Android

Phone checks are run against an API 24 emulator using `adb` UI automation
(install `updates/dist/Lucifer-AstraX-Phone.apk`, launch, then drive
`uiautomator dump` / `input tap`). The audit cycle checks Guide Back and
Languages controls, Free TV/HD shortcuts, Settings toggles and automatic
source refresh timestamps in `shared_prefs/lucifer_prefs.xml` (`lastRefresh`).
