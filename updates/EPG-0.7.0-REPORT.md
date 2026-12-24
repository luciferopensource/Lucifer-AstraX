# EPG Mini Guide & Reminders — Release Report (TV 0.7.0 / phone 1.6.0 / Windows 0.9.0)

## Scope delivered
- **TV / Desktop (Windows, LG webOS, Samsung Tizen, Android TV WebView UI):**
  - Existing compiled `tv-base` guide screen (`I2`) patched by
    `vistaar-desktop/desktop/scripts/build-tv-web.cjs` to list every
    StreamBox + Free channel that carries a numeric Jio EPG id (1-4 digits),
    reuse the bundled Jio EPG engine (`Ri`/`Qf`, per-day cache) and resolve
    current/next programme for direct-URL channels.
  - Full timeline grid + channel rows + per-programme preview panel with
    description; preview actions **Remind me / Remove reminder** and
    **Catch-up**; player HUD **NOW / NEXT** strip.
  - Overlay (`updates/epg/overlay-epg-section.js`, injected by
    `updates/remote/inject-overlay.cjs`):
    - Settings row **TV Guide & Reminders** (opens guide; shows reminder count).
    - Guide toolbar **Search**, **Reminders (n)**, **Auto: On/Off**.
    - Programme search modal with TV OSK + physical keyboard support and
      progress while scanning every EPG channel; result list opens programme
      details.
    - Reminders list (remove on OK/click) + Auto-switch toggle.
    - Reminder popup with 8-second auto-switch countdown and Watch now / Stay.
    - Catch-up: programme URL or M3U `catchup` / `catchup-source` /
      `catchup-days` template (`${start}`, `${end}`, `${duration}`,
      `${timestamp}`, `${lutc}`, append or relative). Jio-flagged programmes
      without a URL show a "needs Jio sign-in" note (StreamBox builds have no
      Jio account tokens).
    - Android TV reminder bridge sync (`AndroidTV.remindersSave` /
      `remindersGet`) and `openReminderChannel` entry point.

- **Android phone (1.6.0 / code 11, release-signed, same key):**
  - `Channel` + `CatalogRepository`: M3U `tvg-id`, `catchup`, `catchup-days`,
    `catchup-source` parsed and persisted; catalog cache v2 stores them (old
    cache discarded once and refreshed automatically).
  - `EpgRepository`: Jio EPG per local day (offset conversion for timezone),
    cache, NOW/NEXT helpers, catch-up URL builder, full-channel programme
    search (6 worker threads, progress, cancel).
  - `EpgGridView`: scrollable 2D timeline grid — fixed channel column and
    time ruler, 24-hour timeline, program blocks with titles/times, live
    highlight + NOW line, drag/fling/tap gestures, lazy loading for visible
    rows only.
  - `EpgActivity`: day chips (Today + 3 days), channel filter, Now jump,
    programme details (Remind me/Remove, Play catch-up, Watch live now),
    full-channel programme search, reminders list with tap-to-remove and
    Auto-switch toggle, Settings row **TV Guide & Reminders**.
  - `RemindersStore` + `ReminderReceiver` + `ReminderBootReceiver` +
    `ReminderNotifier`: persistent reminders, AlarmManager wakeups,
    boot/time-change rescheduling, high-priority notification with Watch now
    action, fired-id pruning.
  - `ReminderUi`: in-app reminder popup with 8-second auto-switch countdown
    (player and other foreground screens), opens target channel in native
    `PlayerActivity`, auto-switch setting honoured.
  - `PlayerActivity`: native NOW/NEXT strip under channel title (2 lines),
    60-second EPG refresh, catch-up playback from `EXTRA_CATCHUP_URL`
    (wrapped temporary stream), in-app reminder checks while resumed.

- **Android TV native player:**
  - `android-tv-hook.js` forwards channel `id` + `tvgId` in the native payload.
  - `PlayerActivity.kt`: native HUD EPG pill (NOW + NEXT with times) fetched
    from Jio EPG for numeric ids; reminder check every 5 seconds using
    SharedPreferences synced from the TV WebView; auto-switch to target
    channel by asking the WebView to open it (`RemoteServer.openChannelInWeb`
    -> `window.__luciferEpg.openReminderChannel`, 700 ms after resuming to let
    the WebView resume).
  - `MainActivity.kt` Bridge: `remindersSave(json)` / `remindersGet()`.

## Version bumps
- Android phone `1.5.0` (code 10) -> `1.6.0` (code 11).
- Windows desktop `0.8.9` -> `0.9.0`.
- Android TV `0.6.0` (code 7) -> `0.7.0` (code 8).
- LG webOS `0.6.0` -> `0.7.0` (helper service version 0.7.0).
- Samsung Tizen `0.6.0` -> `0.7.0` (still unsigned WGT).

## Verification log
(filled from this run)
- Desktop dev Electron: guide populated with 1239 Jio-EPG channels; timeline
  blocks, preview actions, reminders modal, full-channel programme search,
  reminder popup + auto-switch, player NOW/NEXT strip verified with screenshots
  `updates/screenshots/desktop-guide-epg.png`,
  `desktop-reminders-modal.png`, `desktop-epg-search-modal.png`,
  `desktop-reminder-popup.png`, `desktop-player-epg-bar.png`.
- Android TV emulator (`lucifer_api24`, API 24 Chrome 52):
  guide loaded with 1239 EPG channels, blocks/time grid, preview Remind me
  action, reminder synced to native SharedPreferences; native PlayerActivity
  HUD showed `NOW Hisss · 3:18 AM – 4:55 AM   NEXT Jahaan Chaar Yaar · 4:55 AM`
  (`androidtv-player-epg-hud.png`); native reminder auto-switch verified:
  logcat showed `LuciferPlayer: native reminder due:
  f27d6f2a557a733e/476 same=false auto=true current=f836dc20b4536ae1/156` ->
  `LuciferRemote: openChannelInWeb result=true`; native player switched from
  Star Gold HD to Sony Max HD with `NOW Comedy Station · 4:12 AM – 4:23 AM
  NEXT Comedy Station · 4:23 AM` (`androidtv-player-auto-switch.png`).
  Manual `__luciferEpg.openReminderChannel` call also opened Sony Max HD with
  the native EPG pill (`tv-open-sony.png`).
- Android phone emulator (API 24): Settings row present; 1238 EPG channels
  after cache migration/refresh; grid renders programme blocks and NOW line
  (`phone-epg-grid.png`); programme dialog (live -> Watch live + catch-up
  note; future -> Remind me); Reminders dialog with Auto-switch toggle;
  programme search "Hisss" -> 1 match; native player shows both lines
  `NOW Recorded News 4–4:30 AM` / `NEXT 10 Max 4:30 AM`
  (`phone-player-epg.png`); reminder auto-switch from 10 TV to 22Scope News
  verified at show time (`phone-reminder-switched.png`); background
  AlarmManager notification "Starting now: 10 Max" with `Watch now` action
  verified via dumpsys notification.
- LG real TV (`vistaar-tv`, 192.168.0.108): 0.7.0 IPK installed over 0.6.0;
  WebView inspector confirmed version 0.7.0, 1239 EPG channels, guide open
  with 20 timeline blocks + Search/Reminders/Auto tools (`lg-guide-epg.png`),
  future programme selection showed Remind me, reminder saved and the toolbar
  switched to `Reminders (1)`; reminder removed afterwards. Remote helper
  service `/api/hello` reports service `lucifer-remote` 0.7.0.
- Tizen WGT 0.7.0 built unsigned; `app.js` contains version 0.7.0 and
  `__luciferEpg`, `desktop-overlay.js` contains `openReminderChannel` /
  `epgOpenChannelByRef` and the 1-4 digit EPG filter; zero `Vistaar`
  occurrences in app.js; `config.xml` version 0.7.0 / package
  `LuciferOpenSrc.LuciferTV`.

## Artifacts (published release)
- Release: https://github.com/luciferopensource/Lucifer-Open-Source/releases/tag/updates-20261223-225934
- Manifest: https://raw.githubusercontent.com/luciferopensource/Lucifer-Open-Source/main/updates/latest.json
  (HTTP 200, 6786 chars after publish)
- Release assets cleaned to the 5 current artifacts + latest.json (stale 0.6.0 assets removed).
- Telegram delivery: summary note + phone/AndroidTV APK + webOS IPK + Tizen WGT + 5 verification screenshots, message IDs 1449–1458.

| Platform | Version | Size (bytes) | SHA-256 |
|---|---|---:|---|
| Android phone APK | 1.6.0 (code 11) | 4,128,019 | `98a84f549b310f8b662f0033b6dbe27f9ec95086de05744200af2eb5fe3468dc` |
| Windows desktop EXE | 0.9.0 | 121,833,089 | `91a7dc48d760eabeccb7f5d08436d454ffe74a76cea2c6fc1b90df9ab78da0aa` |
| Android TV APK | 0.7.0 (code 8) | 7,263,592 | `157fe025f8c15dace020ee06f1d105a2da17666d6f89e45fc66d18f36e6444df` |
| LG webOS IPK | 0.7.0 | 505,480 | `ebcc6dde7b25d5af1cc9b0984b12b0b90a38676936c62e14bbca8351c3f93737` |
| Samsung Tizen WGT (unsigned) | 0.7.0 | 558,988 | `9900eae72721546cad6483ff345a438172ebb2b80141f5649d845a7d7b929364` |

## Caveats / platform limits
- Jio catch-up playback requires signed-in Jio tokens (not available in
  StreamBox builds); programme/M3U catch-up URLs work. Jio-flagged programmes
  show a sign-in note.
- Some M3U numeric ids outside the Jio range (5-7 digits) have no Jio EPG;
  the guide now filters to 1-4 digit Jio ids.
- Tizen WGT remains unsigned (Samsung certificate needed) and cannot host the
  inbound LAN phone-remote server.
