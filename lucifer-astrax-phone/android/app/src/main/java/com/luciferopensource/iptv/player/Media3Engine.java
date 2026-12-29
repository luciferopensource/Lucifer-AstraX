package com.luciferopensource.iptv.player;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.text.Cue;
import androidx.media3.common.text.CueGroup;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager;
import androidx.media3.exoplayer.drm.FrameworkMediaDrm;
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.CaptionStyleCompat;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;

import com.luciferopensource.iptv.player.ClearKey;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** ExoPlayer / Media3 adapter. */
@UnstableApi
public final class Media3Engine implements PlaybackEngine {
    public static final String ENGINE_ID = "media3";
    private static final String UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 "
            + "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

    private final Context appContext;
    private final PlayerView playerView;
    private FrameLayout host;
    private ExoPlayer player;
    private Listener listener;
    private Tracks tracks;
    private boolean released;
    private float volume = 1f;
    private float speed = 1f;
    private int aspectMode;
    private Request request;
    private Player.Listener playerListener;
    private String lastError = "";
    private int maxWidth, maxHeight, maxBitrate;
    private TextView subOverlay;
    private final Handler cueHandler = new Handler(Looper.getMainLooper());
    private SubtitleStyle subtitleStyle = new SubtitleStyle();
    private Runnable pendingCueApply;
    private String pendingCueText = "";
    private volatile long measuredSpeedBps = 0L;

    private static final class MeteringDataSource implements DataSource {
        private final DataSource up;
        private final Media3Engine eng;
        private long windowStartMs;
        private long windowBytes;
        MeteringDataSource(DataSource up, Media3Engine eng) { this.up = up; this.eng = eng; }
        @Override public void addTransferListener(androidx.media3.datasource.TransferListener transferListener) { up.addTransferListener(transferListener); }
        @Override public long open(DataSpec dataSpec) throws IOException {
            long len = up.open(dataSpec);
            windowStartMs = android.os.SystemClock.elapsedRealtime();
            windowBytes = 0L;
            return len;
        }
        @Override public int read(byte[] buffer, int offset, int length) throws IOException {
            int n = up.read(buffer, offset, length);
            if (n > 0) {
                windowBytes += n;
                long now = android.os.SystemClock.elapsedRealtime();
                long dt = now - windowStartMs;
                if (dt >= 400L) {
                    long inst = windowBytes * 8000L / Math.max(1L, dt);
                    long prev = eng.measuredSpeedBps;
                    eng.measuredSpeedBps = prev <= 0 ? inst : (prev * 3 + inst) / 4;
                    windowBytes = 0L;
                    windowStartMs = now;
                }
            }
            return n;
        }
        @Override public Uri getUri() { return up.getUri(); }
        @Override public Map<String, List<String>> getResponseHeaders() { return up.getResponseHeaders(); }
        @Override public void close() throws IOException { up.close(); }
    }

    private static final class MeteringFactory implements DataSource.Factory {
        private final DataSource.Factory base;
        private final Media3Engine eng;
        MeteringFactory(DataSource.Factory base, Media3Engine eng) { this.base = base; this.eng = eng; }
        @Override public DataSource createDataSource() { return new MeteringDataSource(base.createDataSource(), eng); }
    }

    public Media3Engine(Context context) {
        appContext = context.getApplicationContext();
        playerView = new PlayerView(context);
        playerView.setUseController(false);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS);
        playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
        playerView.setBackgroundColor(Color.BLACK);
        styleSubtitles(playerView);
    }

    private void styleSubtitles(PlayerView pv) {
        try {
            SubtitleView sv = pv.getSubtitleView();
            if (sv == null) return;
            sv.setVisibility(View.GONE);
            sv.setStyle(new CaptionStyleCompat(Color.WHITE, Color.TRANSPARENT, Color.TRANSPARENT,
                    CaptionStyleCompat.EDGE_TYPE_OUTLINE, Color.BLACK, null));
            sv.setFixedTextSize(TypedValue.COMPLEX_UNIT_DIP, 18f);
            sv.setApplyEmbeddedStyles(true);
            sv.setApplyEmbeddedFontSizes(true);
        } catch (Exception ignored) { }
    }

    @Override public String id() { return ENGINE_ID; }
    @Override public String displayName() { return "Media3 (ExoPlayer)"; }

    @Override
    public View createView(Context context, ViewGroup parent) {
        host = (FrameLayout) parent;
        if (playerView.getParent() instanceof ViewGroup) {
            ((ViewGroup) playerView.getParent()).removeView(playerView);
        }
        host.addView(playerView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
        ensureSubtitleOverlay(host);
        return playerView;
    }

    private int dp(int v) { return Math.round(v * appContext.getResources().getDisplayMetrics().density); }

    private void ensureSubtitleOverlay(ViewGroup parent) {
        if (subOverlay != null) return;
        subOverlay = new TextView(appContext);
        subOverlay.setVisibility(View.GONE);
        subOverlay.setTextColor(Color.WHITE);
        subOverlay.setGravity(Gravity.CENTER);
        subOverlay.setPadding(dp(10), dp(2), dp(10), dp(3));
        subOverlay.setLineSpacing(0f, 1.12f);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        lp.bottomMargin = dp(subtitleStyle.bottomOffset + 46);
        parent.addView(subOverlay, lp);
        applyCueStyle();
    }

    private void applyCueStyle() {
        if (subOverlay == null) return;
        SubtitleStyle s = subtitleStyle == null ? new SubtitleStyle() : subtitleStyle;
        subOverlay.setTextColor(s.textColor());
        subOverlay.setTextSize(TypedValue.COMPLEX_UNIT_PX, Math.max(12, s.size));
        Typeface base = Typeface.DEFAULT;
        if ("Serif".equals(s.font)) base = Typeface.SERIF;
        else if ("Monospace".equals(s.font)) base = Typeface.MONOSPACE;
        else if ("Rounded".equals(s.font)) base = Typeface.create("sans-serif-medium", Typeface.NORMAL);
        subOverlay.setTypeface(base, s.bold ? Typeface.BOLD : Typeface.NORMAL);
        if (s.bgOpacity > 0) {
            GradientDrawable g = new GradientDrawable(); g.setColor(s.backgroundColor()); g.setCornerRadius(dp(4)); subOverlay.setBackground(g);
        } else subOverlay.setBackground(null);
        if (Build.VERSION.SDK_INT >= 28) {
            if (s.outline) subOverlay.setShadowLayer(2.2f, 0f, 0f, s.outlineColor());
            else if (s.shadow) subOverlay.setShadowLayer(3.5f, 0f, 3f, 0xCC000000);
            else subOverlay.setShadowLayer(0f, 0f, 0f, Color.TRANSPARENT);
        }
        if (subOverlay.getLayoutParams() instanceof FrameLayout.LayoutParams) {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) subOverlay.getLayoutParams();
            lp.bottomMargin = dp(Math.max(4, s.bottomOffset + 46));
            subOverlay.setLayoutParams(lp);
        }
    }

    @Override public void applySubtitleStyle(SubtitleStyle style) {
        subtitleStyle = style == null ? new SubtitleStyle() : style.copy();
        cueHandler.post(this::applyCueStyle);
    }

    private void queueCue(String text) {
        if (subOverlay == null) return;
        if (pendingCueApply != null) cueHandler.removeCallbacks(pendingCueApply);
        long delay = Math.max(0, subtitleStyle == null ? 0 : subtitleStyle.delayMs);
        pendingCueText = text == null ? "" : text;
        pendingCueApply = () -> {
            if (subOverlay == null) return;
            boolean empty = pendingCueText.trim().isEmpty();
            subOverlay.setText(empty ? "" : pendingCueText);
            subOverlay.setVisibility(empty ? View.GONE : View.VISIBLE);
        };
        if (delay <= 0) pendingCueApply.run(); else cueHandler.postDelayed(pendingCueApply, delay);
    }

    private static String cueText(CueGroup group) {
        if (group == null || group.cues == null || group.cues.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (Cue cue : group.cues) {
            if (cue == null) continue;
            String t = cue.text == null ? "" : cue.text.toString().replaceAll("<[^>]*>", "").trim();
            if (t.isEmpty()) continue;
            if (sb.length() > 0) sb.append('\n');
            sb.append(t);
        }
        return sb.toString();
    }

    private static String fmtMs(long ms) {
        if (ms <= 0) return "0:00";
        long total = ms / 1000, h = total / 3600, m = (total % 3600) / 60, sec = total % 60;
        return h > 0 ? h + ":" + String.format(Locale.US, "%02d:%02d", m, sec) : m + ":" + String.format(Locale.US, "%02d", sec);
    }

    private String aspectLabel() {
        switch (aspectMode) { case 0: return "Stretch"; case 2: return "Zoom"; case 3: return "Wide"; default: return "Fit"; }
    }

    @Override
    public Map<String, String> streamMetadata() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("engine", "Media3 / ExoPlayer 1.4.1");
        if (player == null) { m.put("state", "not created"); return m; }
        int st = player.getPlaybackState();
        m.put("state", st == Player.STATE_IDLE ? "Idle" : st == Player.STATE_BUFFERING ? "Buffering" : st == Player.STATE_READY ? (player.isPlaying() ? "Playing" : "Ready") : st == Player.STATE_ENDED ? "Ended" : String.valueOf(st));
        m.put("live", isLive() ? "yes" : "no");
        m.put("position", fmtMs(getPosition()));
        long d = getDuration();
        m.put("duration", d > 0 ? fmtMs(d) : "LIVE / unavailable");
        Format vf = player.getVideoFormat();
        VideoSize vs = player.getVideoSize();
        if (vf != null) {
            if (vf.codecs != null && !vf.codecs.isEmpty()) m.put("videoCodec", vf.codecs);
            if (vf.bitrate > 0) m.put("videoBitrate", (vf.bitrate / 1000) + " kbps");
            if (vf.frameRate > 0) m.put("frameRate", String.format(Locale.US, "%.2f fps", vf.frameRate));
            if (vf.width > 0 && vf.height > 0 && (vs.width <= 0 || vs.height <= 0)) m.put("resolution", vf.width + " × " + vf.height);
        }
        if (vs.width > 0 && vs.height > 0) m.put("resolution", vs.width + " × " + vs.height);
        Format af = player.getAudioFormat();
        if (af != null) {
            if (af.codecs != null && !af.codecs.isEmpty()) m.put("audioCodec", af.codecs);
            if (af.language != null && !af.language.isEmpty()) m.put("audioLanguage", af.language);
            if (af.channelCount > 0) m.put("channels", af.channelCount == 2 ? "Stereo (2)" : (af.channelCount == 1 ? "Mono" : af.channelCount + " channels"));
            if (af.sampleRate > 0) m.put("sampleRate", String.format(Locale.US, "%.1f kHz", af.sampleRate / 1000.0));
            if (af.bitrate > 0) m.put("audioBitrate", (af.bitrate / 1000) + " kbps");
        }
        int vc = 0, ac = 0, tc = 0;
        for (TrackInfo t : getTracks()) { if (t.type == TYPE_VIDEO) vc++; else if (t.type == TYPE_AUDIO) ac++; else tc++; }
        m.put("tracks", vc + " video · " + ac + " audio · " + tc + " text");
        m.put("speed", String.format(Locale.US, "%.2fx", speed));
        m.put("subtitleDelay", (subtitleStyle == null ? 0 : subtitleStyle.delayMs) + " ms");
        m.put("aspect", aspectLabel());
        return m;
    }

    private static int mapType(int type) {
        if (type == TYPE_AUDIO) return C.TRACK_TYPE_AUDIO;
        if (type == TYPE_TEXT) return C.TRACK_TYPE_TEXT;
        return C.TRACK_TYPE_VIDEO;
    }

    private static boolean isNetworkCode(int code) {
        return code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED
                || code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT
                || code == PlaybackException.ERROR_CODE_IO_UNSPECIFIED
                || code == PlaybackException.ERROR_CODE_TIMEOUT;
    }

    @Override
    public void prepare(Request req, Listener l) {
        request = req;
        listener = l;
        released = false;
        tracks = null;
        lastError = "";
        volume = clamp(req.volume);
        speed = req.speed > 0f ? req.speed : 1f;
        Map<String, String> headers = req.headers == null
                ? new LinkedHashMap<>() : new LinkedHashMap<>(req.headers);

        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent(UA)
                .setDefaultRequestProperties(headers)
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(20000)
                .setReadTimeoutMs(30000);

        DataSource.Factory upstream = http;
        String lowerUrl = req.url == null ? "" : req.url.toLowerCase(Locale.ROOT);
        if (lowerUrl.startsWith("file:") || lowerUrl.startsWith("content:") || lowerUrl.startsWith("asset:") || lowerUrl.startsWith("/")) {
            // Phase 4: offline downloads are local files - let Media3 pick the local data source.
            upstream = new DefaultDataSource.Factory(appContext, http);
        }
        if (req.token != null && !req.token.isEmpty()) {
            final String authToken = req.token;
            final String authHost = req.tokenHost == null ? "" : req.tokenHost.toLowerCase(Locale.ROOT);
            upstream = new ResolvingDataSource.Factory(http, new ResolvingDataSource.Resolver() {
                @Override public DataSpec resolveDataSpec(DataSpec dataSpec) {
                    Uri uri = dataSpec.uri;
                    String h = uri.getHost();
                    if (h == null || authHost.isEmpty()) return dataSpec;
                    // Jio's own CDN may hand variants/segments to a sibling *.jio.com host; the token is valid there too.
                    boolean sameHost = h.equalsIgnoreCase(authHost);
                    boolean jioFamily = authHost.endsWith(".jio.com") && h.toLowerCase(Locale.ROOT).endsWith(".jio.com");
                    if (!sameHost && !jioFamily) return dataSpec;
                    String raw = uri.toString();
                    Map<String, String> hdrs = new LinkedHashMap<>(dataSpec.httpRequestHeaders);
                    boolean changed = false;
                    if (!raw.contains("__hdnea__")) {
                        raw = raw + (raw.contains("?") ? "&" : "?") + "__hdnea__=" + authToken;
                        dataSpec = dataSpec.withUri(Uri.parse(raw));
                        changed = true;
                    }
                    String cookieKey = null;
                    for (String k : hdrs.keySet()) {
                        if (k.equalsIgnoreCase("Cookie")) { cookieKey = k; break; }
                    }
                    if (cookieKey == null) {
                        hdrs.put("Cookie", "__hdnea__=" + authToken);
                        changed = true;
                    } else if (!String.valueOf(hdrs.get(cookieKey)).contains("__hdnea__")) {
                        String old = hdrs.get(cookieKey);
                        hdrs.put(cookieKey, (old == null || old.trim().isEmpty() ? "" : old.replaceAll(";\\s*$", "") + "; ")
                                + "__hdnea__=" + authToken);
                        changed = true;
                    }
                    if (changed) dataSpec = dataSpec.withRequestHeaders(hdrs);
                    return dataSpec;
                }
            });
        }

        measuredSpeedBps = 0L;
        upstream = new MeteringFactory(upstream, this);
        DefaultMediaSourceFactory sources = new DefaultMediaSourceFactory(upstream);
        if (req.dash && req.clearKeys != null && !req.clearKeys.isEmpty()) {
            try {
                String license = ClearKey.licenseJson(req.clearKeys);
                LocalMediaDrmCallback callback = new LocalMediaDrmCallback(
                        license.getBytes(StandardCharsets.UTF_8));
                DefaultDrmSessionManager drm = new DefaultDrmSessionManager.Builder()
                        .setUuidAndExoMediaDrmProvider(C.CLEARKEY_UUID, FrameworkMediaDrm.DEFAULT_PROVIDER)
                        .setMultiSession(false)
                        .build(callback);
                sources.setDrmSessionManagerProvider(mediaItem -> drm);
            } catch (Exception e) {
                lastError = "ClearKey licence setup failed";
                if (listener != null) listener.onError(this, lastError, false);
                return;
            }
        }
        AudioAttributes attrs = new AudioAttributes.Builder()
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .setUsage(C.USAGE_MEDIA)
                .build();
        final ExoPlayer p = new ExoPlayer.Builder(appContext)
                .setMediaSourceFactory(sources)
                .setAudioAttributes(attrs, true)
                .setHandleAudioBecomingNoisy(true)
                .setLoadControl(buildLoadControl(req.bufferSeconds))
                .build();
        player = p;
        playerView.setPlayer(p);
        p.setVolume(volume);
        p.setPlaybackSpeed(speed);
        applyAspect(aspectMode);
        playerListener = new Player.Listener() {
            @Override public void onPlaybackStateChanged(int state) {
                if (p != player || released) return;
                if (state == Player.STATE_BUFFERING) {
                    if (listener != null) listener.onBuffering(Media3Engine.this, true);
                } else if (state == Player.STATE_READY) {
                    if (listener != null) {
                        listener.onBuffering(Media3Engine.this, false);
                        listener.onReady(Media3Engine.this);
                    }
                } else if (state == Player.STATE_ENDED) {
                    if (listener != null) listener.onEnded(Media3Engine.this);
                }
            }
            @Override public void onIsPlayingChanged(boolean isPlaying) {
                if (p != player || released) return;
                if (listener != null) listener.onPlayingChanged(Media3Engine.this, isPlaying);
            }
            @Override public void onTracksChanged(@NonNull Tracks t) {
                if (p != player || released) return;
                tracks = t;
                if (listener != null) listener.onTracksChanged(Media3Engine.this);
            }
            @Override public void onCues(@NonNull CueGroup cueGroup) {
                if (p != player || released) return;
                queueCue(cueText(cueGroup));
            }
            @Override public void onPlayerError(@NonNull PlaybackException error) {
                if (p != player || released) return;
                String m = error.getErrorCodeName();
                if (error.getMessage() != null) m += ": " + error.getMessage();
                lastError = m.length() > 240 ? m.substring(0, 240) : m;
                boolean network = isNetworkCode(error.errorCode) || looksNetwork(m);
                if (listener != null) listener.onError(Media3Engine.this, m, network);
            }
        };
        p.addListener(playerListener);
        MediaItem.Builder item = new MediaItem.Builder().setUri(Uri.parse(req.url));
        if (req.mimeType != null) item.setMimeType(req.mimeType);
        long start = req.startPositionMs > 0 ? req.startPositionMs : 0L;
        p.setMediaItem(item.build(), start);
        p.setPlayWhenReady(true);
        p.prepare();
    }

    private static boolean looksNetwork(String raw) {
        if (raw == null) return false;
        String m = raw.toLowerCase(Locale.ROOT);
        return m.contains("network") || m.contains("timeout") || m.contains("timed out")
                || m.contains("connect") || m.contains("offline") || m.contains("unreachable")
                || m.contains("socket") || m.contains("unknownhost") || m.contains("econn");
    }

    private static DefaultLoadControl buildLoadControl(int bufferSeconds) {
        int maxMs = Math.max(5, bufferSeconds) * 1000;
        int minMs = Math.min(15000, maxMs);
        int playMs = Math.min(2500, Math.max(1000, maxMs / 6));
        int afterMs = Math.min(5000, Math.max(1500, maxMs / 3));
        return new DefaultLoadControl.Builder()
                .setBufferDurationsMs(minMs, maxMs, playMs, afterMs)
                .setPrioritizeTimeOverSizeThresholds(true)
                .build();
    }

    @Override
    public void release() {
        if (released) return;
        released = true;
        if (player != null) {
            if (playerListener != null) player.removeListener(playerListener);
            player.release();
            player = null;
        }
        cueHandler.removeCallbacksAndMessages(null);
        pendingCueApply = null;
        playerView.setPlayer(null);
        tracks = null;
        listener = null;
    }

    @Override public void play() { if (player != null) player.play(); }
    @Override public void pause() { if (player != null) player.pause(); }
    @Override public void setPlayWhenReady(boolean play) { if (player != null) player.setPlayWhenReady(play); }
    @Override public boolean getPlayWhenReady() { return player != null && player.getPlayWhenReady(); }
    @Override public boolean isPlaying() { return player != null && player.isPlaying(); }

    @Override
    public boolean isBuffering() {
        return player != null && player.getPlaybackState() == Player.STATE_BUFFERING;
    }

    @Override
    public long bufferAheadMs() {
        try {
            if (player == null) return -1L;
            long ahead = player.getBufferedPosition() - player.getCurrentPosition();
            return ahead < 0 ? 0L : ahead;
        } catch (Exception e) { return -1L; }
    }

    @Override
    public long bandwidthEstimateBps() { return measuredSpeedBps; }

    @Override
    public boolean isEnded() {
        return player != null && player.getPlaybackState() == Player.STATE_ENDED;
    }

    @Override
    public long getPosition() {
        return player == null ? 0L : Math.max(0L, player.getCurrentPosition());
    }

    @Override
    public long getDuration() {
        if (player == null) return -1L;
        long d = player.getDuration();
        if (d <= 0 || d == C.TIME_UNSET) return -1L;
        return d;
    }

    @Override
    public boolean supportsSeek() {
        if (player == null) return false;
        try {
            if (player.isCurrentMediaItemLive()) return false;
        } catch (Exception ignored) { }
        return getDuration() > 0;
    }

    @Override public boolean isLive() { return !supportsSeek(); }

    @Override
    public void seekTo(long positionMs) {
        if (player == null) return;
        long target = Math.max(0L, positionMs);
        long d = getDuration();
        if (d > 0) target = Math.min(d, target);
        player.seekTo(target);
    }

    @Override
    public void setVolume(float v) {
        volume = clamp(v);
        if (player != null) player.setVolume(volume);
    }

    @Override public float getVolume() { return volume; }

    @Override
    public void setSpeed(float s) {
        speed = s <= 0f ? 1f : s;
        if (player != null) player.setPlaybackSpeed(speed);
    }

    @Override public float getSpeed() { return speed; }

    @Override
    public void applyAspect(int mode) {
        aspectMode = Math.max(0, Math.min(3, mode));
        if (playerView == null) return;
        int w = host == null ? 0 : host.getWidth();
        int h = host == null ? 0 : host.getHeight();
        if (aspectMode == 3) {
            float ratio = 21f / 9f;
            if (w > 0 && h > 0) {
                int vw = w, vh = Math.round(w / ratio);
                if (vh > h) { vh = h; vw = Math.round(h * ratio); }
                playerView.setLayoutParams(new FrameLayout.LayoutParams(vw, vh, Gravity.CENTER));
            } else playerView.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
            playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
        } else {
            playerView.setLayoutParams(new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
            playerView.setResizeMode(aspectMode == 0 ? AspectRatioFrameLayout.RESIZE_MODE_FILL : aspectMode == 1 ? AspectRatioFrameLayout.RESIZE_MODE_FIT : AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
        }
    }

    @Override
    public void setVideoLimit(int width, int height, int bitrate) {
        maxWidth = width;
        maxHeight = height;
        maxBitrate = bitrate;
        if (player == null) return;
        try {
            TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
            b.setMaxVideoSize(width, height).setMaxVideoBitrate(bitrate);
            player.setTrackSelectionParameters(b.build());
        } catch (Exception ignored) { }
    }

    @Override
    public void setAudioLanguageHint(String languageCode) { /* handled by PlayerActivity track preferences */ }

    @Override
    public List<TrackInfo> getTracks() {
        List<TrackInfo> out = new ArrayList<>();
        if (player == null) return out;
        Tracks t = player.getCurrentTracks();
        if (t == null) return out;
        List<Tracks.Group> groups = t.getGroups();
        int audioN = 0, textN = 0, videoN = 0;
        for (int gi = 0; gi < groups.size(); gi++) {
            Tracks.Group group = groups.get(gi);
            int type = group.getType();
            int ours = type == C.TRACK_TYPE_VIDEO ? TYPE_VIDEO
                    : type == C.TRACK_TYPE_AUDIO ? TYPE_AUDIO
                    : type == C.TRACK_TYPE_TEXT ? TYPE_TEXT : -1;
            if (ours < 0) continue;
            for (int ti = 0; ti < group.length; ti++) {
                // Video renderers may report support as "unknown" until the first frame;
                // keep every video track for quality selection, skip unsupported audio/text.
                if (ours != TYPE_VIDEO && !group.isTrackSupported(ti)) continue;
                Format f = group.getTrackFormat(ti);
                String fallback = ours == TYPE_VIDEO ? "Video " + (++videoN)
                        : ours == TYPE_AUDIO ? "Audio " + (++audioN)
                        : "Subtitles " + (++textN);
                String label;
                if (ours == TYPE_VIDEO) {
                    label = (f.height > 0 ? f.height + "p" : "Video")
                            + (f.codecs != null && !f.codecs.isEmpty() ? "  \u00b7  " + f.codecs : "");
                } else {
                    label = TrackLabels.media3Label(f, fallback);
                }
                out.add(new TrackInfo(ours, gi + ":" + ti, label, TrackLabels.media3Key(f),
                        f.language == null ? "" : f.language, f.label == null ? "" : f.label,
                        f.height, group.isTrackSelected(ti)));
            }
        }
        return out;
    }

    @Override
    public void clearTrackOverride(int type) {
        if (player == null) return;
        try {
            TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
            b.clearOverridesOfType(mapType(type));
            player.setTrackSelectionParameters(b.build());
        } catch (Exception ignored) { }
    }

    @Override
    public void selectTrack(int type, String trackId) {
        if (player == null || trackId == null) return;
        try {
            String[] parts = trackId.split(":");
            if (parts.length != 2) return;
            int gi = Integer.parseInt(parts[0]), ti = Integer.parseInt(parts[1]);
            Tracks t = player.getCurrentTracks();
            if (t == null) return;
            List<Tracks.Group> groups = t.getGroups();
            if (gi < 0 || gi >= groups.size()) return;
            Tracks.Group group = groups.get(gi);
            if (ti < 0 || ti >= group.length) return;
            int mt = mapType(type);
            TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
            b.setTrackTypeDisabled(mt, false);
            b.setOverrideForType(new TrackSelectionOverride(group.getMediaTrackGroup(), ti));
            player.setTrackSelectionParameters(b.build());
        } catch (Exception ignored) { }
    }

    @Override
    public void setTrackTypeDisabled(int type, boolean disabled) {
        if (player == null) return;
        try {
            TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
            b.setTrackTypeDisabled(mapType(type), disabled);
            player.setTrackSelectionParameters(b.build());
        } catch (Exception ignored) { }
    }

    @Override
    public void setPreferredTextLanguage(String languageCode) {
        if (player == null || languageCode == null || languageCode.isEmpty()) return;
        try {
            TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
            b.setPreferredTextLanguage(languageCode);
            player.setTrackSelectionParameters(b.build());
        } catch (Exception ignored) { }
    }

    @Override
    public List<String> diagnosticLines() {
        List<String> out = new ArrayList<>();
        out.add("Engine: Media3 / ExoPlayer 1.4.1");
        if (player == null) {
            out.add("State: not created");
            return out;
        }
        int st = player.getPlaybackState();
        String stateName;
        if (st == Player.STATE_IDLE) stateName = "IDLE";
        else if (st == Player.STATE_BUFFERING) stateName = "BUFFERING";
        else if (st == Player.STATE_READY) stateName = "READY";
        else if (st == Player.STATE_ENDED) stateName = "ENDED";
        else stateName = String.valueOf(st);
        out.add("State: " + stateName + " · playing=" + player.isPlaying()
                + " · buffering=" + isBuffering());
        Format vf = player.getVideoFormat();
        Format af = player.getAudioFormat();
        VideoSize vs = player.getVideoSize();
        out.add("Video: " + (vs.width > 0 ? vs.width + "x" + vs.height : "—")
                + (vf != null && vf.codecs != null ? " · " + vf.codecs : ""));
        out.add("Audio: " + (af != null ? (af.codecs != null ? af.codecs : "track")
                + (af.language != null ? " · " + af.language : "") : "—"));
        int v = 0, a = 0, t = 0;
        for (TrackInfo ti : getTracks()) {
            if (ti.type == TYPE_VIDEO) v++;
            else if (ti.type == TYPE_AUDIO) a++;
            else t++;
        }
        out.add("Tracks: " + v + " video · " + a + " audio · " + t + " text");
        try {
            Tracks cur = player.getCurrentTracks();
            StringBuilder raw = new StringBuilder("Track groups:");
            for (int gi = 0; gi < cur.getGroups().size(); gi++) {
                Tracks.Group g = cur.getGroups().get(gi);
                int sup = 0;
                for (int ti = 0; ti < g.length; ti++) if (g.isTrackSupported(ti)) sup++;
                raw.append(" [type=").append(g.getType()).append(" len=").append(g.length)
                        .append(" sup=").append(sup).append(" sel=").append(g.isSelected() ? "y" : "n").append("]");
            }
            out.add(raw.toString());
        } catch (Exception ignored) { }
        out.add("Buffer target: " + (request == null ? "—" : request.bufferSeconds + "s"));
        if (maxHeight > 0) out.add("Mobile quality cap: " + maxHeight + "p " + maxBitrate + " bps");
        out.add("Last error: " + (lastError.isEmpty() ? "none" : lastError));
        return out;
    }

    private static float clamp(float v) {
        return v < 0f ? 0f : (v > 1f ? 1f : v);
    }
}
