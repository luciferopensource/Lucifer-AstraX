package com.luciferopensource.iptv;

import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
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
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager;
import androidx.media3.exoplayer.drm.FrameworkMediaDrm;
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;

import com.bumptech.glide.Glide;
import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;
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
    private TextView title, meta, current, duration, liveBadge, errorText, epgNowNext;
    private ImageView logo, playPause, mute, fullscreenIcon, favIcon;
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
            ids = new ArrayList<>();
            ids.add(channel.id);
            index = 0;
        }
        if (ids.isEmpty()) ids.add(channel.id);
        if (index < 0 || index >= ids.size() || !ids.get(index).equals(channel.id)) {
            index = Math.max(0, ids.indexOf(channel.id));
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        playerView = new PlayerView(this);
        playerView.setUseController(false);
        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS);
        playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
        playerView.setBackgroundColor(Color.BLACK);
        root.addView(playerView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        touchCatcher = new View(this);
        touchCatcher.setBackgroundColor(Color.TRANSPARENT);
        touchCatcher.setOnClickListener(v -> toggleControls());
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
        addControl(button(R.drawable.ic_aspect, this::cycleAspect), "Aspect ratio");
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
        int split = wide ? controlButtons.size() : 5;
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
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Ui.dp(this, 14);
        errorBox.addView(retry, lp);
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
        Glide.with(this).load(channel.logo.isEmpty() ? null : channel.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(logo);
        loadEpgStrip(true);
        Ui.applyTypography(topBar);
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
        repo().reportPlayback(currentCandidate.sourceId, false,
                expired ? "StreamBox ID expired" : (shortErr.isEmpty() ? "Playback failed" : shortErr), expired);
        int next = candidateIndex + 1;
        if (next >= candidates.size()) return false;
        StreamCandidate old = currentCandidate;
        candidateIndex = next;
        currentCandidate = candidates.get(next);
        candidateReadyReported = false;
        Ui.toast(this, old.sourceName + " failed — trying " + currentCandidate.sourceName);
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
        if (!channel.id.equals(candidateChannelId) || candidates.isEmpty()) {
            candidateChannelId = channel.id;
            candidates.clear();
            candidates.addAll(buildCandidates());
            candidateIndex = 0;
            currentCandidate = candidates.isEmpty() ? null : candidates.get(0);
            failoverDialogShown = false;
        }
        if (currentCandidate == null && !candidates.isEmpty()) currentCandidate = candidates.get(0);
        final StreamRef ref = currentCandidate == null ? null : currentCandidate.ref;
        if (ref == null || ref.url == null || ref.url.isEmpty()) {
            showError("No stream is available for this channel.");
            return;
        }
        candidateReadyReported = false;
        final Map<String, String> requestHeaders = buildRequestHeaders(ref.headers);
        final String licenseUrl = ref.isDash() ? ref.licenseUrl : "";
        final boolean needsLicense = ref.isDash() && !licenseUrl.isEmpty() && ref.clearKeys.isEmpty();
        final boolean isJio = needsLicense || isJioUrl(ref.url);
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

    private void startPlayer(int gen, StreamRef ref, String url, String mimeType,
                             String token, String tokenHost,
                             Map<String, String> keys, Map<String, String> headers) {
        if (gen != playGeneration.get() || isFinishing() || isDestroyed()) return;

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
                .build();
        player = p;
        playerView.setPlayer(p);
        applyVolumeToPlayer();
        updateAudioUi();
        p.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int state) {
                loading.setVisibility(state == Player.STATE_BUFFERING ? View.VISIBLE : View.GONE);
                if (state == Player.STATE_READY) {
                    errorBox.setVisibility(View.GONE);
                    updateProgress();
                    scheduleHide();
                    if (!candidateReadyReported && currentCandidate != null) {
                        candidateReadyReported = true;
                        repo().reportPlayback(currentCandidate.sourceId, true, "", false);
                    }
                }
                if (state == Player.STATE_ENDED) {
                    showControls();
                    setPlayIcon(false);
                }
            }
            @Override public void onIsPlayingChanged(boolean isPlaying) {
                setPlayIcon(isPlaying);
                if (isPlaying) scheduleHide();
            }
            @Override public void onPlayerError(@NonNull PlaybackException error) {
                String m = error.getErrorCodeName();
                if (error.getMessage() != null) m += ": " + error.getMessage();
                if (tryFailover(m)) return;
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
        candidateChannelId = "";
        candidates.clear();
        candidateIndex = -1;
        currentCandidate = null;
        failoverDialogShown = false;
        buildPlayer();
        showControls();
    }

    private void showError(String message) {
        // Never render the raw provider message here: it can contain a signed URL.
        String code = message == null ? "" : message;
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

    private void switchChannel(int delta) {
        if (ids.isEmpty()) return;
        int next = index + delta;
        if (next < 0) next = ids.size() - 1;
        if (next >= ids.size()) next = 0;
        Channel c = repo().find(ids.get(next));
        if (c == null) return;
        index = next;
        channel = c;
        prefs.addRecent(c.id);
        setChannelUi();
        buildPlayer();
        showControls();
    }

    private void cycleAspect() {
        aspectMode = (aspectMode + 1) % 3;
        int mode = aspectMode == 0 ? AspectRatioFrameLayout.RESIZE_MODE_FIT
                : aspectMode == 1 ? AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                : AspectRatioFrameLayout.RESIZE_MODE_FILL;
        playerView.setResizeMode(mode);
        Ui.toast(this, "Aspect: " + (aspectMode == 0 ? "Fit" : aspectMode == 1 ? "Zoom" : "Stretch"));
        showControls();
    }

    private void qualityDialog() {
        if (player == null) return;
        Tracks tracks = player.getCurrentTracks();
        List<String> labels = new ArrayList<>();
        List<Tracks.Group> groups = new ArrayList<>();
        labels.add("Auto (adaptive)");
        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != C.TRACK_TYPE_VIDEO) continue;
            for (int i = 0; i < group.length; i++) {
                if (!group.isTrackSupported(i)) continue;
                androidx.media3.common.Format f = group.getTrackFormat(i);
                String label = (f.height > 0 ? f.height + "p" : "Video")
                        + (f.bitrate > 0 ? "  ·  " + Math.round(f.bitrate / 1000f) + " kbps" : "")
                        + (group.isTrackSelected(i) ? "  ✓" : "");
                labels.add(label);
                groups.add(group);
            }
        }
        if (labels.size() == 1) { Ui.toast(this, "No quality options available"); return; }
        Dialogs.options(this, "Quality", labels.toArray(new String[0]), 0, i -> {
            TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
            if (i == 0) b.clearOverridesOfType(C.TRACK_TYPE_VIDEO);
            else b.setOverrideForType(new TrackSelectionOverride(groups.get(i - 1).getMediaTrackGroup(), 0));
            player.setTrackSelectionParameters(b.build());
            showControls();
        });
    }

    private void audioDialog() {
        if (player == null) return;
        Tracks tracks = player.getCurrentTracks();
        List<String> labels = new ArrayList<>();
        List<Tracks.Group> groups = new ArrayList<>();
        List<Integer> indexes = new ArrayList<>();
        labels.add("Auto / default");
        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != C.TRACK_TYPE_AUDIO) continue;
            for (int i = 0; i < group.length; i++) {
                if (!group.isTrackSupported(i)) continue;
                androidx.media3.common.Format f = group.getTrackFormat(i);
                String label = (f.label == null || f.label.isEmpty() ? "Audio" : f.label)
                        + (f.language != null ? "  ·  " + f.language : "")
                        + (group.isTrackSelected(i) ? "  ✓" : "");
                labels.add(label);
                groups.add(group);
                indexes.add(i);
            }
        }
        if (labels.size() == 1) { Ui.toast(this, "No audio options available"); return; }
        Dialogs.options(this, "Audio track", labels.toArray(new String[0]), 0, i -> {
            TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon();
            if (i == 0) b.clearOverridesOfType(C.TRACK_TYPE_AUDIO);
            else b.setOverrideForType(new TrackSelectionOverride(groups.get(i - 1).getMediaTrackGroup(), indexes.get(i - 1)));
            player.setTrackSelectionParameters(b.build());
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
        if (topBar.getVisibility() == View.VISIBLE) setControlsVisible(false);
        else setControlsVisible(true);
    }

    private void showControls() { setControlsVisible(true); }

    private void setControlsVisible(boolean visible) {
        if (topBar == null || bottomBar == null) return;
        handler.removeCallbacks(hide);
        topBar.animate().alpha(visible ? 1f : 0f).setDuration(220).withEndAction(() -> {
            topBar.setVisibility(visible ? View.VISIBLE : View.GONE);
            bottomBar.setVisibility(visible ? View.VISIBLE : View.GONE);
        }).start();
        bottomBar.animate().alpha(visible ? 1f : 0f).setDuration(220).start();
        topBar.setVisibility(View.VISIBLE);
        bottomBar.setVisibility(View.VISIBLE);
        if (visible) scheduleHide();
    }

    private void scheduleHide() {
        handler.removeCallbacks(hide);
        if (userSeeking) return;
        handler.postDelayed(hide, 3000);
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
        if (fullscreen) {
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    @Override
    public void onBackPressed() {
        if (fullscreen) { setFullscreen(false); return; }
        super.onBackPressed();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) player.pause();
        handler.removeCallbacks(hide);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
    }
}
