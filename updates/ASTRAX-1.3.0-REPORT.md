# Lucifer AstraX 1.3.0 — Powerful Search + Filters, Favourites folders, custom groups, hide & reorder

## Delivered features
- **One unified search (channels + EPG + VOD):**
  - Phone `SearchActivity`: query searches live channels, VOD/Movies and today's
    TV Guide programmes (EPG scan via `EpgRepository.searchAll` with live
    progress/count), debounced, result sections with counts and a TV Guide
    programme dialog (Watch channel / Play catch-up when available).
  - TV/Desktop overlay: re-registers compiled `search` screen with
    `updates/search/overlay-search-section.js`; native input + TV on-screen
    keyboard, result tabs All / Channels / TV Guide / VOD, programme rows open
    the EPG programme dialog, cards play via the compiled player/native TV hook.
- **Filters:** Language, Category, HD/4K/SD quality, Source (StreamBox sources /
  Free TV), Country and Favourites-only; combinable with reset. Phone chips and
  TV/Desktop filter chips use single-choice pickers. Metadata comes from new
  M3U `tvg-country` / JSON country/language/VOD parsing, cached in
  `CatalogRepository` (cache v3) for phone and patched compiled parsers for
  TV/Desktop; fallback quality/language/country inference covers legacy feeds.
- **Favourites folders:** phone `Prefs.favFolders` + folder chips in
  `FavouritesActivity`, folder add-favourites picker, drag reorder per folder;
  TV/Desktop Favourites & Collections screen (folders create/rename/delete, Add
  favourites modal, Up/Down order).
- **Custom groups:** named groups containing any channels; phone searchable
  multi-select picker (`Dialogs.multiChannelPicker`), TV/Desktop Add channels
  modal with filter/OSK, add/remove + reorder; both open as channel grids/lists.
- **Hide channels:** phone hide via PreviewSheet or Collections hidden manager;
  TV/Desktop hidden manager + Hide buttons on channel rows. Hidden channels are
  removed from Home rows, Browse grids, Search (channels/VOD/EPG), Favourites,
  folders and groups; TV/Desktop applies hiding/reordering to compiled Home
  cards too.
- **Reorder channels:** phone `ReorderActivity` (drag ≡ or ↑/↓, saves manual
  order via `Prefs.saveChannelOrder`, reset); TV/Desktop paginated Reorder
  channels list in Favourites & Collections with Up/Down + reset. Order drives
  Home rows, Browse, Search, Favourites, folders and groups.
- **Settings (phone):** new rows “Favourites folders & custom groups” and
  “Hide & reorder channels” under Library.

## Version bumps
- Android phone `1.9.0` (code 14) → **1.10.0** (code 15)
- Windows desktop `1.2.0` → **1.3.0**
- Android TV / LG webOS / Samsung Tizen `0.10.0` → **0.11.0** (Android TV code 12)
- webOS helper service → `0.11.0`

## Verification
- **Windows dev Electron 1.3.0 overlay:**
  - Search screen opened via `App.go('search')`: 7 filter chips, tabs
    All/Channels/TV Guide/VOD, 1,254 channels discovered; query `news`
    produced 318 matching channels and live EPG scan across 1,239 guide
    channels (programme rows rendered); Category filter = News updated counts
    and re-ran guide scan.
  - VOD JSON test playlist produced VOD tab `VOD 2` with metadata
    (English/United States, Hindi/India) and VOD & Movies section.
  - Favourites & Collections: created folder “News Favourites” via UI prompt,
    favourited a channel, added it via Add favourites modal, folder count
    updated; Hide removed it into Hidden channels (1), Unhide restored;
    Reorder channels rendered 60-row pages and saved manual order.
  - Hidden/order DOM apply verified: setting manual order moved chosen
    channels to the front of compiled Home cards.
  - Screenshots: `astrax-powerful-search.png`,
    `astrax-favourites-collections.png`, `astrax-phone-powerful-search.png`.
- **Packaged Windows EXE 1.3.0:** launched packaged app with remote debugging;
  version 1.3.0, library API loaded and search/favs screens registered.
- **Android phone emulator (API 24):** 1.10.0 (code 15) installed over 1.9.0
  keeping data. SearchActivity showed 1,281 channels, filter chips
  (Favourites only / Language / Category / Quality / Source / Country /
  Reset); typing `news` produced **317 channels · 7,084 programmes** with TV
  Guide programme rows and channel cards; Category picker showed all
  categories. Settings → Favourites folders & custom groups opened
  CollectionsActivity; created folder “News” via dialog and opened folder in
  FavouritesActivity (Add favourites button, folder chips); Hide & reorder →
  Reorder channels showed ordered rows with ↑/↓ and Reset.
- **Android TV emulator (API 24):** 0.11.0 (code 12) installed over 0.10.0;
  WebView version 0.11.0 loaded search/favs replacement screens
  (`__vsSearchRegistered=true`). TV search via DOM input `news` produced 318
  channels and started guide scan (1,239 EPG channels); Favourites & Collections
  screen opened with All favourites / Hidden / Reorder sidebar.
- **LG webOS 0.11.0 IPK:** built with helper 0.11.0; minified overlay inside IPK
  contains Powerful Search / Favourites/Collections sections and metadata
  patches. Real TV `vistaar-tv` was not reachable on LAN during this release
  check; verify on TV when online.
- **Samsung Tizen 0.11.0 WGT:** built unsigned; overlay contains Powerful
  Search / library sections.
- **Phone data model:** M3U `tvg-country`, JSON country/language/type, top-level
  VOD JSON arrays now persist country/vod/fourK; cache version 3; legacy caches
  fall back to derived country/quality/VOD detection.

## Artifacts

| Platform | Version | Size (bytes) | SHA-256 |
|---|---|---:|---|
| Android phone APK | 1.10.0 (code 15) | 4,482,364 | `d6952a23e30b27c42245fa7c195b268f77877974b42a273e526da1e5bb46547b` |
| Windows desktop EXE | 1.3.0 | 122,111,240 | `c7d16d2e7b546fc50ab87b37d3675cc9b26607cdcd4c6c3af73302cb21095078` |
| Android TV APK | 0.11.0 (code 12) | 7,028,148 | `918158de3bfbbe207cf35bb1bf13431c7fac971bfd6f1d6363fd0049795e1b8f` |
| LG webOS IPK | 0.11.0 | 607,898 | `3799b80afb3d642d36113171d6de66b739a4fa63c35a9583f192f7afbb2a6344` |
| Samsung Tizen WGT (unsigned) | 0.11.0 | 798,051 | `44fb0a164b8b4c676fae4522785ba629f94241a21c18eaf045beddd72d8ce62f` |

## Release & repository
- Source pushed to GitHub and GitLab `luciferopensource/Lucifer-AstraX`
  (`main`, `0f5b150`): search/collections overlay, phone Search/Collections/
  Reorder, metadata parsing, README/screenshots/reports/manifest.
- GitHub release:
  `https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261224-023220`
  (all 5 artifacts + latest.json uploaded, previous 1.2.0 release pruned).
- Manifest mirrors verified HTTP 200:
  `https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/latest.json`
  and `https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json`
  (6,723 chars; android 1.10.0 / windows 1.3.0 / androidtv 0.11.0 / webos 0.11.0 / tizen 0.11.0).
- Telegram delivery: release note + phone/AndroidTV APKs + webOS IPK + Tizen
  WGT + 3 screenshots, message IDs 1500–1507 (Windows EXE over bot limit;
  release link supplied).

## Notes
- Old repository `luciferopensource/Lucifer-Open-Source` deletion remains blocked
  by the GitHub token lacking `delete_repo`/admin (HTTP 403). Delete manually at
  repo Settings → Danger Zone or provide a token with that scope.
- LG real TV was unreachable during this release's final verification; the
  webOS IPK uses the same verified overlay/helper build pipeline.
- Samsung Tizen WGT is unsigned; sign with your Samsung/Tizen certificate
  profile.
- Jio catch-up needs signed-in Jio tokens; generic catch-up URLs work.
