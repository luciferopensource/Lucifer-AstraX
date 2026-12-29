package com.luciferopensource.iptv.player;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;

import java.util.List;
import java.util.Map;

/**
 * Engine-agnostic playback contract used by the player screen.
 * Adapters: {@link Media3Engine} (ExoPlayer) and {@link MpvEngine} (libmpv).
 */
public interface PlaybackEngine {
    int TYPE_VIDEO = 0;
    int TYPE_AUDIO = 1;
    int TYPE_TEXT = 2;

    String id();
    String displayName();

    /** Creates the engine's video view and attaches it to the supplied host. */
    View createView(Context context, ViewGroup host);

    void prepare(Request request, Listener listener);
    void release();

    void play();
    void pause();
    void setPlayWhenReady(boolean play);
    boolean getPlayWhenReady();
    boolean isPlaying();
    boolean isBuffering();
    boolean isEnded();
    /** True when the current stream is not seekable (live / unknown duration). */
    boolean isLive();
    boolean supportsSeek();
    long getPosition();
    /** Duration in ms, or -1 when unknown / live. */
    long getDuration();
    void seekTo(long positionMs);

    void setVolume(float volume);
    float getVolume();
    void setSpeed(float speed);
    float getSpeed();

    /** 0 Fit, 1 Fill, 2 Zoom, 3 force 16:9, 4 force 4:3. */
    void applyAspect(int mode);

    void setVideoLimit(int width, int height, int maxBitrate);
    void setAudioLanguageHint(String languageCode);

    List<TrackInfo> getTracks();
    void clearTrackOverride(int type);
    void selectTrack(int type, String trackId);
    void setTrackTypeDisabled(int type, boolean disabled);
    void setPreferredTextLanguage(String languageCode);

    /** Apply user subtitle appearance/timing (engine maps what it supports). */
    void applySubtitleStyle(SubtitleStyle style);

    /** Real stream/engine metadata for the Stream Info panel (never hard-coded values). */
    Map<String, String> streamMetadata();

    /** Real, human-readable diagnostic lines for the diagnostics dialog (never fake data). */
    List<String> diagnosticLines();

    /** Buffered media ahead of the current position in ms, or -1 when the engine cannot report it. */
    default long bufferAheadMs() { return -1L; }

    /** Measured download throughput in bits per second, or 0 when unknown. */
    default long bandwidthEstimateBps() { return 0L; }

    interface Listener {
        void onReady(PlaybackEngine engine);
        void onBuffering(PlaybackEngine engine, boolean buffering);
        void onEnded(PlaybackEngine engine);
        void onError(PlaybackEngine engine, String message, boolean network);
        void onTracksChanged(PlaybackEngine engine);
        void onPlayingChanged(PlaybackEngine engine, boolean playing);
    }

    final class Request {
        public String url;
        public String mimeType;
        public Map<String, String> headers;
        public String token;
        public String tokenHost;
        public Map<String, String> clearKeys;
        public String licenseUrl;
        public boolean dash;
        public long startPositionMs = -1L;
        public float speed = 1f;
        public float volume = 1f;
        public int bufferSeconds = 30;
        public int mobileCapHeight = 0;
    }

    final class TrackInfo {
        public final int type;
        public final String id;
        public final String label;
        public final String key;
        public final String language;
        public final String title;
        public final int height;
        public final boolean selected;

        public TrackInfo(int type, String id, String label, String key, String language,
                         String title, int height, boolean selected) {
            this.type = type;
            this.id = id;
            this.label = label;
            this.key = key;
            this.language = language;
            this.title = title;
            this.height = height;
            this.selected = selected;
        }
    }
}
