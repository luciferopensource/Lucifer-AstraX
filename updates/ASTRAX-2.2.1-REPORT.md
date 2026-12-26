# Lucifer AstraX — Phone 2.2.1 (code 38) Audio Language Fix Report

**Release:** `updates-20261226-131057` · https://github.com/luciferopensource/Lucifer-AstraX/releases/tag/updates-20261226-131057  
**Platform versions:** Android phone **2.2.1 (code 38)** · Windows desktop **2.1.19** (unchanged) · Android TV / LG webOS / Samsung Tizen **0.13.18** (unchanged)  
**Date:** 2026-12-26

---

## 1. Reported problem

- Multi-audio channel (e.g. **Cartoon Network HD+ Hindi**) opened with the saved audio language (Hindi) selected, but **no audio came**; tapping **English** and then **Hindi** in the Audio track dialog made Hindi audio work.
- Same class of issue could affect any multi-language HLS/DASH channel after selecting and saving a non-default audio language.

## 2. What was wrong (code review)

The saved audio override was applied once and then skipped while only the preference string stayed the same — even when the player's available track groups changed during startup / live manifest updates (HLS/DASH multi-audio groups arriving or refreshing). A stale `TrackSelectionOverride` pointing at a group that is no longer in the current track list can make Media3 select **no audio track** (video plays, audio silent) until the user manually re-selects a track. Related weaknesses:

1. `applyTrackPreferences()` only compared `channel|quality|cap|captions|audioPref|subPref|engineId`, not the actual track-list structure. If the first list was partial or changed, the saved audio selection was not re-applied.
2. If the saved audio key did not exactly match the current track's `language|title` key (different engine key format, e.g. Media3 `it|Italian` vs mpv `it|`, or a re-labelled rendition), the code **did nothing** for audio (could leave auto/default or a stale override) instead of clearing/re-trying.
3. Re-applying at first READY set the same `TrackSelectionParameters`; Media3 returns early when parameters are equal, so a silent audio renderer was not forced to re-select. (The user's manual English → Hindi sequence created a real parameter change, which is why it recovered.)
4. The first apply happened too early on the initial track callback; there was no forced refresh once the player reached READY with the fully resolved track groups.

The exact Cartoon Network/Jio stream was not available in the test environment, so the fix targets this whole class of initial audio-language application bugs and was verified on a real multi-audio HLS stream.

## 3. Fix (phone only, `PlayerActivity.java`)

- **First READY re-apply:** `readyPrefsApplied` flag; the first `onReady` calls `applyTrackPreferences(true)` so saved choices are applied on the fully resolved track list, later READY events use the normal signature check.
- **Track-structure aware signature:** `applyTrackPreferences` now hashes the current `TrackInfo` structure (`type:id:key:height` for every track, excluding selected flags) together with the preference signature. Any change in available track groups re-applies video/audio/subtitle preferences; no loop because selection changes don't alter the structure signature.
- **Stale override safety:** if a saved audio preference matches no current track, the audio override is explicitly cleared and the automatic audio hint is set, so audio is never blocked by a vanished group; once the saved track appears in a later track list, the fingerprint change re-applies it.
- **Real re-selection:** when a saved audio track matches, the audio override is cleared first and then set again (`clearTrackOverride(AUDIO)` → `selectTrack(AUDIO, id)`), so the forced READY re-apply is a genuine parameter change for Media3 (and `aid=auto` → `aid=<id>` for mpv). A silent renderer is thereby reset on first open.
- **Robust matching (`findAudioTrack`):** exact `language|title` key first; then language-code fallback (`hi` matches `hin`, `it` matches `ita`, etc.) and title fallback. This matches old/current preferences across Media3 and mpv key formats and re-labelled renditions.
- **Diagnostics log:** `audio pref <key> -> <label> [id]` or `audio pref <key> not found in N tracks, using auto` is written to the in-app diagnostics log for troubleshooting.
- **Audio dialog Auto / default:** keeps the composite signature in sync after clearing the audio override.
- Version bump: **2.2.1 (versionCode 38)**.

No changes to the engines' playback code, other platforms, desktop/TV packages, package ID, signing key or user data.

## 4. Verification (signed release APK, 2.2.1)

Test stream: real **multi-audio HLS** with two audio renditions — English (`en`, default) and Italian (`it`) — from Unified Streaming "Tears of Steel multi-lang" test content, relayed through the local test server so the emulator only talks to `10.0.2.2`.

### API 24 (Android 7.0 x86) — Media3 (Auto)
- Multi-audio HLS opened; Audio dialog listed `Auto / default | English ✓ | Italian`. Diagnostics: `Audio: mp4a.40.2 · en`, `Tracks: 9 video · 2 audio`, audio groups `sel=y` (English) / `sel=n` (Italian).
- Selected **Italian** in the dialog; pref saved per channel as `{"testmultiaudio01":"it|Italian"}`; dialog then showed `Italian ✓`, diagnostics `Audio: mp4a.40.2 · it`, groups `sel=n` / `sel=y`.
- Exited, force-stopped and **reopened the channel fresh** (dismissed the VOD resume prompt with Start over): on **first open** the Audio dialog already showed `English | Italian ✓`; diagnostics: `Audio: mp4a.40.2 · it`, groups `[audio en sel=n] [audio it sel=y]`, `State: READY`; no crash, no error.
- Manual **English → Italian** switching worked both ways and persisted (`it|Italian`), confirming the normal flow is unchanged.
- **VOD core regression suite on the final 2.2.1 APK: 41/41 PASS** (layout, seek bars, dialogs, quality/audio/subtitles/aspect, centre controls, speaker tap/long-press popup, hardware volume keys + mute, D-pad, M, vertical volume swipe, horizontal swipe seek both directions, double-tap seek both sides, keyboard arrows, single-tap controls toggle, Space play/pause).

### API 28 (Android 9 x86) — mpv engine
- Forced `playerEngine=mpv`, opened the same multi-audio HLS: diagnostics `Active engine: mpv (libmpv)`, `Stream: HLS`, `audio out: audiotrack`, H.264 + AAC, `Tracks: 5 video · 2 audio`, Audio dialog `English ✓ | Italian`.
- Selected **Italian** in mpv (pref saved as `{"testmultiaudio01":"it|"}` — note mpv key has no title label, which the exact-key logic would have missed before the language fallback), exited and reopened fresh: on first open the Audio dialog showed `Italian ✓`, mpv active with 2 audio tracks; server log showed the Italian audio playlist/segments being fetched after the initial probe.
- Confirms cross-engine saved audio preferences work (`it|Italian` ↔ `it|`) and the fix does not regress mpv playback.

### Notes / limits
- The specific Cartoon Network HD+ Hindi service feed was not reachable from the test environment; verification used another real multi-audio HLS stream with an English default and a non-default second language, reproducing the same selection path. The fix covers saved-language apply on first READY, track-group changes, key-format mismatch and silent-renderer reset.
- Physical phone/ARM hardware and mouse wheel remain untested here as in the 2.2.0 report. No app crash (FATAL/ANR) occurred during the 2.2.1 suites. Emulators and test servers were shut down after testing.
- Android 7.x still uses Media3 only; mpv remains Android 8.0+.

## 5. Artifact

- **File:** `Lucifer-AstraX-Phone.apk` (release, signed; build output `lucifer-astrax-phone/android/app/build/outputs/apk/release/app-release.apk`)
- **Version:** 2.2.1 (versionCode 38), package `com.luciferopensource.iptv`
- **Size:** 48,801,941 bytes
- **SHA-256:** `cfebabe0459b8a3d5f17fe9f573a8c76221c4a8b94f4d9ee8b26fb2a67133f674`
- **Signing:** APK Signature Scheme v2, same certificate (`1e3fcd0633f3f9a2e8c9b83dce596a3ecb459708b5955db3c049982319fcb9b4`).
- **Published manifest:** https://github.com/luciferopensource/Lucifer-AstraX/releases/latest/download/latest.json
- Other artifacts unchanged: Desktop 2.1.19, Android TV 0.13.18, webOS 0.13.18, Tizen 0.13.18.
