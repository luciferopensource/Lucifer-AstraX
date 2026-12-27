package com.luciferopensource.iptv.player;

import android.content.Context;
import android.graphics.Color;
import android.graphics.SurfaceTexture;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;

import com.luciferopensource.iptv.data.DiagLog;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import dev.jdtech.mpv.MPVLib;

/**
 * Real libmpv adapter backed by the bundled dev.jdtech.mpv:libmpv:0.5.1 AAR
 * (native libmpv + FFmpeg for arm64-v8a, armeabi-v7a, x86 and x86_64).
 * libmpv is a process-wide singleton, so instances are serialized through {@link MpvSupport#LOCK}.
 */
public final class MpvEngine implements PlaybackEngine, MPVLib.EventObserver, MPVLib.LogObserver, TextureView.SurfaceTextureListener {
    public static final String ENGINE_ID = "mpv";
    private static final String DEFAULT_UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 "
            + "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    private static final String VIDEO_OPT = "gpu";
    private static final String AUDIO_OPT = "audiotrack";
    private static MpvEngine sActive;

    private final Context appContext;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private TextureView textureView;
    private FrameLayout host;
    private Surface pendingSurface;
    private int surfaceWidth, surfaceHeight;
    private boolean attached;

    private Listener listener;
    private Request request;
    private boolean released;
    private boolean mpvReady;
    private boolean loadIssued;
    private String pendingUrl;
    private boolean started;
    private boolean fileLoaded;
    private boolean endedSent;
    private boolean playWhenReady = true;
    private boolean pausedProp;
    private boolean buffering = true;
    private boolean seekable;
    private long posMs = -1L;
    private long durMs = -1L;
    private long pendingSeekMs = -1L;
    private float volume = 1f;
    private float speed = 1f;
    private int aspectMode;
    private SubtitleStyle subtitleStyle;
    private String lastError = "";
    private int maxHeight, maxBitrate;
    private volatile List<TrackInfo> tracks = Collections.emptyList();
    private final List<String> loadErrors = new ArrayList<>();

    public MpvEngine(Context context) {
        appContext = context.getApplicationContext();
    }

    @Override public String id() { return ENGINE_ID; }
    @Override public String displayName() { return "mpv (libmpv)"; }

    @Override
    public View createView(Context context, ViewGroup parent) {
        host = (FrameLayout) parent;
        // TextureView composites inside the activity window, so the player controls
        // (top info, centre transport, bottom bar, popups) always stay above the video.
        textureView = new TextureView(context);
        // TextureView rejects background drawables; the black videoHost underneath stays visible.
        textureView.setSurfaceTextureListener(this);
        host.addView(textureView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
        return textureView;
    }

    private static float clamp(float v) { return v < 0f ? 0f : (v > 1f ? 1f : v); }

    private static long secondsToMs(Double seconds) {
        if (seconds == null) return -1L;
        double v = seconds;
        if (Double.isNaN(v) || Double.isInfinite(v) || v <= 0d) return -1L;
        return Math.round(v * 1000d);
    }

    private void setOpt(String name, String value) {
        try { MPVLib.setOptionString(name, value); } catch (Throwable ignored) { }
    }

    private void setStrProp(String prop, String value) {
        try { MPVLib.setPropertyString(prop, value); } catch (Throwable ignored) { }
    }

    private void setBoolProp(String prop, boolean value) {
        try { MPVLib.setPropertyBoolean(prop, value); } catch (Throwable ignored) { }
    }

    private void setDoubleProp(String prop, double value) {
        try { MPVLib.setPropertyDouble(prop, value); } catch (Throwable ignored) { }
    }

    private String prop(String name) {
        try { return MPVLib.getPropertyString(name); } catch (Throwable t) { return null; }
    }

    @Override
    public void prepare(Request req, Listener l) {
        request = req;
        listener = l;
        released = false;
        mpvReady = false;
        loadIssued = false;
        pendingUrl = req.url;
        started = false;
        fileLoaded = false;
        endedSent = false;
        playWhenReady = true;
        pausedProp = false;
        buffering = true;
        seekable = false;
        posMs = req.startPositionMs > 0 ? req.startPositionMs : -1L;
        durMs = -1L;
        pendingSeekMs = req.startPositionMs;
        volume = clamp(req.volume);
        speed = req.speed > 0f ? req.speed : 1f;
        lastError = "";
        tracks = Collections.emptyList();
        synchronized (loadErrors) { loadErrors.clear(); }

        synchronized (MpvSupport.LOCK) {
            if (sActive != null && sActive != this) {
                try { sActive.releaseInternal(); } catch (Throwable ignored) { }
            }
            sActive = this;
            try {
                File configDir = new File(appContext.getFilesDir(), "mpv");
                File cacheDir = new File(appContext.getCacheDir(), "mpv");
                if (!configDir.exists()) configDir.mkdirs();
                if (!cacheDir.exists()) cacheDir.mkdirs();

                MPVLib.create(appContext);

                setOpt("config", "no");
                setOpt("config-dir", configDir.getPath());
                setOpt("gpu-shader-cache-dir", new File(cacheDir, "shaders").getPath());
                setOpt("icc-cache-dir", cacheDir.getPath());
                setOpt("profile", "fast");
                setOpt("vo", VIDEO_OPT);
                setOpt("ao", AUDIO_OPT);
                setOpt("gpu-context", "android");
                setOpt("opengl-es", "yes");
                setOpt("hwdec", "mediacodec");
                setOpt("hwdec-codecs", "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1");
                setOpt("vid", "auto");
                setOpt("force-window", "no");
                setOpt("keep-open", "always");
                setOpt("save-position-on-quit", "no");
                setOpt("ytdl", "no");
                setOpt("osc", "no");
                setOpt("osd-level", "0");
                setOpt("input-default-bindings", "no");
                setOpt("input-vo-keyboard", "no");
                setOpt("cache", "yes");
                setOpt("cache-pause-initial", "yes");
                int bufSec = Math.max(5, req.bufferSeconds);
                setOpt("demuxer-readahead-secs", String.valueOf(bufSec));
                long maxBytes = Math.max(16L, Math.min(96L, bufSec * 2L)) * 1024L * 1024L;
                setOpt("demuxer-max-bytes", String.valueOf(maxBytes));
                setOpt("demuxer-max-back-bytes", String.valueOf(Math.min(maxBytes, 32L * 1024L * 1024L)));
                setOpt("sub-scale-with-window", "yes");
                setOpt("sub-use-margins", "no");
                setOpt("sub-font-size", "44");
                setOpt("audio-display", "no");

                // Stream headers (StreamBox cookies, Referer, custom UA) go through mpv's HTTP layer.
                String ua = null;
                List<String> headerFields = new ArrayList<>();
                if (req.headers != null) {
                    for (Map.Entry<String, String> e : req.headers.entrySet()) {
                        String k = e.getKey(), v = e.getValue();
                        if (k == null || v == null || k.trim().isEmpty()) continue;
                        String low = k.trim().toLowerCase(Locale.ROOT);
                        if (low.equals("user-agent")) { ua = v; continue; }
                        if (low.equals("host") || low.equals("content-length") || low.equals("connection")
                                || low.equals("accept-encoding") || low.equals("origin")) continue;
                        if (v.indexOf('\r') >= 0 || v.indexOf('\n') >= 0) continue;
                        headerFields.add(k.trim() + ": " + v.trim());
                    }
                }
                setOpt("user-agent", ua == null || ua.isEmpty() ? DEFAULT_UA : ua);
                if (!headerFields.isEmpty()) {
                    StringBuilder sb = new StringBuilder();
                    for (String f : headerFields) {
                        if (sb.length() > 0) sb.append(',');
                        sb.append(f.replace("\\", "\\\\").replace(",", "\\,"));
                    }
                    setOpt("http-header-fields", sb.toString());
                }

                MPVLib.init();
                mpvReady = true;
                MPVLib.addObserver(this);
                MPVLib.addLogObserver(this);

                observe("track-list", MPVLib.MPV_FORMAT_STRING);
                observe("paused-for-cache", MPVLib.MPV_FORMAT_FLAG);
                observe("eof-reached", MPVLib.MPV_FORMAT_FLAG);
                observe("seekable", MPVLib.MPV_FORMAT_FLAG);
                observe("time-pos", MPVLib.MPV_FORMAT_INT64);
                observe("duration", MPVLib.MPV_FORMAT_INT64);
                observe("demuxer-cache-time", MPVLib.MPV_FORMAT_INT64);
                observe("speed", MPVLib.MPV_FORMAT_DOUBLE);
                observe("pause", MPVLib.MPV_FORMAT_FLAG);

                setDoubleProp("volume", volume * 100.0);
                setBoolProp("mute", false);
                setDoubleProp("speed", (double) speed);
                applySubtitleProps();
                applyAspectProps(aspectMode);
                // Wait for the TextureView surface before issuing loadfile: a video-only stream
                // loaded with vid=no/no surface would otherwise fail with "No streams selected".
                attachIfReady();
                issueLoadIfReady();
            } catch (Throwable t) {
                lastError = "mpv init failed: " + t.getClass().getSimpleName()
                        + (t.getMessage() == null ? "" : " " + t.getMessage());
                DiagLog.log("mpv", lastError);
                mpvReady = false;
                MpvSupport.markUnavailable(lastError);
                if (listener != null) {
                    final Listener lsn = listener;
                    handler.post(() -> { if (!released && lsn != null) lsn.onError(this, lastError, false); });
                }
            }
        }
    }

    private void observe(String name, int format) {
        try { MPVLib.observeProperty(name, format); } catch (Throwable ignored) { }
    }

    private void attachIfReady() {
        if (!mpvReady || released || attached) return;
        if (pendingSurface == null || !pendingSurface.isValid()) return;
        try {
            MPVLib.attachSurface(pendingSurface);
            MPVLib.setOptionString("force-window", "yes");
            MPVLib.setOptionString("vo", VIDEO_OPT);
            MPVLib.setOptionString("vid", "auto");
            if (surfaceWidth > 0 && surfaceHeight > 0) {
                MPVLib.setPropertyString("android-surface-size", surfaceWidth + "x" + surfaceHeight);
            }
            attached = true;
        } catch (Throwable t) {
            DiagLog.log("mpv", "attachSurface failed: " + t.getClass().getSimpleName());
        }
        issueLoadIfReady();
    }

    /** Loads the pending URL exactly once, only after mpv has been initialized and the surface attached. */
    private void issueLoadIfReady() {
        if (released || !mpvReady || !attached || loadIssued) return;
        String u = pendingUrl;
        if (u == null || u.isEmpty()) return;
        loadIssued = true;
        try {
            MPVLib.command(new String[]{"loadfile", u, "replace"});
        } catch (Throwable t) {
            DiagLog.log("mpv", "loadfile failed: " + t.getClass().getSimpleName());
        }
    }

    private void detachSurfaceLocked() {
        if (!attached) return;
        try {
            MPVLib.setOptionString("vid", "no");
            MPVLib.setOptionString("vo", "null");
            MPVLib.setOptionString("force-window", "no");
            MPVLib.detachSurface();
        } catch (Throwable ignored) { }
        attached = false;
    }

    // ---- TextureView.SurfaceTextureListener (main thread) ----

    @Override
    public void onSurfaceTextureAvailable(@NonNull SurfaceTexture surfaceTexture, int width, int height) {
        pendingSurface = new Surface(surfaceTexture);
        surfaceWidth = width;
        surfaceHeight = height;
        synchronized (MpvSupport.LOCK) {
            if (!released) attachIfReady();
        }
    }

    @Override
    public void onSurfaceTextureSizeChanged(@NonNull SurfaceTexture surfaceTexture, int width, int height) {
        surfaceWidth = width;
        surfaceHeight = height;
        synchronized (MpvSupport.LOCK) {
            if (attached) {
                try { MPVLib.setPropertyString("android-surface-size", width + "x" + height); } catch (Throwable ignored) { }
            }
        }
    }

    @Override
    public boolean onSurfaceTextureDestroyed(@NonNull SurfaceTexture surfaceTexture) {
        synchronized (MpvSupport.LOCK) {
            detachSurfaceLocked();
            if (pendingSurface != null) {
                try { pendingSurface.release(); } catch (Throwable ignored) { }
                pendingSurface = null;
            }
        }
        return true;
    }

    @Override
    public void onSurfaceTextureUpdated(@NonNull SurfaceTexture surfaceTexture) { }

    // ---- MPVLib events (mpv event thread -> post to main) ----

    private void onMain(Runnable r) {
        handler.post(() -> {
            if (released) return;
            try { r.run(); } catch (Throwable ignored) { }
        });
    }

    @Override
    public void eventProperty(@NonNull String property) { }

    @Override
    public void eventProperty(@NonNull String property, String value) {
        if ("track-list".equals(property) && value != null) {
            final List<TrackInfo> parsed = parseTracks(value);
            tracks = parsed;
            onMain(() -> { if (listener != null) listener.onTracksChanged(this); });
        }
    }

    @Override
    public void eventProperty(@NonNull String property, boolean value) {
        switch (property) {
            case "paused-for-cache": {
                final boolean wasBuffering = buffering;
                buffering = value;
                onMain(() -> {
                    if (listener == null) return;
                    if (value) listener.onBuffering(this, true);
                    else if (started && wasBuffering) listener.onReady(this);
                });
                break;
            }
            case "eof-reached":
                if (value) {
                    onMain(() -> {
                        if (started && !endedSent) {
                            endedSent = true;
                            if (listener != null) listener.onEnded(this);
                        }
                    });
                }
                break;
            case "seekable":
                seekable = value;
                break;
            case "pause":
                pausedProp = value;
                break;
            default:
                break;
        }
    }

    @Override
    public void eventProperty(@NonNull String property, long value) {
        if ("time-pos".equals(property)) {
            if (value >= 0) posMs = value * 1000L;
        } else if ("duration".equals(property)) {
            durMs = value > 0 ? value * 1000L : -1L;
        }
    }

    @Override
    public void eventProperty(@NonNull String property, double value) {
        if ("time-pos".equals(property)) {
            if (value >= 0d) posMs = Math.round(value * 1000d);
        } else if ("duration".equals(property)) {
            durMs = value > 0d ? Math.round(value * 1000d) : -1L;
        } else if ("speed".equals(property)) {
            if (value > 0d) speed = (float) value;
        }
    }

    @Override
    public void event(int eventId) {
        if (eventId == MPVLib.MPV_EVENT_START_FILE) {
            synchronized (loadErrors) { loadErrors.clear(); }
            fileLoaded = false;
            started = false;
            endedSent = false;
            buffering = true;
            durMs = -1L;
        } else if (eventId == MPVLib.MPV_EVENT_FILE_LOADED) {
            fileLoaded = true;
            try {
                Boolean sk = MPVLib.getPropertyBoolean("seekable");
                seekable = sk != null && sk;
                durMs = secondsToMs(MPVLib.getPropertyDouble("duration"));
            } catch (Throwable ignored) { }
            if (pendingSeekMs > 0) {
                final long target = pendingSeekMs;
                pendingSeekMs = -1L;
                posMs = target;
                try {
                    MPVLib.command(new String[]{"seek", String.format(Locale.US, "%.3f", target / 1000.0), "absolute"});
                } catch (Throwable ignored) { }
            }
        } else if (eventId == MPVLib.MPV_EVENT_PLAYBACK_RESTART) {
            final boolean first = !started;
            started = true;
            onMain(() -> {
                if (first) {
                    buffering = false;
                    if (pendingSeekMs > 0) {
                        long target = pendingSeekMs;
                        pendingSeekMs = -1L;
                        posMs = target;
                        try {
                            MPVLib.command(new String[]{"seek", String.format(Locale.US, "%.3f", target / 1000.0), "absolute"});
                        } catch (Throwable ignored) { }
                    }
                    setBoolProp("pause", !playWhenReady);
                    if (listener != null) {
                        listener.onBuffering(this, false);
                        listener.onReady(this);
                        listener.onPlayingChanged(this, isPlaying());
                    }
                } else {
                    buffering = false;
                    if (listener != null) listener.onReady(this);
                }
            });
        } else if (eventId == MPVLib.MPV_EVENT_END_FILE) {
            final String err = firstLoadError();
            onMain(() -> {
                if (listener == null || endedSent) return;
                if (err != null) {
                    endedSent = true;
                    String msg = "mpv: " + err;
                    lastError = msg;
                    listener.onError(this, msg, looksNetwork(err));
                } else if (!started) {
                    endedSent = true;
                    lastError = "mpv: stream failed to open";
                    listener.onError(this, lastError, false);
                } else {
                    endedSent = true;
                    listener.onEnded(this);
                }
            });
        }
    }

    @Override
    public void logMessage(String prefix, int level, String text) {
        if (level > MPVLib.MPV_LOG_LEVEL_ERROR || text == null) return;
        String clean = sanitize(text);
        String p = prefix == null ? "" : prefix.trim();
        String line = p.isEmpty() ? clean : p + ": " + clean;
        if (line.length() > 180) line = line.substring(0, 180);
        synchronized (loadErrors) {
            loadErrors.add(line);
            while (loadErrors.size() > 4) loadErrors.remove(0);
        }
    }

    private String firstLoadError() {
        synchronized (loadErrors) {
            if (loadErrors.isEmpty()) return null;
            return loadErrors.get(loadErrors.size() - 1);
        }
    }

    private static String sanitize(String text) {
        String s = text.replaceAll("https?://\\S+", "<url>");
        s = s.replaceAll("[\\r\\n]+", " ").trim();
        return s;
    }

    private static boolean looksNetwork(String raw) {
        if (raw == null) return false;
        String m = raw.toLowerCase(Locale.ROOT);
        return m.contains("network") || m.contains("timeout") || m.contains("timed out")
                || m.contains("connect") || m.contains("offline") || m.contains("unreachable")
                || m.contains("socket") || m.contains("unknown host") || m.contains("unknownhost")
                || m.contains("resolve") || m.contains("econn") || m.contains("failed to open")
                && (m.contains("http") || m.contains("tcp"));
    }

    private List<TrackInfo> parseTracks(String json) {
        List<TrackInfo> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(json);
            int vN = 0, aN = 0, sN = 0;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String type = o.optString("type", "");
                int ours;
                if ("video".equals(type)) ours = TYPE_VIDEO;
                else if ("audio".equals(type)) ours = TYPE_AUDIO;
                else if ("sub".equals(type)) ours = TYPE_TEXT;
                else continue;
                if (ours == TYPE_VIDEO && o.optBoolean("albumart", false)) continue;
                int idNum = o.optInt("id", 0);
                if (idNum == 0) continue;
                String id = String.valueOf(idNum);
                String lang = o.optString("lang", "");
                String title = o.optString("title", "");
                boolean selected = o.optBoolean("selected", false);
                int h = o.optInt("demux-h", 0);
                String fallback = ours == TYPE_VIDEO ? "Video " + (++vN)
                        : ours == TYPE_AUDIO ? "Audio " + (++aN)
                        : "Subtitles " + (++sN);
                String label;
                if (ours == TYPE_VIDEO) {
                    label = h > 0 ? h + "p" : fallback;
                } else {
                    label = TrackLabels.label(title, lang, fallback);
                }
                String key = TrackLabels.audioKey(lang, title);
                out.add(new TrackInfo(ours, id, label, key, lang, title, h, selected));
            }
        } catch (Throwable ignored) { }
        return out;
    }

    private void refreshTracks() {
        if (!mpvReady || released) return;
        String tl = prop("track-list");
        if (tl == null || tl.isEmpty()) return;
        tracks = parseTracks(tl);
        if (listener != null) listener.onTracksChanged(this);
    }

    private void updateLocalSelected(int type, String id) {
        List<TrackInfo> cur = tracks;
        if (cur == null || cur.isEmpty()) return;
        List<TrackInfo> next = new ArrayList<>();
        for (TrackInfo t : cur) {
            if (t.type != type) { next.add(t); continue; }
            boolean sel = id != null && id.equals(t.id);
            next.add(new TrackInfo(t.type, t.id, t.label, t.key, t.language, t.title, t.height, sel));
        }
        tracks = next;
    }

    @Override
    public void release() {
        synchronized (MpvSupport.LOCK) {
            releaseInternal();
        }
    }

    private void releaseInternal() {
        if (released) return;
        released = true;
        if (mpvReady) {
            try { MPVLib.removeObserver(this); } catch (Throwable ignored) { }
            try { MPVLib.removeLogObserver(this); } catch (Throwable ignored) { }
            detachSurfaceLocked();
            try { MPVLib.destroy(); } catch (Throwable ignored) { }
            mpvReady = false;
        }
        if (sActive == this) sActive = null;
        listener = null;
        handler.removeCallbacksAndMessages(null);
    }

    // ---- transport ----

    @Override public void play() { setPlayWhenReady(true); }
    @Override public void pause() { setPlayWhenReady(false); }

    @Override
    public void setPlayWhenReady(boolean play) {
        playWhenReady = play;
        if (mpvReady) setBoolProp("pause", !play);
        if (listener != null) listener.onPlayingChanged(this, isPlaying());
    }

    @Override public boolean getPlayWhenReady() { return playWhenReady; }

    @Override
    public boolean isPlaying() {
        return mpvReady && !released && playWhenReady && started && !pausedProp && !buffering && !endedSent;
    }

    @Override public boolean isBuffering() { return buffering; }
    @Override public boolean isEnded() { return endedSent; }

    @Override
    public long getPosition() {
        if (posMs < 0 && mpvReady) {
            try {
                Double d = MPVLib.getPropertyDouble("time-pos");
                if (d != null) posMs = Math.round(d * 1000d);
            } catch (Throwable ignored) { }
        }
        return Math.max(0L, posMs);
    }

    @Override
    public long getDuration() {
        if (durMs <= 0 && mpvReady) {
            try { durMs = secondsToMs(MPVLib.getPropertyDouble("duration")); } catch (Throwable ignored) { }
        }
        return durMs > 0 ? durMs : -1L;
    }

    private boolean querySeekable() {
        if (seekable) return true;
        if (!mpvReady) return false;
        try {
            Boolean b = MPVLib.getPropertyBoolean("seekable");
            if (b != null && b) { seekable = true; return true; }
        } catch (Throwable ignored) { }
        return false;
    }

    @Override
    public boolean supportsSeek() {
        return querySeekable() && getDuration() > 0;
    }

    @Override public boolean isLive() { return !supportsSeek(); }

    @Override
    public void seekTo(long positionMs) {
        if (!mpvReady) return;
        long target = Math.max(0L, positionMs);
        long d = getDuration();
        if (d > 0) target = Math.min(d, target);
        posMs = target;
        endedSent = false;
        try {
            MPVLib.command(new String[]{"seek", String.format(Locale.US, "%.3f", target / 1000.0), "absolute"});
        } catch (Throwable ignored) { }
    }

    @Override
    public void setVolume(float v) {
        volume = clamp(v);
        if (mpvReady) setDoubleProp("volume", volume * 100.0);
    }

    @Override public float getVolume() { return volume; }

    @Override
    public void setSpeed(float s) {
        speed = s <= 0f ? 1f : s;
        if (mpvReady) setDoubleProp("speed", (double) speed);
    }

    @Override public float getSpeed() { return speed; }

    @Override
    public void applySubtitleStyle(SubtitleStyle style) {
        subtitleStyle = style == null ? null : style.copy();
        if (mpvReady) applySubtitleProps();
    }

    private void applySubtitleProps() {
        SubtitleStyle s = subtitleStyle == null ? new SubtitleStyle() : subtitleStyle;
        setDoubleProp("sub-delay", s.delayMs / 1000.0);
        String font = "sans-serif";
        if ("Serif".equals(s.font)) font = "serif";
        else if ("Monospace".equals(s.font)) font = "monospace";
        setStrProp("sub-font", font);
        setDoubleProp("sub-font-size", Math.max(12, Math.round(s.size * 1.45)));
        setBoolProp("sub-bold", s.bold);
        setStrProp("sub-color", s.mpvColor(s.color, s.textOpacity));
        setStrProp("sub-back-color", s.mpvColor(s.bgColor, s.bgOpacity));
        setStrProp("sub-border-color", s.mpvColor(s.outlineColor, s.outlineOpacity));
        setDoubleProp("sub-border-size", s.outline ? 2.2 : 0.0);
        setStrProp("sub-shadow-color", s.shadow ? "#000000A8" : "#00000000");
        setDoubleProp("sub-shadow-offset", s.shadow ? 2.5 : 0.0);
        setDoubleProp("sub-pos", 100.0 - Math.max(0, Math.min(60, s.bottomOffset * 0.45)));
        setStrProp("sub-ass-override", "force");
    }

    @Override
    public Map<String, String> streamMetadata() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("engine", "mpv (libmpv-android 0.5.1)");
        m.put("state", !mpvReady ? "not initialized" : (buffering ? "Buffering" : (pausedProp ? "Paused" : (started ? "Playing" : "Ready"))));
        m.put("live", supportsSeek() ? "no" : "yes");
        m.put("position", fmtMs(getPosition()));
        m.put("duration", getDuration() > 0 ? fmtMs(getDuration()) : "LIVE / unavailable");
        String vcodec = safeProp("video-codec", "");
        if (!vcodec.isEmpty()) m.put("videoCodec", vcodec);
        String w = safeProp("width", ""), h = safeProp("height", "");
        if (!w.isEmpty() && !h.isEmpty() && !"0".equals(w)) m.put("resolution", w + " × " + h);
        String vfr = safeProp("estimated-vf-fps", "");
        if (!vfr.isEmpty()) { try { m.put("frameRate", String.format(Locale.US, "%.2f fps", Double.parseDouble(vfr))); } catch (Exception ignored) { } }
        String acodec = safeProp("audio-codec", "");
        if (!acodec.isEmpty()) m.put("audioCodec", acodec);
        String aparams = safeProp("audio-params", "");
        if (!aparams.isEmpty()) m.put("audioParams", aparams);
        String ach = safeProp("audio-channels", "");
        if (!ach.isEmpty()) m.put("channels", ach);
        m.put("speed", String.format(Locale.US, "%.2fx", speed));
        m.put("subtitleDelay", (subtitleStyle == null ? 0 : subtitleStyle.delayMs) + " ms");
        switch (aspectMode) { case 0: m.put("aspect", "Stretch"); break; case 2: m.put("aspect", "Zoom"); break; case 3: m.put("aspect", "Wide"); break; default: m.put("aspect", "Fit"); }
        return m;
    }

    private static String fmtMs(long ms) {
        if (ms <= 0) return "0:00";
        long total = ms / 1000, h = total / 3600, m = (total % 3600) / 60, sec = total % 60;
        return h > 0 ? h + ":" + String.format(Locale.US, "%02d:%02d", m, sec) : m + ":" + String.format(Locale.US, "%02d", sec);
    }

    @Override
    public void applyAspect(int mode) {
        aspectMode = Math.max(0, Math.min(3, mode));
        if (mpvReady) applyAspectProps(aspectMode);
    }

    private void applyAspectProps(int mode) {
        switch (mode) {
            case 0: // stretch
                setOpt("keepaspect", "no"); setOpt("panscan", "0"); setOpt("video-zoom", "0"); setOpt("video-aspect-override", "no");
                break;
            case 2: // zoom / crop edges
                setOpt("keepaspect", "yes"); setOpt("panscan", "1.0"); setOpt("video-zoom", "0"); setOpt("video-aspect-override", "no");
                break;
            case 3: // wide 21:9
                setOpt("keepaspect", "yes"); setOpt("panscan", "0"); setOpt("video-zoom", "0"); setOpt("video-aspect-override", "21:9");
                break;
            default: // fit
                setOpt("keepaspect", "yes"); setOpt("panscan", "0"); setOpt("video-zoom", "0"); setOpt("video-aspect-override", "no");
                break;
        }
    }

    @Override
    public void setVideoLimit(int width, int height, int bitrate) {
        maxHeight = height;
        maxBitrate = bitrate;
    }

    @Override
    public void setAudioLanguageHint(String languageCode) {
        if (!mpvReady) return;
        if (languageCode != null && !languageCode.isEmpty()) setOpt("alang", languageCode);
    }

    @Override public List<TrackInfo> getTracks() { return tracks; }

    private static String propName(int type) {
        if (type == TYPE_AUDIO) return "aid";
        if (type == TYPE_TEXT) return "sid";
        return "vid";
    }

    @Override
    public void clearTrackOverride(int type) {
        if (!mpvReady) return;
        setStrProp(propName(type), "auto");
        updateLocalSelected(type, null);
        handler.postDelayed(this::refreshTracks, 200);
    }

    @Override
    public void selectTrack(int type, String trackId) {
        if (!mpvReady || trackId == null) return;
        setStrProp(propName(type), trackId);
        updateLocalSelected(type, trackId);
        handler.postDelayed(this::refreshTracks, 250);
    }

    @Override
    public void setTrackTypeDisabled(int type, boolean disabled) {
        if (!mpvReady) return;
        setStrProp(propName(type), disabled ? "no" : "auto");
        handler.postDelayed(this::refreshTracks, 250);
    }

    @Override
    public void setPreferredTextLanguage(String languageCode) {
        if (!mpvReady || languageCode == null || languageCode.isEmpty()) return;
        setOpt("slang", languageCode);
    }

    @Override
    public List<String> diagnosticLines() {
        List<String> out = new ArrayList<>();
        out.add("Engine: mpv / libmpv-android 0.5.1 (native AAR)");
        if (!mpvReady) {
            out.add("State: not initialized");
            out.add("Last error: " + (lastError.isEmpty() ? "none" : lastError));
            return out;
        }
        out.add("mpv version: " + safeProp("mpv-version", "—"));
        String ff = safeProp("ffmpeg-version", "—");
        if (ff.length() > 70) ff = ff.substring(0, 70) + "…";
        out.add("FFmpeg: " + ff);
        out.add("Video out: " + safeProp("current-vo", "—") + " · audio out: " + safeProp("current-ao", "—"));
        out.add("HW decode option: mediacodec");
        out.add("Video codec: " + safeProp("video-codec", "—"));
        out.add("Audio codec: " + safeProp("audio-codec", "—"));
        out.add("State: started=" + started + " · buffering=" + buffering
                + " · seekable=" + supportsSeek() + " · paused=" + pausedProp);
        int v = 0, a = 0, s = 0;
        for (TrackInfo t : tracks) {
            if (t.type == TYPE_VIDEO) v++;
            else if (t.type == TYPE_AUDIO) a++;
            else s++;
        }
        out.add("Tracks: " + v + " video · " + a + " audio · " + s + " text");
        out.add("Buffer target: " + (request == null ? "—" : request.bufferSeconds + "s"));
        out.add("Last error: " + (lastError.isEmpty() ? "none" : lastError));
        return out;
    }

    private String safeProp(String name, String fallback) {
        try {
            String v = MPVLib.getPropertyString(name);
            return v == null || v.isEmpty() ? fallback : v;
        } catch (Throwable t) {
            return fallback;
        }
    }
}
