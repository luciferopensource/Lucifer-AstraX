package com.luciferopensource.iptv;

import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Rational;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager;
import androidx.media3.exoplayer.drm.FrameworkMediaDrm;
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.CaptionStyleCompat;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;

import com.bumptech.glide.Glide;
import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.DiagLog;
import com.luciferopensource.iptv.data.DvrRecorder;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.NetworkPolicy;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.data.StreamRef;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.player.ClearKey;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.ReminderUi;
import com.luciferopensource.iptv.ui.Ui;

import java.io.IOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

@UnstableApi
public class PlayerActivity extends BaseActivity {
    public static final String EXTRA_ID = "channel_id";
    public static final String EXTRA_IDS = "channel_ids";
    public static final String EXTRA_INDEX = "channel_index";
    public static final String EXTRA_CATCHUP_URL = "catchup_url";
    public static final String EXTRA_CATCHUP_TITLE = "catchup_title";
    private static final String ACTION_PIP_TOGGLE = "com.luciferopensource.iptv.action.PIP_TOGGLE";
    private static final String ACTION_PIP_CLOSE = "com.luciferopensource.iptv.action.PIP_CLOSE";
    private static final int VOD_MIN_MS = 180000;
    private static final String[] ASPECT_LABELS = {"Fit", "Fill", "Zoom", "16:9", "4:3"};
    private static final int[] BUFFER_OPTIONS = {15, 30, 45, 60};
    private static final String UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 "
            + "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    private static final Pattern HDNEA = Pattern.compile("(?:^|[?&])__hdnea__=([^&#]+)");
    private static final int MAX_REDIRECTS = 6;

    private FrameLayout root;
    private PlayerView playerView;
    private ExoPlayer player;
    private View touchCatcher;
    private LinearLayout topBar, bottomBar, controlsOne, controlsTwo, controlsHost;
    private final List<View> controlButtons = new ArrayList<>();
    private TextView title, meta, current, duration, liveBadge, errorText, epgNowNext, sleepChip;
    private TextView reconnectBanner, gestureBubble, tapIndicator;
    private ImageView logo, playPause, mute, fullscreenIcon, favIcon, watchLaterIcon;
    private SeekBar seekBar;
    private ProgressBar loading;
    private LinearLayout errorBox;
    private Channel channel;
    private List<String> ids = new ArrayList<>();
    private int index;
    private boolean fullscreen;
    private boolean muted;
    private boolean userSeeking;
    private int aspectMode;
    private String lastError = "";
    private boolean controlsShown = true;
    private boolean inPip;
    private View pipControl;
    private View subtitlesControl;
    private View sleepControl;
    private View recordControl;
    private View downloadControl;
    private DvrRecorder dvrRecorder;
    private boolean dvrRecording;
    private boolean vodDownloading;
    private int transferSeq;
    private boolean capNoticeShown;

    // Gestures, brightness / volume swipe and double-tap seek.
    private GestureDetector gestureDetector;
    private float gestureStartX, gestureStartY, gestureStartBrightness;
    private int gestureStartVolume;
    private int gestureMode; // 0 none, 1 brightness, 2 volume
    private boolean gestureMoved;
    private float touchSlop;
    private final Runnable hideTapIndicator = () -> { if (tapIndicator != null) tapIndicator.animate().alpha(0f).setDuration(220).start(); };
    private final Runnable hideGestureBubble = () -> { if (gestureBubble != null) gestureBubble.animate().alpha(0f).setDuration(220).start(); };

    // Sleep timer.
    private long sleepAt;
    private long sleepShownMinute = -1;
    private int sleepChoiceMinutes;

    // Auto-reconnect and buffer state.
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean networkAvailable = true;
    private boolean reconnectPending;
    private boolean reconnectWaiting;
    private int reconnectAttempts;
    private Runnable reconnectRunnable;
    private long stallSince;
    private long reconnectShownAt;

    // VOD resume / Continue watching.
    private String vodKey = "";
    private String catchupResumeKey = "";
    private boolean resumePrompted;
    private boolean resumingVod;
    private long lastVodSaveAt;

    private SeekBar volumeBar;
    private TextView volumePct;
    private ImageView volumeIcon;
    private int playerVolume = 100;
    private int lastVolume = 100;
    private long lastVolumeKeyAt;
    private List<EpgRepository.Program> epgPrograms;
    private long epgFetchedAt;
    private int epgGeneration;
    private long lastReminderCheck;
    private boolean resumed;
    private boolean catchupSession;
    private static final class StreamCandidate {
        final String sourceId, sourceName;
        final StreamRef ref;
        StreamCandidate(String sid, String name, StreamRef r) { sourceId = sid; sourceName = name; ref = r; }
    }
    private final List<StreamCandidate> candidates = new ArrayList<>();
    private int candidateIndex = -1;
    private StreamCandidate currentCandidate;
    private String candidateChannelId = "";
    private boolean candidateReadyReported;
    private boolean failoverDialogShown;
    private String tracksSig = "";

    private final AtomicInteger playGeneration = new AtomicInteger();
    private final OkHttpClient licenseHttp = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .build();
    private final OkHttpClient preflightHttp = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .build();

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable progress = new Runnable() {
        @Override public void run() {
            updateProgress();
            tickEpgAndReminders();
            handler.postDelayed(this, 500);
        }
    };
    private final Runnable hide = () -> setControlsVisible(false);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        playerVolume = prefs.playerVolume();
        lastVolume = prefs.playerLastVolume();
        muted = prefs.playerMuted();
        aspectMode = prefs.playerAspect();

        ids = getIntent().getStringArrayListExtra(EXTRA_IDS);
        if (ids == null) ids = new ArrayList<>();
        index = getIntent().getIntExtra(EXTRA_INDEX, 0);
        String id = getIntent().getStringExtra(EXTRA_ID);
        channel = repo().find(id);
        if (channel == null) { finish(); return; }
        String catchupUrl = getIntent().getStringExtra(EXTRA_CATCHUP_URL);
        if (catchupUrl != null && !catchupUrl.isEmpty()) {
            StreamRef baseRef = channel.primaryStream();
            String titleExtra = getIntent().getStringExtra(EXTRA_CATCHUP_TITLE);
            String wrapName = titleExtra == null || titleExtra.isEmpty()
                    ? channel.name + " · Catch-up" : titleExtra;
            Map<String, StreamRef> wrapped = new LinkedHashMap<>();
            wrapped.put("catchup", new StreamRef("catchup", catchupUrl,
                    catchupUrl.toLowerCase(Locale.ROOT).contains(".mpd") ? "dash" : "hls",
                    baseRef == null ? Collections.<String, String>emptyMap() : baseRef.headers,
                    baseRef == null ? Collections.<String, String>emptyMap() : baseRef.clearKeys,
                    baseRef == null ? "" : baseRef.licenseUrl));
            channel = new Channel(channel.id, wrapName, channel.logo, channel.category,
                    channel.language, channel.hd,
                    new LinkedHashSet<>(Collections.singleton("catchup")), wrapped,
                    "", "", 0, "");
            catchupSession = true;
            catchupResumeKey = "__catchup__:" + channel.id + ":" + Integer.toHexString(catchupUrl.hashCode());
            ids = new ArrayList<>();
            ids.add(channel.id);
            index = 0;
        }
        if (ids.isEmpty()) ids.add(channel.id);
        if (index < 0 || index >= ids.size() || !ids.get(index).equals(channel.id)) {
            index = Math.max(0, ids.indexOf(channel.id));
        }
        vodKey = catchupResumeKey.isEmpty() ? channel.id : catchupResumeKey;

        touchSlop = android.view.ViewConfiguration.get(this).getScaledTouchSlop();
        gestureDetector = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(@NonNull MotionEvent e) { return true; }
            @Override public boolean onSingleTapConfirmed(@NonNull MotionEvent e) { toggleControls(); return true; }
            @Override public boolean onDoubleTap(@NonNull MotionEvent e) {
                float w = Math.max(1f, root == null ? 1f : root.getWidth());
                float x = e.getX();
                if (x < w * 0.4f) seekRelative(-10000L, Gravity.START);
                else if (x > w * 0.6f) seekRelative(10000L, Gravity.END);
                else { togglePlay(); showTapIndicator("Play / Pause", Gravity.CENTER); }
                return true;
            }
        });

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        playerView = new PlayerView(this);
        playerView.setUseController(false);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS);
        playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
        playerView.setBackgroundColor(Color.BLACK);
        root.addView(playerView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
        styleSubtitles(playerView);
        root.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> applyAspectMode(false));

        touchCatcher = new View(this);
        touchCatcher.setBackgroundColor(Color.TRANSPARENT);
        touchCatcher.setOnTouchListener(new View.OnTouchListener() {
            @Override public boolean onTouch(View v, MotionEvent event) {
                gestureDetector.onTouchEvent(event);
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        gestureStartX = event.getX();
                        gestureStartY = event.getY();
                        gestureStartVolume = playerVolume;
                        gestureStartBrightness = currentScreenBrightness();
                        gestureMode = 0;
                        gestureMoved = false;
                        break;
                    case MotionEvent.ACTION_MOVE: {
                        float dx = event.getX() - gestureStartX;
                        float dy = event.getY() - gestureStartY;
                        float adx = Math.abs(dx), ady = Math.abs(dy);
                        if (gestureMode == 0) {
                            if (ady > touchSlop * 1.4f && ady > adx * 1.15f) {
                                float w = Math.max(1f, v.getWidth());
                                gestureMode = gestureStartX < w * 0.5f ? 1 : 2;
                                gestureMoved = true;
                            } else if (adx > touchSlop) {
                                gestureMoved = true; // horizontal gesture: let double tap/none handle
                            }
                        }
                        if (gestureMode != 0) {
                            float h = Math.max(Ui.dp(PlayerActivity.this, 240), v.getHeight() * 0.55f);
                            float delta = (gestureStartY - event.getY()) / h;
                            if (gestureMode == 1) {
                                float target = Math.max(0.02f, Math.min(1f, gestureStartBrightness + delta));
                                setWindowBrightness(target);
                                showGestureBubble("Brightness " + Math.round(target * 100) + "%");
                            } else {
                                int target = Math.max(0, Math.min(100, Math.round(gestureStartVolume + delta * 100f)));
                                changeVolume(target, true);
                                showGestureBubble(isMutedNow() ? "Volume 0%" : "Volume " + target + "%");
                            }
                        }
                        break;
                    }
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if (gestureMode != 0) {
                            if (gestureMode == 1) Ui.toast(PlayerActivity.this, "Brightness " + Math.round(currentScreenBrightness() * 100) + "%");
                            else Ui.toast(PlayerActivity.this, isMutedNow() ? "Muted" : "Volume " + playerVolume + "%");
                            scheduleHideGestureBubble();
                        }
                        gestureMode = 0;
                        break;
                }
                return true;
            }
        });
        root.addView(touchCatcher, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        root.addView(buildTopBar(), new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));
        bottomBar = (LinearLayout) buildBottomBar();
        FrameLayout.LayoutParams panelLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        panelLp.setMargins(Ui.dp(this, 10), 0, Ui.dp(this, 10), Ui.dp(this, 10));
        root.addView(bottomBar, panelLp);

        loading = new ProgressBar(this);
        loading.setIndeterminateTintList(Ui.tint(Color.WHITE));
        root.addView(loading, new FrameLayout.LayoutParams(
                Ui.dp(this, 46), Ui.dp(this, 46), Gravity.CENTER));

        root.addView(buildErrorBox(), errorLayoutParams());
        root.addView(buildConnectivityUi());
        registerNetworkMonitor();

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            applyPlayerInsets(insets);
            return insets;
        });
        setContentView(root);
        Ui.applyTypography(root);
        Ui.applySystemBars(this);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        WindowInsetsControllerCompat insets = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        insets.setAppearanceLightStatusBars(false);
        insets.setAppearanceLightNavigationBars(false);
        setChannelUi();
        buildPlayer();
        setControlsVisible(true);
        root.requestApplyInsets();
        handler.post(progress);
        if (!prefs.disclaimerAccepted()) prefs.acceptDisclaimer();
    }

    private void applyPlayerInsets(WindowInsetsCompat insets) {
        Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout());
        if (topBar != null) {
            topBar.setPadding(Ui.dp(this, 8) + bars.left, Ui.dp(this, 8) + bars.top,
                    Ui.dp(this, 10) + bars.right, Ui.dp(this, 8));
        }
        if (bottomBar != null && bottomBar.getLayoutParams() instanceof FrameLayout.LayoutParams) {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) bottomBar.getLayoutParams();
            lp.leftMargin = Ui.dp(this, 10) + bars.left;
            lp.rightMargin = Ui.dp(this, 10) + bars.right;
            lp.bottomMargin = Ui.dp(this, 10) + bars.bottom;
            bottomBar.setLayoutParams(lp);
        }
    }

    private void styleSubtitles(PlayerView pv) {
        try {
            SubtitleView sv = pv.getSubtitleView();
            if (sv == null) return;
            sv.setStyle(new CaptionStyleCompat(Color.WHITE, Color.TRANSPARENT, Color.TRANSPARENT,
                    CaptionStyleCompat.EDGE_TYPE_OUTLINE, Color.BLACK, null));
            sv.setFixedTextSize(TypedValue.COMPLEX_UNIT_DIP, 18f);
            sv.setApplyEmbeddedStyles(true);
            sv.setApplyEmbeddedFontSizes(true);
        } catch (Exception ignored) { }
    }

    private View buildConnectivityUi() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setClickable(false);
        overlay.setFocusable(false);

        reconnectBanner = Ui.text(this, "", 13, Color.WHITE);
        reconnectBanner.setTypeface(reconnectBanner.getTypeface(), Typeface.BOLD);
        reconnectBanner.setGravity(Gravity.CENTER);
        reconnectBanner.setPadding(Ui.dp(this, 16), Ui.dp(this, 9), Ui.dp(this, 16), Ui.dp(this, 9));
        reconnectBanner.setBackground(Ui.rounded(0xE612161E, Ui.dp(this, 16)));
        reconnectBanner.setVisibility(View.GONE);
        FrameLayout.LayoutParams rlp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        rlp.topMargin = Ui.dp(this, 78);
        reconnectBanner.setLayoutParams(rlp);
        reconnectBanner.setClickable(false);
        reconnectBanner.setFocusable(false);
        overlay.addView(reconnectBanner);

        gestureBubble = Ui.text(this, "", 14, Color.WHITE);
        gestureBubble.setTypeface(gestureBubble.getTypeface(), Typeface.BOLD);
        gestureBubble.setGravity(Gravity.CENTER);
        gestureBubble.setPadding(Ui.dp(this, 22), Ui.dp(this, 14), Ui.dp(this, 22), Ui.dp(this, 14));
        gestureBubble.setBackground(Ui.rounded(0xE612161E, Ui.dp(this, 22)));
        gestureBubble.setAlpha(0f);
        FrameLayout.LayoutParams glp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        gestureBubble.setLayoutParams(glp);
        gestureBubble.setClickable(false);
        gestureBubble.setFocusable(false);
        overlay.addView(gestureBubble);

        tapIndicator = Ui.text(this, "", 15, Color.WHITE);
        tapIndicator.setTypeface(tapIndicator.getTypeface(), Typeface.BOLD);
        tapIndicator.setGravity(Gravity.CENTER);
        tapIndicator.setPadding(Ui.dp(this, 18), Ui.dp(this, 12), Ui.dp(this, 18), Ui.dp(this, 12));
        tapIndicator.setBackground(Ui.rounded(0xD912161E, Ui.dp(this, 24)));
        tapIndicator.setAlpha(0f);
        tapIndicator.setClickable(false);
        tapIndicator.setFocusable(false);
        overlay.addView(tapIndicator, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        return overlay;
    }

    private void showGestureBubble(String text) {
        if (gestureBubble == null) return;
        handler.removeCallbacks(hideGestureBubble);
        gestureBubble.setText(text);
        gestureBubble.setAlpha(1f);
    }

    private void scheduleHideGestureBubble() {
        if (gestureBubble == null) return;
        handler.removeCallbacks(hideGestureBubble);
        handler.postDelayed(hideGestureBubble, 700);
    }

    private void showTapIndicator(String text, int gravity) {
        if (tapIndicator == null) return;
        handler.removeCallbacks(hideTapIndicator);
        tapIndicator.setText(text);
        int g = Gravity.CENTER_VERTICAL | (gravity == Gravity.START ? Gravity.START
                : gravity == Gravity.END ? Gravity.END : Gravity.CENTER_HORIZONTAL);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, g);
        lp.setMargins(Ui.dp(this, 28), 0, Ui.dp(this, 28), 0);
        tapIndicator.setLayoutParams(lp);
        tapIndicator.animate().cancel();
        tapIndicator.setAlpha(1f);
        handler.postDelayed(hideTapIndicator, 750);
    }

    private float currentScreenBrightness() {
        try {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            if (lp.screenBrightness > 0f) return Math.max(0.02f, Math.min(1f, lp.screenBrightness));
            int raw = Settings.System.getInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS, 128);
            return Math.max(0.02f, Math.min(1f, raw / 255f));
        } catch (Exception ignored) { return 0.5f; }
    }

    private void setWindowBrightness(float value) {
        try {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.screenBrightness = Math.max(0.02f, Math.min(1f, value));
            getWindow().setAttributes(lp);
        } catch (Exception ignored) { }
    }

    private void seekRelative(long deltaMs, int gravity) {
        if (player == null) return;
        long dur = player.getDuration();
        if (dur <= 0 || dur == C.TIME_UNSET) {
            showTapIndicator("Live stream", Gravity.CENTER);
            Ui.toast(this, "Live stream - seeking is not available");
            return;
        }
        long target = Math.max(0, Math.min(dur, player.getCurrentPosition() + deltaMs));
        player.seekTo(target);
        showTapIndicator((deltaMs < 0 ? "\u2212" : "+") + (Math.abs(deltaMs) / 1000L) + "s  \u00b7  " + fmt(target), gravity);
        showControls();
    }

    private void applyAspectMode(boolean announce) {
        if (playerView == null || root == null) return;
        int w = root.getWidth(), h = root.getHeight();
        if (w <= 0 || h <= 0) return;
        if (aspectMode == 3 || aspectMode == 4) {
            float ratio = aspectMode == 3 ? 16f / 9f : 4f / 3f;
            int vw = w, vh = Math.round(w / ratio);
            if (vh > h) { vh = h; vw = Math.round(h * ratio); }
            playerView.setLayoutParams(new FrameLayout.LayoutParams(vw, vh, Gravity.CENTER));
            playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FILL);
        } else {
            playerView.setLayoutParams(new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
            playerView.setResizeMode(aspectMode == 0 ? AspectRatioFrameLayout.RESIZE_MODE_FIT
                    : aspectMode == 1 ? AspectRatioFrameLayout.RESIZE_MODE_FILL
                    : AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
        }
        if (announce) Ui.toast(this, "Aspect: " + ASPECT_LABELS[Math.max(0, Math.min(4, aspectMode))]);
    }

    private View buildTopBar() {
        topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8));
        topBar.setBackground(gradient(true));

        ImageView back = iconOnly(R.drawable.ic_back, Color.WHITE);
        back.setOnClickListener(v -> onBackPressed());
        topBar.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 48), Ui.dp(this, 48)));
        logo = new ImageView(this);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int ls = Ui.dp(this, 42);
        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(ls, ls);
        llp.setMargins(Ui.dp(this, 4), 0, 0, 0);
        topBar.addView(logo, llp);

        LinearLayout names = new LinearLayout(this);
        names.setOrientation(LinearLayout.VERTICAL);
        names.setPadding(Ui.dp(this, 10), 0, 0, 0);
        title = Ui.text(this, "", 15, Color.WHITE);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        title.setMaxLines(1);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        meta = Ui.text(this, "", 11, Color.parseColor("#D4DAE5"));
        meta.setMaxLines(1);
        epgNowNext = Ui.text(this, "", 10, Color.parseColor("#7FD8FF"));
        epgNowNext.setTypeface(epgNowNext.getTypeface(), Typeface.BOLD);
        epgNowNext.setMaxLines(2);
        epgNowNext.setEllipsize(android.text.TextUtils.TruncateAt.END);
        epgNowNext.setVisibility(View.GONE);
        names.addView(title);
        names.addView(meta);
        names.addView(epgNowNext);
        topBar.addView(names, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        sleepChip = Ui.text(this, "", 10, Color.WHITE);
        sleepChip.setTypeface(sleepChip.getTypeface(), Typeface.BOLD);
        sleepChip.setGravity(Gravity.CENTER);
        sleepChip.setPadding(Ui.dp(this, 9), Ui.dp(this, 5), Ui.dp(this, 9), Ui.dp(this, 5));
        sleepChip.setBackground(Ui.rounded(0x552B3A5C, Ui.dp(this, 12)));
        sleepChip.setVisibility(View.GONE);
        sleepChip.setOnClickListener(v -> sleepDialog());
        LinearLayout.LayoutParams sleepLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sleepLp.setMargins(0, 0, Ui.dp(this, 6), 0);
        topBar.addView(sleepChip, sleepLp);

        watchLaterIcon = new ImageView(this);
        watchLaterIcon.setImageResource(R.drawable.ic_watch_later);
        watchLaterIcon.setPadding(Ui.dp(this, 11), Ui.dp(this, 11), Ui.dp(this, 11), Ui.dp(this, 11));
        watchLaterIcon.setBackground(Ui.selectable(this));
        watchLaterIcon.setContentDescription("Watch later");
        watchLaterIcon.setVisibility(View.GONE);
        watchLaterIcon.setOnClickListener(v -> toggleWatchLater());
        topBar.addView(watchLaterIcon, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));

        favIcon = new ImageView(this);
        favIcon.setImageResource(R.drawable.ic_star);
        favIcon.setColorFilter(0xFFF5B83D);
        favIcon.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        favIcon.setBackground(Ui.selectable(this));
        favIcon.setOnClickListener(v -> toggleFavourite());
        topBar.addView(favIcon, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        return topBar;
    }

    private View buildBottomBar() {
        int fg = Ui.playerText(this);
        int rail = prefs.isLight() ? 0x3311151D : 0x33FFFFFF;

        bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.VERTICAL);
        bottomBar.setPadding(Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        bottomBar.setBackground(Ui.playerPanel(this));
        bottomBar.setElevation(Ui.dp(this, 12));

        LinearLayout seekRow = new LinearLayout(this);
        seekRow.setOrientation(LinearLayout.HORIZONTAL);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);
        current = Ui.text(this, "0:00", 11, fg);
        current.setMinWidth(Ui.dp(this, 42));
        seekRow.addView(current);
        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setProgressTintList(Ui.tint(ui.accent));
        seekBar.setThumbTintList(Ui.tint(fg));
        seekBar.setProgressBackgroundTintList(Ui.tint(rail));
        seekRow.addView(seekBar, new LinearLayout.LayoutParams(0, Ui.dp(this, 34), 1f));
        duration = Ui.text(this, "0:00", 11, fg);
        duration.setGravity(Gravity.END);
        duration.setMinWidth(Ui.dp(this, 52));
        seekRow.addView(duration);
        liveBadge = Ui.text(this, "LIVE", 10, Color.WHITE);
        liveBadge.setTypeface(liveBadge.getTypeface(), Typeface.BOLD);
        liveBadge.setGravity(Gravity.CENTER);
        liveBadge.setBackgroundResource(R.drawable.live_bg);
        liveBadge.setPadding(Ui.dp(this, 8), Ui.dp(this, 3), Ui.dp(this, 8), Ui.dp(this, 3));
        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        llp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        seekRow.addView(liveBadge, llp);
        bottomBar.addView(seekRow);

        // Native player audio row: mute button + draggable volume bar + %.
        bottomBar.addView(buildAudioRow(fg, rail));

        controlsOne = new LinearLayout(this);
        controlsOne.setOrientation(LinearLayout.HORIZONTAL);
        controlsOne.setGravity(Gravity.CENTER);
        controlsTwo = new LinearLayout(this);
        controlsTwo.setOrientation(LinearLayout.HORIZONTAL);
        controlsTwo.setGravity(Gravity.CENTER);
        controlsHost = new LinearLayout(this);
        controlsHost.setOrientation(LinearLayout.VERTICAL);
        controlsHost.addView(controlsOne, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 48)));
        controlsHost.addView(controlsTwo, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 48)));
        bottomBar.addView(controlsHost);

        controlButtons.clear();
        playPause = iconOnly(R.drawable.ic_play);
        playPause.setOnClickListener(v -> togglePlay());
        addControl(wrapButton(playPause), "Play or pause");
        addControl(button(R.drawable.ic_prev, () -> switchChannel(-1)), "Previous channel");
        addControl(button(R.drawable.ic_next, () -> switchChannel(1)), "Next channel");
        mute = iconOnly(isMutedNow() ? R.drawable.ic_volume_off : R.drawable.ic_volume);
        mute.setOnClickListener(v -> toggleMute());
        addControl(wrapButton(mute), "Mute or unmute");
        addControl(button(R.drawable.ic_quality, this::qualityDialog), "Video quality");
        addControl(button(R.drawable.ic_audio, this::audioDialog), "Audio track");
        subtitlesControl = button(R.drawable.ic_subtitles, this::subtitlesDialog);
        addControl(subtitlesControl, "Subtitles");
        addControl(button(R.drawable.ic_aspect, this::aspectDialog), "Aspect ratio");
        sleepControl = button(R.drawable.ic_sleep, this::sleepDialog);
        addControl(sleepControl, "Sleep timer");
        recordControl = button(R.drawable.ic_record, this::toggleDvrRecording);
        addControl(recordControl, "Record stream");
        downloadControl = button(R.drawable.ic_download, this::toggleVodDownload);
        downloadControl.setVisibility(View.GONE);
        addControl(downloadControl, "Download video");
        pipControl = button(R.drawable.ic_pip, this::enterPip);
        addControl(pipControl, "Picture-in-Picture");
        if (Build.VERSION.SDK_INT < 26 || !getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            pipControl.setVisibility(View.GONE);
        }
        fullscreenIcon = iconOnly(R.drawable.ic_fullscreen);
        fullscreenIcon.setOnClickListener(v -> toggleFullscreen());
        addControl(wrapButton(fullscreenIcon), "Fullscreen");
        addControl(button(R.drawable.ic_refresh, this::retry), "Retry stream");
        layoutControls();
        updateAudioUi();

        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {}
            @Override public void onStartTrackingTouch(SeekBar bar) { userSeeking = true; }
            @Override public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                if (player == null) return;
                long dur = player.getDuration();
                if (dur > 0 && dur != C.TIME_UNSET) {
                    player.seekTo((long) (dur * (bar.getProgress() / 1000.0)));
                    showControls();
                } else {
                    Ui.toast(PlayerActivity.this, "Live stream - seeking is not available");
                }
            }
        });
        return bottomBar;
    }

    private View buildAudioRow(int fg, int rail) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(0, Ui.dp(this, 2), 0, 0);

        volumeIcon = new ImageView(this);
        volumeIcon.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        volumeIcon.setColorFilter(fg);
        volumeIcon.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        volumeIcon.setBackground(Ui.selectable(this));
        volumeIcon.setContentDescription("Mute or unmute");
        volumeIcon.setOnClickListener(v -> toggleMute());
        row.addView(volumeIcon, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));

        volumeBar = new SeekBar(this);
        volumeBar.setMax(100);
        volumeBar.setProgress(playerVolume);
        volumeBar.setProgressTintList(Ui.tint(ui.accent));
        volumeBar.setThumbTintList(Ui.tint(fg));
        volumeBar.setProgressBackgroundTintList(Ui.tint(rail));
        volumeBar.setContentDescription("Player volume");
        row.addView(volumeBar, new LinearLayout.LayoutParams(0, Ui.dp(this, 34), 1f));

        volumePct = Ui.text(this, "", 11, fg);
        volumePct.setGravity(Gravity.END);
        volumePct.setMinWidth(Ui.dp(this, 46));
        row.addView(volumePct);

        volumeBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (!fromUser) return;
                changeVolume(progress, true);
                showControls();
            }
            @Override public void onStartTrackingTouch(SeekBar bar) {
                userSeeking = true;
                showControls();
            }
            @Override public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                scheduleHide();
                Ui.toast(PlayerActivity.this, isMutedNow() ? "Muted" : "Volume " + playerVolume + "%");
            }
        });
        return row;
    }

    private boolean isMutedNow() {
        return muted || playerVolume <= 0;
    }

    private void changeVolume(int pct, boolean fromUser) {
        pct = Math.max(0, Math.min(100, pct));
        playerVolume = pct;
        if (pct > 0) {
            lastVolume = pct;
            if (muted && fromUser) muted = false;
        }
        applyVolumeToPlayer();
        updateAudioUi();
        saveAudio();
    }

    private void setVolumeByStep(int delta) {
        int target = Math.max(0, Math.min(100, playerVolume + delta));
        changeVolume(target, true);
        Ui.toast(this, isMutedNow() ? "Muted" : "Volume " + playerVolume + "%");
        showControls();
    }

    private void applyVolumeToPlayer() {
        if (player == null) return;
        player.setVolume(muted ? 0f : playerVolume / 100f);
    }

    private void saveAudio() {
        prefs.setPlayerAudio(playerVolume, muted, lastVolume);
    }

    private void updateAudioUi() {
        if (volumeBar != null && volumeBar.getProgress() != playerVolume) {
            volumeBar.setProgress(playerVolume);
        }
        if (volumePct != null) {
            volumePct.setText(muted ? "Mute" : playerVolume + "%");
        }
        int icon = isMutedNow() ? R.drawable.ic_volume_off : R.drawable.ic_volume;
        if (mute != null) mute.setImageResource(icon);
        if (volumeIcon != null) volumeIcon.setImageResource(icon);
    }

    private void addControl(View v, String description) {
        v.setContentDescription(description);
        controlButtons.add(v);
    }

    /** One row on wide screens, two balanced rows on phones. */
    private void layoutControls() {
        if (controlsOne == null) return;
        controlsOne.removeAllViews();
        controlsTwo.removeAllViews();
        boolean wide = getResources().getConfiguration().screenWidthDp >= 560;
        int split = wide ? controlButtons.size() : (controlButtons.size() + 1) / 2;
        if (split > 7 && !wide) split = 7;
        for (int i = 0; i < controlButtons.size(); i++) {
            LinearLayout target = i < split ? controlsOne : controlsTwo;
            target.addView(controlButtons.get(i));
        }
        controlsTwo.setVisibility(wide ? View.GONE : View.VISIBLE);
    }

    private FrameLayout.LayoutParams errorLayoutParams() {
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        lp.setMargins(Ui.dp(this, 20), Ui.dp(this, 96), Ui.dp(this, 20), 0);
        return lp;
    }

    private View buildErrorBox() {
        errorBox = new LinearLayout(this);
        errorBox.setOrientation(LinearLayout.VERTICAL);
        errorBox.setGravity(Gravity.CENTER);
        errorBox.setPadding(Ui.dp(this, 28), Ui.dp(this, 22), Ui.dp(this, 28), Ui.dp(this, 22));
        errorBox.setBackground(Ui.surface(this, Ui.dp(this, 18)));
        errorBox.setVisibility(View.GONE);
        errorText = Ui.text(this, "", 13, Ui.playerText(this));
        errorText.setGravity(Gravity.CENTER);
        errorBox.addView(errorText);
        TextView retry = Ui.text(this, "Retry", 14, Color.WHITE);
        retry.setGravity(Gravity.CENTER);
        retry.setBackground(Ui.rounded(ui.accent, Ui.dp(this, 12)));
        retry.setPadding(Ui.dp(this, 22), Ui.dp(this, 10), Ui.dp(this, 22), Ui.dp(this, 10));
        retry.setOnClickListener(v -> retry());
        TextView diag = Ui.chip(this, "Diagnose", false, v -> {
            Intent d = new Intent(this, DiagnosticsActivity.class);
            if (channel != null) d.putExtra(DiagnosticsActivity.EXTRA_CHANNEL_ID, channel.id);
            startActivity(d);
        });
        diag.setTextSize(14);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER);
        row.addView(retry);
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        dlp.leftMargin = Ui.dp(this, 10);
        row.addView(diag, dlp);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Ui.dp(this, 14);
        errorBox.addView(row, lp);
        return errorBox;
    }

    private GradientDrawable gradient(boolean top) {
        return new GradientDrawable(top ? GradientDrawable.Orientation.TOP_BOTTOM
                : GradientDrawable.Orientation.BOTTOM_TOP,
                top ? new int[]{0xDD000000, 0x00000000} : new int[]{0xEE000000, 0x00000000});
    }

    private ImageView iconOnly(int res) {
        return iconOnly(res, Ui.playerText(this));
    }

    private ImageView iconOnly(int res, int color) {
        ImageView v = new ImageView(this);
        v.setImageResource(res);
        v.setColorFilter(color);
        v.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        v.setBackground(Ui.selectable(this));
        return v;
    }

    private View wrapButton(ImageView icon) {
        FrameLayout f = new FrameLayout(this);
        f.setBackground(Ui.selectable(this));
        f.setOnClickListener(v -> icon.performClick());
        f.addView(icon, new FrameLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44), Gravity.CENTER));
        f.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 48), Ui.dp(this, 48)));
        return f;
    }

    private View button(int res, Runnable action) {
        FrameLayout f = new FrameLayout(this);
        f.setBackground(Ui.selectable(this));
        f.setOnClickListener(v -> action.run());
        ImageView icon = iconOnly(res);
        f.addView(icon, new FrameLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44), Gravity.CENTER));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(Ui.dp(this, 48), Ui.dp(this, 48));
        f.setLayoutParams(lp);
        return f;
    }

    private void setChannelUi() {
        if (channel == null) return;
        title.setText(channel.name);
        meta.setText(channel.meta());
        favIcon.setImageResource(prefs.isFavourite(channel.id) ? R.drawable.ic_star_filled : R.drawable.ic_star);
        if (watchLaterIcon != null) {
            boolean isVod = ChannelMeta.isVod(channel);
            watchLaterIcon.setVisibility(isVod ? View.VISIBLE : View.GONE);
            if (isVod) watchLaterIcon.setColorFilter(prefs.isWatchLater(channel.id) ? ui.accent : Ui.playerText(this));
        }
        Glide.with(this).load(channel.logo.isEmpty() ? null : channel.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(logo);
        loadEpgStrip(true);
        updateTransferControls();
        Ui.applyTypography(topBar);
    }

    private StreamRef activeStreamRef() {
        if (currentCandidate != null && currentCandidate.ref != null) return currentCandidate.ref;
        if (channel == null) return null;
        StreamRef r = channel.streamFor(prefs.activeSource());
        if (r == null) r = channel.primaryStream();
        if (r == null && !channel.streams.isEmpty()) r = channel.streams.values().iterator().next();
        return r;
    }

    private void updateTransferControls() {
        if (recordControl != null) recordControl.setVisibility(channel == null ? View.GONE : View.VISIBLE);
        boolean canDownload = isDownloadablePlayback() && DvrRecorder.canSave(this, activeStreamRef());
        if (downloadControl != null) downloadControl.setVisibility(canDownload || vodDownloading ? View.VISIBLE : View.GONE);
        tintTransferIcons();
    }

    /** Static VOD metadata, or any uploaded video the player detects as seekable/non-live. */
    private boolean isDownloadablePlayback() {
        if (channel == null) return false;
        if (ChannelMeta.isVod(channel)) return true;
        return isSeekablePlayback();
    }

    private boolean isSeekablePlayback() {
        if (player == null || channel == null) return false;
        try { if (player.isCurrentMediaItemLive()) return false; } catch (Exception ignored) { }
        long dur = player.getDuration();
        return dur > 0 && dur != C.TIME_UNSET;
    }

    private void tintTransferIcons() {
        try {
            int fg = Ui.playerText(this);
            if (recordControl instanceof ViewGroup && ((ViewGroup) recordControl).getChildCount() > 0) {
                View c = ((ViewGroup) recordControl).getChildAt(0);
                if (c instanceof ImageView) ((ImageView) c).setColorFilter(dvrRecording ? 0xFFFF4D6D : fg);
            }
            if (downloadControl instanceof ViewGroup && ((ViewGroup) downloadControl).getChildCount() > 0) {
                View c = ((ViewGroup) downloadControl).getChildAt(0);
                if (c instanceof ImageView) ((ImageView) c).setColorFilter(vodDownloading ? ui.accent2 : fg);
            }
            if (recordControl != null) recordControl.setContentDescription(dvrRecording ? "Stop recording" : "Record stream");
            if (downloadControl != null) downloadControl.setContentDescription(vodDownloading ? "Cancel download" : "Download video");
        } catch (Exception ignored) { }
    }

    /** Leave an in-progress VOD download running in the background (shown in Downloads & recordings). */
    private void detachDownload() {
        DvrRecorder r = dvrRecorder;
        dvrRecorder = null;
        vodDownloading = false;
        if (r != null) { try { r.setListener(null); } catch (Exception ignored) { } }
        tintTransferIcons();
        updateTransferControls();
    }

    private void stopActiveTransfer() {
        transferSeq++;
        DvrRecorder r = dvrRecorder;
        dvrRecorder = null;
        dvrRecording = false;
        vodDownloading = false;
        if (r != null) { try { r.stop(); } catch (Exception ignored) { } }
        tintTransferIcons();
    }

    private void toggleDvrRecording() {
        if (dvrRecording) {
            stopActiveTransfer();
            Ui.toast(this, "Finishing recording…");
            return;
        }
        if (vodDownloading) { Ui.toast(this, "A download is already running"); return; }
        StreamRef ref = activeStreamRef();
        final String why = DvrRecorder.restriction(ref);
        if (why != null) {
            DiagLog.log("dvr", "Refused recording: " + why);
            Ui.toast(this, why);
            return;
        }
        final int seq = ++transferSeq;
        dvrRecording = true;
        dvrRecorder = new DvrRecorder(getApplicationContext(), ref, channel == null ? "channel" : channel.name, false, new DvrRecorder.Listener() {
            @Override public void onUpdate(String message) { if (seq == transferSeq && !isFinishing()) { /* progress in logs */ } }
            @Override public void onDone(boolean ok, String path, String message) {
                if (seq == transferSeq) {
                    dvrRecording = false; dvrRecorder = null; tintTransferIcons(); updateTransferControls();
                    Ui.toast(PlayerActivity.this, message);
                } else if (ok && !isFinishing() && !isDestroyed()) {
                    // A manual stop advances transferSeq before the recorder finishes;
                    // still confirm where the saved recording went.
                    Ui.toast(PlayerActivity.this, message);
                }
            }
        });
        dvrRecorder.start();
        tintTransferIcons();
        Ui.toast(this, "Recording started ? manage in Downloads");
    }

    private void toggleVodDownload() {
        if (vodDownloading) {
            stopActiveTransfer();
            Ui.toast(this, "Download cancelled");
            return;
        }
        if (channel == null || !isDownloadablePlayback()) return;
        if (dvrRecording) { Ui.toast(this, "Stop recording first"); return; }
        StreamRef ref = activeStreamRef();
        final String why = DvrRecorder.restriction(ref);
        if (why != null) {
            DiagLog.log("dvr", "Refused download: " + why);
            Ui.toast(this, why);
            return;
        }
        final int seq = ++transferSeq;
        vodDownloading = true;
        dvrRecorder = new DvrRecorder(getApplicationContext(), ref, channel.name, true, new DvrRecorder.Listener() {
            @Override public void onUpdate(String message) { if (seq == transferSeq && !isFinishing()) { try { meta.setText(message); } catch (Exception ignored) { } } }
            @Override public void onDone(boolean ok, String path, String message) {
                if (seq == transferSeq) {
                    vodDownloading = false; dvrRecorder = null; tintTransferIcons(); updateTransferControls();
                    if (channel != null) { try { meta.setText(channel.meta()); } catch (Exception ignored) { } }
                    Ui.toast(PlayerActivity.this, message);
                } else if (ok && !isFinishing() && !isDestroyed()) {
                    Ui.toast(PlayerActivity.this, message);
                }
            }
        });
        dvrRecorder.start();
        tintTransferIcons();
        Ui.toast(this, "Download started ? " + channel.name + " ? manage in Downloads");
    }

    // ------------------------------------------------------------------
    // EPG NOW/NEXT strip + in-app reminder checks
    // ------------------------------------------------------------------
    private void loadEpgStrip(boolean showLoading) {
        final int gen = ++epgGeneration;
        epgPrograms = null;
        epgFetchedAt = 0;
        if (epgNowNext == null) return;
        if (channel == null || catchupSession) {
            epgNowNext.setVisibility(View.GONE);
            return;
        }
        String eid = EpgRepository.epgId(channel);
        if (eid.isEmpty()) {
            epgNowNext.setVisibility(View.GONE);
            return;
        }
        if (showLoading) epgNowNext.setText("Loading guide…");
        EpgRepository.fetchAsync(eid, 0, list -> {
            if (gen != epgGeneration || isFinishing() || isDestroyed()) return;
            epgPrograms = list;
            epgFetchedAt = System.currentTimeMillis();
            updateEpgStrip();
        });
    }

    private void updateEpgStrip() {
        if (epgNowNext == null || channel == null || catchupSession) return;
        List<EpgRepository.Program> list = epgPrograms;
        if (list == null) return;
        EpgRepository.Program cur = EpgRepository.now(list);
        EpgRepository.Program nxt = EpgRepository.next(list);
        if (cur == null && nxt == null) {
            epgNowNext.setVisibility(View.GONE);
            return;
        }
        StringBuilder sb = new StringBuilder();
        if (cur != null) {
            sb.append("NOW ").append(cur.title).append(" ").append(epgRange(cur.start, cur.end));
        } else {
            sb.append("No programme live");
        }
        if (nxt != null) {
            sb.append("\nNEXT ").append(nxt.title).append(" ").append(shortEpgTime(nxt.start, true));
        }
        String text = sb.toString();
        if (!text.contentEquals(epgNowNext.getText())) epgNowNext.setText(text);
        epgNowNext.setVisibility(View.VISIBLE);
    }

    private static String shortEpgTime(long ms, boolean withMeridiem) {
        try {
            java.util.Calendar c = java.util.Calendar.getInstance();
            c.setTimeInMillis(ms);
            int h = c.get(java.util.Calendar.HOUR);
            if (h == 0) h = 12;
            int m = c.get(java.util.Calendar.MINUTE);
            String ap = c.get(java.util.Calendar.AM_PM) == java.util.Calendar.AM ? "AM" : "PM";
            return h + (m == 0 ? "" : String.format(Locale.US, ":%02d", m)) + (withMeridiem ? " " + ap : "");
        } catch (Exception e) { return EpgRepository.fmtTime(ms); }
    }

    private static String epgRange(long startMs, long endMs) {
        try {
            java.util.Calendar a = java.util.Calendar.getInstance();
            a.setTimeInMillis(startMs);
            java.util.Calendar b = java.util.Calendar.getInstance();
            b.setTimeInMillis(endMs);
            boolean same = a.get(java.util.Calendar.AM_PM) == b.get(java.util.Calendar.AM_PM);
            String ap = a.get(java.util.Calendar.AM_PM) == java.util.Calendar.AM ? "AM" : "PM";
            return shortEpgTime(startMs, false) + (same ? "" : " " + ap)
                    + "–" + shortEpgTime(endMs, true);
        } catch (Exception e) {
            return EpgRepository.fmtTime(startMs) + " – " + EpgRepository.fmtTime(endMs);
        }
    }

    private void tickEpgAndReminders() {
        if (channel == null) return;
        long now = System.currentTimeMillis();
        if (epgPrograms != null) updateEpgStrip();
        if (!catchupSession && epgFetchedAt > 0 && now - epgFetchedAt > 60000L) {
            String eid = EpgRepository.epgId(channel);
            if (!eid.isEmpty()) {
                final int gen = ++epgGeneration;
                EpgRepository.fetchAsync(eid, 0, list -> {
                    if (gen != epgGeneration || isFinishing() || isDestroyed()) return;
                    epgPrograms = list;
                    epgFetchedAt = System.currentTimeMillis();
                    updateEpgStrip();
                });
            }
        }
        if (resumed && now - lastReminderCheck > 1500L) {
            lastReminderCheck = now;
            ReminderUi.checkPlayer(this, channel.id, channel.tvgId);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        lastReminderCheck = 0L;
        if (channel != null) {
            if (epgPrograms != null) updateEpgStrip();
            ReminderUi.checkPlayer(this, channel.id, channel.tvgId);
        }
    }

    @Override
    protected void onPause() {
        resumed = false;
        saveVodProgress(true);
        super.onPause();
    }

    // ------------------------------------------------------------------
    // Native playback pipeline:
    //  - JioTv Plus DASH: fetch Sflex ClearKey JSON with UA AniTV and give
    //    the hex keys to Media3 ClearKey; Sflex manifests redirect to Jio
    //    CDN with an Akamai __hdnea__ token, so pre-resolve the redirect and
    //    attach the token to every manifest/variant/segment request.
    //  - Zee Network DASH: local KODIPROP kid:key pairs via Media3 ClearKey.
    //  - Airtel Digital + Jio HLS: Media3 HLS with the same token resolver.
    // ------------------------------------------------------------------

    private static final class SessionUrl {
        final String url;
        final String token;
        final String host;
        SessionUrl(String url, String token, String host) {
            this.url = url == null ? "" : url;
            this.token = token == null ? "" : token;
            this.host = host == null ? "" : host;
        }
    }

    private static boolean looksExpiredPlayback(String raw) {
        if (raw == null) return false;
        String m = raw.toLowerCase(Locale.ROOT);
        return m.contains("expired") || m.contains("http 401") || m.contains("http 403")
                || m.contains("unauthor") || m.contains("forbidden") || m.contains("token");
    }

    private List<StreamCandidate> buildCandidates() {
        List<StreamCandidate> out = new ArrayList<>();
        if (channel == null) return out;
        LinkedHashSet<String> order = new LinkedHashSet<>();
        List<String> active = prefs.activeSources();
        if (active != null) for (String id : active) if (channel.streams.containsKey(id)) order.add(id);
        for (com.luciferopensource.iptv.data.SourceConfig s : Sources.ALL) {
            if (!channel.streams.containsKey(s.id) || order.contains(s.id)) continue;
            CatalogRepository.SourceState st = repo().sourceState(s.id);
            if (st == null || (st.ok() && st.count > 0)) order.add(s.id);
        }
        for (com.luciferopensource.iptv.data.SourceConfig s : Sources.ALL) {
            if (channel.streams.containsKey(s.id) && !order.contains(s.id)) order.add(s.id);
        }
        for (String sid : order) {
            StreamRef ref = channel.streams.get(sid);
            if (ref == null || ref.url == null || ref.url.isEmpty()) continue;
            com.luciferopensource.iptv.data.SourceConfig cfg = Sources.byId(sid);
            out.add(new StreamCandidate(sid, cfg == null ? sid : cfg.name, ref));
        }
        for (Map.Entry<String, StreamRef> e : channel.streams.entrySet()) {
            if (order.contains(e.getKey())) continue;
            StreamRef ref = e.getValue();
            if (ref == null || ref.url == null || ref.url.isEmpty()) continue;
            out.add(new StreamCandidate(e.getKey(), catchupSession ? "Catch-up" : e.getKey(), ref));
        }
        return out;
    }

    private boolean tryFailover(String error) {
        if (currentCandidate == null) return false;
        boolean expired = looksExpiredPlayback(error);
        String shortErr = error == null ? "" : error;
        if (shortErr.length() > 120) shortErr = shortErr.substring(0, 120);
        DiagLog.log("failover", (currentCandidate == null ? "?" : currentCandidate.sourceName) + " failed: " + shortErr);
        repo().reportPlayback(currentCandidate.sourceId, false,
                expired ? "StreamBox ID expired" : (shortErr.isEmpty() ? "Playback failed" : shortErr), expired);
        int next = candidateIndex + 1;
        if (next >= candidates.size()) return false;
        StreamCandidate old = currentCandidate;
        candidateIndex = next;
        currentCandidate = candidates.get(next);
        candidateReadyReported = false;
        tracksSig = "";
        Ui.toast(this, old.sourceName + " failed \u2014 trying " + currentCandidate.sourceName);
        handler.post(this::buildPlayer);
        return true;
    }

    private void showFailoverDialog(String error) {
        if (failoverDialogShown || isFinishing() || catchupSession) return;
        failoverDialogShown = true;
        String msg = "Every available source failed for " + (channel == null ? "this channel" : channel.name)
                + ".\n\nLast error: " + (error == null || error.isEmpty() ? "unknown" : error)
                + "\n\nReplace an expired StreamBox ID in Source health, or add another source.";
        new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                .setTitle("All sources failed")
                .setMessage(msg)
                .setPositiveButton("Source health / Replace ID", (d, w) -> {
                    try { Dialogs.sourceHealth(this, prefs, repo(), null); } catch (Exception ignored) { }
                })
                .setNegativeButton("Close", null)
                .show();
    }

    private void buildPlayer() {
        releasePlayer();
        final int gen = playGeneration.get();
        errorBox.setVisibility(View.GONE);
        loading.setVisibility(View.VISIBLE);
        if (channel == null) {
            showError("No channel selected.");
            return;
        }
        tracksSig = "";
        if (!channel.id.equals(candidateChannelId) || candidates.isEmpty()) {
            candidateChannelId = channel.id;
            candidates.clear();
            candidates.addAll(buildCandidates());
            candidateIndex = 0;
            currentCandidate = candidates.isEmpty() ? null : candidates.get(0);
            failoverDialogShown = false;
            resumePrompted = false;
        }
        if (currentCandidate == null && !candidates.isEmpty()) currentCandidate = candidates.get(0);
        updateTransferControls();
        final StreamRef ref = currentCandidate == null ? null : currentCandidate.ref;
        if (ref == null || ref.url == null || ref.url.isEmpty()) {
            showError("No stream is available for this channel.");
            return;
        }
        candidateReadyReported = false;
        final Map<String, String> requestHeaders = buildRequestHeaders(ref.headers);
        final String licenseUrl = ref.isDash() ? ref.licenseUrl : "";
        final boolean needsLicense = ref.isDash() && !licenseUrl.isEmpty() && ref.clearKeys.isEmpty();
        final boolean extensionlessDash = ref.isDash()
                && !ref.url.split("\\?")[0].toLowerCase(Locale.ROOT).endsWith(".mpd");
        final boolean isJio = needsLicense || isJioUrl(ref.url) || extensionlessDash;
        final Map<String, String> localKeys = new LinkedHashMap<>(ref.clearKeys);
        final String initialUrl = ref.url;
        final String mimeType = mimeFor(ref, ref.url);

        new Thread(() -> {
            Map<String, String> keys = new LinkedHashMap<>(localKeys);
            String targetUrl = initialUrl;
            String token = "";
            String tokenHost = "";
            String error = null;
            try {
                if (needsLicense) {
                    keys = fetchLicenseKeys(licenseUrl);
                    if (keys.isEmpty()) throw new IOException("ClearKey licence returned no keys");
                }
                if (isJio) {
                    SessionUrl resolved = resolveSessionUrl(initialUrl, requestHeaders);
                    targetUrl = resolved.url;
                    token = resolved.token;
                    tokenHost = resolved.host;
                }
            } catch (Exception e) {
                error = e == null || e.getMessage() == null ? "Playback preparation failed" : e.getMessage();
            }
            final Map<String, String> finalKeys = keys;
            final String finalUrl = targetUrl;
            final String finalToken = token;
            final String finalHost = tokenHost;
            final String finalError = error;
            handler.post(() -> {
                if (gen != playGeneration.get() || isFinishing() || isDestroyed()) return;
                if (finalError != null) {
                    if (prefs.autoReconnect() && isNetworkishError(finalError) && scheduleReconnect(finalError)) return;
                    if (tryFailover(finalError)) return;
                    showError(finalError);
                    showFailoverDialog(finalError);
                } else {
                    startPlayer(gen, ref, finalUrl, mimeType, finalToken, finalHost,
                            finalKeys, requestHeaders);
                }
            });
        }, "lucifer-player-prep").start();
    }

    /**
     * Canonicalises feed headers (M3U #EXTHTTP, #EXTVLCOPT, pipe URLs, JSON)
     * for Media3's DefaultHttpDataSource. Never invents a Referer: some Jio
     * CDNs (jiotvmblive) answer 403 to requests carrying a foreign Referer.
     * Cookie from #EXTHTTP is the CDN authorization for JioTv Plus streams.
     */
    private static Map<String, String> buildRequestHeaders(Map<String, String> source) {
        Map<String, String> out = new LinkedHashMap<>();
        if (source != null) {
            for (Map.Entry<String, String> e : source.entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                String low = e.getKey().trim().toLowerCase(Locale.ROOT);
                if (low.isEmpty() || low.equals("host") || low.equals("content-length")
                        || low.equals("connection") || low.equals("accept-encoding")
                        || low.equals("origin")) continue;
                String name = e.getKey().trim();
                if (low.equals("cookie")) name = "Cookie";
                else if (low.equals("user-agent")) name = "User-Agent";
                else if (low.equals("referer") || low.equals("referrer")) name = "Referer";
                String value = e.getValue().trim();
                if (value.isEmpty() || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) continue;
                out.put(name, value);
            }
        }
        boolean hasUa = false;
        for (String k : out.keySet()) if (k.equalsIgnoreCase("User-Agent")) { hasUa = true; break; }
        if (!hasUa) out.put("User-Agent", UA);
        return out;
    }

    private static String mimeFor(StreamRef ref, String url) {
        String f = ref.format == null ? "" : ref.format.toLowerCase(Locale.ROOT);
        String u = url == null ? "" : url.toLowerCase(Locale.ROOT);
        if (f.contains("dash") || u.contains(".mpd")) return MimeTypes.APPLICATION_MPD;
        if (f.contains("hls") || u.contains(".m3u8") || u.contains(".m3u")) return MimeTypes.APPLICATION_M3U8;
        if (f.contains("mp4") || u.contains(".mp4") || u.contains(".m4v")) return MimeTypes.VIDEO_MP4;
        return null;
    }

    private static boolean isJioUrl(String raw) {
        if (raw == null) return false;
        String s = raw.toLowerCase(Locale.ROOT);
        if (s.contains("sflex.fun/sflex-jio/")) return true;
        String host = hostOf(raw);
        return host.equals("jio.com") || host.endsWith(".jio.com");
    }

    private static String hostOf(String rawUrl) {
        try {
            String host = new URL(rawUrl).getHost();
            return host == null ? "" : host.toLowerCase(Locale.ROOT);
        } catch (Exception e) {
            return "";
        }
    }

    private static String extractHdnea(String rawUrl) {
        if (rawUrl == null) return "";
        Matcher m = HDNEA.matcher(rawUrl);
        return m.find() ? m.group(1) : "";
    }

    /** Jio/Sflex redirects sometimes duplicate __hdnea__; keep a single token. */
    private static String dedupeHdnea(String rawUrl) {
        if (rawUrl == null) return "";
        int qi = rawUrl.indexOf('?');
        if (qi < 0) return rawUrl;
        int hi = rawUrl.indexOf('#', qi);
        String base = rawUrl.substring(0, qi);
        String query = rawUrl.substring(qi + 1, hi >= 0 ? hi : rawUrl.length());
        String hash = hi >= 0 ? rawUrl.substring(hi) : "";
        boolean seenHdnea = false;
        boolean seenToken = false;
        StringBuilder kept = new StringBuilder();
        for (String part : query.split("&")) {
            int eq = part.indexOf('=');
            String key = eq >= 0 ? part.substring(0, eq) : part;
            if (key.equals("__hdnea__")) {
                if (seenHdnea) continue;
                seenHdnea = true;
            } else if (key.equals("__token__")) {
                if (seenToken) continue;
                seenToken = true;
            }
            if (kept.length() > 0) kept.append('&');
            kept.append(part);
        }
        return base + "?" + kept + hash;
    }

    /** Follows Sflex -> Jio redeems and returns the final URL + token. */
    private SessionUrl resolveSessionUrl(String initial, Map<String, String> headers) {
        String current = initial;
        String token = "";
        String tokenHost = "";
        for (int step = 0; step < MAX_REDIRECTS; step++) {
            String hereToken = extractHdnea(current);
            if (!hereToken.isEmpty()) {
                token = hereToken;
                tokenHost = hostOf(current);
            }
            Request.Builder rb = new Request.Builder().url(current).get();
            for (Map.Entry<String, String> e : headers.entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                try { rb.header(e.getKey(), e.getValue()); } catch (Exception ignored) { }
            }
            try (Response r = preflightHttp.newCall(rb.build()).execute()) {
                int code = r.code();
                String loc = r.header("Location");
                if (code >= 300 && code < 400 && loc != null && !loc.isEmpty()) {
                    String next;
                    try {
                        next = new URL(new URL(current), loc).toString();
                    } catch (Exception e) {
                        break;
                    }
                    next = dedupeHdnea(next);
                    String nextToken = extractHdnea(next);
                    if (!nextToken.isEmpty()) {
                        token = nextToken;
                        tokenHost = hostOf(next);
                    }
                    current = next;
                    continue;
                }
                break;
            } catch (Exception e) {
                break;
            }
        }
        return new SessionUrl(current, token, tokenHost.isEmpty() ? hostOf(current) : tokenHost);
    }

    private Map<String, String> fetchLicenseKeys(String url) throws IOException {
        String target = url == null ? "" : url.trim();
        if (!target.startsWith("http://") && !target.startsWith("https://")) {
            throw new IOException("ClearKey licence URL is invalid");
        }
        Request req = new Request.Builder()
                .url(target)
                .header("User-Agent", "AniTV")
                .header("Accept", "application/json")
                .get()
                .build();
        try (Response r = licenseHttp.newCall(req).execute()) {
            if (!r.isSuccessful() || r.body() == null) {
                throw new IOException("ClearKey licence HTTP " + r.code());
            }
            String body = r.body().string();
            Map<String, String> keys = ClearKey.parseLicenseJson(body);
            if (keys.isEmpty()) throw new IOException("ClearKey licence returned no keys");
            return keys;
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException("ClearKey licence request failed");
        }
    }

    private DefaultLoadControl buildLoadControl() {
        int maxMs = prefs.bufferSeconds() * 1000;
        int minMs = Math.min(15000, maxMs);
        int playMs = Math.min(2500, Math.max(1000, maxMs / 6));
        int afterMs = Math.min(5000, Math.max(1500, maxMs / 3));
        return new DefaultLoadControl.Builder()
                .setBufferDurationsMs(minMs, maxMs, playMs, afterMs)
                .setPrioritizeTimeOverSizeThresholds(true)
                .build();
    }

    /** Mobile data quality cap in px height (0 = uncapped / on Wi-Fi). */
    private int mobileCapHeight() {
        if (NetworkPolicy.isWifiOrEthernet(this)) return 0;
        return prefs.effectiveMobileCap();
    }

    private void applyDataSaverCap(ExoPlayer p) {
        int cap = mobileCapHeight();
        if (p == null || cap <= 0) return;
        try {
            int w = Math.round(cap * 16f / 9f);
            int bitrate = cap <= 480 ? 1200000 : (cap <= 720 ? 2600000 : 5000000);
            TrackSelectionParameters.Builder b = p.getTrackSelectionParameters().buildUpon()
                    .setMaxVideoSize(w, cap).setMaxVideoBitrate(bitrate);
            p.setTrackSelectionParameters(b.build());
            DiagLog.log("network", "Mobile data cap " + cap + "p (max " + bitrate / 1000 + " kbps) · " + NetworkPolicy.transportLabel(this));
            if (!capNoticeShown) {
                capNoticeShown = true;
                Ui.toast(this, "Mobile data" + (prefs.dataSaver() ? " · Data saver" : "") + ": capped to " + cap + "p");
            }
        } catch (Exception e) { DiagLog.log("network", "Cap failed: " + e.getMessage()); }
    }

    private void startPlayer(int gen, StreamRef ref, String url, String mimeType,
                             String token, String tokenHost,
                             Map<String, String> keys, Map<String, String> headers) {
        if (gen != playGeneration.get() || isFinishing() || isDestroyed()) return;
        try {
            String host = Uri.parse(url).getHost();
            DiagLog.log("player", "open " + (currentCandidate == null ? "stream" : currentCandidate.sourceName) + " type=" + (mimeType == null ? "auto" : mimeType)
                    + " host=" + host + " drmKeys=" + (keys == null ? 0 : keys.size()) + " headers=" + (headers == null ? 0 : headers.size())
                    + " cap=" + mobileCapHeight() + "p");
        } catch (Exception ignored) { }
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent(UA)
                .setDefaultRequestProperties(headers)
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(20000)
                .setReadTimeoutMs(30000);

        DataSource.Factory upstream = http;
        if (token != null && !token.isEmpty()) {
            final String authToken = token;
            final String authHost = tokenHost == null ? "" : tokenHost.toLowerCase(Locale.ROOT);
            upstream = new ResolvingDataSource.Factory(http, new ResolvingDataSource.Resolver() {
                @Override public DataSpec resolveDataSpec(DataSpec dataSpec) {
                    Uri uri = dataSpec.uri;
                    String host = uri.getHost();
                    if (host == null || authHost.isEmpty() || !host.equalsIgnoreCase(authHost)) {
                        return dataSpec;
                    }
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

        DefaultMediaSourceFactory sources = new DefaultMediaSourceFactory(upstream);
        if (ref.isDash() && keys != null && !keys.isEmpty()) {
            try {
                String license = ClearKey.licenseJson(keys);
                LocalMediaDrmCallback callback = new LocalMediaDrmCallback(
                        license.getBytes(StandardCharsets.UTF_8));
                DefaultDrmSessionManager drm = new DefaultDrmSessionManager.Builder()
                        .setUuidAndExoMediaDrmProvider(C.CLEARKEY_UUID, FrameworkMediaDrm.DEFAULT_PROVIDER)
                        .setMultiSession(false)
                        .build(callback);
                sources.setDrmSessionManagerProvider(mediaItem -> drm);
            } catch (Exception e) {
                if (tryFailover("ClearKey licence setup failed")) return;
                showError("ClearKey licence setup failed");
                return;
            }
        }
        AudioAttributes attrs = new AudioAttributes.Builder()
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .setUsage(C.USAGE_MEDIA)
                .build();
        final ExoPlayer p = new ExoPlayer.Builder(this)
                .setMediaSourceFactory(sources)
                .setAudioAttributes(attrs, true)
                .setHandleAudioBecomingNoisy(true)
                .setLoadControl(buildLoadControl())
                .build();
        player = p;
        applyDataSaverCap(p);
        playerView.setPlayer(p);
        applyVolumeToPlayer();
        updateAudioUi();
        applyAspectMode(false);
        p.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int state) {
                if (p != player) return;
                loading.setVisibility(state == Player.STATE_BUFFERING ? View.VISIBLE : View.GONE);
                if (state == Player.STATE_READY) {
                    errorBox.setVisibility(View.GONE);
                    resetReconnectState();
                    stallSince = 0;
                    updateProgress();
                    scheduleHide();
                    applyTrackPreferences(false);
                    if (!candidateReadyReported && currentCandidate != null) {
                        candidateReadyReported = true;
                        repo().reportPlayback(currentCandidate.sourceId, true, "", false);
                    }
                    updateTransferControls();
                    maybeOfferResume();
                }
                if (state == Player.STATE_ENDED) {
                    saveVodProgress(true);
                    prefs.clearVodProgress(vodKey);
                    showControls();
                    setPlayIcon(false);
                }
            }
            @Override public void onIsPlayingChanged(boolean isPlaying) {
                if (p != player) return;
                setPlayIcon(isPlaying);
                if (isPlaying) {
                    scheduleHide();
                    updatePipParams();
                }
            }
            @Override public void onTracksChanged(@NonNull Tracks tracks) {
                if (p != player) return;
                applyTrackPreferences(false);
            }
            @Override public void onPlayerError(@NonNull PlaybackException error) {
                if (p != player) return;
                String m = error.getErrorCodeName();
                if (error.getMessage() != null) m += ": " + error.getMessage();
                if (prefs.autoReconnect() && isNetworkPlaybackError(error) && scheduleReconnect(m)) return;
                resetReconnectState();
                if (tryFailover(m)) {
                    resetReconnectAttempts();
                    return;
                }
                showError(m);
                showFailoverDialog(m);
            }
        });
        MediaItem.Builder item = new MediaItem.Builder().setUri(Uri.parse(url));
        if (mimeType != null) item.setMimeType(mimeType);
        p.setMediaItem(item.build());
        p.setPlayWhenReady(true);
        p.prepare();
    }

    private void releasePlayer() {
        playGeneration.incrementAndGet();
        if (player != null) {
            player.release();
            player = null;
        }
        if (playerView != null) playerView.setPlayer(null);
    }

    private void retry() {
        errorBox.setVisibility(View.GONE);
        resetReconnectAttempts();
        candidateChannelId = "";
        candidates.clear();
        candidateIndex = -1;
        currentCandidate = null;
        failoverDialogShown = false;
        resumePrompted = false;
        buildPlayer();
        showControls();
    }

    private void showError(String message) {
        // Never render the raw provider message here: it can contain a signed URL.
        String code = message == null ? "" : message;
        DiagLog.log("player-error", code.length() > 220 ? code.substring(0, 220) : code);
        loading.setVisibility(View.GONE);
        String friendly = "Playback failed.";
        String lower = code.toLowerCase(Locale.ROOT);
        if (lower.contains("clearkey") || lower.contains("license") || lower.contains("licence")) {
            friendly = "This stream's ClearKey licence could not be loaded.";
        } else if (code.contains("ERROR_CODE_IO_BAD_HTTP_STATUS")
                || lower.contains("http 403") || lower.contains("http 401")) {
            friendly = "The stream server rejected the request.";
        } else if (code.contains("ERROR_CODE_IO_NETWORK_CONNECTION_FAILED")
                || code.contains("ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT")
                || lower.contains("timeout")) {
            friendly = "Network unavailable or the stream timed out.";
        } else if (code.contains("ERROR_CODE_DECODING_FAILED")
                || code.contains("ERROR_CODE_DECODER_INIT_FAILED")) {
            friendly = "This device cannot decode this stream.";
        } else if (lower.contains("drm") || code.contains("ERROR_CODE_DRM")) {
            friendly = "This stream requires a DRM/CDM that is not available on this device.";
        }
        String safeCode = code.contains("ERROR_CODE_") ? code.replaceAll("(?s):.*$", "") : "";
        errorText.setText(safeCode.isEmpty() ? friendly : friendly + "\n" + safeCode);
        errorBox.setVisibility(View.VISIBLE);
        showControls();
    }

    private void togglePlay() {
        if (player == null) return;
        if (player.isPlaying()) player.pause(); else player.play();
        showControls();
    }

    private void setPlayIcon(boolean playing) {
        if (playPause != null) playPause.setImageResource(playing ? R.drawable.ic_pause : R.drawable.ic_play);
    }

    private void toggleMute() {
        muted = !muted;
        if (!muted && playerVolume <= 0) playerVolume = Math.max(1, Math.min(100, lastVolume));
        applyVolumeToPlayer();
        updateAudioUi();
        saveAudio();
        Ui.toast(this, muted ? "Muted" : "Unmuted · " + playerVolume + "%");
        showControls();
    }

    private void toggleFavourite() {
        if (channel == null) return;
        prefs.toggleFavourite(channel.id);
        setChannelUi();
        Ui.toast(this, prefs.isFavourite(channel.id) ? "Added to favourites" : "Removed from favourites");
        showControls();
    }

    private void toggleWatchLater() {
        if (channel == null) return;
        boolean added = prefs.toggleWatchLater(channel.id);
        setChannelUi();
        Ui.toast(this, added ? "Added to Watch later" : "Removed from Watch later");
        showControls();
    }

    private void switchChannel(int delta) {
        if (ids.isEmpty()) return;
        int next = index + delta;
        if (next < 0) next = ids.size() - 1;
        if (next >= ids.size()) next = 0;
        Channel c = repo().find(ids.get(next));
        if (c == null) return;
        if (dvrRecorder != null) { if (vodDownloading) detachDownload(); else stopActiveTransfer(); }
        saveVodProgress(true);
        resetReconnectAttempts();
        index = next;
        channel = c;
        catchupSession = false;
        catchupResumeKey = "";
        vodKey = c.id;
        resumePrompted = false;
        lastVodSaveAt = 0;
        prefs.addRecent(c.id);
        setChannelUi();
        buildPlayer();
        showControls();
    }

    private void aspectDialog() {
        String[] labels = {
                "Fit  -  show the whole picture (letterbox)",
                "Fill  -  fill the screen, crop edges",
                "Zoom  -  fill and zoom in slightly",
                "16:9  -  force widescreen frame",
                "4:3  -  force classic frame"
        };
        Dialogs.options(this, "Aspect ratio", labels, Math.max(0, Math.min(4, aspectMode)), i -> {
            aspectMode = i;
            prefs.setPlayerAspect(i);
            applyAspectMode(true);
            showControls();
        });
    }

    private static String langName(String code) {
        if (code == null) return "";
        String c = code.trim().toLowerCase(Locale.ROOT);
        if (c.isEmpty()) return "";
        int dash = c.indexOf('-'), under = c.indexOf('_');
        int cut = c.length();
        if (dash > 0) cut = Math.min(cut, dash);
        if (under > 0) cut = Math.min(cut, under);
        String base = c.substring(0, cut);
        switch (base) {
            case "hi": case "hin": return "Hindi";
            case "en": case "eng": return "English";
            case "ta": case "tam": return "Tamil";
            case "te": case "tel": return "Telugu";
            case "ml": case "mal": return "Malayalam";
            case "kn": case "kan": return "Kannada";
            case "mr": case "mar": return "Marathi";
            case "bn": case "ben": return "Bengali";
            case "gu": case "guj": return "Gujarati";
            case "pa": case "pan": case "pun": return "Punjabi";
            case "ur": case "urd": return "Urdu";
            case "or": case "ori": return "Odia";
            case "as": case "asm": return "Assamese";
            case "ne": case "nep": return "Nepali";
            case "fr": case "fra": case "fre": return "French";
            case "bho": return "Bhojpuri";
            default:
                if (base.length() >= 2 && base.length() <= 3) {
                    String d = Locale.forLanguageTag(base).getDisplayLanguage(Locale.ENGLISH);
                    if (d != null && !d.isEmpty() && !d.equalsIgnoreCase(base)) return d;
                }
                return base.toUpperCase(Locale.ROOT);
        }
    }

    private static String languageCode(String label) {
        if (label == null) return "";
        String l = label.trim().toLowerCase(Locale.ROOT);
        if (l.equals("hindi")) return "hi";
        if (l.equals("english")) return "en";
        if (l.equals("tamil")) return "ta";
        if (l.equals("telugu")) return "te";
        if (l.equals("malayalam")) return "ml";
        if (l.equals("kannada")) return "kn";
        if (l.equals("marathi")) return "mr";
        if (l.equals("bengali")) return "bn";
        if (l.equals("gujarati")) return "gu";
        if (l.equals("punjabi")) return "pa";
        if (l.equals("urdu")) return "ur";
        if (l.equals("odia") || l.equals("oriya")) return "or";
        if (l.equals("assamese")) return "as";
        if (l.equals("nepali")) return "ne";
        if (l.equals("french")) return "fr";
        if (l.equals("bhojpuri")) return "bho";
        if (l.length() == 2 || l.length() == 3) return l;
        return "";
    }

    private static String audioKey(androidx.media3.common.Format f) {
        String lang = f.language == null ? "" : f.language.trim().toLowerCase(Locale.ROOT);
        String lab = f.label == null ? "" : f.label.trim();
        return lang + "|" + lab;
    }

    private static String trackLabel(androidx.media3.common.Format f, String fallback) {
        String lab = f.label == null ? "" : f.label.trim();
        String nice = langName(f.language);
        String base = !lab.isEmpty() ? lab : (!nice.isEmpty() ? nice : fallback);
        if (!nice.isEmpty() && !base.toLowerCase(Locale.ROOT).contains(nice.toLowerCase(Locale.ROOT))) {
            base += "  \u00b7  " + nice;
        } else if (nice.isEmpty() && f.language != null && !f.language.trim().isEmpty()) {
            String code = f.language.trim();
            if (!base.toLowerCase(Locale.ROOT).contains(code.toLowerCase(Locale.ROOT))) base += "  \u00b7  " + code;
        }
        return base;
    }

    /** @return {groupIndex, trackIndex, height}. */
    private int[] bestVideoPick(Tracks tracks, int targetHeight) {
        if (tracks == null || targetHeight <= 0) return null;
        List<Tracks.Group> groups = tracks.getGroups();
        int[] best = null;
        int bestScore = Integer.MAX_VALUE;
        int[] fallback = null;
        int fallbackScore = Integer.MAX_VALUE;
        for (int gi = 0; gi < groups.size(); gi++) {
            Tracks.Group group = groups.get(gi);
            if (group.getType() != C.TRACK_TYPE_VIDEO) continue;
            for (int ti = 0; ti < group.length; ti++) {
                if (!group.isTrackSupported(ti)) continue;
                androidx.media3.common.Format f = group.getTrackFormat(ti);
                int h = f.height > 0 ? f.height : 0;
                int[] pick = {gi, ti, h};
                if (h > 0 && h <= targetHeight) {
                    int score = (targetHeight - h) * 1000 + (h == targetHeight ? 0 : 1);
                    if (score < bestScore) { bestScore = score; best = pick; }
                }
                int fscore = h <= 0 ? 100000 : Math.abs(h - targetHeight);
                if (fscore < fallbackScore) { fallbackScore = fscore; fallback = pick; }
            }
        }
        return best != null ? best : fallback;
    }

    private int[] findAudioPick(Tracks tracks, String key) {
        if (tracks == null || key == null || key.isEmpty()) return null;
        List<Tracks.Group> groups = tracks.getGroups();
        for (int gi = 0; gi < groups.size(); gi++) {
            Tracks.Group group = groups.get(gi);
            if (group.getType() != C.TRACK_TYPE_AUDIO) continue;
            for (int ti = 0; ti < group.length; ti++) {
                if (!group.isTrackSupported(ti)) continue;
                if (audioKey(group.getTrackFormat(ti)).equals(key)) return new int[]{gi, ti};
            }
        }
        return null;
    }

    private int[] firstTextPick(Tracks tracks) {
        if (tracks == null) return null;
        List<Tracks.Group> groups = tracks.getGroups();
        for (int gi = 0; gi < groups.size(); gi++) {
            Tracks.Group group = groups.get(gi);
            if (group.getType() != C.TRACK_TYPE_TEXT) continue;
            for (int ti = 0; ti < group.length; ti++) {
                if (group.isTrackSupported(ti)) return new int[]{gi, ti};
            }
        }
        return null;
    }

    private int[] findTextPick(Tracks tracks, String key) {
        if (tracks == null || key == null || key.isEmpty()) return null;
        List<Tracks.Group> groups = tracks.getGroups();
        for (int gi = 0; gi < groups.size(); gi++) {
            Tracks.Group group = groups.get(gi);
            if (group.getType() != C.TRACK_TYPE_TEXT) continue;
            for (int ti = 0; ti < group.length; ti++) {
                if (!group.isTrackSupported(ti)) continue;
                if (audioKey(group.getTrackFormat(ti)).equals(key)) return new int[]{gi, ti};
            }
        }
        return null;
    }

    private String trackPrefSignature() {
        if (channel == null) return "";
        return channel.id + "|" + prefs.playerQuality() + "|" + mobileCapHeight() + "|" + prefs.captionsAlways() + "|" + prefs.audioPref(channel.id)
                + "|" + prefs.subtitlePref(channel.id);
    }

    /** Applies saved quality / audio / subtitle choices once tracks are known. */
    private void applyTrackPreferences(boolean force) {
        if (player == null || channel == null) return;
        Tracks tracks = player.getCurrentTracks();
        if (tracks == null || tracks.getGroups().isEmpty()) return;
        String sig = trackPrefSignature();
        if (!force && sig.equals(tracksSig)) return;
        tracksSig = sig;
        List<Tracks.Group> groups = tracks.getGroups();
        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();

        int q = prefs.playerQuality();
        int cap = mobileCapHeight();
        if (cap > 0 && (q == 0 || q > cap)) q = cap;
        if (q == 0) {
            b.clearOverridesOfType(C.TRACK_TYPE_VIDEO);
        } else {
            int[] pick = bestVideoPick(tracks, q);
            if (pick != null) {
                b.setOverrideForType(new TrackSelectionOverride(
                        groups.get(pick[0]).getMediaTrackGroup(), pick[1]));
            }
        }

        String audioPref = prefs.audioPref(channel.id);
        if (!audioPref.isEmpty()) {
            int[] pick = findAudioPick(tracks, audioPref);
            if (pick != null) {
                b.setOverrideForType(new TrackSelectionOverride(
                        groups.get(pick[0]).getMediaTrackGroup(), pick[1]));
            }
        }

        b.clearOverridesOfType(C.TRACK_TYPE_TEXT);
        String subPref = prefs.subtitlePref(channel.id);
        if ("off".equals(subPref)) {
            if (prefs.captionsAlways()) {
                b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
                int[] anyText = firstTextPick(tracks);
                if (anyText != null) b.setOverrideForType(new TrackSelectionOverride(
                        groups.get(anyText[0]).getMediaTrackGroup(), anyText[1]));
                else {
                    String lc = languageCode(channel.language);
                    if (!lc.isEmpty()) b.setPreferredTextLanguage(lc);
                }
            } else {
                b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
            }
        } else if ("auto".equals(subPref)) {
            b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
            String lc = languageCode(channel.language);
            if (!lc.isEmpty()) b.setPreferredTextLanguage(lc);
        } else {
            int[] pick = findTextPick(tracks, subPref);
            if (pick != null) {
                b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
                b.setOverrideForType(new TrackSelectionOverride(
                        groups.get(pick[0]).getMediaTrackGroup(), pick[1]));
            } else {
                b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
            }
        }
        player.setTrackSelectionParameters(b.build());
    }

    private void qualityDialog() {
        if (player == null) return;
        final int[] targets = {0, 1080, 720, 480};
        final String[] labels = {
                "Auto (adaptive bitrate)",
                "1080p  -  Full HD",
                "720p  -  HD",
                "480p  -  SD / data saver"
        };
        int selected = 0;
        int curQ = prefs.playerQuality();
        for (int i = 1; i < targets.length; i++) if (targets[i] == curQ) selected = i;
        Dialogs.options(this, "Video quality", labels, selected, i -> {
            int target = targets[Math.max(0, Math.min(targets.length - 1, i))];
            prefs.setPlayerQuality(target);
            tracksSig = "";
            applyTrackPreferences(true);
            if (target == 0) Ui.toast(this, "Quality: Auto");
            else {
                Tracks tracks = player == null ? null : player.getCurrentTracks();
                int[] pick = bestVideoPick(tracks, target);
                if (pick == null) Ui.toast(this, "Quality set to " + target + "p");
                else if (pick[2] == target) Ui.toast(this, "Quality: " + target + "p");
                else if (pick[2] > 0) Ui.toast(this, "Quality: " + pick[2] + "p (nearest to " + target + "p)");
                else Ui.toast(this, "Quality set to " + target + "p");
            }
            showControls();
        });
    }

    private void audioDialog() {
        if (player == null) return;
        Tracks tracks = player.getCurrentTracks();
        List<String> labels = new ArrayList<>();
        List<String> keys = new ArrayList<>();
        labels.add("Auto / default");
        keys.add("");
        int selected = 0;
        if (tracks != null) {
            for (Tracks.Group group : tracks.getGroups()) {
                if (group.getType() != C.TRACK_TYPE_AUDIO) continue;
                for (int i = 0; i < group.length; i++) {
                    if (!group.isTrackSupported(i)) continue;
                    androidx.media3.common.Format f = group.getTrackFormat(i);
                    boolean sel = group.isTrackSelected(i);
                    String label = trackLabel(f, "Audio " + labels.size());
                    if (sel) {
                        selected = labels.size();
                        label += "  \u2713";
                    }
                    labels.add(label);
                    keys.add(audioKey(f));
                }
            }
        }
        if (labels.size() == 1) { Ui.toast(this, "No audio options available"); return; }
        Dialogs.options(this, "Audio track & language", labels.toArray(new String[0]), selected, i -> {
            if (player == null) return;
            if (i <= 0) {
                prefs.setAudioPref(channel.id, "");
                TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
                b.clearOverridesOfType(C.TRACK_TYPE_AUDIO);
                player.setTrackSelectionParameters(b.build());
                tracksSig = trackPrefSignature();
                Ui.toast(this, "Audio: Auto / default");
            } else {
                String key = keys.get(Math.max(0, Math.min(keys.size() - 1, i)));
                prefs.setAudioPref(channel.id, key);
                tracksSig = "";
                applyTrackPreferences(true);
                Ui.toast(this, "Audio: " + labels.get(i).replace("  \u2713", ""));
            }
            showControls();
        });
    }

    private void subtitlesDialog() {
        if (player == null) return;
        Tracks tracks = player.getCurrentTracks();
        List<String> labels = new ArrayList<>();
        labels.add("Off");
        labels.add("Auto (preferred language)");
        List<String> keys = new ArrayList<>();
        keys.add("off");
        keys.add("auto");
        String cur = prefs.subtitlePref(channel.id);
        int selected = "auto".equals(cur) ? 1 : 0;
        if (tracks != null) {
            for (Tracks.Group group : tracks.getGroups()) {
                if (group.getType() != C.TRACK_TYPE_TEXT) continue;
                for (int i = 0; i < group.length; i++) {
                    if (!group.isTrackSupported(i)) continue;
                    androidx.media3.common.Format f = group.getTrackFormat(i);
                    String key = audioKey(f);
                    String label = trackLabel(f, "Subtitles " + (labels.size() - 1));
                    if (group.isTrackSelected(i)) label += "  \u2713";
                    if (cur.equals(key)) selected = labels.size();
                    labels.add(label);
                    keys.add(key);
                }
            }
        }
        Dialogs.options(this, "Subtitles", labels.toArray(new String[0]), selected, i -> {
            int idx = Math.max(0, Math.min(keys.size() - 1, i));
            String key = keys.get(idx);
            prefs.setSubtitlePref(channel.id, key);
            tracksSig = "";
            applyTrackPreferences(true);
            if ("off".equals(key)) Ui.toast(this, "Subtitles: Off");
            else if ("auto".equals(key)) Ui.toast(this, "Subtitles: Auto");
            else Ui.toast(this, "Subtitles: " + labels.get(idx).replace("  \u2713", ""));
            showControls();
        });
    }

    private void sleepDialog() {
        final int[] mins = {0, 15, 30, 45, 60, 90};
        final String[] labels = {"Off", "15 minutes", "30 minutes", "45 minutes", "60 minutes", "90 minutes"};
        int selected = 0;
        for (int i = 0; i < mins.length; i++) if (mins[i] == sleepChoiceMinutes && sleepAt > 0) selected = i;
        Dialogs.options(this, "Sleep timer", labels, selected, i -> {
            int m = mins[Math.max(0, Math.min(mins.length - 1, i))];
            if (m <= 0) {
                sleepAt = 0;
                sleepChoiceMinutes = 0;
                Ui.toast(this, "Sleep timer off");
            } else {
                sleepAt = System.currentTimeMillis() + m * 60000L;
                sleepChoiceMinutes = m;
                Ui.toast(this, "Sleep timer: " + m + " minutes");
            }
            sleepShownMinute = -1;
            updateSleepUi();
            showControls();
        });
    }

    private void updateProgress() {
        if (player == null || seekBar == null) return;
        long dur = player.getDuration();
        long pos = player.getCurrentPosition();
        boolean live = dur <= 0 || dur == C.TIME_UNSET;
        seekBar.setVisibility(live ? View.GONE : View.VISIBLE);
        liveBadge.setVisibility(live ? View.VISIBLE : View.GONE);
        current.setVisibility(live ? View.GONE : View.VISIBLE);
        duration.setVisibility(live ? View.GONE : View.VISIBLE);
        if (!live) {
            duration.setText(fmt(dur));
            if (!userSeeking) {
                current.setText(fmt(pos));
                seekBar.setProgress((int) Math.max(0, Math.min(1000, pos * 1000 / Math.max(1, dur))));
            }
        }
        long now = System.currentTimeMillis();
        tickSleep(now);
        tickStall(now);
        if (player != null && player.isPlaying()) saveVodProgress(false);
    }

    private void tickSleep(long now) {
        if (sleepAt <= 0) return;
        if (now >= sleepAt) {
            sleepAt = 0;
            sleepChoiceMinutes = 0;
            if (player != null) player.pause();
            updateSleepUi();
            Ui.toast(this, "Sleep timer ended \u2014 paused");
            showControls();
            return;
        }
        updateSleepUi();
    }

    private void updateSleepUi() {
        if (sleepChip == null) return;
        if (sleepAt <= 0) {
            sleepChip.setVisibility(View.GONE);
            return;
        }
        long left = Math.max(0L, sleepAt - System.currentTimeMillis());
        long totalMin = (left + 59999L) / 60000L;
        String text = totalMin <= 1 ? "Sleep <1m" : "Sleep " + totalMin + "m";
        if (!text.contentEquals(sleepChip.getText())) sleepChip.setText(text);
        sleepChip.setVisibility(View.VISIBLE);
    }

    private void tickStall(long now) {
        if (player == null || channel == null) return;
        boolean buffering = player.getPlaybackState() == Player.STATE_BUFFERING && player.getPlayWhenReady();
        if (!buffering || reconnectPending || reconnectWaiting || resumingVod) {
            stallSince = 0;
            return;
        }
        if (stallSince == 0) {
            stallSince = now;
            return;
        }
        if (now - stallSince > 11000L && prefs.autoReconnect()) {
            stallSince = 0;
            scheduleReconnect("Stream stalled while buffering");
        }
    }

    // ------------------------------------------------------------------
    // Auto-reconnect, connectivity, PiP and VOD resume
    // ------------------------------------------------------------------

    private boolean isNetworkAvailable() {
        try {
            if (connectivityManager == null) connectivityManager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            if (connectivityManager == null) return true;
            Network n = connectivityManager.getActiveNetwork();
            if (n == null) return false;
            NetworkCapabilities caps = connectivityManager.getNetworkCapabilities(n);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception ignored) { return true; }
    }

    private void registerNetworkMonitor() {
        try {
            connectivityManager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            networkAvailable = isNetworkAvailable();
            if (connectivityManager == null) return;
            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(@NonNull Network network) {
                    handler.post(() -> {
                        networkAvailable = true;
                        if (reconnectWaiting && prefs.autoReconnect() && !isFinishing() && !isDestroyed()) {
                            reconnectWaiting = false;
                            reconnectPending = true;
                            reconnectAttempts = 0;
                            showReconnectBanner("Network restored \u2014 reconnecting\u2026");
                            if (reconnectRunnable != null) handler.removeCallbacks(reconnectRunnable);
                            reconnectRunnable = () -> {
                                reconnectPending = false;
                                if (!isFinishing() && !isDestroyed() && prefs.autoReconnect()) buildPlayer();
                            };
                            handler.postDelayed(reconnectRunnable, 350);
                        }
                    });
                }
                @Override public void onLost(@NonNull Network network) {
                    handler.post(() -> {
                        networkAvailable = false;
                        if (reconnectWaiting && prefs.autoReconnect()) showReconnectBanner("Network lost \u2014 waiting to reconnect\u2026");
                    });
                }
            };
            NetworkRequest req = new NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build();
            connectivityManager.registerNetworkCallback(req, networkCallback);
        } catch (Exception ignored) { networkCallback = null; }
    }

    private void unregisterNetworkMonitor() {
        try {
            if (connectivityManager != null && networkCallback != null) {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            }
        } catch (Exception ignored) { }
        networkCallback = null;
    }

    private static boolean isNetworkPlaybackError(PlaybackException e) {
        if (e == null) return false;
        int code = e.errorCode;
        if (code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED
                || code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT
                || code == PlaybackException.ERROR_CODE_IO_UNSPECIFIED
                || code == PlaybackException.ERROR_CODE_TIMEOUT) return true;
        String msg = (e.getErrorCodeName() + " " + (e.getMessage() == null ? "" : e.getMessage())).toLowerCase(Locale.ROOT);
        return isNetworkishError(msg);
    }

    private static boolean isNetworkishError(String raw) {
        if (raw == null) return false;
        String m = raw.toLowerCase(Locale.ROOT);
        return m.contains("network") || m.contains("timeout") || m.contains("timed out")
                || m.contains("connect") || m.contains("offline") || m.contains("unreachable")
                || m.contains("socket") || m.contains("unknownhost") || m.contains("econn")
                || m.contains("failed to connect") || m.contains("source error");
    }

    private void showReconnectBanner(String text) {
        if (reconnectBanner == null) return;
        reconnectShownAt = System.currentTimeMillis();
        reconnectBanner.setText(text == null ? "Reconnecting\u2026" : text);
        reconnectBanner.setVisibility(View.VISIBLE);
        reconnectBanner.setAlpha(1f);
        loading.setVisibility(View.VISIBLE);
    }

    private void hideReconnectBanner() {
        if (reconnectBanner != null) reconnectBanner.setVisibility(View.GONE);
    }

    private void resetReconnectAttempts() {
        if (reconnectRunnable != null) handler.removeCallbacks(reconnectRunnable);
        reconnectPending = false;
        reconnectWaiting = false;
        reconnectAttempts = 0;
        stallSince = 0;
        hideReconnectBanner();
    }

    private void resetReconnectState() {
        resetReconnectAttempts();
    }

    /** Retries the same source a few times before Smart Source Failover moves on. */
    private boolean scheduleReconnect(String reason) {
        if (!prefs.autoReconnect()) return false;
        if (reconnectPending) return true;
        if (reconnectAttempts >= 5) {
            resetReconnectAttempts();
            return false;
        }
        if (!isNetworkAvailable()) {
            reconnectWaiting = true;
            reconnectPending = false;
            showReconnectBanner("Network lost \u2014 waiting to reconnect\u2026");
            return true;
        }
        reconnectAttempts++;
        final int attempt = reconnectAttempts;
        reconnectWaiting = false;
        reconnectPending = true;
        showReconnectBanner("Reconnecting\u2026 attempt " + attempt + " of 5");
        long delay = Math.min(8000L, 1200L * attempt);
        if (reconnectRunnable != null) handler.removeCallbacks(reconnectRunnable);
        reconnectRunnable = () -> {
            reconnectPending = false;
            if (isFinishing() || isDestroyed() || !prefs.autoReconnect() || channel == null) return;
            if (!isNetworkAvailable()) {
                reconnectWaiting = true;
                showReconnectBanner("Network lost \u2014 waiting to reconnect\u2026");
                return;
            }
            buildPlayer();
        };
        handler.postDelayed(reconnectRunnable, delay);
        return true;
    }

    private boolean isVodPlayback() {
        if (player == null || channel == null) return false;
        try { if (player.isCurrentMediaItemLive()) return false; } catch (Exception ignored) { }
        long dur = player.getDuration();
        return dur > 0 && dur != C.TIME_UNSET && dur >= VOD_MIN_MS;
    }

    private void maybeOfferResume() {
        if (resumePrompted || resumingVod || player == null || channel == null || vodKey.isEmpty()) return;
        if (!isVodPlayback()) { resumePrompted = true; return; }
        org.json.JSONObject vp = prefs.vodProgressFor(vodKey);
        if (vp == null) { resumePrompted = true; return; }
        final long savedPos = vp.optLong("p", 0L);
        long dur = player.getDuration();
        if (savedPos < 15000L || savedPos > dur - 15000L) {
            prefs.clearVodProgress(vodKey);
            resumePrompted = true;
            return;
        }
        resumePrompted = true;
        final String cname = channel.name == null || channel.name.isEmpty() ? "this video" : channel.name;
        final ExoPlayer p = player;
        p.pause();
        new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                .setTitle("Continue watching")
                .setMessage("Resume " + cname + " from " + fmt(savedPos) + "?\n\n" + fmt(dur) + " total")
                .setPositiveButton("Resume", (d, w) -> {
                    if (player != null) {
                        resumingVod = true;
                        player.seekTo(savedPos);
                        player.play();
                        Ui.toast(this, "Resumed from " + fmt(savedPos));
                        handler.postDelayed(() -> resumingVod = false, 600);
                    }
                    showControls();
                })
                .setNegativeButton("Start over", (d, w) -> {
                    prefs.clearVodProgress(vodKey);
                    if (player != null) {
                        player.seekTo(0);
                        player.play();
                        Ui.toast(this, "Starting from the beginning");
                    }
                    showControls();
                })
                .setCancelable(false)
                .show();
    }

    private void saveVodProgress(boolean force) {
        if (player == null || channel == null || vodKey.isEmpty() || resumingVod) return;
        if (!isVodPlayback()) return;
        long dur = player.getDuration();
        long pos = player.getCurrentPosition();
        if (dur < VOD_MIN_MS || pos < 10000L) return;
        long now = System.currentTimeMillis();
        if (!force && now - lastVodSaveAt < 5000L) return;
        lastVodSaveAt = now;
        boolean nearEnd = pos >= dur - 25000L || pos >= (long) (dur * 0.985);
        if (nearEnd) {
            if (prefs.hasVodProgress(vodKey)) prefs.clearVodProgress(vodKey);
            return;
        }
        prefs.saveVodProgress(vodKey, channel.name, pos, dur);
    }

    private boolean canUsePip() {
        return Build.VERSION.SDK_INT >= 26
                && getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    private PictureInPictureParams buildPipParams() {
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder()
                .setAspectRatio(new Rational(16, 9));
        try {
            List<RemoteAction> actions = new ArrayList<>();
            if (player != null) {
                boolean playing = player.isPlaying();
                Intent toggle = new Intent(this, PlayerActivity.class)
                        .setAction(ACTION_PIP_TOGGLE)
                        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
                PendingIntent tpi = PendingIntent.getActivity(this, 1, toggle,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                Icon ticon = Icon.createWithResource(this, playing ? R.drawable.ic_pause : R.drawable.ic_play);
                actions.add(new RemoteAction(ticon, playing ? "Pause" : "Play",
                        playing ? "Pause" : "Play", tpi));
            }
            Intent close = new Intent(this, PlayerActivity.class)
                    .setAction(ACTION_PIP_CLOSE)
                    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent cpi = PendingIntent.getActivity(this, 2, close,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            actions.add(new RemoteAction(Icon.createWithResource(this, R.drawable.ic_clear),
                    "Close", "Close player", cpi));
            b.setActions(actions);
        } catch (Exception ignored) { }
        return b.build();
    }

    private void updatePipParams() {
        if (!canUsePip()) return;
        try { setPictureInPictureParams(buildPipParams()); } catch (Exception ignored) { }
    }

    private void enterPip() {
        if (player == null) return;
        if (!canUsePip()) { Ui.toast(this, "Picture-in-Picture is not available on this device"); return; }
        try {
            updatePipParams();
            boolean ok = enterPictureInPictureMode(buildPipParams());
            if (!ok) Ui.toast(this, "Picture-in-Picture is not available right now");
        } catch (Exception e) {
            Ui.toast(this, "Picture-in-Picture is not available");
        }
    }

    @Override
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (!inPip && prefs.pipEnabled() && canUsePip() && player != null && player.isPlaying()
                && !isFinishing()) {
            enterPip();
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPip, @NonNull Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPip, newConfig);
        inPip = isInPip;
        if (touchCatcher != null) touchCatcher.setVisibility(isInPip ? View.GONE : View.VISIBLE);
        if (isInPip) {
            setControlsVisible(false);
            hideReconnectBanner();
            if (gestureBubble != null) gestureBubble.setAlpha(0f);
            if (tapIndicator != null) tapIndicator.setAlpha(0f);
        } else {
            hideReconnectBanner();
            showControls();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
        String action = intent.getAction();
        if (ACTION_PIP_TOGGLE.equals(action)) {
            togglePlay();
            updatePipParams();
        } else if (ACTION_PIP_CLOSE.equals(action)) {
            finish();
        } else if (intent.hasExtra(EXTRA_ID)) {
            // singleTop reuse with a different channel (for example a reminder or
            // notification intent) must load the requested channel in a fresh
            // instance instead of silently keeping the previous stream.
            String requested = intent.getStringExtra(EXTRA_ID);
            if (requested != null && !requested.isEmpty() && (channel == null || !requested.equals(channel.id))) {
                try {
                    Intent relaunch = new Intent(intent);
                    relaunch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    startActivity(relaunch);
                } catch (Exception ignored) { }
                finish();
            }
        }
    }

    private String fmt(long ms) {
        if (ms <= 0) return "0:00";
        long total = ms / 1000;
        long h = total / 3600, m = (total % 3600) / 60, s = total % 60;
        return h > 0 ? h + ":" + String.format(Locale.US, "%02d:%02d", m, s)
                : m + ":" + String.format(Locale.US, "%02d", s);
    }

    private void toggleFullscreen() {
        setFullscreen(!fullscreen);
    }

    private void setFullscreen(boolean on) {
        fullscreen = on;
        if (fullscreenIcon != null) fullscreenIcon.setImageResource(on ? R.drawable.ic_fullscreen_exit : R.drawable.ic_fullscreen);
        if (on) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.hide(WindowInsetsCompat.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.show(WindowInsetsCompat.Type.systemBars());
        }
        if (root != null) root.requestApplyInsets();
        showControls();
    }

    private void toggleControls() {
        if (controlsShown) setControlsVisible(false);
        else setControlsVisible(true);
    }

    private void showControls() { setControlsVisible(true); }

    private void setControlsVisible(boolean visible) {
        if (topBar == null || bottomBar == null) return;
        controlsShown = visible;
        handler.removeCallbacks(hide);
        topBar.animate().cancel();
        bottomBar.animate().cancel();
        if (visible) {
            topBar.setVisibility(View.VISIBLE);
            bottomBar.setVisibility(View.VISIBLE);
            topBar.animate().alpha(1f).setDuration(160).start();
            bottomBar.animate().alpha(1f).setDuration(160).start();
            scheduleHide();
        } else {
            topBar.animate().alpha(0f).setDuration(160).withEndAction(() -> {
                if (!controlsShown) {
                    topBar.setVisibility(View.GONE);
                    bottomBar.setVisibility(View.GONE);
                }
            }).start();
            bottomBar.animate().alpha(0f).setDuration(160).start();
        }
    }

    private void scheduleHide() {
        handler.removeCallbacks(hide);
        if (userSeeking || inPip) return;
        handler.postDelayed(hide, 3600);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_M) {
            if (event.getRepeatCount() == 0) toggleMute();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN) {
            long now = event.getEventTime();
            if (event.getRepeatCount() == 0 || now - lastVolumeKeyAt >= 120) {
                lastVolumeKeyAt = now;
                setVolumeByStep(keyCode == KeyEvent.KEYCODE_DPAD_UP ? 5 : -5);
            }
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        layoutControls();
        if (root != null) root.requestApplyInsets();
        if (root != null) root.post(() -> applyAspectMode(false));
        if (fullscreen) {
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    @Override
    public void onBackPressed() {
        if (inPip) { finish(); return; }
        if (fullscreen) { setFullscreen(false); return; }
        super.onBackPressed();
    }

    @Override
    protected void onStop() {
        super.onStop();
        saveVodProgress(true);
        if (!inPip && player != null) player.pause();
        handler.removeCallbacks(hide);
    }

    @Override
    protected void onDestroy() {
        // VOD downloads keep running in the background so they can be managed
        // (progress, speed, time left, cancel) from Downloads & recordings.
        if (dvrRecorder != null) { if (vodDownloading) detachDownload(); else stopActiveTransfer(); }
        saveVodProgress(true);
        unregisterNetworkMonitor();
        resetReconnectAttempts();
        super.onDestroy();
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
    }
}
