package com.luciferopensource.iptv;

import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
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
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.util.Rational;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityManager;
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
import androidx.media3.common.MimeTypes;

import com.bumptech.glide.Glide;
import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.DiagLog;
import com.luciferopensource.iptv.data.DvrRecorder;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.LinkExpiry;
import com.luciferopensource.iptv.data.NetworkPolicy;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.data.StreamRef;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.player.ClearKey;
import com.luciferopensource.iptv.player.Media3Engine;
import com.luciferopensource.iptv.player.MpvEngine;
import com.luciferopensource.iptv.player.MpvSupport;
import com.luciferopensource.iptv.player.PlaybackEngine;
import com.luciferopensource.iptv.player.TrackLabels;
import com.luciferopensource.iptv.player.SubtitleStyle;
import com.luciferopensource.iptv.player.PartyHost;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.ReminderUi;
import com.luciferopensource.iptv.ui.Chameleon;
import com.luciferopensource.iptv.ui.Ui;

import java.io.IOException;
import java.net.URL;
import java.io.File;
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

public class PlayerActivity extends BaseActivity {
    public static final String EXTRA_ID = "channel_id";
    public static final String EXTRA_IDS = "channel_ids";
    public static final String EXTRA_INDEX = "channel_index";
    public static final String EXTRA_CATCHUP_URL = "catchup_url";
    public static final String EXTRA_CATCHUP_TITLE = "catchup_title";
    /** Phase 4: play a downloaded file offline (absolute path on disk). */
    public static final String EXTRA_LOCAL_FILE = "local_file";
    public static final String EXTRA_LOCAL_TITLE = "local_title";
    private static final String ACTION_PIP_TOGGLE = "com.luciferopensource.iptv.action.PIP_TOGGLE";
    private static final String ACTION_PIP_CLOSE = "com.luciferopensource.iptv.action.PIP_CLOSE";
    private static final int VOD_MIN_MS = 180000;
    private static final String[] ASPECT_LABELS = {"Stretch", "Fit", "Zoom", "Wide"};
    private static final int[] BUFFER_OPTIONS = {15, 30, 45, 60};
    private static final String UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 "
            + "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    private static final Pattern HDNEA = Pattern.compile("(?:^|[?&])__hdnea__=([^&#]+)");
    private static final int MAX_REDIRECTS = 6;

    private FrameLayout root;
    private View touchCatcher;
    private LinearLayout topBar, bottomBar;
    private TextView title, meta, current, duration, liveBadge, errorText, epgNowNext, sleepChip;
    private TextView reconnectBanner, gestureBubble, tapIndicator;
    private ImageView logo, playPause, mute, favIcon, watchLaterIcon;
    private int chamAccent;
    private String chamKey = "";
    private ImageView topCastBtn;
    private long lastPlayedSaveAt;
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
    private DvrRecorder dvrRecorder;
    private boolean dvrRecording;
    private boolean vodDownloading;
    private int transferSeq;
    private boolean capNoticeShown;

    // Gestures: brightness / volume swipe, horizontal swipe seek, double-tap seek, long-press more.
    private GestureDetector gestureDetector;
    private float gestureStartX, gestureStartY, gestureStartBrightness;
    private int gestureStartVolume;
    private int gestureMode; // 0 none, 1 brightness, 2 volume, 3 horizontal seek
    private boolean gestureMoved;
    private float touchSlop;
    private final Runnable hideTapIndicator = () -> { if (tapIndicator != null) tapIndicator.animate().alpha(0f).setDuration(220).start(); };
    private final Runnable hideGestureBubble = () -> { if (gestureBubble != null) gestureBubble.animate().alpha(0f).setDuration(220).start(); };

    // Sleep timer 2.0 (fixed time / movie end / channel end + gentle volume fade).
    private static final int SLEEP_OFF = 0, SLEEP_FIXED = 1, SLEEP_MOVIE = 2, SLEEP_CHANNEL = 3;
    private long sleepAt;
    private long sleepShownMinute = -1;
    private int sleepChoiceMinutes;
    private int sleepMode = SLEEP_OFF;
    private boolean sleepFading = false;
    private long sleepFadeStart = 0L;
    private float sleepFadeStartVol = 1f;
    private static final int SLEEP_FADE_MS = 5000;

    // Auto-reconnect and buffer state.
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean networkAvailable = true;
    private boolean reconnectPending;
    private boolean reconnectWaiting;
    private int reconnectAttempts;
    private Runnable reconnectRunnable;
    private long stallSince;
    private long doctorBufferSince;
    private long doctorBootstrapAt;
    private long doctorLastActionAt;
    private long doctorSheetTickAt;
    private int doctorAutoCount;
    private String doctorForChannelId = "";
    private String doctorLastMessage = "";
    private boolean doctorSheetOpen;
    private final Map<String, TextView> doctorVals = new LinkedHashMap<>();
    private TextView doctorLastView;
    private long reconnectShownAt;

    // VOD resume / Continue watching.
    private String vodKey = "";
    private String catchupResumeKey = "";
    private boolean resumePrompted;
    private boolean resumingVod;
    private long lastVodSaveAt;

    private int playerVolume = 100;
    private int lastVolume = 100;
    private long lastVolumeKeyAt;
    private int pendingShortcutKey = -1;
    private List<EpgRepository.Program> epgPrograms;
    private long epgFetchedAt;
    private int epgGeneration;
    private long lastReminderCheck;
    private boolean resumed;
    private boolean catchupSession;
    private boolean localPlayback;
    private static final class StreamCandidate {
        final String sourceId, sourceName;
        final StreamRef ref;
        StreamCandidate(String sid, String name, StreamRef r) { sourceId = sid; sourceName = name; ref = r; }
    }
    private final List<StreamCandidate> candidates = new ArrayList<>();
    private int candidateIndex = -1;
    private StreamCandidate currentCandidate;
    /** Final URL (+ __hdnea__ token when present) of the active playback attempt, for link-expiry display. */
    private volatile String lastPlaybackExpiryUrl = "";
    private String candidateChannelId = "";
    private String jioResolving = "";
    private boolean candidateReadyReported;
    private boolean failoverDialogShown;
    private String tracksSig = "";
    private boolean readyPrefsApplied;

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
    private final Runnable hide = () -> {
        // Keep player controls on screen while an accessibility service / automation is active.
        try {
            AccessibilityManager am = (AccessibilityManager) getSystemService(ACCESSIBILITY_SERVICE);
            if (am != null && am.isEnabled()) return;
        } catch (Exception ignored) { }
        setControlsVisible(false);
    };

    // ------------------------------------------------------------------
    // Engine abstraction, redesigned player controls and gesture state
    // ------------------------------------------------------------------
    private FrameLayout videoHost;
    private PlaybackEngine engine;
    private String activeEngineId = "";
    private String enginePrefAtBuild = "auto";
    private String pendingFallbackEngine;
    private String engineRestartPromptedFor = "";
    private boolean autoFallbackTried;
    private boolean currentMpvEligible;
    private long pendingSeekMs = -1L;
    private long gestureStartPos;
    private long gestureSeekTarget = -1L;
    private int fallbackCount;
    private String lastFallbackNote = "";
    private String lastEngineError = "";
    private float playbackSpeed = 1f;
    private boolean memEligible;
    private long lastWatchTickAt;

    private View centerControls;
    private ImageView centerLeft, centerPlay, centerRight;
    private LinearLayout volumePopup;
    private SeekBar volumePopupBar;
    private TextView volumePopupPct;
    private boolean volumePopupDragging;
    private LinearLayout seekIndicator;
    private TextView seekIndicatorText;
    private ProgressBar seekIndicatorBar;
    private ProgressBar epgProgress;
    private EpgRepository.Program currentProgram;
    private String metaBase = "";
    private Boolean lastLiveState;
    private final Runnable hideVolumePopup = () -> {
        if (volumePopup != null && !volumePopupDragging) {
            volumePopup.animate().alpha(0f).setDuration(140).withEndAction(() -> {
                if (volumePopup != null && !volumePopupDragging) volumePopup.setVisibility(View.GONE);
            }).start();
        }
    };
    private final Runnable hideSeekIndicator = () -> {
        if (seekIndicator != null) seekIndicator.animate().alpha(0f).setDuration(180)
                .withEndAction(() -> { if (seekIndicator != null) seekIndicator.setVisibility(View.INVISIBLE); }).start();
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        playerVolume = prefs.playerVolume();
        lastVolume = prefs.playerLastVolume();
        muted = prefs.playerMuted();
        aspectMode = prefs.playerAspect();
        playbackSpeed = prefs.playerSpeed();
        subtitleStyle = prefs.subtitleStyle();
        applyOrientationPreference();

        ids = getIntent().getStringArrayListExtra(EXTRA_IDS);
        if (ids == null) ids = new ArrayList<>();
        index = getIntent().getIntExtra(EXTRA_INDEX, 0);
        String id = getIntent().getStringExtra(EXTRA_ID);
        channel = repo().find(id);
        final String localFile = getIntent().getStringExtra(EXTRA_LOCAL_FILE);
        String catchupUrl = getIntent().getStringExtra(EXTRA_CATCHUP_URL);
        if (channel == null && (localFile == null || localFile.isEmpty())) { finish(); return; }
        if (localFile != null && !localFile.isEmpty()) {
            // Phase 4: offline playback of a downloaded file - needs no network and no catalogue entry.
            File lf = new File(localFile);
            String titleLocal = getIntent().getStringExtra(EXTRA_LOCAL_TITLE);
            if (titleLocal == null || titleLocal.isEmpty()) titleLocal = lf.getName();
            Map<String, StreamRef> wrappedLocal = new LinkedHashMap<>();
            String fileUri = Uri.fromFile(lf).toString();
            String lname = lf.getName().toLowerCase(Locale.ROOT);
            String lfmt = lname.endsWith(".m3u8") ? "hls" : "local";
            wrappedLocal.put("local", new StreamRef("local", fileUri, lfmt,
                    Collections.<String, String>emptyMap(), Collections.<String, String>emptyMap()));
            channel = new Channel("__local__", titleLocal, "", "Downloads", "Unknown", false,
                    new LinkedHashSet<>(Collections.singleton("local")), wrappedLocal, "", "", 0, "");
            localPlayback = true;
            catchupSession = true;
            ids = new ArrayList<>();
            ids.add(channel.id);
            index = 0;
        } else if (catchupUrl != null && !catchupUrl.isEmpty()) {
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
        // Per-channel memory (Quick Wins parity): restore volume / mute / aspect / speed for this channel.
        memEligible = !localPlayback && !catchupSession && channel != null && channel.id != null && !channel.id.isEmpty();
        if (memEligible) {
            float[] mem = prefs.channelMem(channel.id);
            if (mem != null) {
                playerVolume = Math.max(0, Math.min(100, Math.round(mem[0])));
                lastVolume = Math.max(1, playerVolume);
                muted = mem[1] > 0.5f;
                aspectMode = Math.max(0, Math.min(4, Math.round(mem[2])));
                if (mem[3] >= 0.25f && mem[3] <= 2f) playbackSpeed = mem[3];
            }
        }

        touchSlop = android.view.ViewConfiguration.get(this).getScaledTouchSlop();
        gestureDetector = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDown(@NonNull MotionEvent e) { return true; }
            @Override public boolean onSingleTapConfirmed(@NonNull MotionEvent e) { toggleControls(); return true; }
            @Override public void onLongPress(@NonNull MotionEvent e) {
                if (!controlsShown) showControls();
                openMoreMenu();
            }
            @Override public boolean onDoubleTap(@NonNull MotionEvent e) {
                if (!prefs.gestureDoubleTap()) return true;
                Ui.haptic(root);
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
        videoHost = new FrameLayout(this);
        videoHost.setBackgroundColor(Color.BLACK);
        root.addView(videoHost, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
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
                        gestureStartPos = engine == null ? 0L : engine.getPosition();
                        gestureSeekTarget = -1L;
                        gestureMode = 0;
                        gestureMoved = false;
                        break;
                    case MotionEvent.ACTION_MOVE: {
                        float dx = event.getX() - gestureStartX;
                        float dy = event.getY() - gestureStartY;
                        float adx = Math.abs(dx), ady = Math.abs(dy);
                        if (gestureMode == 0) {
                            if (ady > touchSlop * 1.4f && ady > adx * 1.15f) {
                                if (!prefs.gestureVertical()) { gestureMoved = true; break; }
                                float w = Math.max(1f, v.getWidth());
                                gestureMode = gestureStartX < w * 0.5f ? 1 : 2;
                                gestureMoved = true;
                                Ui.hapticTick(v);
                            } else if (adx > touchSlop * 1.4f && adx > ady * 1.15f) {
                                if (!prefs.gestureSeekHorizontal()) { gestureMoved = true; break; }
                                gestureMode = 3;
                                gestureMoved = true;
                                Ui.hapticTick(v);
                                if (engine != null) gestureStartPos = engine.getPosition();
                            }
                        }
                        if (gestureMode == 1 || gestureMode == 2) {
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
                        } else if (gestureMode == 3) {
                            long dur = (engine == null || !engine.supportsSeek()) ? -1L : engine.getDuration();
                            float w = Math.max(1f, v.getWidth());
                            if (dur <= 0) {
                                gestureSeekTarget = -1L;
                                showSeekIndicator("Live stream \u2014 seeking unavailable", -1);
                            } else {
                                long deltaMs = (long) (dx / w * 120000f); // full width swipe = 120 s
                                long target = Math.max(0L, Math.min(dur, gestureStartPos + deltaMs));
                                gestureSeekTarget = target;
                                int progress = (int) Math.max(0, Math.min(1000, target * 1000 / Math.max(1L, dur)));
                                showSeekIndicator((deltaMs < 0 ? "\u2212" : "+") + fmt(Math.abs(deltaMs))
                                        + "  \u00b7  " + fmt(target) + " / " + fmt(dur), progress);
                            }
                        }
                        break;
                    }
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if (gestureMode == 1 || gestureMode == 2) {
                            scheduleHideGestureBubble();
                        } else if (gestureMode == 3) {
                            long target = gestureSeekTarget;
                            if (event.getActionMasked() == MotionEvent.ACTION_UP && target >= 0 && engine != null && engine.supportsSeek()) {
                                engine.seekTo(target);
                                Ui.haptic(v);
                                showSeekIndicator("Seek  \u00b7  " + fmt(target), -1);
                                scheduleHideSeekIndicator(1300);
                            } else if (target < 0) {
                                scheduleHideSeekIndicator(1300);
                            } else {
                                scheduleHideSeekIndicator(0);
                            }
                            gestureSeekTarget = -1L;
                        }
                        gestureMode = 0;
                        break;
                }
                return true;
            }
        });
        root.addView(touchCatcher, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        root.addView(buildTopBarRef(), new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));
        bottomBar = (LinearLayout) buildBottomBarRef();
        root.addView(bottomBar, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        loading = new ProgressBar(this);
        loading.setIndeterminateTintList(Ui.tint(Color.WHITE));
        root.addView(loading, new FrameLayout.LayoutParams(
                Ui.dp(this, 46), Ui.dp(this, 46), Gravity.CENTER));

        root.addView(buildErrorBox(), errorLayoutParams());
        root.addView(buildConnectivityUi());

        FrameLayout.LayoutParams volLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.START);
        volLp.leftMargin = Ui.dp(this, 12);
        volLp.bottomMargin = Ui.dp(this, 154);
        root.addView(buildVolumePopup(), volLp);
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
            lp.leftMargin = bars.left;
            lp.rightMargin = bars.right;
            lp.bottomMargin = Ui.dp(this, 4) + bars.bottom;
            bottomBar.setLayoutParams(lp);
        }
        if (volumePopup != null && volumePopup.getLayoutParams() instanceof FrameLayout.LayoutParams) {
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) volumePopup.getLayoutParams();
            lp.leftMargin = Ui.dp(this, 12) + bars.left;
            lp.bottomMargin = Ui.dp(this, 154) + bars.bottom;
            volumePopup.setLayoutParams(lp);
        }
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

        seekIndicator = new LinearLayout(this);
        seekIndicator.setOrientation(LinearLayout.VERTICAL);
        seekIndicator.setGravity(Gravity.CENTER);
        seekIndicator.setPadding(Ui.dp(this, 18), Ui.dp(this, 12), Ui.dp(this, 18), Ui.dp(this, 12));
        seekIndicator.setBackground(Ui.playerGlass(this, 18, false));
        seekIndicator.setAlpha(0f);
        seekIndicator.setVisibility(View.INVISIBLE);
        seekIndicator.setClickable(false);
        seekIndicator.setFocusable(false);
        seekIndicatorText = Ui.text(this, "", 15, Color.WHITE);
        seekIndicatorText.setTypeface(seekIndicatorText.getTypeface(), Typeface.BOLD);
        seekIndicatorText.setGravity(Gravity.CENTER);
        seekIndicator.addView(seekIndicatorText);
        seekIndicatorBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        seekIndicatorBar.setMax(1000);
        seekIndicatorBar.setProgressTintList(Ui.tint(ui.accent));
        seekIndicatorBar.setProgressBackgroundTintList(Ui.tint(0x44FFFFFF));
        LinearLayout.LayoutParams sblp = new LinearLayout.LayoutParams(Ui.dp(this, 210), Ui.dp(this, 18));
        sblp.topMargin = Ui.dp(this, 4);
        seekIndicator.addView(seekIndicatorBar, sblp);
        seekIndicator.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        // Keep the swipe-seek indicator above the centre transport buttons so both stay legible.
        seekIndicator.setTranslationY(-Ui.dp(this, 96));
        overlay.addView(seekIndicator);
        return overlay;
    }

    private void showSeekIndicator(String text, int progress) {
        if (seekIndicator == null) return;
        handler.removeCallbacks(hideSeekIndicator);
        seekIndicatorText.setText(text);
        if (seekIndicatorBar != null) {
            if (progress >= 0) {
                seekIndicatorBar.setVisibility(View.VISIBLE);
                seekIndicatorBar.setProgress(Math.max(0, Math.min(1000, progress)));
            } else {
                seekIndicatorBar.setVisibility(View.GONE);
            }
        }
        seekIndicator.animate().cancel();
        seekIndicator.setVisibility(View.VISIBLE);
        seekIndicator.setAlpha(1f);
    }

    private void scheduleHideSeekIndicator(long delayMs) {
        if (seekIndicator == null) return;
        handler.removeCallbacks(hideSeekIndicator);
        if (delayMs <= 0) {
            hideSeekIndicator.run();
        } else {
            handler.postDelayed(hideSeekIndicator, delayMs);
        }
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
        if (engine == null) return;
        long dur = engine.getDuration();
        if (dur <= 0 || !engine.supportsSeek()) {
            showTapIndicator("Live stream", Gravity.CENTER);
            Ui.toast(this, "Live stream - seeking is not available");
            return;
        }
        long target = Math.max(0, Math.min(dur, engine.getPosition() + deltaMs));
        engine.seekTo(target);
        showTapIndicator((deltaMs < 0 ? "\u2212" : "+") + (Math.abs(deltaMs) / 1000L) + "s  \u00b7  " + fmt(target), gravity);
        showControls();
    }

    private void applyAspectMode(boolean announce) {
        if (engine != null) engine.applyAspect(aspectMode);
        if (announce) { saveChannelMem(); Ui.toast(this, "Aspect: " + ASPECT_LABELS[Math.max(0, Math.min(4, aspectMode))]); }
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
        epgProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        epgProgress.setMax(1000);
        epgProgress.setProgressTintList(Ui.tint(Color.parseColor("#7FD8FF")));
        epgProgress.setProgressBackgroundTintList(Ui.tint(0x337FD8FF));
        epgProgress.setVisibility(View.GONE);
        names.addView(title);
        names.addView(meta);
        names.addView(epgNowNext);
        LinearLayout.LayoutParams eplp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 3));
        eplp.topMargin = Ui.dp(this, 4);
        names.addView(epgProgress, eplp);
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
        watchLaterIcon.setColorFilter(Color.WHITE);
        watchLaterIcon.setPadding(Ui.dp(this, 11), Ui.dp(this, 11), Ui.dp(this, 11), Ui.dp(this, 11));
        watchLaterIcon.setBackground(Ui.selectable(this));
        watchLaterIcon.setContentDescription("Watch later");
        watchLaterIcon.setVisibility(View.GONE);
        watchLaterIcon.setOnClickListener(v -> toggleWatchLater());
        topBar.addView(watchLaterIcon, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));

        favIcon = new ImageView(this);
        favIcon.setImageResource(R.drawable.ic_star);
        favIcon.setColorFilter(0xFFF5B83D);
        favIcon.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        favIcon.setBackground(Ui.selectable(this));
        favIcon.setContentDescription("Favourite");
        favIcon.setOnClickListener(v -> toggleFavourite());
        topBar.addView(favIcon, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));
        ImageView legacyCast = iconOnly(R.drawable.ic_cast, Color.WHITE);
        legacyCast.setContentDescription("Play on TV");
        legacyCast.setOnClickListener(v -> playOnTv());
        topBar.addView(legacyCast, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));
        return topBar;
    }

    /** Subtle bottom control strip: thin seek/LIVE row + compact primary actions. */
    private View buildBottomBar() {
        int fg = Color.WHITE;
        int rail = 0x55FFFFFF;

        bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.VERTICAL);
        bottomBar.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 8));
        bottomBar.setBackground(gradient(false));
        bottomBar.setElevation(0f);

        LinearLayout seekRow = new LinearLayout(this);
        seekRow.setOrientation(LinearLayout.HORIZONTAL);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);
        current = Ui.text(this, "0:00", 11, fg);
        current.setMinWidth(Ui.dp(this, 40));
        seekRow.addView(current);
        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setProgressTintList(Ui.tint(ui.accent));
        seekBar.setThumbTintList(Ui.tint(fg));
        seekBar.setProgressBackgroundTintList(Ui.tint(rail));
        seekRow.addView(seekBar, new LinearLayout.LayoutParams(0, Ui.dp(this, 30), 1f));
        duration = Ui.text(this, "0:00", 11, fg);
        duration.setGravity(Gravity.END);
        duration.setMinWidth(Ui.dp(this, 46));
        seekRow.addView(duration);
        liveBadge = Ui.text(this, "LIVE", 10, Color.WHITE);
        liveBadge.setTypeface(liveBadge.getTypeface(), Typeface.BOLD);
        liveBadge.setGravity(Gravity.CENTER);
        liveBadge.setBackgroundResource(R.drawable.live_bg);
        liveBadge.setPadding(Ui.dp(this, 8), Ui.dp(this, 3), Ui.dp(this, 8), Ui.dp(this, 3));
        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        llp.setMargins(Ui.dp(this, 4), 0, 0, 0);
        seekRow.addView(liveBadge, llp);
        bottomBar.addView(seekRow);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams alp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        alp.topMargin = Ui.dp(this, 2);
        bottomBar.addView(actions, alp);

        mute = new ImageView(this);
        mute.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        mute.setColorFilter(fg);
        int mp = Ui.dp(this, 8);
        mute.setPadding(mp, mp, mp, mp);
        mute.setBackground(Ui.selectable(this));
        mute.setContentDescription("Mute or unmute  -  long-press for volume");
        mute.setOnClickListener(v -> toggleMute());
        mute.setOnLongClickListener(v -> { showVolumePopup(3200); return true; });
        actions.addView(mute, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));

        View spacer = new View(this);
        actions.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));

        actions.addView(compactButton(R.drawable.ic_quality, "Video quality", this::qualityDialog));
        actions.addView(compactButton(R.drawable.ic_audio, "Audio track", this::audioDialog));
        actions.addView(compactButton(R.drawable.ic_subtitles, "Subtitles", this::subtitlesDialog));
        actions.addView(compactButton(R.drawable.ic_aspect, "Aspect ratio", this::aspectDialog));
        actions.addView(compactButton(R.drawable.ic_more_vert, "More options", this::openMoreMenu));
        updateAudioUi();

        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {}
            @Override public void onStartTrackingTouch(SeekBar bar) { userSeeking = true; handler.removeCallbacks(hide); }
            @Override public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                if (engine == null) return;
                long dur = engine.getDuration();
                if (dur > 0 && engine.supportsSeek()) {
                    engine.seekTo((long) (dur * (bar.getProgress() / 1000.0)));
                    showControls();
                } else {
                    Ui.toast(PlayerActivity.this, "Live stream - seeking is not available");
                }
            }
        });
        return bottomBar;
    }

    private View compactButton(int res, String desc, Runnable action) {
        ImageView icon = new ImageView(this);
        icon.setImageResource(res);
        icon.setColorFilter(Color.WHITE);
        icon.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int p = Ui.dp(this, 9);
        icon.setPadding(p, p, p, p);
        icon.setBackground(Ui.selectable(this));
        icon.setContentDescription(desc);
        icon.setOnClickListener(v -> action.run());
        icon.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));
        return icon;
    }

    /** Compact primary transport floating over the video (no oversized panel). */
    private View buildCenterControls() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER);
        centerLeft = new ImageView(this);
        centerPlay = new ImageView(this);
        centerRight = new ImageView(this);
        styleCenterButton(centerLeft, 54, 24);
        styleCenterButton(centerPlay, 68, 30);
        styleCenterButton(centerRight, 54, 24);
        playPause = centerPlay;
        centerPlay.setImageResource(R.drawable.ic_play);
        centerPlay.setContentDescription("Play or pause");
        centerPlay.setOnClickListener(v -> togglePlay());
        centerLeft.setOnClickListener(v -> centerSideAction(-1));
        centerRight.setOnClickListener(v -> centerSideAction(1));
        int gap = Ui.dp(this, 22);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(Ui.dp(this, 54), Ui.dp(this, 54));
        lp.setMargins(gap, 0, gap, 0);
        row.addView(centerLeft, lp);
        LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(Ui.dp(this, 68), Ui.dp(this, 68));
        row.addView(centerPlay, plp);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(Ui.dp(this, 54), Ui.dp(this, 54));
        rlp.setMargins(gap, 0, gap, 0);
        row.addView(centerRight, rlp);
        centerControls = row;
        updateCenterButtons();
        return row;
    }

    private void styleCenterButton(ImageView v, int sizeDp, int iconDp) {
        v.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int p = Ui.dp(this, Math.max(0, (sizeDp - iconDp) / 2));
        v.setPadding(p, p, p, p);
        v.setBackground(Ui.playerGlass(this, sizeDp / 2f, true));
        v.setColorFilter(Color.WHITE);
        v.setClickable(true);
        v.setElevation(Ui.dp(this, 2));
    }

    private void centerSideAction(int dir) {
        if (isSeekablePlayback()) seekRelative(dir * 10000L, dir < 0 ? Gravity.START : Gravity.END);
        else switchChannel(dir);
        showControls();
    }

    private void updateCenterButtons() {
        if (centerLeft == null || centerRight == null) return;
        boolean seekable = isSeekablePlayback();
        centerLeft.setImageResource(seekable ? R.drawable.ic_replay_10 : R.drawable.ic_prev);
        centerRight.setImageResource(seekable ? R.drawable.ic_forward_10 : R.drawable.ic_next);
        centerLeft.setContentDescription(seekable ? "Back 10 seconds" : "Previous channel");
        centerRight.setContentDescription(seekable ? "Forward 10 seconds" : "Next channel");
    }

    /** Small anchored volume popup opened by long-pressing the speaker, hardware/wheel keys. */
    private View buildVolumePopup() {
        volumePopup = new LinearLayout(this);
        volumePopup.setOrientation(LinearLayout.VERTICAL);
        volumePopup.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
        volumePopup.setBackground(Ui.playerPanel(this));
        volumePopup.setElevation(Ui.dp(this, 10));
        volumePopup.setClickable(true);
        volumePopup.setVisibility(View.GONE);

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView label = Ui.text(this, "Volume", 12, Color.WHITE);
        label.setTypeface(label.getTypeface(), Typeface.BOLD);
        top.addView(label, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        volumePopupPct = Ui.text(this, "100%", 12, Color.WHITE);
        volumePopupPct.setGravity(Gravity.END);
        top.addView(volumePopupPct);
        volumePopup.addView(top);
        volumePopupBar = new SeekBar(this);
        volumePopupBar.setMax(100);
        volumePopupBar.setProgress(playerVolume);
        volumePopupBar.setProgressTintList(Ui.tint(ui.accent));
        volumePopupBar.setThumbTintList(Ui.tint(Color.WHITE));
        volumePopupBar.setProgressBackgroundTintList(Ui.tint(0x55FFFFFF));
        volumePopupBar.setContentDescription("Player volume");
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(Ui.dp(this, 200), Ui.dp(this, 34));
        blp.topMargin = Ui.dp(this, 2);
        volumePopup.addView(volumePopupBar, blp);
        volumePopupBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (!fromUser) return;
                changeVolume(progress, true);
                scheduleHideVolumePopup(2200);
            }
            @Override public void onStartTrackingTouch(SeekBar bar) {
                volumePopupDragging = true;
                handler.removeCallbacks(hideVolumePopup);
            }
            @Override public void onStopTrackingTouch(SeekBar bar) {
                volumePopupDragging = false;
                scheduleHideVolumePopup(1600);
                Ui.toast(PlayerActivity.this, isMutedNow() ? "Muted" : "Volume " + playerVolume + "%");
            }
        });
        return volumePopup;
    }

    private void syncVolumePopup() {
        if (volumePopupBar != null && !volumePopupDragging && volumePopupBar.getProgress() != playerVolume) {
            volumePopupBar.setProgress(playerVolume);
        }
        if (volumePopupPct != null) {
            volumePopupPct.setText(isMutedNow() ? "Muted" : playerVolume + "%");
        }
    }

    private void showVolumePopup(long autoHideMs) {
        if (volumePopup == null || inPip) return;
        handler.removeCallbacks(hideVolumePopup);
        syncVolumePopup();
        volumePopup.animate().cancel();
        volumePopup.setAlpha(1f);
        volumePopup.setVisibility(View.VISIBLE);
        scheduleHideVolumePopup(autoHideMs);
    }

    private void scheduleHideVolumePopup(long delayMs) {
        handler.removeCallbacks(hideVolumePopup);
        handler.postDelayed(hideVolumePopup, delayMs);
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

    private void setVolumeByStep(int delta, boolean showPopup) {
        int target = Math.max(0, Math.min(100, playerVolume + delta));
        changeVolume(target, true);
        if (showPopup) showVolumePopup(1800);
        showControls();
    }

    private void applyVolumeToPlayer() {
        if (engine == null) return;
        engine.setVolume(muted ? 0f : playerVolume / 100f);
    }

    private void saveAudio() {
        prefs.setPlayerAudio(playerVolume, muted, lastVolume);
        saveChannelMem();
    }

    private void saveChannelMem() {
        if (!memEligible || channel == null || channel.id == null || channel.id.isEmpty()) return;
        prefs.saveChannelMem(channel.id, playerVolume, muted, aspectMode, playbackSpeed);
    }

    private void updateAudioUi() {
        int icon = isMutedNow() ? R.drawable.ic_volume_off : R.drawable.ic_volume;
        if (mute != null) {
            mute.setImageResource(icon);
            mute.setColorFilter(Color.WHITE);
        }
        syncVolumePopup();
        if (volumeSlider != null && !volumeSliderDragging && volumeSlider.getProgress() != playerVolume) volumeSlider.setProgress(playerVolume);
        if (volumeSlider != null) volumeSlider.setContentDescription(isMutedNow() ? "Volume muted" : ("Volume " + playerVolume + "%"));
        if (volumePctText != null && volumePctText.getVisibility() == View.VISIBLE) volumePctText.setText(isMutedNow() ? "Muted" : playerVolume + "%");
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

    // ---- Chameleon Glass: the player picks up live accent colours from the channel logo ----
    private void applyChameleon(Channel c) {
        if (c == null) return;
        String pack = prefs.effectiveThemePack();
        boolean followLogo = "chameleon".equals(pack) || "classic".equals(pack);
        String key = (followLogo ? "logo:" : "pack:" + pack + ":") + (c.logo == null ? "" : c.logo) + "|" + c.name;
        if (key.equals(chamKey)) return;
        chamKey = key;
        if (!followLogo) { chamAccent = ui.accent; applyChamTints(chamAccent); return; }
        final String want = key;
        Chameleon.accentFor(this, c.logo, c.name, (accent, accent2) -> {
            if (isFinishing() || !want.equals(chamKey)) return;
            chamAccent = accent;
            applyChamTints(accent);
        });
    }

    private void applyChamTints(int accent) {
        if (accent == 0) return;
        try { if (seekBar != null) seekBar.setProgressTintList(Ui.tint(accent)); } catch (Throwable ignored) { }
        try { if (seekIndicatorBar != null) seekIndicatorBar.setProgressTintList(Ui.tint(accent)); } catch (Throwable ignored) { }
        try { if (volumePopupBar != null) volumePopupBar.setProgressTintList(Ui.tint(accent)); } catch (Throwable ignored) { }
        try { if (volumeSlider != null) volumeSlider.setProgressTintList(Ui.tint(accent)); } catch (Throwable ignored) { }
        try { if (epgProgress != null) { epgProgress.setProgressTintList(Ui.tint(accent)); epgProgress.setProgressBackgroundTintList(Ui.tint((accent & 0x00FFFFFF) | 0x33000000)); } } catch (Throwable ignored) { }
        try { if (epgNowNext != null) epgNowNext.setTextColor(accent); } catch (Throwable ignored) { }
        try { if (playBigBtn != null) playBigBtn.setBackground(oval(accent, 0)); } catch (Throwable ignored) { }
        try {
            if (liveBadge != null) {
                liveBadge.setBackground(Ui.rounded(accent, Ui.dp(this, 8)));
                liveBadge.setTextColor(luma(accent) > 0.62 ? 0xFF0A0D12 : Color.WHITE);
            }
        } catch (Throwable ignored) { }
        try { if (bottomBar != null) bottomBar.setBackground(chamGradient(false, accent)); } catch (Throwable ignored) { }
        try { if (topBar != null) topBar.setBackground(chamGradient(true, accent)); } catch (Throwable ignored) { }
    }

    private static float luma(int color) {
        return (0.2126f * Color.red(color) + 0.7152f * Color.green(color) + 0.0722f * Color.blue(color)) / 255f;
    }

    private GradientDrawable chamGradient(boolean top, int accent) {
        int base = Ui.blend(0xFF07080A, accent, 0.36f);
        int solid = (base & 0x00FFFFFF) | (top ? 0xE6000000 : 0xF2000000);
        int clear = (base & 0x00FFFFFF);
        return new GradientDrawable(top ? GradientDrawable.Orientation.TOP_BOTTOM : GradientDrawable.Orientation.BOTTOM_TOP, new int[]{solid, clear});
    }

    // ---- Phone-to-TV handoff ("Continue on TV") + last-played tracking for the remote's handoff card ----
    private String channelFirstHttpUrl(Channel ch) {
        if (ch == null || ch.streams == null) return "";
        try {
            for (StreamRef r : ch.streams.values()) {
                if (r != null && r.url != null && r.url.startsWith("http")) return r.url;
            }
        } catch (Exception ignored) { }
        return "";
    }

    private void saveLastPlayed(boolean force) {
        if (channel == null) return;
        long now = System.currentTimeMillis();
        if (!force && now - lastPlayedSaveAt < 4000L) return;
        lastPlayedSaveAt = now;
        try {
            boolean vod = isVodPlayback();
            long dur = engine != null ? engine.getDuration() : 0L;
            long pos = engine != null ? engine.getPosition() : 0L;
            boolean live = !vod || dur <= 60000L;
            if (live) { pos = 0; dur = 0; }
            else if (dur > 0 && pos >= dur - 20000L) { pos = 0; }
            org.json.JSONObject o = new org.json.JSONObject();
            o.put("id", channel.id == null ? "" : channel.id);
            o.put("name", channel.name == null ? "" : channel.name);
            o.put("url", channelFirstHttpUrl(channel));
            o.put("logo", channel.logo == null ? "" : channel.logo);
            o.put("pos", Math.max(0L, pos));
            o.put("dur", Math.max(0L, dur));
            o.put("live", live);
            o.put("at", now);
            prefs.setLastPlayed(o.toString());
        } catch (Exception ignored) { }
    }

    /** Sends this channel (and VOD position) to the paired TV so playback continues there. */
    private void playOnTv() {
        final Channel ch = channel;
        if (ch == null) return;
        final com.luciferopensource.iptv.remote.RemoteDevice d = new com.luciferopensource.iptv.remote.RemoteStore(this).active();
        if (d == null) {
            Ui.toast(this, "Pair a TV first: Phone remote & sync \u2192 Scan TV QR");
            try { startActivity(new Intent(this, com.luciferopensource.iptv.remote.RemoteActivity.class)); } catch (Exception ignored) { }
            return;
        }
        final org.json.JSONObject payload = new org.json.JSONObject();
        try {
            boolean vod = isVodPlayback();
            long dur = engine != null ? engine.getDuration() : 0L;
            long pos = engine != null ? engine.getPosition() : 0L;
            boolean live = !vod || dur <= 60000L;
            payload.put("channelId", ch.id == null ? "" : ch.id);
            payload.put("name", ch.name == null ? "" : ch.name);
            payload.put("url", channelFirstHttpUrl(ch));
            payload.put("logo", ch.logo == null ? "" : ch.logo);
            payload.put("live", live);
            payload.put("positionSec", (!live && dur > 0) ? pos / 1000.0 : 0.0);
            payload.put("durationSec", (!live && dur > 0) ? dur / 1000.0 : 0.0);
        } catch (Exception ignored) { }
        Ui.toast(this, "Sending to " + d.tvName + "\u2026");
        final long posNow = engine != null ? engine.getPosition() : 0L;
        final boolean vodNow = isVodPlayback();
        new Thread(() -> {
            try {
                com.luciferopensource.iptv.remote.RemoteTvClient.handoff(d, payload);
                runOnUiThread(() -> Ui.toast(PlayerActivity.this, "\u25B6 Continuing on " + d.tvName + (vodNow ? " from " + fmt(posNow) : "")));
            } catch (final Exception e) {
                runOnUiThread(() -> Ui.toast(PlayerActivity.this, e.getMessage() == null ? "TV not reachable on this Wi-Fi" : e.getMessage()));
            }
        }, "lucifer-handoff").start();
    }

    private GradientDrawable gradient(boolean top) {
        return new GradientDrawable(top ? GradientDrawable.Orientation.TOP_BOTTOM
                : GradientDrawable.Orientation.BOTTOM_TOP,
                top ? new int[]{0xDD000000, 0x00000000} : new int[]{0xEE000000, 0x00000000});
    }

    private ImageView iconOnly(int res) {
        return iconOnly(res, Color.WHITE);
    }

    private ImageView iconOnly(int res, int color) {
        ImageView v = new ImageView(this);
        v.setImageResource(res);
        v.setColorFilter(color);
        v.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        v.setBackground(Ui.selectable(this));
        return v;
    }

    private void setChannelUi() {
        if (channel == null) return;
        title.setText(channel.name);
        metaBase = channel.meta();
        lastLiveState = null;
        applyMeta(!ChannelMeta.isVod(channel) && !catchupSession);
        favIcon.setImageResource(prefs.isFavourite(channel.id) ? R.drawable.ic_star_filled : R.drawable.ic_star);
        favIcon.setColorFilter(prefs.isFavourite(channel.id) ? 0xFFF5B83D : Color.WHITE);
        if (watchLaterIcon != null) {
            boolean isVod = ChannelMeta.isVod(channel);
            watchLaterIcon.setVisibility(isVod ? View.VISIBLE : View.GONE);
            if (isVod) watchLaterIcon.setColorFilter(prefs.isWatchLater(channel.id) ? ui.accent : Color.WHITE);
        }
        Glide.with(this).load(channel.logo.isEmpty() ? null : channel.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(logo);
        applyChameleon(channel);
        lastPlayedSaveAt = 0;
        saveLastPlayed(true);
        loadEpgStrip(true);
        updateTransferControls();
        updateCenterButtons();
        Ui.applyTypography(topBar);
    }

    /** Subtle title meta line with a red LIVE badge prefix on live streams. */
    private void applyMeta(boolean live) {
        if (meta == null || channel == null || vodDownloading) return;
        if (live && !metaBase.isEmpty()) {
            String txt = "LIVE  \u00b7  " + metaBase;
            SpannableString ss = new SpannableString(txt);
            ss.setSpan(new ForegroundColorSpan(0xFFFF5A6E), 0, 4, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            ss.setSpan(new StyleSpan(Typeface.BOLD), 0, 4, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            meta.setText(ss);
        } else {
            meta.setText(metaBase);
        }
    }

    private StreamRef activeStreamRef() {
        if (currentCandidate != null && currentCandidate.ref != null) return currentCandidate.ref;
        if (channel == null) return null;
        StreamRef r = channel.streamFor(prefs.activeSource());
        if (r == null) r = channel.primaryStream();
        if (r == null && !channel.streams.isEmpty()) r = channel.streams.values().iterator().next();
        return r;
    }

    /** Secondary record/download entries now live in the More popup; keep transport icons in sync. */
    private void updateTransferControls() {
        updateCenterButtons();
    }

    /** Static VOD metadata, or any uploaded video the player detects as seekable/non-live. */
    private boolean isDownloadablePlayback() {
        if (channel == null) return false;
        if (ChannelMeta.isVod(channel)) return true;
        return isSeekablePlayback();
    }

    private boolean isSeekablePlayback() {
        return engine != null && engine.supportsSeek();
    }

    /** Leave an in-progress VOD download running in the background (shown in Downloads & recordings). */
    private void detachDownload() {
        DvrRecorder r = dvrRecorder;
        dvrRecorder = null;
        vodDownloading = false;
        if (r != null) { try { r.setListener(null); } catch (Exception ignored) { } }
        updateTransferControls();
        applyMeta(lastLiveState != null && lastLiveState);
    }

    private void stopActiveTransfer() {
        transferSeq++;
        DvrRecorder r = dvrRecorder;
        dvrRecorder = null;
        dvrRecording = false;
        vodDownloading = false;
        if (r != null) { try { r.stop(); } catch (Exception ignored) { } }
        updateTransferControls();
        applyMeta(lastLiveState != null && lastLiveState);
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
                    dvrRecording = false; dvrRecorder = null; updateTransferControls();
                    Ui.toast(PlayerActivity.this, message);
                } else if (ok && !isFinishing() && !isDestroyed()) {
                    // A manual stop advances transferSeq before the recorder finishes;
                    // still confirm where the saved recording went.
                    Ui.toast(PlayerActivity.this, message);
                }
            }
        });
        dvrRecorder.start();
        Ui.toast(this, "Recording started \u2014 manage in Downloads");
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
                    vodDownloading = false; dvrRecorder = null; updateTransferControls();
                    applyMeta(lastLiveState != null && lastLiveState);
                    Ui.toast(PlayerActivity.this, message);
                } else if (ok && !isFinishing() && !isDestroyed()) {
                    Ui.toast(PlayerActivity.this, message);
                }
            }
        });
        dvrRecorder.start();
        Ui.toast(this, "Download started \u2014 " + channel.name + " \u2014 manage in Downloads");
    }

    // ------------------------------------------------------------------
    // EPG NOW/NEXT strip + in-app reminder checks
    // ------------------------------------------------------------------
    private void loadEpgStrip(boolean showLoading) {
        final int gen = ++epgGeneration;
        epgPrograms = null;
        epgFetchedAt = 0;
        if (epgNowNext == null) return;
        currentProgram = null;
        if (channel == null || catchupSession) {
            epgNowNext.setVisibility(View.GONE);
            if (epgProgress != null) epgProgress.setVisibility(View.GONE);
            return;
        }
        String eid = EpgRepository.epgId(channel);
        if (eid.isEmpty()) {
            epgNowNext.setVisibility(View.GONE);
            if (epgProgress != null) epgProgress.setVisibility(View.GONE);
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
        currentProgram = cur;
        if (cur == null && nxt == null) {
            epgNowNext.setVisibility(View.GONE);
            if (epgProgress != null) epgProgress.setVisibility(View.GONE);
            return;
        }
        if (epgProgress != null) {
            if (cur != null && cur.end > cur.start) {
                long now = System.currentTimeMillis();
                int progress = (int) Math.max(0, Math.min(1000, (now - cur.start) * 1000L / (cur.end - cur.start)));
                if (epgProgress.getProgress() != progress) epgProgress.setProgress(progress);
                epgProgress.setVisibility(View.VISIBLE);
            } else {
                epgProgress.setVisibility(View.GONE);
            }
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
        if (engine != null && !isFinishing()) {
            String prefNow = prefs.playerEngine();
            if (!prefNow.equals(enginePrefAtBuild) && !prefNow.equals(engineRestartPromptedFor)) {
                engineRestartPromptedFor = prefNow;
                offerEngineRestart();
            }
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
        lastPlaybackExpiryUrl = "";
        if (channel == null) return out;
        LinkedHashSet<String> order = new LinkedHashSet<>();
        if (sourceOverrideId != null && !sourceOverrideId.isEmpty() && channel.streams.containsKey(sourceOverrideId)) { order.add(sourceOverrideId); sourceOverrideId = ""; }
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

    private void showJioErrorDialog(String msg) {
        if (failoverDialogShown || isFinishing() || catchupSession) return;
        failoverDialogShown = true;
        new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                .setTitle("Jio TV unavailable")
                .setMessage(msg)
                .setPositiveButton("Open Settings", (d, w) -> {
                    try { Ui.start(this, SettingsActivity.class); } catch (Exception ignored) { }
                })
                .setNegativeButton("Close", null)
                .show();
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
        doctorBootstrapAt = System.currentTimeMillis();
        if (channel != null && channel.id != null && !channel.id.equals(doctorForChannelId)) {
            doctorForChannelId = channel.id;
            doctorAutoCount = 0;
            doctorLastActionAt = 0;
            doctorBufferSince = 0;
            doctorLastMessage = "";
        }
        final int gen = playGeneration.get();
        if (pendingFallbackEngine == null) autoFallbackTried = false;
        errorBox.setVisibility(View.GONE);
        loading.setVisibility(View.VISIBLE);
        if (channel == null) {
            showError("No channel selected.");
            return;
        }
        tracksSig = "";
        readyPrefsApplied = false;
        if (channel.isJio()) {
            // Signed-in Jio channels have no fixed URL: ask Jio for the stream (and licence, if DASH) on demand.
            if (!channel.id.equals(candidateChannelId)) {
                candidateChannelId = channel.id;
                candidates.clear();
                currentCandidate = null;
                candidateIndex = 0;
                failoverDialogShown = false;
                resumePrompted = false;
                jioResolving = "";
            }
            if (candidates.isEmpty()) {
                if (jioResolving.equals(channel.id)) return;
                jioResolving = channel.id;
                releasePlayer();
                final int genJ = playGeneration.get();
                errorBox.setVisibility(View.GONE);
                loading.setVisibility(View.VISIBLE);
                updateTransferControls();
                final String chanId = channel.id;
                final Channel jioChannel = channel;
                new Thread(() -> {
                    com.luciferopensource.iptv.data.JioApi.Play play = null;
                    String err = null;
                    try {
                        play = com.luciferopensource.iptv.data.JioRepository.get(PlayerActivity.this).resolvePlay(jioChannel);
                    } catch (Exception e) {
                        err = e == null || e.getMessage() == null ? "Jio stream lookup failed" : e.getMessage();
                    }
                    final com.luciferopensource.iptv.data.JioApi.Play resolved = play;
                    final String failure = err;
                    handler.post(() -> {
                        if (genJ != playGeneration.get() || isFinishing() || isDestroyed()) return;
                        if (channel == null || !chanId.equals(channel.id)) return;
                        jioResolving = "";
                        if (resolved == null || resolved.url.isEmpty()) {
                            String msg = "Jio TV could not start " + jioChannel.name + ".\n\n"
                                    + (failure == null ? "Unknown error" : failure)
                                    + "\n\nIt may not be part of your plan, or your Jio session has expired. "
                                    + "Sign out and sign in again from Settings, Account.";
                            showError(msg);
                            showJioErrorDialog(msg);
                            return;
                        }
                        Map<String, String> hdrs = new LinkedHashMap<>();
                        hdrs.put("User-Agent", UA);
                        hdrs.putAll(com.luciferopensource.iptv.data.JioApi.authHeaders(PlayerActivity.this, jioChannel.jioId(), 0));
                        StreamRef ref = new StreamRef(com.luciferopensource.iptv.data.JioRepository.SOURCE_ID,
                                resolved.url, resolved.dash ? "dash" : "hls", hdrs,
                                new LinkedHashMap<String, String>(), resolved.license);
                        candidates.add(new StreamCandidate(com.luciferopensource.iptv.data.JioRepository.SOURCE_ID, "Jio TV", ref));
                        candidateIndex = 0;
                        currentCandidate = candidates.get(0);
                        buildPlayer();
                    });
                }, "lucifer-jio-resolve").start();
                return;
            }
        }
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
            try {
                String expProbe = targetUrl == null ? "" : targetUrl;
                if (!expProbe.isEmpty() && token != null && !token.isEmpty() && !expProbe.contains("__hdnea__")) {
                    expProbe += (expProbe.indexOf('?') >= 0 ? "&" : "?") + "__hdnea__=" + token;
                }
                lastPlaybackExpiryUrl = expProbe;
            } catch (Exception ignored) { }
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
        if (u.contains(".ts")) return MimeTypes.VIDEO_MP2T;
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

    /** Mobile data quality cap in px height (0 = uncapped / on Wi-Fi). */
    private int mobileCapHeight() {
        if (NetworkPolicy.isWifiOrEthernet(this)) return 0;
        return prefs.effectiveMobileCap();
    }

    /** mpv cannot use ClearKey/DASH, so those streams stay on Media3. */
    private boolean isMpvEligible(StreamRef ref, Map<String, String> keys) {
        if (ref == null) return false;
        if (ref.isDash()) return false;
        if (keys != null && !keys.isEmpty()) return false;
        if (ref.clearKeys != null && !ref.clearKeys.isEmpty()) return false;
        if (ref.licenseUrl != null && !ref.licenseUrl.isEmpty()) return false;
        String u = ref.url == null ? "" : ref.url.toLowerCase(Locale.ROOT);
        String f = ref.format == null ? "" : ref.format.toLowerCase(Locale.ROOT);
        if (u.contains(".mpd") || f.contains("dash") || u.contains(".mp3") || u.contains(".m4a")
                || u.contains(".aac") || f.contains("mp3") || f.contains("aac")) return false;
        return true;
    }

    private void releaseEngine() {
        if (engine != null) {
            try { engine.release(); } catch (Exception ignored) { }
            engine = null;
        }
        activeEngineId = "";
        if (videoHost != null) videoHost.removeAllViews();
    }

    private void releasePlayer() {
        playGeneration.incrementAndGet();
        releaseEngine();
    }

    private static String engineLabelFor(String pref) {
        if ("mpv".equals(pref)) return "mpv (libmpv)";
        if ("media3".equals(pref)) return "Media3 (ExoPlayer)";
        return "Auto (Media3 \u2192 mpv fallback)";
    }

    private String streamKindLabel(StreamRef ref) {
        if (ref == null) return "\u2014";
        String f = ref.format == null ? "" : ref.format.toLowerCase(Locale.ROOT);
        String u = ref.url == null ? "" : ref.url.toLowerCase(Locale.ROOT);
        if (ref.isDash() || f.contains("dash") || u.contains(".mpd")) return "DASH";
        if (f.contains("hls") || u.contains(".m3u8") || u.contains(".m3u")) return "HLS";
        return "Direct";
    }

    private void startPlayer(int gen, StreamRef ref, String url, String mimeType,
                             String token, String tokenHost,
                             Map<String, String> keys, Map<String, String> headers) {
        if (gen != playGeneration.get() || isFinishing() || isDestroyed()) return;
        try {
            String host = Uri.parse(url).getHost();
            DiagLog.log("player", "open " + (currentCandidate == null ? "stream" : currentCandidate.sourceName)
                    + " type=" + (mimeType == null ? "auto" : mimeType) + " host=" + host
                    + " drmKeys=" + (keys == null ? 0 : keys.size()) + " headers=" + (headers == null ? 0 : headers.size())
                    + " cap=" + mobileCapHeight() + "p enginePref=" + prefs.playerEngine());
        } catch (Exception ignored) { }

        currentMpvEligible = isMpvEligible(ref, keys);
        String pref = prefs.playerEngine();
        String note = "";
        String engineId;
        if (pendingFallbackEngine != null) {
            engineId = pendingFallbackEngine;
            pendingFallbackEngine = null;
        } else if ("mpv".equals(pref)) {
            if (currentMpvEligible) {
                engineId = MpvEngine.ENGINE_ID;
            } else if (prefs.playerAutoFallback()) {
                engineId = Media3Engine.ENGINE_ID;
                note = "mpv can't play this stream (DASH/ClearKey) \u2014 using Media3";
            } else {
                loading.setVisibility(View.GONE);
                showError("mpv cannot play DASH / ClearKey streams. Switch engine or turn on auto-fallback.");
                return;
            }
        } else {
            engineId = Media3Engine.ENGINE_ID;
        }
        if (MpvEngine.ENGINE_ID.equals(engineId) && !MpvSupport.isAvailable(this)) {
            String why = MpvSupport.reason(this);
            if (prefs.playerAutoFallback() || !"mpv".equals(pref)) {
                engineId = Media3Engine.ENGINE_ID;
                note = "mpv unavailable: " + why + " \u2014 using Media3";
            } else {
                loading.setVisibility(View.GONE);
                showError("mpv is not available: " + why);
                return;
            }
        }
        if (!note.isEmpty()) {
            lastFallbackNote = note;
            DiagLog.log("engine", note);
        }

        final long startAt = pendingSeekMs;
        pendingSeekMs = -1L;
        releaseEngine();
        try {
            PlaybackEngine e = MpvEngine.ENGINE_ID.equals(engineId) ? new MpvEngine(this) : new Media3Engine(this);
            e.applyAspect(aspectMode);
            e.createView(this, videoHost);
            e.applySubtitleStyle(subtitleStyle);
            engine = e;
            activeEngineId = engineId;
            enginePrefAtBuild = pref;
            prefs.setPlayerLastEngine(engineId);

            PlaybackEngine.Request req = new PlaybackEngine.Request();
            req.url = url;
            req.mimeType = mimeType;
            req.headers = headers;
            req.token = token;
            req.tokenHost = tokenHost;
            req.clearKeys = keys;
            req.licenseUrl = ref.isDash() ? ref.licenseUrl : "";
            req.dash = ref.isDash();
            req.startPositionMs = startAt;
            req.speed = 1f;
            req.volume = isMutedNow() ? 0f : playerVolume / 100f;
            req.bufferSeconds = prefs.bufferSeconds();
            req.mobileCapHeight = mobileCapHeight();
            e.prepare(req, new EngineListener(e));

            int cap = mobileCapHeight();
            if (cap > 0 && e instanceof Media3Engine) {
                int w = Math.round(cap * 16f / 9f);
                int bitrate = cap <= 480 ? 1200000 : (cap <= 720 ? 2600000 : 5000000);
                e.setVideoLimit(w, cap, bitrate);
                DiagLog.log("network", "Mobile data cap " + cap + "p (max " + bitrate / 1000 + " kbps) \u00b7 " + NetworkPolicy.transportLabel(this));
                if (!capNoticeShown) {
                    capNoticeShown = true;
                    Ui.toast(this, "Mobile data" + (prefs.dataSaver() ? " \u00b7 Data saver" : "") + ": capped to " + cap + "p");
                }
            }
            applyAspectMode(false);
            updateAudioUi();
            updateCenterButtons();
            if (!note.isEmpty()) Ui.toast(this, note);
        } catch (Throwable t) {
            lastEngineError = t.getClass().getSimpleName() + (t.getMessage() == null ? "" : ": " + t.getMessage());
            DiagLog.log("engine", "start failed: " + lastEngineError);
            if (MpvEngine.ENGINE_ID.equals(engineId)) {
                MpvSupport.markUnavailable("libmpv failed to start");
                releaseEngine();
                if (prefs.playerAutoFallback() || !"mpv".equals(pref)) {
                    pendingFallbackEngine = Media3Engine.ENGINE_ID;
                    pendingSeekMs = startAt;
                    handler.post(this::buildPlayer);
                    return;
                }
            }
            loading.setVisibility(View.GONE);
            showError("Player engine failed to start: " + lastEngineError);
        }
    }

    private final class EngineListener implements PlaybackEngine.Listener {
        private final PlaybackEngine owner;

        EngineListener(PlaybackEngine owner) { this.owner = owner; }

        private boolean stale(PlaybackEngine e) {
            return e != engine || e != owner || isFinishing() || isDestroyed();
        }

        @Override public void onReady(PlaybackEngine e) {
            if (stale(e)) return;
            loading.setVisibility(View.GONE);
            errorBox.setVisibility(View.GONE);
            resetReconnectState();
            stallSince = 0;
            updateProgress();
            if (e.supportsSeek() && !e.isLive()) e.setSpeed(playbackSpeed); else e.setSpeed(1f);
            scheduleHide();
            // First READY re-applies the saved track choices on the fully resolved track list
            // (fixes a silent saved audio language when tracks first appear in stages).
            if (!readyPrefsApplied) {
                readyPrefsApplied = true;
                applyTrackPreferences(true);
            } else {
                applyTrackPreferences(false);
            }
            if (!candidateReadyReported && currentCandidate != null) {
                candidateReadyReported = true;
                repo().reportPlayback(currentCandidate.sourceId, true, "", false);
            }
            updateTransferControls();
            maybeOfferResume();
        }

        @Override public void onBuffering(PlaybackEngine e, boolean buffering) {
            if (stale(e)) return;
            loading.setVisibility(buffering ? View.VISIBLE : View.GONE);
            if (!buffering) errorBox.setVisibility(View.GONE);
        }

        @Override public void onEnded(PlaybackEngine e) {
            if (stale(e)) return;
            if (sleepMode == SLEEP_MOVIE || sleepMode == SLEEP_CHANNEL) startSleepFade("ended");
            saveVodProgress(true);
            prefs.clearVodProgress(vodKey);
            showControls();
            setPlayIcon(false);
        }

        @Override public void onPlayingChanged(PlaybackEngine e, boolean playing) {
            if (stale(e)) return;
            setPlayIcon(playing);
            if (playing) {
                scheduleHide();
                updatePipParams();
            }
        }

        @Override public void onTracksChanged(PlaybackEngine e) {
            if (stale(e)) return;
            applyTrackPreferences(false);
        }

        @Override public void onError(PlaybackEngine e, String message, boolean network) {
            if (stale(e)) return;
            String m = message == null ? "" : message;
            lastEngineError = m;
            DiagLog.log("player-error", m.length() > 220 ? m.substring(0, 220) : m);
            if (tryEngineFallback(e, m, network)) return;
            if (prefs.autoReconnect() && network && scheduleReconnect(m)) return;
            resetReconnectState();
            if (tryFailover(m)) {
                resetReconnectAttempts();
                return;
            }
            showError(m);
            showFailoverDialog(m);
        }
    }

    /** Auto (and manual mpv) fallback between the two real engines without loops. */
    private boolean tryEngineFallback(PlaybackEngine from, String message, boolean network) {
        if (autoFallbackTried || network) return false;
        if (!prefs.playerAutoFallback() || engine == null || channel == null) return false;
        String pref = prefs.playerEngine();
        String lower = message == null ? "" : message.toLowerCase(Locale.ROOT);
        boolean drmOrHttp = lower.contains("drm") || lower.contains("clearkey") || lower.contains("licen")
                || lower.contains("http 401") || lower.contains("http 403") || lower.contains("expired")
                || lower.contains("bad_http_status") || lower.contains("unauthor");
        String next = null;
        if (Media3Engine.ENGINE_ID.equals(from.id())) {
            boolean decodeish = lower.contains("decod") || lower.contains("decoder") || lower.contains("unsupported")
                    || lower.contains("format") || lower.contains("parser") || lower.contains("container")
                    || lower.contains("codec") || lower.contains("renderer") || lower.contains("initialize")
                    || lower.contains("parsing");
            if ("auto".equals(pref) && currentMpvEligible && MpvSupport.isAvailable(this) && decodeish && !drmOrHttp) {
                next = MpvEngine.ENGINE_ID;
            }
        } else if (MpvEngine.ENGINE_ID.equals(from.id())) {
            next = Media3Engine.ENGINE_ID;
        }
        if (next == null) return false;
        autoFallbackTried = true;
        fallbackCount++;
        lastFallbackNote = from.displayName() + " failed \u2014 trying " + ("mpv".equals(next) ? "mpv" : "Media3");
        DiagLog.log("engine", lastFallbackNote);
        long pos = from.getPosition();
        pendingSeekMs = (pos > 1500 && from.getDuration() > 0) ? pos : -1L;
        pendingFallbackEngine = next;
        Ui.toast(this, "Switching player engine \u2014 " + ("mpv".equals(next) ? "mpv" : "Media3"));
        handler.post(this::buildPlayer);
        return true;
    }


    private void retry() {
        errorBox.setVisibility(View.GONE);
        resetReconnectAttempts();
        pendingFallbackEngine = null;
        autoFallbackTried = false;
        pendingSeekMs = -1L;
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
        if (lower.contains("mpv cannot play dash")) {
            // Deliberate engine gate (mpv selected for a DASH / ClearKey stream with auto-fallback off).
            errorText.setText("mpv cannot play DASH / ClearKey streams.\nSwitch engine to Media3 / Auto, or turn on auto-fallback.");
            errorBox.setVisibility(View.VISIBLE);
            showControls();
            return;
        }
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
        if (safeCode.isEmpty() && (lower.startsWith("mpv") || lower.startsWith("player engine"))) {
            safeCode = code.replaceAll("https?://\\S+", "").replaceAll("\\s+", " ").trim();
            if (safeCode.length() > 150) safeCode = safeCode.substring(0, 150);
        }
        errorText.setText(safeCode.isEmpty() ? friendly : friendly + "\n" + safeCode);
        errorBox.setVisibility(View.VISIBLE);
        showControls();
    }

    private void togglePlay() {
        if (engine == null) return;
        if (engine.isPlaying()) engine.pause(); else engine.play();
        showControls();
    }

    private void setPlayIcon(boolean playing) {
        if (playPause != null) playPause.setImageResource(playing ? R.drawable.ic_pause : R.drawable.ic_play);
    }

    private void toggleMute() {
        if (isMutedNow()) {
            muted = false;
            if (playerVolume <= 0) playerVolume = Math.max(1, Math.min(100, lastVolume));
        } else {
            muted = true;
        }
        applyVolumeToPlayer();
        updateAudioUi();
        saveAudio();
        showVolumePopup(1800);
        showControls();
    }

    private void toggleFavourite() {
        if (channel == null) return;
        final String favId = channel.id;
        final String favName = channel.name == null ? "" : channel.name;
        boolean added = prefs.toggleFavourite(favId);
        setChannelUi();
        Dialogs.snackbar(this, (added ? "Added to favourites" : "Removed from favourites") + (favName.isEmpty() ? "" : ": " + favName), "Undo", () -> {
            try {
                prefs.toggleFavourite(favId);
                if (channel != null && favId.equals(channel.id)) setChannelUi();
            } catch (Exception ignored) { }
        });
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
        saveLastPlayed(true);
        resetReconnectAttempts();
        index = next;
        channel = c;
        catchupSession = false;
        localPlayback = false;
        catchupResumeKey = "";
        vodKey = c.id;
        resumePrompted = false;
        lastVodSaveAt = 0;
        playbackSpeed = prefs.playerSpeed();
        pendingSeekMs = -1L;
        pendingFallbackEngine = null;
        autoFallbackTried = false;
        lastEngineError = "";
        prefs.addRecent(c.id);
        setChannelUi();
        buildPlayer();
        showControls();
    }

    private void aspectDialog() {
        showAspectPanel();
    }

    private void aspectDialogOld() {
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
            saveChannelMem();
            showControls();
        });
    }

    private static String speedLabel(float speed) {
        if (Math.abs(speed - 1f) < 0.001f) return "1x";
        String s = String.format(Locale.US, "%.2f", speed);
        while (s.endsWith("0")) s = s.substring(0, s.length() - 1);
        if (s.endsWith(".")) s = s.substring(0, s.length() - 1);
        return s + "x";
    }

    private void speedDialog() {
        showSpeedPanel();
    }

    private void speedDialogOld() {
        if (!isSeekablePlayback()) {
            Ui.toast(this, "Playback speed is available on videos and catch-up");
            return;
        }
        final float[] speeds = {0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f};
        final String[] labels = {"0.5x", "0.75x", "1x (normal)", "1.25x", "1.5x", "2x"};
        int selected = 2;
        for (int i = 0; i < speeds.length; i++) if (Math.abs(speeds[i] - playbackSpeed) < 0.01f) selected = i;
        Dialogs.options(this, "Playback speed", labels, selected, i -> {
            playbackSpeed = speeds[Math.max(0, Math.min(speeds.length - 1, i))];
            if (engine != null) engine.setSpeed(playbackSpeed);
            saveChannelMem();
            Ui.toast(this, "Speed: " + speedLabel(playbackSpeed));
            showControls();
        });
    }

    /** Long-press / More sheet: secondary actions live here instead of a bulky bottom panel. */
    private void openMoreMenu() {
        if (inPip || isFinishing() || isDestroyed()) return;
        openMoreMenuRef();
    }
    private void openMoreMenuOld() {
        final List<String> labels = new ArrayList<>();
        final List<Runnable> actions = new ArrayList<>();
        if (isSeekablePlayback()) {
            labels.add("Playback speed  ·  " + speedLabel(playbackSpeed));
            actions.add(this::speedDialog);
        }
        labels.add("Player engine  ·  " + engineLabelFor(prefs.playerEngine()));
        actions.add(this::engineDialog);
        labels.add("Engine diagnostics");
        actions.add(this::engineDiagnosticsDialog);
        labels.add("Troubleshooting");
        actions.add(this::troubleshootingDialog);
        String sleepLabel = "Sleep timer";
        if (sleepAt > 0) {
            long leftMin = Math.max(1L, (sleepAt - System.currentTimeMillis() + 59999L) / 60000L);
            sleepLabel += "  ·  " + leftMin + " min left";
        }
        labels.add(sleepLabel);
        actions.add(this::sleepDialog);
        if (canUsePip()) {
            labels.add("Picture-in-Picture");
            actions.add(this::enterPip);
        }
        labels.add(dvrRecording ? "Stop recording" : "Record stream");
        actions.add(this::toggleDvrRecording);
        if (vodDownloading || (isDownloadablePlayback() && DvrRecorder.canSave(this, activeStreamRef()))) {
            labels.add(vodDownloading ? "Cancel download" : "Download video");
            actions.add(this::toggleVodDownload);
        }
        labels.add("Retry stream");
        actions.add(this::retry);
        labels.add(fullscreen ? "Exit fullscreen" : "Fullscreen");
        actions.add(this::toggleFullscreen);
        Dialogs.actions(this, "More", labels.toArray(new String[0]), i -> {
            if (i >= 0 && i < actions.size()) actions.get(i).run();
        });
        scheduleHide();
    }

    private void engineDialog() {
        final String before = prefs.playerEngine();
        Dialogs.playerEngine(this, prefs, () -> {
            if (engine != null && !before.equals(prefs.playerEngine())) {
                offerEngineRestart();
            } else {
                updateCenterButtons();
                showControls();
            }
        });
    }

    /** Controlled restart from the last position when the engine preference changes during playback. */
    private void offerEngineRestart() {
        if (engine == null || isFinishing() || isDestroyed()) return;
        final long pos = engine.getPosition();
        final boolean seekable = isSeekablePlayback() || (pos > 1500 && engine.getDuration() > 0);
        final long restartAt = (seekable && pos > 1500) ? pos : -1L;
        String target = engineLabelFor(prefs.playerEngine());
        String msg = "Restart playback with " + target
                + (restartAt > 0 ? " from " + fmt(restartAt) : "")
                + "?\n\nThe current engine will be released and the same source will be opened again at the same position.";
        new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                .setTitle("Switch player engine")
                .setMessage(msg)
                .setPositiveButton("Restart now", (d, w) -> {
                    pendingSeekMs = restartAt;
                    pendingFallbackEngine = null;
                    autoFallbackTried = false;
                    engineRestartPromptedFor = prefs.playerEngine();
                    enginePrefAtBuild = prefs.playerEngine();
                    buildPlayer();
                    showControls();
                })
                .setNegativeButton("Later", (d, w) -> {
                    engineRestartPromptedFor = prefs.playerEngine();
                    enginePrefAtBuild = prefs.playerEngine();
                    Ui.toast(this, "Engine will change on the next playback");
                    showControls();
                })
                .show();
    }

    private void engineDiagnosticsDialog() {
        StringBuilder sb = new StringBuilder();
        sb.append("Requested engine: ").append(engineLabelFor(prefs.playerEngine())).append("\n");
        sb.append("Active engine: ").append(engine == null ? "—" : engine.displayName()).append("\n");
        String lastUsed = prefs.playerLastEngine();
        sb.append("Last used engine (saved): ").append(lastUsed.isEmpty() ? "—" : lastUsed).append("\n");
        sb.append("Auto-fallback: ").append(prefs.playerAutoFallback() ? "ON" : "OFF").append("\n");
        sb.append("mpv available: ").append(MpvSupport.isAvailable(this) ? "yes" : "no — " + MpvSupport.reason(this)).append("\n");
        sb.append("Device: Android ").append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT)
                .append(") · ").append(MpvSupport.abiSummary()).append("\n");
        sb.append("Engine fallbacks this session: ").append(fallbackCount).append("\n");
        if (currentCandidate != null) {
            sb.append("Source: ").append(currentCandidate.sourceName).append("\n");
        }
        StreamRef ref = currentCandidate == null ? null : currentCandidate.ref;
        if (ref != null) {
            String host = "";
            try { host = Uri.parse(ref.url).getHost(); } catch (Exception ignored) { }
            sb.append("Stream: ").append(streamKindLabel(ref));
            if (ref.clearKeys != null && !ref.clearKeys.isEmpty()) sb.append(" · ClearKey");
            if (host != null && !host.isEmpty()) sb.append(" · ").append(host);
            sb.append("\n");
        }
        if (engine != null) {
            long dur = engine.getDuration();
            long pos = engine.getPosition();
            boolean liveNow = !engine.supportsSeek() || dur <= 0;
            sb.append("Playback: ").append(liveNow ? "LIVE" : fmt(pos) + " / " + fmt(dur))
                    .append(" · speed ").append(speedLabel(engine.getSpeed()))
                    .append(" · volume ").append(playerVolume).append("%")
                    .append(muted ? " (muted)" : "").append("\n");
            for (String line : engine.diagnosticLines()) sb.append("• ").append(line).append("\n");
        }
        if (!lastFallbackNote.isEmpty()) sb.append("Last fallback: ").append(lastFallbackNote).append("\n");
        if (!lastEngineError.isEmpty()) {
            sb.append("Last engine error: ").append(lastEngineError.length() > 160 ? lastEngineError.substring(0, 160) : lastEngineError).append("\n");
        }
        new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                .setTitle("Engine diagnostics")
                .setMessage(sb.toString().trim())
                .setPositiveButton("Close", null)
                .setNeutralButton("Troubleshooting", (d, w) -> troubleshootingDialog())
                .show();
    }

    private void troubleshootingDialog() {
        String msg = "• Auto prefers Media3 (ExoPlayer) for every stream. mpv is tried only when Media3 fails to decode/parse an eligible non-DRM stream.\n\n"
                + "• mpv cannot play DASH or ClearKey streams. AstraX uses Media3 for those automatically when auto-fallback is ON.\n\n"
                + "• mpv requires Android 8.0 or newer and a bundled native ABI (arm64-v8a, armeabi-v7a, x86, x86_64).\n\n"
                + "• Switching engine while a video is playing asks before restarting the same source from the last position.\n\n"
                + "• Network drops are retried by Auto-reconnect (Playback & buffer). Repeated stream failures try the other active StreamBox sources.\n\n"
                + "• Media3 handles HLS, DASH, ClearKey and StreamBox headers; mpv handles HLS and direct MP4/MKV/WebM/TS streams.\n\n"
                + "• If a channel still fails, open Settings → Diagnostics for HTTP, DNS/TLS, DRM and copyable logs.";
        new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                .setTitle("Player troubleshooting")
                .setMessage(msg)
                .setPositiveButton("Close", null)
                .show();
    }

    // ------------------------------------------------------------------
    // Engine-agnostic track preferences
    // ------------------------------------------------------------------

    private String trackPrefSignature() {
        if (channel == null) return "";
        return channel.id + "|" + prefs.playerQuality() + "|" + mobileCapHeight() + "|" + prefs.captionsAlways()
                + "|" + prefs.audioPref(channel.id) + "|" + prefs.subtitlePref(channel.id) + "|" + activeEngineId;
    }

    private PlaybackEngine.TrackInfo bestVideoPick(List<PlaybackEngine.TrackInfo> tracks, int targetHeight) {
        if (tracks == null || targetHeight <= 0) return null;
        PlaybackEngine.TrackInfo best = null;
        int bestScore = Integer.MAX_VALUE;
        for (PlaybackEngine.TrackInfo t : tracks) {
            if (t.type != PlaybackEngine.TYPE_VIDEO || t.height <= 0 || t.height > targetHeight) continue;
            int score = (targetHeight - t.height) * 1000 + (t.height == targetHeight ? 0 : 1);
            if (score < bestScore) { bestScore = score; best = t; }
        }
        return best;
    }

    private PlaybackEngine.TrackInfo findTrack(List<PlaybackEngine.TrackInfo> tracks, int type, String key) {
        if (tracks == null || key == null || key.isEmpty()) return null;
        for (PlaybackEngine.TrackInfo t : tracks) {
            if (t.type == type && key.equals(t.key)) return t;
        }
        return null;
    }

    private PlaybackEngine.TrackInfo firstTrack(List<PlaybackEngine.TrackInfo> tracks, int type) {
        if (tracks == null) return null;
        for (PlaybackEngine.TrackInfo t : tracks) {
            if (t.type == type) return t;
        }
        return null;
    }

    /** Changes whenever the available track groups/ids/keys change (selected flags excluded). */
    private String trackStructureSignature(List<PlaybackEngine.TrackInfo> tracks) {
        if (tracks == null) return "";
        StringBuilder sb = new StringBuilder();
        for (PlaybackEngine.TrackInfo t : tracks) {
            sb.append(t.type).append(':').append(t.id).append(':').append(t.key)
                    .append(':').append(t.height).append(';');
        }
        return sb.toString();
    }

    /** Exact key match first, then a safe language/title fallback for re-labelled audio renditions. */
    private PlaybackEngine.TrackInfo findAudioTrack(List<PlaybackEngine.TrackInfo> tracks, String key) {
        PlaybackEngine.TrackInfo exact = findTrack(tracks, PlaybackEngine.TYPE_AUDIO, key);
        if (exact != null) return exact;
        if (tracks == null || key == null) return null;
        int bar = key.indexOf('|');
        String lang = (bar >= 0 ? key.substring(0, bar) : key).trim().toLowerCase(Locale.ROOT);
        if (!lang.isEmpty()) {
            for (PlaybackEngine.TrackInfo t : tracks) {
                if (t.type != PlaybackEngine.TYPE_AUDIO) continue;
                String tl = t.language == null ? "" : t.language.trim().toLowerCase(Locale.ROOT);
                if (!tl.isEmpty() && (tl.equals(lang) || tl.startsWith(lang) || lang.startsWith(tl))) return t;
            }
        }
        String label = (bar >= 0 && bar + 1 < key.length())
                ? key.substring(bar + 1).trim().toLowerCase(Locale.ROOT) : "";
        if (!label.isEmpty()) {
            for (PlaybackEngine.TrackInfo t : tracks) {
                if (t.type != PlaybackEngine.TYPE_AUDIO) continue;
                String tl = t.title == null ? "" : t.title.trim().toLowerCase(Locale.ROOT);
                if (!tl.isEmpty() && tl.equals(label)) return t;
            }
        }
        return null;
    }

    /** Applies saved quality / audio / subtitle choices once tracks are known. */
    private void applyTrackPreferences(boolean force) {
        if (engine == null || channel == null) return;
        List<PlaybackEngine.TrackInfo> tracks = engine.getTracks();
        if (tracks == null || tracks.isEmpty()) return;
        // Re-apply not only when preferences change but also when the track list structure
        // changes (e.g. HLS/DASH live audio groups arriving or refreshing): an override that
        // points at a vanished TrackGroup would otherwise leave the audio renderer silent.
        String sig = trackPrefSignature() + "|" + trackStructureSignature(tracks);
        if (!force && sig.equals(tracksSig)) return;
        tracksSig = sig;

        int q = prefs.playerQuality();
        int cap = mobileCapHeight();
        if (cap > 0 && (q == 0 || q > cap)) q = cap;
        if (q == 0) {
            engine.clearTrackOverride(PlaybackEngine.TYPE_VIDEO);
        } else {
            PlaybackEngine.TrackInfo pick = bestVideoPick(tracks, q);
            if (pick != null) engine.selectTrack(PlaybackEngine.TYPE_VIDEO, pick.id);
            else engine.clearTrackOverride(PlaybackEngine.TYPE_VIDEO);
        }

        String audioPref = prefs.audioPref(channel.id);
        if (!audioPref.isEmpty()) {
            PlaybackEngine.TrackInfo pick = findAudioTrack(tracks, audioPref);
            if (pick != null) {
                // Clear first so a forced re-apply at READY is a real selection change for Media3
                // (an identical TrackSelectionOverride is ignored and would leave a silent audio
                // renderer untouched); for mpv this is simply aid=auto followed by aid=<id>.
                engine.clearTrackOverride(PlaybackEngine.TYPE_AUDIO);
                engine.selectTrack(PlaybackEngine.TYPE_AUDIO, pick.id);
                DiagLog.log("player", "audio pref " + audioPref + " -> " + pick.label + " [" + pick.id + "]");
            } else {
                // Saved track not available in the current list: clear any stale override so the
                // default audio keeps playing; it is re-applied as soon as the track appears.
                engine.clearTrackOverride(PlaybackEngine.TYPE_AUDIO);
                engine.setAudioLanguageHint(TrackLabels.languageCode(channel.language));
                DiagLog.log("player", "audio pref " + audioPref + " not found in " + tracks.size() + " tracks, using auto");
            }
        } else {
            engine.clearTrackOverride(PlaybackEngine.TYPE_AUDIO);
            engine.setAudioLanguageHint(TrackLabels.languageCode(channel.language));
        }

        String subPref = prefs.subtitlePref(channel.id);
        String lc = TrackLabels.languageCode(channel.language);
        engine.clearTrackOverride(PlaybackEngine.TYPE_TEXT);
        if ("off".equals(subPref)) {
            if (prefs.captionsAlways()) {
                engine.setTrackTypeDisabled(PlaybackEngine.TYPE_TEXT, false);
                PlaybackEngine.TrackInfo anyText = firstTrack(tracks, PlaybackEngine.TYPE_TEXT);
                if (anyText != null) engine.selectTrack(PlaybackEngine.TYPE_TEXT, anyText.id);
                else engine.setPreferredTextLanguage(lc);
            } else {
                engine.setTrackTypeDisabled(PlaybackEngine.TYPE_TEXT, true);
            }
        } else if ("auto".equals(subPref)) {
            engine.setTrackTypeDisabled(PlaybackEngine.TYPE_TEXT, false);
            engine.setPreferredTextLanguage(lc);
        } else {
            PlaybackEngine.TrackInfo pick = findTrack(tracks, PlaybackEngine.TYPE_TEXT, subPref);
            engine.setTrackTypeDisabled(PlaybackEngine.TYPE_TEXT, false);
            if (pick != null) engine.selectTrack(PlaybackEngine.TYPE_TEXT, pick.id);
        }
    }

    private void qualityDialog() {
        if (engine == null) return;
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
            if (target == 0) {
                Ui.toast(this, "Quality: Auto");
            } else {
                PlaybackEngine.TrackInfo pick = engine == null ? null : bestVideoPick(engine.getTracks(), target);
                if (pick == null) Ui.toast(this, "Quality set to " + target + "p");
                else if (pick.height == target) Ui.toast(this, "Quality: " + target + "p");
                else Ui.toast(this, "Quality: " + pick.height + "p (nearest to " + target + "p)");
            }
            showControls();
        });
    }

    private void audioDialog() {
        showAudioTracksPanel();
    }

    private void audioDialogOld() {
        if (engine == null) return;
        List<PlaybackEngine.TrackInfo> tracks = engine.getTracks();
        final List<String> labels = new ArrayList<>();
        final List<String> keys = new ArrayList<>();
        labels.add("Auto / default");
        keys.add("");
        int selected = 0;
        int idx = 0;
        if (tracks != null) {
            for (PlaybackEngine.TrackInfo t : tracks) {
                if (t.type != PlaybackEngine.TYPE_AUDIO) continue;
                idx++;
                String label = t.label;
                if (t.selected) { selected = idx; label += "  ✓"; }
                labels.add(label);
                keys.add(t.key);
            }
        }
        if (labels.size() == 1) { Ui.toast(this, "No audio options available"); return; }
        Dialogs.options(this, "Audio track & language", labels.toArray(new String[0]), selected, i -> {
            if (engine == null) return;
            if (i <= 0) {
                prefs.setAudioPref(channel.id, "");
                engine.clearTrackOverride(PlaybackEngine.TYPE_AUDIO);
                engine.setAudioLanguageHint(TrackLabels.languageCode(channel.language));
                tracksSig = trackPrefSignature() + "|" + trackStructureSignature(engine.getTracks());
                Ui.toast(this, "Audio: Auto / default");
            } else {
                String key = keys.get(Math.max(0, Math.min(keys.size() - 1, i)));
                prefs.setAudioPref(channel.id, key);
                tracksSig = "";
                applyTrackPreferences(true);
                Ui.toast(this, "Audio: " + labels.get(i).replace("  ✓", ""));
            }
            showControls();
        });
    }

    private void subtitlesDialog() {
        showSubtitlePanel();
    }

    private void subtitlesDialogOld() {
        if (engine == null) return;
        List<PlaybackEngine.TrackInfo> tracks = engine.getTracks();
        final List<String> labels = new ArrayList<>();
        labels.add("Off");
        labels.add("Auto (preferred language)");
        final List<String> keys = new ArrayList<>();
        keys.add("off");
        keys.add("auto");
        String cur = prefs.subtitlePref(channel.id);
        int selected = "auto".equals(cur) ? 1 : 0;
        if (tracks != null) {
            for (PlaybackEngine.TrackInfo t : tracks) {
                if (t.type != PlaybackEngine.TYPE_TEXT) continue;
                String label = t.label;
                if (t.selected) label += "  ✓";
                if (cur.equals(t.key)) selected = labels.size();
                labels.add(label);
                keys.add(t.key);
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
            else Ui.toast(this, "Subtitles: " + labels.get(idx).replace("  ✓", ""));
            showControls();
        });
    }


    private void sleepDialog() {
        final int[] mins = {0, 15, 30, 45, 60, 90};
        final String[] labels = {"Off", "15 minutes", "30 minutes", "45 minutes", "60 minutes", "90 minutes", "Movie khatam hone par", "Channel band hone par TV off"};
        int selected = 0;
        if (sleepMode == SLEEP_FIXED) for (int i = 0; i < mins.length; i++) if (mins[i] == sleepChoiceMinutes && sleepAt > 0) selected = i;
        else if (sleepMode == SLEEP_MOVIE) selected = 6;
        else if (sleepMode == SLEEP_CHANNEL) selected = 7;
        Dialogs.options(this, "Sleep Timer 2.0", labels, selected, i -> {
            int idx = Math.max(0, Math.min(labels.length - 1, i));
            sleepFading = false;
            if (idx == 0) {
                sleepMode = SLEEP_OFF; sleepAt = 0; sleepChoiceMinutes = 0;
                Ui.toast(this, "Sleep timer off");
            } else if (idx == 6) {
                sleepMode = SLEEP_MOVIE; sleepAt = 0; sleepChoiceMinutes = 0;
                Ui.toast(this, "Movie khatam hote hi TV off — gentle fade ke saath");
            } else if (idx == 7) {
                sleepMode = SLEEP_CHANNEL; sleepAt = 0; sleepChoiceMinutes = 0;
                Ui.toast(this, "Channel band hote hi TV off — gentle fade ke saath");
            } else if (idx >= 1 && idx <= 5) {
                int m = mins[idx];
                sleepMode = SLEEP_FIXED;
                sleepAt = System.currentTimeMillis() + m * 60000L;
                sleepChoiceMinutes = m;
                Ui.toast(this, "Sleep timer: " + m + " minutes — gentle fade ke saath");
            }
            sleepShownMinute = -1;
            updateSleepUi();
            showControls();
        });
    }

    private String sleepMenuLabel() {
        if (sleepFading) return "Sleep timer  \u00b7  fading\u2026";
        if (sleepMode == SLEEP_FIXED && sleepAt > 0) return "Sleep timer  \u00b7  " + Math.max(1L, (sleepAt - System.currentTimeMillis() + 59999L) / 60000L) + " min left";
        if (sleepMode == SLEEP_MOVIE) return "Sleep timer  \u00b7  movie khatam hone par";
        if (sleepMode == SLEEP_CHANNEL) return "Sleep timer  \u00b7  channel band hone par";
        return "Sleep timer";
    }

    private void startSleepFade(String reason) {
        if (sleepFading) return;
        sleepFading = true;
        sleepFadeStart = System.currentTimeMillis();
        sleepFadeStartVol = engine != null ? Math.max(0.05f, Math.min(1f, engine.getVolume())) : 1f;
        sleepAt = 0;
        sleepShownMinute = -1;
        updateSleepUi();
        Ui.toast(this, "Good night \u2014 gentle fade shuru");
        showControls();
    }

    private void updateProgress() {
        if (engine == null || seekBar == null) return;
        long dur = engine.getDuration();
        long pos = engine.getPosition();
        boolean seekable = engine.supportsSeek() && dur > 0;
        boolean live = !seekable;
        if (lastLiveState == null || lastLiveState != live) {
            lastLiveState = live;
            applyMeta(live);
            updateCenterButtons();
        }
        seekBar.setVisibility(seekable ? View.VISIBLE : View.GONE);
        if (liveTimelineRow != null) liveTimelineRow.setVisibility(live ? View.VISIBLE : View.GONE);
        if (rightTimeGroup != null) rightTimeGroup.setVisibility(seekable ? View.VISIBLE : View.GONE);
        liveBadge.setVisibility(live ? View.VISIBLE : View.GONE);
        current.setVisibility(seekable ? View.VISIBLE : View.GONE);
        duration.setVisibility(seekable ? View.VISIBLE : View.GONE);
        if (seekable) {
            String dStr = fmt(dur);
            if (!dStr.contentEquals(duration.getText())) duration.setText(dStr);
            if (!userSeeking) {
                String cStr = fmt(pos);
                if (!cStr.contentEquals(current.getText())) current.setText(cStr);
                int targetProgress = (int) Math.max(0, Math.min(1000, pos * 1000 / Math.max(1, dur)));
                if (seekBar.getProgress() != targetProgress) seekBar.setProgress(targetProgress);
            }
        }
        long now = System.currentTimeMillis();
        tickSleep(now);
        tickStall(now);
        if (doctorSheetOpen && now - doctorSheetTickAt >= 1000L) { doctorSheetTickAt = now; updateDoctorSheet(); }
        if (engine != null && engine.isPlaying()) saveVodProgress(false);
        if (engine != null && engine.isPlaying()) saveLastPlayed(false);
        if (engine != null && engine.isPlaying()) {
            if (lastWatchTickAt > 0 && now > lastWatchTickAt) {
                int delta = (int) Math.min(3L, (now - lastWatchTickAt) / 1000L);
                if (delta > 0) prefs.addWatchStat(channel == null ? "" : channel.id, channel == null ? "" : channel.name, delta, delta * 65536L);
            }
            lastWatchTickAt = now;
        } else {
            lastWatchTickAt = 0L;
        }
        if (partyHost != null && partyHost.isRunning()) {
            if (now - lastPartyHostSyncAt >= 400L) {
                lastPartyHostSyncAt = now;
                partyHostSyncTick();
            }
            tickPartyHostEvents();
        }
    }

    private void tickSleep(long now) {
        if (sleepFading) {
            float p = Math.min(1f, (now - sleepFadeStart) / (float) SLEEP_FADE_MS);
            if (engine != null) {
                try { engine.setVolume(Math.max(0f, sleepFadeStartVol * (1f - p))); } catch (Exception ignored) { }
            }
            if (p >= 1f) {
                sleepFading = false;
                sleepMode = SLEEP_OFF; sleepChoiceMinutes = 0; sleepAt = 0;
                if (engine != null) {
                    try { engine.pause(); engine.setVolume(sleepFadeStartVol); } catch (Exception ignored) { }
                }
                updateSleepUi();
                Ui.toast(this, "Sleep timer ended \u2014 TV off (paused)");
                showControls();
            }
            return;
        }
        if (sleepMode == SLEEP_FIXED && sleepAt > 0 && now >= sleepAt) {
            startSleepFade("fixed");
            return;
        }
        if (sleepMode != SLEEP_OFF || sleepAt > 0) updateSleepUi();
    }

    private void updateSleepUi() {
        if (sleepChip == null) return;
        String text = null;
        if (sleepFading) text = "Sleep\u2026";
        else if (sleepMode == SLEEP_FIXED && sleepAt > 0) {
            long left = Math.max(0L, sleepAt - System.currentTimeMillis());
            long totalMin = (left + 59999L) / 60000L;
            text = totalMin <= 1 ? "Sleep <1m" : "Sleep " + totalMin + "m";
        } else if (sleepMode == SLEEP_MOVIE) text = "Sleep \u00b7 movie end";
        else if (sleepMode == SLEEP_CHANNEL) text = "Sleep \u00b7 channel end";
        if (text == null) {
            sleepChip.setVisibility(View.GONE);
            return;
        }
        if (!text.contentEquals(sleepChip.getText())) sleepChip.setText(text);
        sleepChip.setVisibility(View.VISIBLE);
    }

    private void tickStall(long now) {
        if (engine == null || channel == null) return;
        boolean buffering = engine.isBuffering() && engine.getPlayWhenReady();
        if (!buffering || reconnectPending || reconnectWaiting || resumingVod) {
            stallSince = 0;
            doctorBufferSince = 0;
            return;
        }
        if (stallSince == 0) stallSince = now;
        if (doctorBufferSince == 0) doctorBufferSince = now;
        // Smart Stream Doctor: ~2.2s of buffering triggers a quality / mirror failover before the 11s reconnect.
        if (now - doctorBufferSince > 2200L && now - doctorBootstrapAt > 4500L && now - doctorLastActionAt > 12000L && doctorAutoCount < 3 && prefs.autoReconnect()) {
            doctorBufferSince = 0;
            if (doctorAutoFailover(now)) { stallSince = 0; return; }
        }
        if (now - stallSince > 11000L && prefs.autoReconnect()) {
            stallSince = 0;
            scheduleReconnect("Stream stalled while buffering");
        }
    }

    /* ---------------- Smart Stream Doctor (auto buffering failover + live stats + Fix My Stream) ---------------- */
    private String doctorHeightLabel(int h) { return h > 0 ? (h >= 720 ? "HD " + h + "p" : h + "p") : "Stream"; }
    private String doctorShortLabel(int h) { return h > 0 ? h + "p" : "lower quality"; }
    private String doctorQualityMsg(int fromH, int toH) { return doctorHeightLabel(fromH) + " slow tha, " + doctorShortLabel(toH) + " pe switch kar diya"; }

    private int doctorCurrentHeight() {
        try {
            if (engine == null) return 0;
            Map<String, String> md = engine.streamMetadata();
            if (md == null) return 0;
            String res = md.get("resolution");
            if (res != null) {
                Matcher m = Pattern.compile("(\\d{2,4})\\s*[\\u00d7x]\\s*(\\d{2,4})").matcher(res);
                if (m.find()) {
                    int h = Integer.parseInt(m.group(2));
                    if (h > 0) return h;
                }
            }
        } catch (Exception ignored) { }
        return 0;
    }
    private String doctorFormatRate(long bps) {
        if (bps <= 0) return "\u2014";
        if (bps >= 1000000L) return String.format(Locale.US, bps >= 10000000L ? "%.0f Mbps" : "%.1f Mbps", bps / 1000000.0);
        if (bps >= 1000L) return Math.round(bps / 1000.0) + " kbps";
        return bps + " bps";
    }
    private String doctorFormatSec(long ms) {
        if (ms < 0) return "\u2014";
        double sec = ms / 1000.0;
        return (sec >= 10 ? String.valueOf(Math.round(sec)) : String.format(Locale.US, "%.1f", sec)) + "s";
    }
    private String doctorStatusLabel() {
        if (reconnectPending || reconnectWaiting) return "Reconnecting";
        if (engine == null) return "Idle";
        if (engine.isBuffering()) return "Buffering";
        return engine.isPlaying() ? "Healthy" : "Paused";
    }
    private String doctorMirrorLabel() {
        if (candidates == null || candidates.isEmpty()) return "Direct";
        String nm = currentCandidate == null ? "Direct" : currentCandidate.sourceName;
        return nm + " (" + (candidateIndex + 1) + "/" + candidates.size() + ")";
    }
    private int doctorLowerHeight() {
        try {
            if (engine == null) return 0;
            int cur = doctorCurrentHeight();
            if (cur <= 0) return 0;
            List<PlaybackEngine.TrackInfo> tracks = engine.getTracks();
            if (tracks == null || tracks.isEmpty()) return 0;
            int best = 0;
            for (PlaybackEngine.TrackInfo t : tracks) {
                if (t == null || t.type != PlaybackEngine.TYPE_VIDEO || t.height <= 0) continue;
                if (t.height >= cur - 30) continue;
                if (t.height > best) best = t.height;
            }
            return best;
        } catch (Exception ignored) { return 0; }
    }
    private void doctorNotify(String msg) {
        doctorLastMessage = msg == null ? "" : msg;
        try { prefs.setDoctorLast(doctorLastMessage); } catch (Exception ignored) { }
        DiagLog.log("doctor", doctorLastMessage);
        Ui.toast(this, doctorLastMessage);
        updateDoctorSheet();
    }
    private boolean doctorStepQuality(boolean fix) {
        int cur = doctorCurrentHeight();
        int lower = doctorLowerHeight();
        if (lower <= 0) return false;
        prefs.setPlayerQuality(lower);
        tracksSig = "";
        try { applyTrackPreferences(true); } catch (Exception ignored) { }
        if (fix) doctorNotify("Stream fix: " + doctorHeightLabel(cur) + " \u2192 " + doctorShortLabel(lower) + " (speed ke hisaab se)");
        else doctorNotify(doctorQualityMsg(cur, lower));
        return true;
    }
    private boolean doctorSwitchMirror(boolean fix) {
        if (candidates == null || candidateIndex + 1 >= candidates.size()) return false;
        StreamCandidate old = currentCandidate;
        candidateIndex = candidateIndex + 1;
        currentCandidate = candidates.get(candidateIndex);
        candidateReadyReported = false;
        tracksSig = "";
        String nm = currentCandidate.sourceName;
        String msg = fix ? ("Stream fix: mirror \"" + nm + "\" pe switch kar diya")
                : (doctorHeightLabel(doctorCurrentHeight()) + " slow tha, mirror \"" + nm + "\" pe switch kar diya");
        DiagLog.log("doctor", msg + " [" + (old == null ? "?" : old.sourceName) + " \u2192 " + nm + "]");
        doctorLastMessage = msg;
        try { prefs.setDoctorLast(msg); } catch (Exception ignored) { }
        Ui.toast(this, msg);
        handler.post(() -> { buildPlayer(); updateDoctorSheet(); });
        return true;
    }
    private boolean doctorAutoFailover(long now) {
        if (engine == null || channel == null || catchupSession) return false;
        if (doctorStepQuality(false)) { doctorAutoCount++; doctorLastActionAt = now; return true; }
        if (doctorSwitchMirror(false)) { doctorAutoCount++; doctorLastActionAt = now; return true; }
        if (now - doctorLastActionAt > 16000L) {
            doctorLastActionAt = now;
            doctorLastMessage = "Stream slow hai \u2014 \"Fix My Stream\" try karo";
            Ui.toast(this, doctorLastMessage);
            updateDoctorSheet();
        }
        return false;
    }
    private void doctorFixNow() {
        if (engine == null && (candidates == null || candidates.isEmpty())) { Ui.toast(this, "Pehle koi channel chalao"); return; }
        doctorLastActionAt = System.currentTimeMillis();
        if (doctorSwitchMirror(true)) { updateDoctorSheet(); return; }
        if (doctorStepQuality(true)) { updateDoctorSheet(); return; }
        doctorLastMessage = "Stream reload kar diya \u2014 dobara connect ho raha hai\u2026";
        try { prefs.setDoctorLast(doctorLastMessage); } catch (Exception ignored) { }
        DiagLog.log("doctor", doctorLastMessage);
        Ui.toast(this, doctorLastMessage);
        try { dismissSheet(); } catch (Exception ignored) { }
        retry();
        updateDoctorSheet();
    }
    private void doctorStatRow(LinearLayout body, String key, String label) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(Ui.dp(this, 2), Ui.dp(this, 5), Ui.dp(this, 2), Ui.dp(this, 5));
        TextView kl = Ui.text(this, label, 12, CLR_MUTED);
        row.addView(kl, new LinearLayout.LayoutParams(Ui.dp(this, 112), ViewGroup.LayoutParams.WRAP_CONTENT));
        TextView vl = Ui.text(this, "\u2014", 13, CLR_TEXT);
        vl.setTypeface(vl.getTypeface(), Typeface.BOLD);
        row.addView(vl, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        body.addView(row);
        doctorVals.put(key, vl);
    }
    private void doctorSetVal(String key, String val) {
        TextView t = doctorVals.get(key);
        if (t != null && val != null && !val.contentEquals(t.getText())) t.setText(val);
    }
    private void updateDoctorSheet() {
        if (!doctorSheetOpen || doctorVals.isEmpty()) return;
        try {
            Map<String, String> md = engine == null ? new HashMap<>() : engine.streamMetadata();
            if (md == null) md = new HashMap<>();
            int h = doctorCurrentHeight();
            String res = md.get("resolution");
            String resTxt = "\u2014";
            if (res != null && !res.isEmpty()) resTxt = res.replace(" \u00d7 ", "\u00d7") + (h > 0 ? " \u00b7 " + doctorHeightLabel(h) : "");
            else if (h > 0) resTxt = doctorHeightLabel(h);
            doctorSetVal("status", doctorStatusLabel());
            doctorSetVal("res", resTxt);
            doctorSetVal("bitrate", md.get("videoBitrate") != null ? md.get("videoBitrate") : "\u2014");
            doctorSetVal("buffer", engine == null ? "\u2014" : doctorFormatSec(engine.bufferAheadMs()));
            doctorSetVal("speed", engine == null ? "\u2014" : doctorFormatRate(engine.bandwidthEstimateBps()));
            doctorSetVal("source", doctorMirrorLabel());
            String expTxt = "Not in link";
            try {
                LinkExpiry.Info li = currentLinkExpiryInfo();
                if (li.present()) expTxt = li.text;
            } catch (Exception ignored2) { }
            doctorSetVal("expiry", expTxt);
            doctorSetVal("engine", engine == null ? "\u2014" : engine.displayName());
            if (doctorLastView != null) doctorLastView.setText(doctorLastMessage.isEmpty() ? "Abhi tak koi doctor action nahi" : doctorLastMessage);
        } catch (Exception ignored) { }
    }
    private void showDoctorPanel() {
        LinearLayout card = sheetOpen("Stream Doctor");
        LinearLayout body = sheetBody();
        doctorVals.clear();
        doctorSheetOpen = true;
        doctorLastView = null;
        body.addView(sheetNote((channel != null && channel.name != null ? channel.name : "Stream") + " \u2014 live stats, auto buffering failover aur one-tap fix."));
        sheetSection(body, "LIVE STATS");
        doctorStatRow(body, "status", "Status");
        doctorStatRow(body, "res", "Resolution");
        doctorStatRow(body, "bitrate", "Bitrate");
        doctorStatRow(body, "buffer", "Buffer");
        doctorStatRow(body, "speed", "Speed");
        doctorStatRow(body, "source", "Mirror / Source");
        doctorStatRow(body, "expiry", "Link expiry");
        doctorStatRow(body, "engine", "Engine");
        sheetSection(body, "LAST DOCTOR ACTION");
        doctorLastView = Ui.text(this, doctorLastMessage.isEmpty() ? "Abhi tak koi doctor action nahi" : doctorLastMessage, 13, CLR_TEXT);
        doctorLastView.setPadding(Ui.dp(this, 2), Ui.dp(this, 4), Ui.dp(this, 2), Ui.dp(this, 8));
        body.addView(doctorLastView);
        sheetSection(body, "FIX");
        body.addView(sheetRow("Fix My Stream", "Healthiest mirror / lower quality ya clean reload", false, false, this::doctorFixNow));
        body.addView(sheetRow("Reset mirrors & retry", "Fresh link resolve + replay", false, false, () -> { dismissSheet(); retry(); }));
        sheetScroll(card, body);
        updateDoctorSheet();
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
        if (localPlayback) return false;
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
        if (engine == null || channel == null) return false;
        long dur = engine.getDuration();
        return dur >= VOD_MIN_MS && engine.supportsSeek();
    }

    private void maybeOfferResume() {
        if (resumePrompted || resumingVod || engine == null || channel == null || vodKey.isEmpty()) return;
        if (!isVodPlayback()) { resumePrompted = true; return; }
        org.json.JSONObject vp = prefs.vodProgressFor(vodKey);
        if (vp == null) { resumePrompted = true; return; }
        final long savedPos = vp.optLong("p", 0L);
        long dur = engine.getDuration();
        if (savedPos < 15000L || savedPos > dur - 15000L) {
            prefs.clearVodProgress(vodKey);
            resumePrompted = true;
            return;
        }
        resumePrompted = true;
        final String cname = channel.name == null || channel.name.isEmpty() ? "this video" : channel.name;
        if (engine != null) engine.pause();
        new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                .setTitle("Continue watching")
                .setMessage("Resume " + cname + " from " + fmt(savedPos) + "?\n\n" + fmt(dur) + " total")
                .setPositiveButton("Resume", (d, w) -> {
                    if (engine != null) {
                        resumingVod = true;
                        engine.seekTo(savedPos);
                        engine.play();
                        Ui.toast(this, "Resumed from " + fmt(savedPos));
                        handler.postDelayed(() -> resumingVod = false, 600);
                    }
                    showControls();
                })
                .setNegativeButton("Start over", (d, w) -> {
                    prefs.clearVodProgress(vodKey);
                    if (engine != null) {
                        engine.seekTo(0);
                        engine.play();
                        Ui.toast(this, "Starting from the beginning");
                    }
                    showControls();
                })
                .setCancelable(false)
                .show();
    }

    private void saveVodProgress(boolean force) {
        if (engine == null || channel == null || vodKey.isEmpty() || resumingVod) return;
        if (!isVodPlayback()) return;
        long dur = engine.getDuration();
        long pos = engine.getPosition();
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
            if (engine != null) {
                boolean playing = engine.isPlaying();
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
        if (engine == null) return;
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
        if (!inPip && prefs.pipEnabled() && canUsePip() && engine != null && engine.isPlaying()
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
            if (seekIndicator != null) seekIndicator.setAlpha(0f);
            if (volumePopup != null) { handler.removeCallbacks(hideVolumePopup); volumePopup.setVisibility(View.GONE); }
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
        if (on) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.hide(WindowInsetsCompat.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            applyOrientationPreference();
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.show(WindowInsetsCompat.Type.systemBars());
        }
        if (topFullBtn != null) {
            topFullBtn.setImageResource(fullscreen ? R.drawable.ic_fullscreen_exit : R.drawable.ic_fullscreen);
            topFullBtn.setContentDescription(fullscreen ? "Exit fullscreen" : "Fullscreen");
        }
        if (root != null) root.requestApplyInsets();
        showControls();
    }

    /** Applies the player's auto-rotate preference (sensor rotation ON, portrait lock OFF) unless fullscreen/PiP owns orientation. */
    private void applyOrientationPreference() {
        if (inPip || fullscreen) return;
        setRequestedOrientation(prefs.playerAutoRotate()
                ? ActivityInfo.SCREEN_ORIENTATION_SENSOR
                : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
    }

    private void setAutoRotate(boolean on) {
        prefs.setPlayerAutoRotate(on);
        if (!on && fullscreen) {
            setFullscreen(false);
        } else {
            applyOrientationPreference();
            root.requestApplyInsets();
            showControls();
        }
        Ui.toast(this, on ? "Auto-rotate ON \u2014 rotate your phone to switch portrait / landscape"
                : "Auto-rotate OFF \u2014 player locked to portrait");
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
        if (centerControls != null) centerControls.animate().cancel();
        if (visible) {
            topBar.setVisibility(View.VISIBLE);
            bottomBar.setVisibility(View.VISIBLE);
            topBar.animate().alpha(1f).setDuration(160).start();
            bottomBar.animate().alpha(1f).setDuration(160).start();
            if (centerControls != null) {
                centerControls.setVisibility(View.VISIBLE);
                centerControls.animate().alpha(1f).setDuration(160).start();
            }
            scheduleHide();
        } else {
            if (volumePopup != null) {
                handler.removeCallbacks(hideVolumePopup);
                volumePopup.setVisibility(View.GONE);
            }
            topBar.animate().alpha(0f).setDuration(160).withEndAction(() -> {
                if (!controlsShown) {
                    topBar.setVisibility(View.GONE);
                    bottomBar.setVisibility(View.GONE);
                    if (centerControls != null) centerControls.setVisibility(View.GONE);
                }
            }).start();
            bottomBar.animate().alpha(0f).setDuration(160).start();
            if (centerControls != null) centerControls.animate().alpha(0f).setDuration(160).start();
        }
    }

    private void scheduleHide() {
        handler.removeCallbacks(hide);
        if (userSeeking || inPip) return;
        handler.postDelayed(hide, 3600);
    }

    private void handleVolumeKey(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_MUTE) {
            if (event.getRepeatCount() == 0) toggleMute();
            return;
        }
        long now = event.getEventTime();
        if (event.getRepeatCount() == 0 || now - lastVolumeKeyAt >= 100) {
            lastVolumeKeyAt = now;
            setVolumeByStep(keyCode == KeyEvent.KEYCODE_VOLUME_UP ? 5 : -5, true);
        }
    }

    /** Hardware volume keys always drive the shared player volume (not the system stream). */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int kc = event.getKeyCode();
        boolean down = event.getAction() == KeyEvent.ACTION_DOWN;
        boolean volume = kc == KeyEvent.KEYCODE_VOLUME_UP || kc == KeyEvent.KEYCODE_VOLUME_DOWN
                || kc == KeyEvent.KEYCODE_VOLUME_MUTE;
        boolean shortcut = kc == KeyEvent.KEYCODE_DPAD_UP || kc == KeyEvent.KEYCODE_DPAD_DOWN
                || kc == KeyEvent.KEYCODE_DPAD_LEFT || kc == KeyEvent.KEYCODE_DPAD_RIGHT
                || kc == KeyEvent.KEYCODE_DPAD_CENTER || kc == KeyEvent.KEYCODE_ENTER
                || kc == KeyEvent.KEYCODE_SPACE || kc == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                || kc == KeyEvent.KEYCODE_MEDIA_REWIND || kc == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD
                || kc == KeyEvent.KEYCODE_M || kc == KeyEvent.KEYCODE_F || kc == KeyEvent.KEYCODE_MENU
                || kc == KeyEvent.KEYCODE_PLUS || kc == KeyEvent.KEYCODE_EQUALS || kc == KeyEvent.KEYCODE_MINUS;
        // Dialog windows receive their own key events (Activity.dispatchKeyEvent is not called
        // while an AlertDialog is focused), so these shortcuts never break dialog navigation.
        if (volume || shortcut) {
            if (down) {
                pendingShortcutKey = kc;
                handleHardwareKey(kc, event);
            } else {
                // If the DOWN was consumed while a dialog was dismissing / touch mode changed,
                // still act on the UP so the first key press is never silently lost.
                boolean hadDown = pendingShortcutKey == kc;
                pendingShortcutKey = -1;
                if (!hadDown) handleHardwareKey(kc, event);
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    /** Mouse wheel / touchpad scroll adjusts the same shared player volume. */
    @Override
    public boolean onGenericMotionEvent(MotionEvent event) {
        if (event.getAction() == MotionEvent.ACTION_SCROLL) {
            int src = event.getSource();
            boolean pointer = (src & InputDevice.SOURCE_CLASS_POINTER) != 0
                    || (src & InputDevice.SOURCE_MOUSE) == InputDevice.SOURCE_MOUSE
                    || (src & InputDevice.SOURCE_TOUCHPAD) == InputDevice.SOURCE_TOUCHPAD;
            if (pointer) {
                float scroll = event.getAxisValue(MotionEvent.AXIS_VSCROLL);
                if (scroll == 0f) scroll = event.getAxisValue(MotionEvent.AXIS_WHEEL);
                if (scroll != 0f) {
                    long now = event.getEventTime();
                    if (now - lastVolumeKeyAt >= 80) {
                        lastVolumeKeyAt = now;
                        setVolumeByStep(scroll > 0f ? 5 : -5, true);
                    }
                    return true;
                }
            }
        }
        return super.onGenericMotionEvent(event);
    }

    /** Keyboard / D-pad / hardware button shortcuts. Returns true when the key was handled. */
    private boolean handleHardwareKey(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
                || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE) {
            handleVolumeKey(keyCode, event);
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_M) {
            if (event.getRepeatCount() == 0) toggleMute();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN
                || keyCode == KeyEvent.KEYCODE_PLUS || keyCode == KeyEvent.KEYCODE_EQUALS
                || keyCode == KeyEvent.KEYCODE_MINUS) {
            long now = event.getEventTime();
            if (event.getRepeatCount() == 0 || now - lastVolumeKeyAt >= 100) {
                lastVolumeKeyAt = now;
                int dir = (keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_PLUS
                        || keyCode == KeyEvent.KEYCODE_EQUALS) ? 1 : -1;
                setVolumeByStep(dir * 5, true);
            }
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_LEFT || keyCode == KeyEvent.KEYCODE_MEDIA_REWIND) {
            if (event.getRepeatCount() == 0) seekRelative(-10000L, Gravity.START);
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_RIGHT || keyCode == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
            if (event.getRepeatCount() == 0) seekRelative(10000L, Gravity.END);
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER
                || keyCode == KeyEvent.KEYCODE_SPACE || keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) {
            if (event.getRepeatCount() == 0) togglePlay();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_F) {
            if (event.getRepeatCount() == 0) toggleFullscreen();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            if (event.getRepeatCount() == 0) openMoreMenu();
            return true;
        }
        return false;
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (handleHardwareKey(keyCode, event)) return true;
        return super.onKeyDown(keyCode, event);
    }
    private void rebuildBottomBarRef() {
        if (root == null || bottomBar == null || inPip) return;
        boolean wasShown = controlsShown;
        int idx = root.indexOfChild(bottomBar);
        root.removeView(bottomBar);
        bottomBar = (LinearLayout) buildBottomBarRef();
        bottomBar.setAlpha(wasShown ? 1f : 0f);
        bottomBar.setVisibility(wasShown ? View.VISIBLE : View.GONE);
        root.addView(bottomBar, idx < 0 ? root.getChildCount() : idx,
                new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        lastLiveState = null;
        if (channel != null) setChannelUi();
        if (chamAccent != 0) applyChamTints(chamAccent);
        updateProgress();
        updateAudioUi();
        if (wasShown) showControls();
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (root != null) root.requestApplyInsets();
        if (root != null) root.post(() -> { applyAspectMode(false); rebuildBottomBarRef(); });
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
        saveLastPlayed(true);
        if (!inPip && engine != null) engine.pause();
        handler.removeCallbacks(hide);
    }

    @Override
    protected void onDestroy() {
        if (partyHost != null) { try { partyHost.stop(); } catch (Exception ignored) { } partyHost = null; }
        partySeenReacts.clear();
        if (partyUiTick != null) { handler.removeCallbacks(partyUiTick); partyUiTick = null; }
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


    /* ================================================================== *
     *  Unified Premium Media Player shell (reference layout)
     * ================================================================== */
    private static final int CLR_PINK = 0xFFE5326B;
    private static final int CLR_CARD = 0xFF1B1E26;
    private static final int CLR_CARD_SEL = 0xFFE5326B;
    private static final int CLR_PANEL = 0xFF0E1015;
    private static final int CLR_TEXT = 0xFFFFFFFF;
    private static final int CLR_MUTED = 0xFFAEB6C4;
    private static final String[] AP_COLORS = {"#ffffff", "#ffd21f", "#26d9ff", "#ff5a6e", "#3cf28a", "#b06bff", "#ff8a2a", "#38f2b3", "#3d8bff", "#000000"};
    private static final String[] AP_FONTS = {"Default", "Sans Serif", "Serif", "Monospace", "Rounded"};
    private static final float[] AP_SPEEDS = {0.25f, 0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f};

    private ImageView topPartyBtn, topExternalBtn, topPipBtn, topFullBtn, topCloseBtn;
    private ImageView playBigBtn;
    private SeekBar volumeSlider;
    private TextView volumePctText, timeSlash;
    private LinearLayout rightTimeGroup, liveTimelineRow;
    private boolean volumeSliderDragging;
    private SubtitleStyle subtitleStyle;
    private String subLangSel = "";
    private String subTab = "lang";
    private android.widget.ScrollView subScrollView;
    private android.app.Dialog sheetDlg;
    private Runnable partyStopPoll;
    private String sourceOverrideId = "";
    private boolean partyJoinRunning;
    private PartyHost partyHost;
    private TextView partyHostStatusView, partyStartBtn, partyEventView;
    private Runnable partyUiTick;
    private long lastPartyHostSyncAt;
    // Watch Party 2.0: guest state + reactions/remote controls (and host event feed).
    private String partyGuestToken = "", partyGuestBase = "";
    private boolean partyGuestRxInit = false;
    private long partyGuestLastReactionId = 0L;
    private final java.util.Set<Long> partySeenReacts = new java.util.HashSet<>();
    private android.widget.EditText partyAddrInput, partyCodeInput, partyNameInput;
    private TextView partyJoinStatusView;
    private static final int REQ_PARTY_SCAN = 7421;

    private GradientDrawable oval(int color, int strokeColor) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(color);
        if (strokeColor != 0) g.setStroke(Ui.dp(this, 1), strokeColor);
        return g;
    }

    private ImageView topAction(int iconRes, String desc, Runnable action) {
        ImageView v = new ImageView(this);
        v.setImageResource(iconRes);
        v.setColorFilter(Color.WHITE);
        v.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int p = Ui.dp(this, 10);
        v.setPadding(p, p, p, p);
        v.setBackground(oval(0xD91B1C21, 0x33FFFFFF));
        v.setContentDescription(desc);
        v.setOnClickListener(x -> action.run());
        int s = Ui.dp(this, 40);
        v.setLayoutParams(new LinearLayout.LayoutParams(s, s));
        LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) v.getLayoutParams();
        lp.setMargins(Ui.dp(this, 4), 0, Ui.dp(this, 4), 0);
        v.setLayoutParams(lp);
        return v;
    }

    private ImageView mediaAction(int iconRes, String desc, Runnable action) {
        ImageView v = new ImageView(this);
        v.setImageResource(iconRes);
        v.setColorFilter(Color.WHITE);
        v.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int p = Ui.dp(this, 8);
        v.setPadding(p, p, p, p);
        v.setBackground(Ui.selectable(this));
        v.setContentDescription(desc);
        v.setOnClickListener(x -> action.run());
        v.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 36), Ui.dp(this, 36)));
        return v;
    }

    private View buildTopBarRef() {
        topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
        topBar.setPadding(Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8));
        topBar.setBackground(gradient(true));
        View sp = new View(this);
        topBar.addView(sp, new LinearLayout.LayoutParams(0, 1, 1f));
        topPartyBtn = topAction(R.drawable.ic_group, "Watch Together", this::showPartyPanel);
        topExternalBtn = topAction(R.drawable.ic_open_external, "Open in external player", this::openExternalPlayer);
        topPipBtn = topAction(R.drawable.ic_pip, "Picture-in-Picture", this::enterPipIfPossible);
        topCastBtn = topAction(R.drawable.ic_cast, "Play on TV", this::playOnTv);
        topFullBtn = topAction(fullscreen ? R.drawable.ic_fullscreen_exit : R.drawable.ic_fullscreen, "Fullscreen", this::toggleFullscreen);
        topCloseBtn = topAction(R.drawable.ic_close, "Close player", this::onBackPressed);
        topBar.addView(topPartyBtn); topBar.addView(topExternalBtn); topBar.addView(topPipBtn); topBar.addView(topCastBtn); topBar.addView(topFullBtn); topBar.addView(topCloseBtn);
        return topBar;
    }

    private void enterPipIfPossible() {
        if (!canUsePip()) { Ui.toast(this, "Picture-in-Picture is not available"); return; }
        enterPip();
    }

    private View buildBottomBarRef() {
        boolean narrow = getResources().getConfiguration().screenWidthDp < 560;
        bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.VERTICAL);
        bottomBar.setPadding(Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        bottomBar.setBackground(gradient(false));

        // Info block: logo, title, meta, NOW/NEXT (EPG) + EPG progress
        LinearLayout infoRow = new LinearLayout(this);
        infoRow.setOrientation(LinearLayout.HORIZONTAL);
        infoRow.setGravity(Gravity.CENTER_VERTICAL);
        logo = new ImageView(this);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        infoRow.addView(logo, new LinearLayout.LayoutParams(Ui.dp(this, 38), Ui.dp(this, 38)));
        LinearLayout names = new LinearLayout(this);
        names.setOrientation(LinearLayout.VERTICAL);
        names.setPadding(Ui.dp(this, 9), 0, 0, 0);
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
        epgProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        epgProgress.setMax(1000);
        epgProgress.setProgressTintList(Ui.tint(Color.parseColor("#7FD8FF")));
        epgProgress.setProgressBackgroundTintList(Ui.tint(0x337FD8FF));
        epgProgress.setVisibility(View.GONE);
        names.addView(title); names.addView(meta); names.addView(epgNowNext);
        LinearLayout.LayoutParams eplp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 3));
        eplp.topMargin = Ui.dp(this, 3);
        names.addView(epgProgress, eplp);
        infoRow.addView(names, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        sleepChip = Ui.text(this, "", 10, Color.WHITE);
        sleepChip.setTypeface(sleepChip.getTypeface(), Typeface.BOLD);
        sleepChip.setPadding(Ui.dp(this, 8), Ui.dp(this, 4), Ui.dp(this, 8), Ui.dp(this, 4));
        sleepChip.setBackground(Ui.rounded(0x552B3A5C, Ui.dp(this, 12)));
        sleepChip.setVisibility(View.GONE);
        sleepChip.setOnClickListener(v -> sleepDialog());
        infoRow.addView(sleepChip);
        bottomBar.addView(infoRow);
        favIcon = new ImageView(this); watchLaterIcon = new ImageView(this); // accessible from More menu state

        // Timeline row: seek bar (VOD) or LIVE badge/timing (live)
        LinearLayout timelineRow = new LinearLayout(this);
        timelineRow.setOrientation(LinearLayout.HORIZONTAL);
        timelineRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 28));
        tlp.topMargin = Ui.dp(this, 4);
        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setProgressTintList(Ui.tint(CLR_PINK));
        seekBar.setThumbTintList(Ui.tint(Color.WHITE));
        seekBar.setProgressBackgroundTintList(Ui.tint(0x55FFFFFF));
        seekBar.setPadding(0, 0, 0, 0);
        timelineRow.addView(seekBar, new LinearLayout.LayoutParams(0, Ui.dp(this, 28), 1f));
        liveTimelineRow = new LinearLayout(this);
        liveTimelineRow.setOrientation(LinearLayout.HORIZONTAL);
        liveTimelineRow.setGravity(Gravity.CENTER_VERTICAL);
        liveBadge = Ui.text(this, "LIVE", 10, Color.WHITE);
        liveBadge.setTypeface(liveBadge.getTypeface(), Typeface.BOLD);
        liveBadge.setGravity(Gravity.CENTER);
        liveBadge.setBackgroundResource(R.drawable.live_bg);
        liveBadge.setPadding(Ui.dp(this, 8), Ui.dp(this, 3), Ui.dp(this, 8), Ui.dp(this, 3));
        liveTimelineRow.addView(liveBadge);
        liveTimelineRow.setVisibility(View.GONE);
        timelineRow.addView(liveTimelineRow, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        bottomBar.addView(timelineRow, tlp);

        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {}
            @Override public void onStartTrackingTouch(SeekBar bar) { userSeeking = true; handler.removeCallbacks(hide); }
            @Override public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                if (engine == null) return;
                long dur = engine.getDuration();
                if (dur > 0 && engine.supportsSeek()) { engine.seekTo((long) (dur * (bar.getProgress() / 1000.0))); showControls(); }
                else Ui.toast(PlayerActivity.this, "Live stream - seeking is not available");
            }
        });

        // Controls row(s)
        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.HORIZONTAL);
        controls.setGravity(Gravity.CENTER_VERTICAL);
        playBigBtn = new ImageView(this);
        playBigBtn.setImageResource(R.drawable.ic_play);
        playBigBtn.setColorFilter(Color.WHITE);
        playBigBtn.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int pp = Ui.dp(this, 9);
        playBigBtn.setPadding(pp, pp, pp, pp);
        playBigBtn.setBackground(oval(CLR_PINK, 0));
        playBigBtn.setContentDescription("Play or pause");
        playBigBtn.setOnClickListener(v -> togglePlay());
        LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42));
        plp.rightMargin = Ui.dp(this, 3);
        controls.addView(playBigBtn, plp);
        playPause = playBigBtn;
        controls.addView(mediaAction(R.drawable.ic_aspect, "Aspect ratio", this::showAspectPanel));
        controls.addView(mediaAction(R.drawable.ic_speed, "Playback speed", this::showSpeedPanel));
        controls.addView(mediaAction(R.drawable.ic_subtitles, "Subtitles", this::showSubtitlePanel));
        controls.addView(mediaAction(R.drawable.ic_audio, "Audio tracks", this::showAudioTracksPanel));
        controls.addView(mediaAction(R.drawable.ic_cloud, "Sources", this::showSourcesPanel));
        controls.addView(mediaAction(R.drawable.ic_info, "Stream info", this::showStreamInfoPanel));
        View csp = new View(this);
        controls.addView(csp, new LinearLayout.LayoutParams(0, 1, 1f));

        mute = new ImageView(this);
        mute.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int mp = Ui.dp(this, 7);
        mute.setPadding(mp, mp, mp, mp);
        mute.setBackground(Ui.selectable(this));
        mute.setContentDescription("Mute or unmute");
        mute.setOnClickListener(v -> toggleMute());
        mute.setOnLongClickListener(v -> { showVolumePopup(3200); return true; });
        controls.addView(mute, new LinearLayout.LayoutParams(Ui.dp(this, 34), Ui.dp(this, 34)));

        volumeSlider = new SeekBar(this);
        volumeSlider.setMax(100);
        volumeSlider.setProgress(playerVolume);
        volumeSlider.setProgressTintList(Ui.tint(CLR_PINK));
        volumeSlider.setThumbTintList(Ui.tint(Color.WHITE));
        volumeSlider.setProgressBackgroundTintList(Ui.tint(0x66FFFFFF));
        volumeSlider.setPadding(0, 0, 0, 0);
        volumeSlider.setContentDescription("Player volume");
        volumeSlider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) { if (fromUser) { changeVolume(progress, true); showVolumePctBriefly(); } }
            @Override public void onStartTrackingTouch(SeekBar bar) { volumeSliderDragging = true; handler.removeCallbacks(hide); if (volumePctText != null) volumePctText.setVisibility(View.VISIBLE); }
            @Override public void onStopTrackingTouch(SeekBar bar) { volumeSliderDragging = false; scheduleHide(); showVolumePctBriefly(); }
        });
        volumePctText = Ui.text(this, "", 10, Color.WHITE);
        volumePctText.setVisibility(View.GONE);

        rightTimeGroup = new LinearLayout(this);
        rightTimeGroup.setOrientation(LinearLayout.HORIZONTAL);
        rightTimeGroup.setGravity(Gravity.CENTER_VERTICAL);
        current = Ui.text(this, "0:00", 11, CLR_TEXT);
        current.setTypeface(Typeface.MONOSPACE);
        timeSlash = Ui.text(this, " / ", 11, CLR_TEXT);
        timeSlash.setTypeface(Typeface.MONOSPACE);
        duration = Ui.text(this, "0:00", 11, CLR_TEXT);
        duration.setTypeface(Typeface.MONOSPACE);
        rightTimeGroup.addView(current); rightTimeGroup.addView(timeSlash); rightTimeGroup.addView(duration);

        if (narrow) {
            bottomBar.addView(controls, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 46)));
            LinearLayout row2 = new LinearLayout(this);
            row2.setOrientation(LinearLayout.HORIZONTAL);
            row2.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(Ui.dp(this, 110), Ui.dp(this, 28));
            row2.addView(volumeSlider, slp);
            row2.addView(volumePctText, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            View sp2 = new View(this);
            row2.addView(sp2, new LinearLayout.LayoutParams(0, 1, 1f));
            row2.addView(rightTimeGroup);
            bottomBar.addView(row2, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 28)));
        } else {
            controls.addView(volumeSlider, new LinearLayout.LayoutParams(Ui.dp(this, 130), Ui.dp(this, 28)));
            controls.addView(volumePctText);
            controls.addView(rightTimeGroup);
            LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 46));
            clp.topMargin = Ui.dp(this, 2);
            bottomBar.addView(controls, clp);
        }
        updateAudioUi();
        return bottomBar;
    }

    private void showVolumePctBriefly() {
        if (volumePctText == null) return;
        volumePctText.setText(isMutedNow() ? "Muted" : playerVolume + "%");
        volumePctText.setVisibility(View.VISIBLE);
        handler.removeCallbacks(hideVolPct);
        handler.postDelayed(hideVolPct, 1400);
    }
    private final Runnable hideVolPct = () -> { if (volumePctText != null && !volumeSliderDragging) volumePctText.setVisibility(View.GONE); };

    private void openExternalPlayer() {
        StreamRef ref = activeStreamRef();
        if (ref == null || ref.url == null || !ref.url.startsWith("http")) { Ui.toast(this, "This stream cannot be opened in an external player"); return; }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(Uri.parse(ref.url), mimeFor(ref, ref.url) == null ? "video/*" : mimeFor(ref, ref.url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            boolean auth = (ref.headers != null && !ref.headers.isEmpty()) || (ref.clearKeys != null && !ref.clearKeys.isEmpty());
            startActivity(Intent.createChooser(i, "Open in external player"));
            if (auth) Ui.toast(this, "Opened in external player (provider headers/DRM may not transfer)");
        } catch (Exception e) { Ui.toast(this, "No app can open this stream externally"); }
    }

    /* ---------------- Shared dark sheet dialog ---------------- */
    private void dismissSheet() {
        doctorSheetOpen = false;
        doctorVals.clear();
        doctorLastView = null;
        if (sheetDlg != null) { try { sheetDlg.dismiss(); } catch (Exception ignored) { } sheetDlg = null; }
        partyHostStatusView = null;
        partyEventView = null;
        partyAddrInput = null; partyCodeInput = null; partyNameInput = null; partyJoinStatusView = null;
        subScrollView = null;
        partyStartBtn = null;
        if (partyUiTick != null) { handler.removeCallbacks(partyUiTick); partyUiTick = null; }
        // Guest party polling keeps running while the sheet is closed; it is stopped on Leave / finish.
        handler.removeCallbacks(hide); showControls();
    }

    private LinearLayout sheetOpen(String title) {
        dismissSheet();
        handler.removeCallbacks(hide);
        android.app.Dialog d = new android.app.Dialog(this, android.R.style.Theme_Translucent_NoTitleBar);
        d.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE);
        FrameLayout bg = new FrameLayout(this);
        bg.setBackgroundColor(0xF20B0D12);
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackgroundColor(CLR_PANEL);
        card.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 12));
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView h = Ui.text(this, title, 22, CLR_TEXT);
        h.setTypeface(h.getTypeface(), Typeface.BOLD);
        head.addView(h, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        ImageView x = new ImageView(this);
        x.setImageResource(R.drawable.ic_close);
        x.setColorFilter(Color.WHITE);
        int xp = Ui.dp(this, 9);
        x.setPadding(xp, xp, xp, xp);
        x.setBackground(oval(0x22FFFFFF, 0));
        x.setOnClickListener(v -> dismissSheet());
        head.addView(x, new LinearLayout.LayoutParams(Ui.dp(this, 40), Ui.dp(this, 40)));
        card.addView(head, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        bg.addView(card, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        d.setContentView(bg);
        android.view.Window w = d.getWindow();
        if (w != null) {
            w.setLayout(android.view.WindowManager.LayoutParams.MATCH_PARENT, android.view.WindowManager.LayoutParams.MATCH_PARENT);
            w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0xF20B0D12));
        }
        d.setOnDismissListener(z -> { if (sheetDlg == d) sheetDlg = null; doctorSheetOpen = false; doctorVals.clear(); doctorLastView = null; handler.removeCallbacks(hide); showControls(); });
        d.show();
        sheetDlg = d;
        return card;
    }

    private android.widget.ScrollView sheetScroll(LinearLayout card, View content) {
        android.widget.ScrollView sc = new android.widget.ScrollView(this);
        sc.setFillViewport(true);
        sc.addView(content, new android.widget.FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        card.addView(sc, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        return sc;
    }

    private LinearLayout sheetBody() {
        LinearLayout b = new LinearLayout(this);
        b.setOrientation(LinearLayout.VERTICAL);
        b.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 8));
        return b;
    }

    private TextView sheetNote(String text) {
        TextView t = Ui.text(this, text, 12, CLR_MUTED);
        t.setPadding(Ui.dp(this, 4), Ui.dp(this, 6), Ui.dp(this, 4), Ui.dp(this, 10));
        return t;
    }

    private View sheetRow(String label, String desc, boolean selected, boolean disabled, Runnable click) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 14), Ui.dp(this, 11), Ui.dp(this, 14), Ui.dp(this, 11));
        row.setBackground(Ui.rounded(selected ? CLR_CARD_SEL : 0x0DFFFFFF, Ui.dp(this, 12)));
        row.setAlpha(disabled ? 0.42f : 1f);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        TextView a1 = Ui.text(this, label, 15, CLR_TEXT);
        a1.setTypeface(a1.getTypeface(), Typeface.BOLD);
        col.addView(a1);
        if (desc != null && !desc.isEmpty()) {
            TextView a2 = Ui.text(this, desc, 11, selected ? 0xFFFFE1EA : CLR_MUTED);
            col.addView(a2);
        }
        row.addView(col, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (selected) {
            ImageView chk = new ImageView(this);
            chk.setImageResource(R.drawable.ic_check);
            chk.setColorFilter(Color.WHITE);
            row.addView(chk, new LinearLayout.LayoutParams(Ui.dp(this, 22), Ui.dp(this, 22)));
        }
        if (!disabled && click != null) row.setOnClickListener(v -> click.run());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = Ui.dp(this, 7);
        row.setLayoutParams(lp);
        return row;
    }

    private TextView sheetPill(String text, boolean on, Runnable click) {
        TextView t = Ui.text(this, text, 12, CLR_TEXT);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setGravity(Gravity.CENTER);
        t.setPadding(Ui.dp(this, 12), Ui.dp(this, 7), Ui.dp(this, 12), Ui.dp(this, 7));
        t.setBackground(Ui.rounded(on ? CLR_PINK : 0x16FFFFFF, Ui.dp(this, 9)));
        if (click != null) t.setOnClickListener(v -> click.run());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.rightMargin = Ui.dp(this, 7); lp.bottomMargin = Ui.dp(this, 6);
        t.setLayoutParams(lp);
        return t;
    }

    private LinearLayout sheetStepper(String label, String value, Runnable minus, Runnable plus, String resetLabel, Runnable reset) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(this, 2), Ui.dp(this, 4), Ui.dp(this, 2), Ui.dp(this, 4));
        TextView lb = Ui.text(this, label, 12, CLR_TEXT);
        lb.setTypeface(lb.getTypeface(), Typeface.BOLD);
        box.addView(lb);
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(0, Ui.dp(this, 5), 0, Ui.dp(this, 5));
        row.addView(sheetPill("−", false, minus));
        TextView val = Ui.text(this, value, 13, CLR_TEXT);
        val.setTypeface(Typeface.MONOSPACE);
        val.setGravity(Gravity.CENTER);
        val.setBackground(Ui.rounded(0x14FFFFFF, Ui.dp(this, 8)));
        val.setPadding(Ui.dp(this, 10), Ui.dp(this, 7), Ui.dp(this, 10), Ui.dp(this, 7));
        row.addView(val);
        row.addView(sheetPill("+", false, plus));
        if (resetLabel != null) row.addView(sheetPill(resetLabel, true, reset));
        box.addView(row);
        return box;
    }

    private LinearLayout sheetSwatches(String selected, java.util.function.Consumer<String> pick) {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.HORIZONTAL);
        wrap.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 4));
        for (String c : AP_COLORS) {
            View sw = new View(this);
            GradientDrawable g = new GradientDrawable();
            g.setShape(GradientDrawable.OVAL);
            g.setColor(Color.parseColor(c));
            boolean sel = c.equalsIgnoreCase(selected == null ? "" : selected);
            g.setStroke(Ui.dp(this, sel ? 3 : 1), sel ? Color.WHITE : 0x44FFFFFF);
            sw.setBackground(g);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(Ui.dp(this, 30), Ui.dp(this, 30));
            lp.rightMargin = Ui.dp(this, 7);
            sw.setLayoutParams(lp);
            sw.setOnClickListener(v -> pick.accept(c));
            wrap.addView(sw);
        }
        return wrap;
    }

    /* ---------------- Aspect Ratio panel ---------------- */
    private void showAspectPanel() {
        LinearLayout card = sheetOpen("Aspect Ratio");
        LinearLayout body = sheetBody();
        body.addView(sheetNote("Changes apply immediately to the video."));
        final String[] names = {"Stretch", "Fit", "Zoom", "Wide"};
        final String[] desc = {"Fill the screen, allow aspect-ratio distortion", "Show the whole picture with letterboxing", "Preserve aspect ratio, crop excess edges", "21:9 cinema frame with wider crop"};
        for (int i = 0; i < names.length; i++) {
            final int mode = i;
            body.addView(sheetRow(names[i], desc[i], aspectMode == i, false, () -> {
                aspectMode = mode; prefs.setPlayerAspect(mode); applyAspectMode(true); saveChannelMem(); dismissSheet();
            }));
        }
        sheetScroll(card, body);
    }

    /* ---------------- Playback speed panel ---------------- */
    private void showSpeedPanel() {
        LinearLayout card = sheetOpen("Playback speed");
        LinearLayout body = sheetBody();
        boolean seekable = isSeekablePlayback();
        if (!seekable) body.addView(sheetNote("Playback speed is unavailable on live streams. Choose a movie or episode (VOD) to change speed."));
        else body.addView(sheetNote("Applies to the current video. 1.0x is normal speed."));
        for (float sp : AP_SPEEDS) {
            final float speed = sp;
            String label = speed == 1f ? "1x" : speedLabel(speed);
            boolean sel = Math.abs(playbackSpeed - sp) < 0.01f;
            body.addView(sheetRow(label, sel ? "Selected" : "", sel, !seekable, () -> {
                playbackSpeed = speed; prefs.setPlayerSpeed(speed); saveChannelMem();
                if (engine != null && engine.supportsSeek()) engine.setSpeed(speed);
                Ui.toast(this, "Playback speed " + speedLabel(speed));
                dismissSheet();
            }));
        }
        sheetScroll(card, body);
    }

    /* ---------------- Audio Tracks panel ---------------- */
    private static String langNice(String code) {
        if (code == null) return "";
        String c = code.trim().toLowerCase(Locale.ROOT).split("[-_]")[0];
        switch (c) {
            case "hi": case "hin": return "Hindi";
            case "en": case "eng": return "English";
            case "ta": case "tam": return "Tamil";
            case "te": case "tel": return "Telugu";
            case "ml": case "mal": return "Malayalam";
            case "kn": case "kan": return "Kannada";
            case "mr": case "mar": return "Marathi";
            case "bn": case "ben": return "Bengali";
            case "gu": case "guj": return "Gujarati";
            case "pa": case "pan": return "Punjabi";
            case "ur": case "urd": return "Urdu";
            case "or": case "ori": return "Odia";
            case "as": case "asm": return "Assamese";
            case "ne": case "nep": return "Nepali";
            case "fr": case "fra": case "fre": return "French";
            case "bho": return "Bhojpuri";
            case "it": case "ita": return "Italian";
            case "es": case "spa": return "Spanish";
            case "de": case "deu": case "ger": return "German";
            default: return code.length() <= 3 ? code.toUpperCase(Locale.ROOT) : code;
        }
    }

    private String audioTitle(PlaybackEngine.TrackInfo t) {
        String nice = langNice(t.language);
        if (nice.isEmpty()) nice = langNice(t.title);
        if (nice.isEmpty()) nice = t.label == null ? "Audio" : t.label;
        return nice;
    }

    private void showAudioTracksPanel() {
        LinearLayout card = sheetOpen("Audio Tracks");
        LinearLayout body = sheetBody();
        if (engine == null) { body.addView(sheetNote("Open a channel to see audio tracks.")); sheetScroll(card, body); return; }
        List<PlaybackEngine.TrackInfo> tracks = engine.getTracks();
        final List<PlaybackEngine.TrackInfo> auds = new ArrayList<>();
        if (tracks != null) for (PlaybackEngine.TrackInfo t : tracks) if (t.type == PlaybackEngine.TYPE_AUDIO) auds.add(t);
        if (auds.isEmpty()) {
            body.addView(sheetNote("No alternative audio tracks were reported on this channel. The default stream audio is playing."));
            sheetScroll(card, body); return;
        }
        String curPref = channel == null ? "" : prefs.audioPref(channel.id);
        boolean anySelected = false;
        for (PlaybackEngine.TrackInfo t : auds) if (t.selected) anySelected = true;
        Map<String, String> meta = engine.streamMetadata();
        String codec = meta.get("audioCodec");
        body.addView(sheetRow("Auto / default", "Channel default audio" + (codec == null ? "" : " · " + codec), curPref.isEmpty(), false, () -> selectAudioTrack("")));
        for (PlaybackEngine.TrackInfo t : auds) {
            String title = audioTitle(t);
            StringBuilder d = new StringBuilder();
            if (t.language != null && !t.language.isEmpty()) d.append(t.language);
            if (codec != null && !codec.isEmpty()) d.append(d.length() > 0 ? " · " : "").append(codec);
            d.append(d.length() > 0 ? " · " : "").append(t.selected ? "Currently playing" : "Select audio track");
            boolean sel = !curPref.isEmpty() ? curPref.equals(t.key) : t.selected;
            body.addView(sheetRow(title, d.toString(), sel, false, () -> selectAudioTrack(t.key)));
        }
        sheetScroll(card, body);
    }

    private void selectAudioTrack(String key) {
        if (engine == null || channel == null) return;
        if (key == null || key.isEmpty()) {
            prefs.setAudioPref(channel.id, "");
            engine.clearTrackOverride(PlaybackEngine.TYPE_AUDIO);
            engine.setAudioLanguageHint(TrackLabels.languageCode(channel.language));
            tracksSig = trackPrefSignature() + "|" + trackStructureSignature(engine.getTracks());
            Ui.toast(this, "Audio: Auto / default");
        } else {
            prefs.setAudioPref(channel.id, key);
            tracksSig = "";
            applyTrackPreferences(true);
            PlaybackEngine.TrackInfo p = findAudioTrack(engine.getTracks(), key);
            Ui.toast(this, "Audio: " + (p == null ? "selected" : audioTitle(p)));
        }
        dismissSheet();
    }

    /* ---------------- Sources panel ---------------- */
    private void showSourcesPanel() {
        LinearLayout card = sheetOpen("Sources");
        LinearLayout body = sheetBody();
        if (channel == null || channel.streams.isEmpty()) { body.addView(sheetNote("No sources are configured for this channel.")); sheetScroll(card, body); return; }
        body.addView(sheetNote(channel.streams.size() > 1 ? "Choose a source for this channel. Playback reloads with that source's URL and headers." : "This channel has one playable source."));
        String curId = currentCandidate == null ? "" : currentCandidate.sourceId;
        for (Map.Entry<String, StreamRef> e : channel.streams.entrySet()) {
            final String sid = e.getKey();
            StreamRef r = e.getValue();
            if (r == null || r.url == null || r.url.isEmpty()) continue;
            com.luciferopensource.iptv.data.SourceConfig cfg = com.luciferopensource.iptv.data.Sources.byId(sid);
            String name = cfg == null ? sid : cfg.name;
            String host = "";
            try { host = Uri.parse(r.url).getHost(); } catch (Exception ignored) { }
            String type = r.isDash() ? "DASH" : (r.url.toLowerCase(Locale.ROOT).contains(".m3u8") || "hls".equalsIgnoreCase(r.format) ? "HLS" : "Direct stream");
            if (host != null && !host.isEmpty()) type += " · " + host;
            boolean sel = sid.equals(curId);
            body.addView(sheetRow(name + (sel ? " · Current" : ""), type, sel, false, () -> switchToSource(sid)));
        }
        sheetScroll(card, body);
    }

    private void switchToSource(String sid) {
        if (channel == null || !channel.streams.containsKey(sid)) return;
        StreamRef target = channel.streams.get(sid);
        if (target == null || target.url == null || target.url.isEmpty()) return;
        long pos = engine == null ? -1L : engine.getPosition();
        boolean vod = isSeekablePlayback() && pos > 1500;
        dismissSheet();
        sourceOverrideId = sid;
        candidates.clear();
        candidateChannelId = "";
        pendingSeekMs = vod ? pos : -1L;
        lastVodSaveAt = 0;
        pendingFallbackEngine = null;
        autoFallbackTried = false;
        resetReconnectState();
        buildPlayer();
        Ui.toast(this, "Switching source…");
    }

    /* ---------------- Stream Info panel ---------------- */
    private void showStreamInfoPanel() {
        LinearLayout card = sheetOpen("Stream Info");
        LinearLayout body = sheetBody();
        if (channel == null || engine == null) { body.addView(sheetNote("No active playback.")); sheetScroll(card, body); return; }
        Map<String, String> md = engine.streamMetadata();
        StreamRef ref = activeStreamRef();
        String srcName = currentCandidate == null ? "" : currentCandidate.sourceName;
        body.addView(sheetNote((channel.name == null ? "" : channel.name) + (engine.isLive() ? " · LIVE" : " · VOD")));
        sheetSection(body, "SOURCE");
        sheetKV(body, "Channel", channel.name);
        sheetKV(body, "Provider", srcName.isEmpty() ? "—" : srcName);
        sheetKV(body, "Type", streamKindLabel(ref));
        sheetKV(body, "Category", channel.category);
        sheetKV(body, "Quality", channel.hd ? "HD" : "SD");
        sheetSection(body, "TOKEN");
        final LinkExpiry.Info li = currentLinkExpiryInfo();
        LinkExpiry.Pill pill = LinkExpiry.pill(li);
        LinearLayout pillWrap = new LinearLayout(this);
        pillWrap.setOrientation(LinearLayout.HORIZONTAL);
        pillWrap.setPadding(Ui.dp(this, 2), Ui.dp(this, 2), 0, Ui.dp(this, 4));
        pillWrap.addView(linkExpiryPill(pill));
        body.addView(pillWrap);
        sheetKV(body, "Status", li.present() ? ("expired".equals(li.status) ? "Expired" : ("soon".equals(li.status) ? "Expiring soon" : "Active")) : "Not in link");
        sheetKV(body, "Expiry", li.present() ? li.text : "Not in link");
        if (li.present()) {
            final String expLine = li.text;
            body.addView(sheetRow("Copy expiry time", expLine, false, false, () -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newPlainText("Link expiry", expLine));
                        Ui.toast(this, "Expiry time copied");
                    }
                } catch (Exception ignored) { }
            }));
        }
        sheetSection(body, "VIDEO");
        sheetKV(body, "Codec", md.get("videoCodec"));
        sheetKV(body, "Resolution", md.get("resolution"));
        sheetKV(body, "Frame Rate", md.get("frameRate"));
        sheetKV(body, "Bitrate", md.get("videoBitrate"));
        sheetKV(body, "HDR", "Not reported");
        sheetKV(body, "Decoder", engine.displayName());
        sheetSection(body, "AUDIO");
        sheetKV(body, "Codec", md.get("audioCodec"));
        sheetKV(body, "Channels", md.get("channels"));
        sheetKV(body, "Sample Rate", md.get("sampleRate"));
        sheetKV(body, "Language", md.get("audioLanguage"));
        sheetKV(body, "Bitrate", md.get("audioBitrate"));
        sheetKV(body, "Tracks", md.get("tracks"));
        sheetSection(body, "SUBTITLE");
        String subPref = prefs.subtitlePref(channel.id);
        String subName = "Off";
        if ("auto".equals(subPref)) subName = "Auto (preferred language)";
        else if (!"off".equals(subPref)) {
            PlaybackEngine.TrackInfo pick = findTrack(engine.getTracks(), PlaybackEngine.TYPE_TEXT, subPref);
            subName = pick == null ? subPref : pick.label;
        }
        sheetKV(body, "Name", subName);
        sheetKV(body, "Language", md.get("audioLanguage") == null ? channel.language : channel.language);
        sheetKV(body, "Source", "Off".equals(subName) ? "—" : "Embedded track");
        sheetKV(body, "Format", engine instanceof MpvEngine ? "mpv native renderer" : "Media3 cue overlay");
        sheetKV(body, "Delay", subtitleStyle == null ? "0 ms" : subtitleStyle.delayMs + " ms");
        sheetSection(body, "PLAYBACK");
        sheetKV(body, "Engine", md.get("engine"));
        sheetKV(body, "State", md.get("state"));
        sheetKV(body, "Mode", "yes".equals(md.get("live")) ? "LIVE" : "VOD");
        sheetKV(body, "Position", md.get("position"));
        sheetKV(body, "Duration", md.get("duration"));
        sheetKV(body, "Speed", md.get("speed"));
        sheetKV(body, "Aspect", md.get("aspect"));
        sheetScroll(card, body);
    }

    private void sheetSection(LinearLayout body, String title) {
        TextView h = Ui.text(this, title, 11, CLR_MUTED);
        h.setTypeface(h.getTypeface(), Typeface.BOLD);
        h.setLetterSpacing(0.08f);
        h.setPadding(Ui.dp(this, 2), Ui.dp(this, 12), 0, Ui.dp(this, 4));
        body.addView(h);
    }

    private LinkExpiry.Info currentLinkExpiryInfo() {
        try {
            Map<String, String> eh = currentCandidate == null || currentCandidate.ref == null ? null : currentCandidate.ref.headers;
            LinkExpiry.Info li = LinkExpiry.info(lastPlaybackExpiryUrl, eh);
            if (!li.present() && currentCandidate != null && currentCandidate.ref != null) {
                li = LinkExpiry.info(currentCandidate.ref.url, eh);
            }
            return li;
        } catch (Exception e) {
            return new LinkExpiry.Info(0L, "none", "");
        }
    }

    private TextView linkExpiryPill(LinkExpiry.Pill pill) {
        Ui.Palette p = Ui.palette(this);
        int fg = "good".equals(pill.status) ? p.accent2 : ("soon".equals(pill.status) ? p.star : ("bad".equals(pill.status) ? p.live : p.text2));
        TextView t = Ui.text(this, pill.text, 12, fg);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setSingleLine(true);
        t.setGravity(Gravity.CENTER);
        t.setPadding(Ui.dp(this, 12), Ui.dp(this, 5), Ui.dp(this, 12), Ui.dp(this, 5));
        t.setBackground(Ui.rounded(Ui.blend(p.surface2, fg, 0.22f), Ui.dp(this, 20)));
        return t;
    }

    private void sheetKV(LinearLayout body, String k, String v) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(Ui.dp(this, 2), Ui.dp(this, 5), Ui.dp(this, 2), Ui.dp(this, 5));
        TextView kl = Ui.text(this, k, 12, CLR_MUTED);
        row.addView(kl, new LinearLayout.LayoutParams(Ui.dp(this, 112), ViewGroup.LayoutParams.WRAP_CONTENT));
        TextView vl = Ui.text(this, v == null || v.isEmpty() ? "Not reported" : v, 13, (v == null || v.isEmpty()) ? CLR_MUTED : CLR_TEXT);
        row.addView(vl, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        body.addView(row);
    }

    /* ---------------- Advanced Subtitle Controller ---------------- */
    private void showSubtitlePanel() {
        if (engine == null) return;
        if (subTab == null) subTab = "lang";
        renderSubtitleSheet(0);
    }

    private void renderSubtitleSheet(int scrollY) {
        LinearLayout card = sheetOpen("Subtitles");
        // Tab row
        LinearLayout tabs = new LinearLayout(this);
        tabs.setOrientation(LinearLayout.HORIZONTAL);
        tabs.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 8));
        String[] tabIds = {"lang", "tracks", "style"};
        String[] tabNames = {"Languages", "Subtitles", "Style"};
        for (int i = 0; i < 3; i++) {
            final String tid = tabIds[i];
            tabs.addView(sheetPill(tabNames[i], tid.equals(subTab), () -> { subTab = tid; renderSubtitleSheet(0); }));
        }
        card.addView(tabs);
        LinearLayout body = sheetBody();
        List<PlaybackEngine.TrackInfo> tracks = engine.getTracks();
        List<PlaybackEngine.TrackInfo> texts = new ArrayList<>();
        if (tracks != null) for (PlaybackEngine.TrackInfo t : tracks) if (t.type == PlaybackEngine.TYPE_TEXT) texts.add(t);
        String cur = channel == null ? "off" : prefs.subtitlePref(channel.id);
        PlaybackEngine.TrackInfo curTrack = null;
        if (!"off".equals(cur) && !"auto".equals(cur)) curTrack = findTrack(texts, PlaybackEngine.TYPE_TEXT, cur);
        if (curTrack == null) for (PlaybackEngine.TrackInfo t : texts) if (t.selected) { curTrack = t; break; }
        if (subLangSel == null) subLangSel = "";
        if (subLangSel.isEmpty()) {
            if ("off".equals(cur)) subLangSel = "None";
            else if (curTrack != null) subLangSel = langNice(curTrack.language).isEmpty() ? "Unknown" : langNice(curTrack.language);
            else subLangSel = "None";
        }
        if ("lang".equals(subTab)) {
            // Languages list with counts
            Map<String, Integer> counts = new LinkedHashMap<>();
            for (PlaybackEngine.TrackInfo t : texts) {
                String ln = langNice(t.language);
                if (ln.isEmpty()) ln = "Unknown";
                Integer c = counts.get(ln); counts.put(ln, c == null ? 1 : c + 1);
            }
            final int selectedCount = texts.size();
            body.addView(sheetRow("None", "Turn subtitles off", "off".equals(cur) && "None".equals(subLangSel), false, () -> selectSubtitle(null)));
            List<String> langs = new ArrayList<>(counts.keySet());
            Collections.sort(langs);
            if (langs.remove("Unknown")) langs.add(0, "Unknown");
            if (langs.isEmpty()) body.addView(sheetNote("No embedded subtitle tracks were detected on this channel."));
            for (String ln : langs) {
                final String lang = ln;
                int n = counts.get(ln);
                body.addView(sheetRow(ln, n + (n == 1 ? " track" : " tracks"), ln.equals(subLangSel) && !"off".equals(cur), false, () -> { subLangSel = lang; subTab = "tracks"; renderSubtitleSheet(0); }));
            }
        } else if ("tracks".equals(subTab)) {
            body.addView(sheetNote("Language: " + subLangSel));
            List<PlaybackEngine.TrackInfo> filtered = new ArrayList<>();
            if (!"None".equals(subLangSel)) {
                for (PlaybackEngine.TrackInfo t : texts) {
                    String ln = langNice(t.language); if (ln.isEmpty()) ln = "Unknown";
                    if (ln.equals(subLangSel) || "Unknown".equals(subLangSel)) filtered.add(t);
                }
            }
            if (filtered.isEmpty()) body.addView(sheetNote("Pick a language on the Languages tab to see its subtitle tracks."));
            for (PlaybackEngine.TrackInfo t : filtered) {
                final String key = t.key;
                boolean sel = cur.equals(key) || (curTrack != null && curTrack.key.equals(key));
                String badge = (engine instanceof MpvEngine ? "mpv native" : "WebVTT / embedded") + " · " + (t.language == null || t.language.isEmpty() ? "unknown" : t.language);
                body.addView(sheetRow(t.label == null ? "Subtitles" : t.label, badge, sel, false, () -> selectSubtitle(t)));
            }
        } else {
            if (subtitleStyle == null) subtitleStyle = prefs.subtitleStyle();
            final SubtitleStyle st = subtitleStyle;
            body.addView(sheetNote("Format: " + (engine instanceof MpvEngine ? "mpv native renderer (ASS/SSA, WebVTT, SRT)" : "Media3 cue overlay (WebVTT/embedded)") + (curTrack == null ? " · no active track" : " · " + curTrack.label)));
            body.addView(sheetStepper("Subtitle Delay", (st.delayMs >= 0 ? "+" : "") + String.format(Locale.US, "%.3f", st.delayMs / 1000.0) + "s",
                    () -> { st.delayMs = Math.max(-10000, st.delayMs - 50); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); },
                    () -> { st.delayMs = Math.min(10000, st.delayMs + 50); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); },
                    "Reset", () -> { st.delayMs = 0; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            TextView fl = Ui.text(this, "Font", 12, CLR_TEXT); fl.setTypeface(fl.getTypeface(), Typeface.BOLD); fl.setPadding(Ui.dp(this, 2), Ui.dp(this, 6), 0, Ui.dp(this, 4)); body.addView(fl);
            LinearLayout fr = new LinearLayout(this); fr.setOrientation(LinearLayout.HORIZONTAL);
            for (String f : AP_FONTS) fr.addView(sheetPill(f, f.equals(st.font), () -> { st.font = f; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            body.addView(fr);
            body.addView(sheetStepper("Font Size", st.size + "px",
                    () -> { st.size = Math.max(14, st.size - 2); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); },
                    () -> { st.size = Math.min(96, st.size + 2); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }, null, null));
            LinearLayout br = new LinearLayout(this); br.setOrientation(LinearLayout.HORIZONTAL);
            TextView bl = Ui.text(this, "Bold", 12, CLR_TEXT); bl.setTypeface(bl.getTypeface(), Typeface.BOLD); bl.setPadding(Ui.dp(this, 2), Ui.dp(this, 6), Ui.dp(this, 10), 0);
            br.addView(bl); br.addView(sheetPill("On", st.bold, () -> { st.bold = true; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            br.addView(sheetPill("Off", !st.bold, () -> { st.bold = false; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            body.addView(br);
            addColorRow(body, "Color", st.color, c -> { st.color = c; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); });
            body.addView(sheetStepper("Text Opacity", st.textOpacity + "%",
                    () -> { st.textOpacity = Math.max(0, st.textOpacity - 5); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); },
                    () -> { st.textOpacity = Math.min(100, st.textOpacity + 5); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }, null, null));
            addColorRow(body, "Background Color", st.bgColor, c -> { st.bgColor = c; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); });
            body.addView(sheetStepper("Background opacity", st.bgOpacity + "%",
                    () -> { st.bgOpacity = Math.max(0, st.bgOpacity - 5); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); },
                    () -> { st.bgOpacity = Math.min(100, st.bgOpacity + 5); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }, null, null));
            LinearLayout or = new LinearLayout(this); or.setOrientation(LinearLayout.HORIZONTAL);
            TextView ol = Ui.text(this, "Outline", 12, CLR_TEXT); ol.setTypeface(ol.getTypeface(), Typeface.BOLD); ol.setPadding(Ui.dp(this, 2), Ui.dp(this, 6), Ui.dp(this, 10), 0);
            or.addView(ol); or.addView(sheetPill("On", st.outline, () -> { st.outline = true; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            or.addView(sheetPill("Off", !st.outline, () -> { st.outline = false; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            body.addView(or);
            addColorRow(body, "Outline Color", st.outlineColor, c -> { st.outlineColor = c; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); });
            body.addView(sheetStepper("Outline opacity", st.outlineOpacity + "%",
                    () -> { st.outlineOpacity = Math.max(0, st.outlineOpacity - 5); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); },
                    () -> { st.outlineOpacity = Math.min(100, st.outlineOpacity + 5); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }, null, null));
            LinearLayout sr = new LinearLayout(this); sr.setOrientation(LinearLayout.HORIZONTAL);
            TextView sl = Ui.text(this, "Drop shadow", 12, CLR_TEXT); sl.setTypeface(sl.getTypeface(), Typeface.BOLD); sl.setPadding(Ui.dp(this, 2), Ui.dp(this, 6), Ui.dp(this, 10), 0);
            sr.addView(sl); sr.addView(sheetPill("On", st.shadow, () -> { st.shadow = true; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            sr.addView(sheetPill("Off", !st.shadow, () -> { st.shadow = false; saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            body.addView(sr);
            body.addView(sheetStepper("Bottom Offset", st.bottomOffset + "px",
                    () -> { st.bottomOffset = Math.max(0, st.bottomOffset - 4); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); },
                    () -> { st.bottomOffset = Math.min(200, st.bottomOffset + 4); saveSubtitleStyle(); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }, null, null));
            body.addView(sheetNote("Auto Sync Status\nManual timing · delay " + (st.delayMs >= 0 ? "+" : "") + String.format(Locale.US, "%.3f", st.delayMs / 1000.0) + "s. Reload re-reads the selected subtitle track; Capture sets delay to 0ms."));
            LinearLayout ar = new LinearLayout(this); ar.setOrientation(LinearLayout.HORIZONTAL);
            ar.addView(sheetPill("Reload", false, () -> { tracksSig = ""; applyTrackPreferences(true); if (engine != null) engine.applySubtitleStyle(subtitleStyle); Ui.toast(this, "Subtitles reloaded"); }));
            ar.addView(sheetPill("Capture", false, () -> { st.delayMs = 0; saveSubtitleStyle(); Ui.toast(this, "Subtitle delay reset to 0 ms (captured)"); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); }));
            body.addView(ar);
            TextView resetApp = sheetPill("Reset appearance", false, () -> { subtitleStyle = new SubtitleStyle(); prefs.setSubtitleStyle(subtitleStyle); if (engine != null) engine.applySubtitleStyle(subtitleStyle); Ui.toast(this, "Subtitle appearance reset"); renderSubtitleSheet(subScrollView == null ? 0 : subScrollView.getScrollY()); });
            resetApp.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            resetApp.setBackground(Ui.rounded(0x14FFFFFF, Ui.dp(this, 10)));
            resetApp.setPadding(Ui.dp(this, 14), Ui.dp(this, 11), Ui.dp(this, 14), Ui.dp(this, 11));
            body.addView(resetApp);
        }
        android.widget.ScrollView sc = sheetScroll(card, body);
        subScrollView = sc;
        if (scrollY > 0) sc.post(() -> sc.scrollTo(0, scrollY));
    }

    private void addColorRow(LinearLayout body, String label, String selected, java.util.function.Consumer<String> pick) {
        TextView l = Ui.text(this, label, 12, CLR_TEXT);
        l.setTypeface(l.getTypeface(), Typeface.BOLD);
        l.setPadding(Ui.dp(this, 2), Ui.dp(this, 6), 0, Ui.dp(this, 4));
        body.addView(l);
        body.addView(sheetSwatches(selected, pick));
    }

    private void saveSubtitleStyle() {
        if (subtitleStyle == null) subtitleStyle = new SubtitleStyle();
        prefs.setSubtitleStyle(subtitleStyle);
        if (engine != null) engine.applySubtitleStyle(subtitleStyle);
    }

    private void selectSubtitle(PlaybackEngine.TrackInfo pick) {
        if (channel == null || engine == null) return;
        if (pick == null) {
            prefs.setSubtitlePref(channel.id, "off");
            subLangSel = "None";
            tracksSig = "";
            applyTrackPreferences(true);
            if (engine != null) engine.applySubtitleStyle(subtitleStyle);
            Ui.toast(this, "Subtitles: Off");
            dismissSheet();
            return;
        }
        prefs.setSubtitlePref(channel.id, pick.key);
        tracksSig = "";
        applyTrackPreferences(true);
        if (engine != null) engine.applySubtitleStyle(subtitleStyle);
        String ln = langNice(pick.language); if (ln.isEmpty()) ln = "Unknown";
        subLangSel = ln;
        Ui.toast(this, "Subtitles: " + (pick.label == null ? "On" : pick.label));
        renderSubtitleSheet(0);
    }

    /* ---------------- Watch Party 2.0 (host QR + guest remote + reactions) ---------------- */
    private static final String[] PARTY_EMOJIS = {"\u2764\uFE0F", "\uD83D\uDE02", "\uD83D\uDD25", "\uD83D\uDC4F", "\uD83D\uDE2E"};

    private TextView partyWeighted(TextView t) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        lp.rightMargin = Ui.dp(this, 4);
        t.setLayoutParams(lp);
        return t;
    }

    private void showPartyPanel() {
        LinearLayout card = sheetOpen("Watch party");
        LinearLayout body = sheetBody();
        body.addView(sheetNote("Watch Party 2.0 \u00b7 Host / Join"));
        TextView d = Ui.text(this, "Host karo ya join karo \u2014 same Wi-Fi par sab synced. Guests phone se play/pause, seek aur reactions bhej sakte hain.", 13, 0xFFD5DAE4);
        d.setPadding(Ui.dp(this, 4), Ui.dp(this, 2), Ui.dp(this, 4), Ui.dp(this, 10));
        body.addView(d);
        TextView scan = sheetPill("Scan invite QR", false, this::scanPartyInvite);
        scan.setGravity(Gravity.CENTER);
        scan.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        scan.setPadding(Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 10));
        body.addView(scan);
        TextView start = sheetPill("Start watch party", true, null);
        start.setGravity(Gravity.CENTER);
        start.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        start.setPadding(Ui.dp(this, 12), Ui.dp(this, 13), Ui.dp(this, 12), Ui.dp(this, 13));
        start.setOnClickListener(v -> {
            if (partyHost != null && partyHost.isRunning()) stopPartyHost();
            else startPartyHost();
        });
        partyStartBtn = start;
        body.addView(start);
        TextView hostStatus = Ui.text(this, "", 12, CLR_TEXT);
        hostStatus.setPadding(Ui.dp(this, 6), Ui.dp(this, 10), Ui.dp(this, 6), Ui.dp(this, 6));
        hostStatus.setBackground(Ui.rounded(0x14FFFFFF, Ui.dp(this, 10)));
        body.addView(hostStatus, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        partyHostStatusView = hostStatus;
        TextView ev = Ui.text(this, "", 12, 0xFFFFD98A);
        ev.setPadding(Ui.dp(this, 6), Ui.dp(this, 4), Ui.dp(this, 6), Ui.dp(this, 4));
        body.addView(ev);
        partyEventView = ev;
        updatePartyHostUi();
        if (partyUiTick == null) {
            partyUiTick = new Runnable() {
                @Override public void run() {
                    if (partyHostStatusView == null) { partyUiTick = null; return; }
                    updatePartyHostUi();
                    handler.postDelayed(this, 1500);
                }
            };
        }
        handler.removeCallbacks(partyUiTick);
        handler.postDelayed(partyUiTick, 1500);

        body.addView(sheetNote("Join a party"));
        android.widget.EditText addr = new android.widget.EditText(this);
        addr.setHint("Host address e.g. 192.168.0.5:47831");
        addr.setTextColor(Color.WHITE); addr.setHintTextColor(CLR_MUTED);
        android.widget.EditText code = new android.widget.EditText(this);
        code.setHint("6-digit room code"); code.setTextColor(Color.WHITE); code.setHintTextColor(CLR_MUTED); code.setInputType(android.text.InputType.TYPE_CLASS_NUMBER); code.setMaxLines(1);
        android.widget.EditText name = new android.widget.EditText(this);
        name.setHint("Your name"); name.setTextColor(Color.WHITE); name.setHintTextColor(CLR_MUTED); name.setMaxLines(1);
        partyAddrInput = addr; partyCodeInput = code; partyNameInput = name;
        body.addView(addr); body.addView(code); body.addView(name);
        TextView status = Ui.text(this, partyJoinRunning && !partyGuestToken.isEmpty() ? "Joined \u00b7 syncing with host (guest remote active)" : "Scan QR ya address + 6-digit room code daalein. Join ke baad guest remote active ho jata hai.", 12, CLR_MUTED);
        status.setPadding(Ui.dp(this, 4), Ui.dp(this, 10), Ui.dp(this, 4), Ui.dp(this, 8));
        partyJoinStatusView = status;
        body.addView(status);
        TextView join = sheetPill("Join", true, this::joinPartyFromSheet);
        join.setGravity(Gravity.CENTER);
        join.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        join.setPadding(Ui.dp(this, 12), Ui.dp(this, 11), Ui.dp(this, 12), Ui.dp(this, 11));
        body.addView(join);
        TextView leave = sheetPill("Leave party", false, this::leavePartyGuest);
        leave.setGravity(Gravity.CENTER);
        leave.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        body.addView(leave);

        body.addView(sheetNote("Guest remote (phone)"));
        LinearLayout ctrlRow = new LinearLayout(this);
        ctrlRow.setOrientation(LinearLayout.HORIZONTAL);
        ctrlRow.addView(partyWeighted(sheetPill("\u221210s", false, () -> sendPartyControl("seekRel", -10.0))));
        ctrlRow.addView(partyWeighted(sheetPill("Play / Pause", true, () -> sendPartyControl("toggle", 0.0))));
        ctrlRow.addView(partyWeighted(sheetPill("+10s", false, () -> sendPartyControl("seekRel", 10.0))));
        body.addView(ctrlRow);
        LinearLayout rxRow = new LinearLayout(this);
        rxRow.setOrientation(LinearLayout.HORIZONTAL);
        for (String emoji : PARTY_EMOJIS) rxRow.addView(partyWeighted(sheetPill(emoji, false, () -> sendPartyReaction(emoji))));
        body.addView(rxRow);
        TextView rnote = Ui.text(this, "Join karne ke baad yeh buttons host ka playback control karte hain aur reactions bhejte hain. Reaction host ki screen par floating dikhta hai.", 11, CLR_MUTED);
        rnote.setPadding(Ui.dp(this, 4), Ui.dp(this, 6), Ui.dp(this, 4), Ui.dp(this, 6));
        body.addView(rnote);
        sheetScroll(card, body);
    }

    private void scanPartyInvite() {
        try {
            android.content.Intent i = new android.content.Intent(this, com.luciferopensource.iptv.remote.QrScanActivity.class);
            i.putExtra(com.luciferopensource.iptv.remote.QrScanActivity.EXTRA_MODE, "party");
            startActivityForResult(i, REQ_PARTY_SCAN);
        } catch (Exception e) { Ui.toast(this, "QR scanner available nahi hai"); }
    }

    static String[] parsePartyInvite(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.isEmpty()) return null;
        try {
            android.net.Uri u = android.net.Uri.parse(s);
            if (u != null) {
                String addr = u.getQueryParameter("addr");
                String code = u.getQueryParameter("code");
                if (addr == null) addr = u.getQueryParameter("host");
                if (code == null) code = u.getQueryParameter("c");
                if (addr != null && code != null) {
                    addr = addr.trim().replaceAll("^https?://", "").replaceAll("/+$", "");
                    code = code.replaceAll("[^0-9]", "");
                    if (!addr.isEmpty() && code.length() == 6) return new String[]{addr, code};
                }
            }
        } catch (Exception ignored) { }
        try {
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("([0-9A-Za-z_.-]+(?::\\d+)?)[\\s,;]+(\\d{6})").matcher(s);
            if (m.find()) return new String[]{m.group(1), m.group(2)};
        } catch (Exception ignored) { }
        return null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, android.content.Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PARTY_SCAN && resultCode == RESULT_OK && data != null) {
            String text = data.getStringExtra(com.luciferopensource.iptv.remote.QrScanActivity.EXTRA_RESULT);
            String[] pc = parsePartyInvite(text);
            if (pc == null) { Ui.toast(this, "Yeh Watch Party QR nahi hai"); return; }
            if (partyAddrInput != null) partyAddrInput.setText(pc[0]);
            if (partyCodeInput != null) partyCodeInput.setText(pc[1]);
            if (partyJoinStatusView != null) partyJoinStatusView.setText("Invite scanned \u00b7 joining " + pc[0]);
            joinPartyFromSheet();
        }
    }

    private void joinPartyFromSheet() {
        String a = partyAddrInput == null ? "" : partyAddrInput.getText().toString().trim();
        String c = partyCodeInput == null ? "" : partyCodeInput.getText().toString().trim();
        String n = partyNameInput == null ? "" : partyNameInput.getText().toString().trim();
        if (a.isEmpty() || !c.matches("\\d{6}")) {
            if (partyJoinStatusView != null) partyJoinStatusView.setText("Enter the host address and 6-digit room code.");
            Ui.toast(this, "Host address aur 6-digit room code daalein");
            return;
        }
        if (n.isEmpty()) n = "Guest";
        if (partyJoinStatusView != null) partyJoinStatusView.setText("Joining room\u2026");
        startPartyJoin(a, c, n, partyJoinStatusView);
    }

    private void leavePartyGuest() {
        if (partyStopPoll != null) { handler.removeCallbacks(partyStopPoll); partyStopPoll = null; }
        final String base = partyGuestBase, token = partyGuestToken;
        partyJoinRunning = false; partyGuestToken = ""; partyGuestBase = ""; partyGuestRxInit = false; partyGuestLastReactionId = 0L;
        if (!base.isEmpty() && !token.isEmpty()) {
            new Thread(() -> { try { okhttp3.OkHttpClient cl = new okhttp3.OkHttpClient(); org.json.JSONObject b = new org.json.JSONObject().put("token", token); okhttp3.Request rq = new okhttp3.Request.Builder().url(base + "/api/party/leave").post(okhttp3.RequestBody.create(b.toString(), okhttp3.MediaType.parse("application/json"))).build(); cl.newCall(rq).execute().close(); } catch (Exception ignored) { } }, "lucifer-party-leave").start();
        }
        if (partyJoinStatusView != null) partyJoinStatusView.setText("Left party. Join again with a room code.");
        if (partyEventView != null) partyEventView.setText("");
        Ui.toast(this, "Watch party left");
    }

    private void sendPartyControl(final String action, final double value) {
        if (!partyJoinRunning || partyGuestToken.isEmpty() || partyGuestBase.isEmpty()) { Ui.toast(this, "Pehle kisi party me join karein"); return; }
        final String base = partyGuestBase, token = partyGuestToken;
        new Thread(() -> {
            try {
                org.json.JSONObject b = new org.json.JSONObject().put("token", token).put("action", action);
                if ("seek".equals(action)) b.put("positionSec", value);
                else if ("seekRel".equals(action)) b.put("deltaSec", value);
                okhttp3.OkHttpClient cl = new okhttp3.OkHttpClient();
                okhttp3.Request rq = new okhttp3.Request.Builder().url(base + "/api/party/control").post(okhttp3.RequestBody.create(b.toString(), okhttp3.MediaType.parse("application/json"))).build();
                okhttp3.Response resp = cl.newCall(rq).execute();
                String body = resp.body() == null ? "" : resp.body().string();
                org.json.JSONObject jo = new org.json.JSONObject(body);
                if (!jo.optBoolean("ok", false)) throw new Exception(jo.optString("error", "failed"));
                handler.post(() -> { if (partyEventView != null) partyEventView.setText("Sent remote: " + action + (value != 0 ? " " + (value > 0 ? "+" : "") + (int) value + "s" : "")); Ui.toast(this, "Party remote: " + action); });
            } catch (Exception e) { handler.post(() -> Ui.toast(this, "Party remote nahi gaya")); }
        }, "lucifer-party-ctl").start();
    }

    private void sendPartyReaction(final String emoji) {
        if (!partyJoinRunning || partyGuestToken.isEmpty() || partyGuestBase.isEmpty()) { Ui.toast(this, "Pehle kisi party me join karein"); return; }
        final String base = partyGuestBase, token = partyGuestToken;
        new Thread(() -> {
            try {
                org.json.JSONObject b = new org.json.JSONObject().put("token", token).put("emoji", emoji);
                okhttp3.OkHttpClient cl = new okhttp3.OkHttpClient();
                okhttp3.Request rq = new okhttp3.Request.Builder().url(base + "/api/party/react").post(okhttp3.RequestBody.create(b.toString(), okhttp3.MediaType.parse("application/json"))).build();
                okhttp3.Response resp = cl.newCall(rq).execute();
                String body = resp.body() == null ? "" : resp.body().string();
                org.json.JSONObject jo = new org.json.JSONObject(body);
                if (!jo.optBoolean("ok", false)) throw new Exception(jo.optString("error", "failed"));
                handler.post(() -> { if (partyEventView != null) partyEventView.setText("Sent reaction " + emoji); Ui.toast(this, "Reaction bheja " + emoji); });
            } catch (Exception e) { handler.post(() -> Ui.toast(this, "Reaction nahi gaya")); }
        }, "lucifer-party-react").start();
    }

    private void showPartyReaction(String emoji, String from) {
        if (partyEventView != null) partyEventView.setText("Reaction " + emoji + " from " + from);
        if (partyJoinStatusView != null && partyJoinRunning) partyJoinStatusView.setText("Synced with host \u00b7 reaction " + emoji + " from " + from);
        // Floating emoji reaction over the video (same feel as desktop/TV Watch Party).
        try {
            if (root != null) {
                final String eTxt = (emoji == null || emoji.isEmpty()) ? "\ud83d\udd25" : emoji;
                final TextView fl = Ui.text(this, eTxt, 38, Color.WHITE);
                fl.setShadowLayer(Ui.dp(this, 6), 0, Ui.dp(this, 2), 0x99000000);
                int w = Math.max(1, root.getWidth());
                FrameLayout.LayoutParams flp = new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                        Gravity.BOTTOM | Gravity.START);
                flp.leftMargin = Math.max(0, Math.min(Math.max(1, w - Ui.dp(this, 64)), (int) (w * (0.16f + Math.random() * 0.62f))));
                flp.bottomMargin = Ui.dp(this, 150 + (int) (Math.random() * 70));
                root.addView(fl, flp);
                fl.setAlpha(0f);
                fl.setScaleX(0.6f); fl.setScaleY(0.6f);
                fl.animate().alpha(1f).scaleX(1.2f).scaleY(1.2f).translationY(-Ui.dp(this, 14)).setDuration(180)
                        .withEndAction(() -> fl.animate().alpha(0f).translationY(-Ui.dp(this, 230)).scaleX(0.9f).scaleY(0.9f).setDuration(1050)
                                .withEndAction(() -> { try { root.removeView(fl); } catch (Exception ignored) { } }).start()).start();
            }
        } catch (Exception ignored) { }
        Ui.toast(this, "Party reaction " + emoji + " \u2014 " + from);
    }

    private void startPartyHost() {
        try {
            if (partyHost == null) partyHost = new PartyHost();
            String name = (android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL).trim();
            if (name.isEmpty() || name.equalsIgnoreCase("unknown")) name = "AstraX phone";
            PartyHost.Room r = partyHost.start(name);
            partySeenReacts.clear();
            lastPartyHostSyncAt = 0L;
            partyHostSyncTick();
            if (partyEventView != null) partyEventView.setText("Hosting \u00b7 Room " + r.code + " \u00b7 QR scan karwao ya address share karo");
            updatePartyHostUi();
            Ui.toast(this, "Watch Party started: room " + r.code);
        } catch (Exception e) {
            partyHost = null;
            Ui.toast(this, "Could not start watch party" + (e.getMessage() == null ? "" : ": " + e.getMessage()));
            updatePartyHostUi();
        }
    }

    private void stopPartyHost() {
        if (partyHost != null) { try { partyHost.stop(); } catch (Exception ignored) { } }
        partyHost = null;
        partySeenReacts.clear();
        if (partyEventView != null) partyEventView.setText("");
        updatePartyHostUi();
        Ui.toast(this, "Watch party stopped");
    }

    private void updatePartyHostUi() {
        if (partyStartBtn != null) partyStartBtn.setText(partyHost != null && partyHost.isRunning() ? "Stop watch party" : "Start watch party");
        if (partyHostStatusView == null) return;
        if (partyHost == null || !partyHost.isRunning() || partyHost.room() == null) {
            partyHostStatusView.setText("Not hosting. Start a party so friends on the same Wi-Fi can join with the room code or QR. Guests can control play/pause, seek and send reactions.");
            return;
        }
        PartyHost.Room r = partyHost.room();
        StringBuilder sb = new StringBuilder();
        sb.append("Hosting \u00b7 Room ").append(r.code).append("\n");
        sb.append("Address ").append(r.addr).append("\n");
        sb.append("Participants ").append(partyHost.participants());
        List<String> names = partyHost.guestNames();
        if (!names.isEmpty()) sb.append(" \u00b7 ").append(android.text.TextUtils.join(", ", names));
        sb.append("\nGuest phone remote: play/pause, \u00b1 10s aur reactions host par live aate hain.");
        partyHostStatusView.setText(sb.toString());
    }

    private void partyHostSyncTick() {
        if (partyHost == null || !partyHost.isRunning() || channel == null || engine == null) return;
        long dur = engine.getDuration();
        boolean seekable = engine.supportsSeek() && dur > 0;
        partyHost.sync(channel.name, channel.id, !seekable, engine.getPosition() / 1000.0, !engine.isPlaying(), dur > 0 ? dur / 1000.0 : 0.0);
    }

    private void tickPartyHostEvents() {
        if (partyHost == null || !partyHost.isRunning()) return;
        try {
            List<org.json.JSONObject> ctrls = partyHost.takeControls();
            for (org.json.JSONObject c : ctrls) applyPartyControl(c);
            List<org.json.JSONObject> reacts = partyHost.recentReactions();
            for (org.json.JSONObject r : reacts) {
                long rid = r.optLong("id", 0L);
                if (rid > 0 && partySeenReacts.add(rid)) showPartyReaction(r.optString("emoji", ""), r.optString("name", "Guest"));
            }
        } catch (Exception ignored) { }
    }

    private void applyPartyControl(org.json.JSONObject c) {
        if (c == null || engine == null) return;
        String action = c.optString("action", "");
        double value = c.optDouble("value", 0.0);
        String from = c.optString("from", "Guest");
        if ("play".equals(action)) engine.play();
        else if ("pause".equals(action)) engine.pause();
        else if ("toggle".equals(action)) { if (engine.isPlaying()) engine.pause(); else engine.play(); }
        else if ("seek".equals(action) || "seekRel".equals(action)) {
            long dur = engine.getDuration();
            long target = "seek".equals(action) ? Math.round(value * 1000.0) : engine.getPosition() + Math.round(value * 1000.0);
            if (dur > 0) target = Math.max(0, Math.min(Math.max(0, dur - 500), target));
            engine.seekTo(Math.max(0, target));
        }
        if (partyEventView != null) partyEventView.setText("Remote " + action + " from " + from);
        Ui.toast(this, "Party remote: " + action + " (" + from + ")");
        lastPartyHostSyncAt = 0L;
    }

    private void startPartyJoin(String host, String code, String name, TextView status) {
        if (partyStopPoll != null) { handler.removeCallbacks(partyStopPoll); partyStopPoll = null; }
        partyJoinRunning = true;
        partyGuestToken = ""; partyGuestBase = ""; partyGuestRxInit = false; partyGuestLastReactionId = 0L;
        new Thread(() -> {
            try {
                okhttp3.OkHttpClient client = new okhttp3.OkHttpClient();
                String base = host.startsWith("http") ? host.replaceAll("/+$", "") : "http://" + host;
                org.json.JSONObject req = new org.json.JSONObject().put("code", code).put("name", name);
                okhttp3.Request r = new okhttp3.Request.Builder().url(base + "/api/party/join")
                        .post(okhttp3.RequestBody.create(req.toString(), okhttp3.MediaType.parse("application/json"))).build();
                okhttp3.Response resp = client.newCall(r).execute();
                String body = resp.body() == null ? "" : resp.body().string();
                org.json.JSONObject jo = new org.json.JSONObject(body);
                if (!jo.optBoolean("ok", false)) throw new Exception(jo.optString("error", "join failed"));
                final String token = jo.optString("token", "");
                final String room = jo.optString("room", "");
                partyGuestToken = token; partyGuestBase = base;
                handler.post(() -> { if (status != null) status.setText("Connected to host \u00b7 syncing playback \u00b7 guest remote ready"); if (partyEventView != null) partyEventView.setText("Guest remote active \u00b7 Play/Pause, \u221210s / +10s aur reactions bhejein"); Ui.toast(this, "Watch party joined"); });
                startPartyPolling(client, base, token, room, status);
            } catch (Exception e) {
                String msg = e.getMessage() == null ? "Could not join the party" : e.getMessage();
                partyJoinRunning = false;
                handler.post(() -> { if (status != null) status.setText("Could not join: " + msg); });
            }
        }, "lucifer-party-join").start();
    }

    private void startPartyPolling(okhttp3.OkHttpClient client, String base, String token, String room, TextView status) {
        partyStopPoll = new Runnable() {
            @Override public void run() {
                if (!partyJoinRunning || isFinishing() || isDestroyed()) return;
                new Thread(() -> {
                    try {
                        okhttp3.Request r = new okhttp3.Request.Builder().url(base + "/api/party/state?token=" + Uri.encode(token)).get().build();
                        okhttp3.Response resp = client.newCall(r).execute();
                        final String body = resp.body() == null ? "" : resp.body().string();
                        handler.post(() -> applyPartyState(body, room, status));
                    } catch (Exception ignored) { }
                    if (partyJoinRunning && partyStopPoll != null) handler.postDelayed(partyStopPoll, 1200);
                }, "lucifer-party-poll").start();
            }
        };
        handler.post(partyStopPoll);
    }

    private void applyPartyState(String body, String room, TextView status) {
        try {
            org.json.JSONObject j = new org.json.JSONObject(body);
            if (!j.optBoolean("ok", false)) { if (status != null) status.setText("Room closed by host"); partyJoinRunning = false; partyGuestToken = ""; partyGuestBase = ""; return; }
            org.json.JSONArray rx = j.optJSONArray("reactions");
            if (rx != null) {
                for (int i = 0; i < rx.length(); i++) {
                    org.json.JSONObject r = rx.optJSONObject(i);
                    if (r == null) continue;
                    long rid = r.optLong("id", 0L);
                    if (partyGuestRxInit && rid > partyGuestLastReactionId) showPartyReaction(r.optString("emoji", ""), r.optString("name", "Guest"));
                    if (rid > partyGuestLastReactionId) partyGuestLastReactionId = rid;
                }
                partyGuestRxInit = true;
            }
            org.json.JSONObject st = j.optJSONObject("state");
            if (st == null) return;
            String name = st.optString("name", "");
            String id = st.optString("id", "");
            boolean live = st.optBoolean("live", false);
            double posSec = st.optDouble("position", 0);
            boolean paused = st.optBoolean("paused", false);
            if (status != null) status.setText("Synced with host \u00b7 " + name + (live ? " (live)" : "") + " \u00b7 guest remote ready");
            if (channel != null && !id.isEmpty() && !channel.id.equals(id)) {
                Channel match = null;
                if (name != null && !name.isEmpty()) {
                    for (Channel c : repo().allChannels()) if (name.equalsIgnoreCase(c.name)) { match = c; break; }
                }
                if (match != null && engine != null) {
                    switchPartyChannel(match);
                    return;
                }
                if (status != null) status.setText("Host is watching \"" + name + "\" \u2014 not found in your sources");
                return;
            }
            if (engine == null) return;
            long target = Math.round(posSec * 1000.0);
            if (!live && engine.supportsSeek() && Math.abs(engine.getPosition() - target) > 1500) engine.seekTo(target);
            if (paused && engine.isPlaying()) engine.pause();
            else if (!paused && !engine.isPlaying()) engine.play();
        } catch (Exception ignored) { }
    }

    private void switchPartyChannel(Channel c) {
        if (c == null || (channel != null && c.id.equals(channel.id))) return;
        if (dvrRecorder != null) { if (vodDownloading) detachDownload(); else stopActiveTransfer(); }
        saveVodProgress(true);
        channel = c;
        catchupSession = false; localPlayback = false; catchupResumeKey = ""; vodKey = c.id;
        resumePrompted = false; lastVodSaveAt = 0; pendingSeekMs = -1L;
        setChannelUi();
        buildPlayer();
    }

    /* ---------------- Watch later / Favourite quick actions live in More ---------------- */
    private void openMoreMenuRef() {
        final List<String> labels = new ArrayList<>();
        final List<Runnable> actions = new ArrayList<>();
        labels.add(prefs.isFavourite(channel.id) ? "Remove from Favourites" : "Add to Favourites");
        actions.add(this::toggleFavourite);
        if (channel != null && ChannelMeta.isVod(channel)) {
            labels.add(prefs.isWatchLater(channel.id) ? "Remove from Watch later" : "Add to Watch later");
            actions.add(this::toggleWatchLater);
        }
        labels.add("Video quality  ·  " + (prefs.playerQuality() == 0 ? "Auto" : prefs.playerQuality() + "p"));
        actions.add(this::qualityDialog);
        labels.add("Player engine  ·  " + engineLabelFor(prefs.playerEngine()));
        actions.add(this::engineDialog);
        labels.add("Engine diagnostics");
        actions.add(this::engineDiagnosticsDialog);
        labels.add("Troubleshooting");
        actions.add(this::troubleshootingDialog);
        if (isSeekablePlayback()) { labels.add("Playback speed  ·  " + speedLabel(playbackSpeed)); actions.add(this::showSpeedPanel); }
        labels.add(sleepMenuLabel());
        actions.add(this::sleepDialog);
        labels.add(dvrRecording ? "Stop recording" : "Record stream");
        actions.add(this::toggleDvrRecording);
        if (vodDownloading || (isDownloadablePlayback() && DvrRecorder.canSave(this, activeStreamRef()))) {
            labels.add(vodDownloading ? "Cancel download" : "Download video"); actions.add(this::toggleVodDownload);
        }
        labels.add("Stream Doctor  \u00b7  live stats + Fix My Stream"); actions.add(this::showDoctorPanel);
        labels.add("Watch party  \u00b7  QR invite + guest remote"); actions.add(this::showPartyPanel);
        labels.add("Retry stream"); actions.add(this::retry);
        labels.add("Auto-rotate screen  \u00b7  " + (prefs.playerAutoRotate() ? "ON" : "OFF"));
        actions.add(() -> setAutoRotate(!prefs.playerAutoRotate()));
        labels.add(fullscreen ? "Exit fullscreen" : "Fullscreen"); actions.add(this::toggleFullscreen);
        Dialogs.actions(this, "More", labels.toArray(new String[0]), i -> { if (i >= 0 && i < actions.size()) actions.get(i).run(); });
        scheduleHide();
    }


}
