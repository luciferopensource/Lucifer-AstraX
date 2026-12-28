package com.luciferopensource.iptv;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.MultiviewStore;
import com.luciferopensource.iptv.data.StreamRef;
import com.luciferopensource.iptv.player.Media3Engine;
import com.luciferopensource.iptv.player.PlaybackEngine;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Phone Multiview: up to two live channels together (landscape side-by-side 2-up, portrait stacked).
 * The active-audio tile is highlighted; tap the other tile to switch audio. Fullscreen expands the active tile.
 */
public class MultiviewActivity extends BaseActivity {
    private static final int BG = 0xFF02040A;
    private static final int CHIP_BG = 0xCC1F2937;
    private final List<Tile> tiles = new ArrayList<>();
    private LinearLayout grid;
    private TextView fullBtn, countView;
    private View placeholder;
    private int active = 0;
    private boolean fullscreen = false;
    private String sig = "";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tickRunnable = new Runnable() {
        @Override public void run() {
            updateStatuses();
            handler.postDelayed(this, 20000);
        }
    };

    private static final class Tile {
        Channel ch;
        FrameLayout root;
        FrameLayout videoHost;
        TextView name, status, badge, msg;
        PlaybackEngine engine;
        boolean failed;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 6), Ui.dp(this, 6), Ui.dp(this, 10), Ui.dp(this, 6));
        bar.setBackgroundColor(0xFF0A0F1A);
        ImageView back = Ui.icon(this, R.drawable.ic_back, Color.WHITE, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setContentDescription("Back");
        back.setOnClickListener(v -> onBackPressed());
        bar.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView title = Ui.text(this, "Multiview", 19, Color.WHITE);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        titles.addView(title);
        countView = Ui.text(this, "Live sports \u00b7 tap a tile to switch audio", 11, 0xFFA9C7FF);
        titles.addView(countView);
        bar.addView(titles);
        TextView hubBtn = Ui.chip(this, "\uD83C\uDFC6 Sports Hub", false, v -> openHub());
        hubBtn.setContentDescription("Open Sports Hub");
        bar.addView(hubBtn);
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        flp.leftMargin = Ui.dp(this, 6);
        fullBtn = Ui.chip(this, "Fullscreen", true, v -> toggleFullscreen());
        fullBtn.setContentDescription("Fullscreen active tile");
        bar.addView(fullBtn, flp);
        root.addView(bar);

        grid = new LinearLayout(this);
        grid.setOrientation(isLandscape() ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        grid.setBackgroundColor(BG);
        grid.setPadding(Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4));
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
        Ui.applySystemBars(this);
    }

    private boolean isLandscape() {
        return getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
    }

    @Override
    protected void onResume() {
        super.onResume();
        syncTiles();
        if (tiles.isEmpty()) return;
        for (int i = 0; i < tiles.size(); i++) {
            Tile t = tiles.get(i);
            try { if (t.engine != null) { t.engine.setVolume(i == active ? 1f : 0f); if (i == active) t.engine.play(); } } catch (Exception ignored) { }
        }
        paintTiles();
        handler.removeCallbacks(tickRunnable);
        handler.postDelayed(tickRunnable, 15000);
    }

    @Override
    protected void onPause() {
        handler.removeCallbacks(tickRunnable);
        for (Tile t : tiles) {
            try { if (t.engine != null && t.engine.isPlaying()) t.engine.pause(); } catch (Exception ignored) { }
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        releaseTiles();
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (grid != null && !fullscreen) {
            grid.setOrientation(newConfig.orientation == Configuration.ORIENTATION_LANDSCAPE ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
            applyGridMargins();
            if (countView != null && !tiles.isEmpty()) {
                countView.setText(tiles.size() + " / 2 channels \u00b7 " + (newConfig.orientation == Configuration.ORIENTATION_LANDSCAPE ? "2-up landscape" : "stacked portrait") + " \u00b7 tap a tile for audio");
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (fullscreen) { toggleFullscreen(); return; }
        super.onBackPressed();
    }

    private int dp(int v) { return Ui.dp(this, v); }

    private GradientDrawable tileBg(boolean activeAudio) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.BLACK);
        g.setCornerRadius(dp(14));
        g.setStroke(activeAudio ? dp(3) : dp(1), activeAudio ? ui.accent : 0x33FFFFFF);
        return g;
    }

    private void releaseTiles() {
        for (Tile t : tiles) {
            try { if (t.engine != null) { t.engine.pause(); t.engine.release(); } } catch (Exception ignored) { }
            t.engine = null;
        }
        tiles.clear();
    }

    private void syncTiles() {
        List<Channel> all = repo().channels();
        List<Channel> sel = MultiviewStore.channels(this, all);
        String newSig = MultiviewStore.signature(this);
        if (newSig.equals(sig) && (!tiles.isEmpty() || sel.isEmpty())) { updateStatuses(); return; }
        releaseTiles();
        grid.removeAllViews();
        placeholder = null;
        sig = newSig;
        if (sel.isEmpty()) {
            LinearLayout empty = new LinearLayout(this);
            empty.setOrientation(LinearLayout.VERTICAL);
            empty.setGravity(Gravity.CENTER);
            empty.setBackground(Ui.rounded(0xFF0C1220, dp(16)));
            empty.setPadding(dp(20), dp(26), dp(20), dp(26));
            empty.setClickable(true);
            empty.setOnClickListener(v -> openHub());
            TextView t1 = Ui.text(this, "No channels in Multiview", 17, Color.WHITE);
            t1.setTypeface(t1.getTypeface(), Typeface.BOLD);
            t1.setGravity(Gravity.CENTER);
            TextView t2 = Ui.text(this, "Open Sports Hub or use \u201cAdd to Multiview\u201d in the Guide.\nPhone Multiview plays 2 live channels together.", 13, 0xFFB7C7E0);
            t2.setGravity(Gravity.CENTER);
            t2.setPadding(0, dp(8), 0, 0);
            empty.addView(t1); empty.addView(t2);
            grid.addView(empty, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            countView.setText("0 / 2 channels \u00b7 add from Sports Hub or Guide");
            return;
        }
        if (active >= sel.size()) active = 0;
        for (int i = 0; i < sel.size(); i++) addTile(sel.get(i), i);
        if (sel.size() == 1) addPlaceholder();
        countView.setText(sel.size() + " / 2 channels \u00b7 " + (isLandscape() ? "2-up landscape" : "stacked portrait") + " \u00b7 tap a tile for audio");
        grid.setOrientation(isLandscape() ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        applyGridMargins();
        for (int i = 0; i < tiles.size(); i++) startTile(tiles.get(i), i);
        paintTiles();
    }

    private LinearLayout.LayoutParams tileLp() {
        boolean horiz = grid != null && grid.getOrientation() == LinearLayout.HORIZONTAL;
        return horiz ? new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f)
                : new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
    }

    private void applyGridMargins() {
        int n = grid.getChildCount();
        boolean horiz = grid.getOrientation() == LinearLayout.HORIZONTAL;
        for (int i = 0; i < n; i++) {
            View c = grid.getChildAt(i);
            LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) c.getLayoutParams();
            if (horiz) { lp.width = 0; lp.height = ViewGroup.LayoutParams.MATCH_PARENT; }
            else { lp.width = ViewGroup.LayoutParams.MATCH_PARENT; lp.height = 0; }
            lp.weight = 1f; lp.gravity = Gravity.CENTER;
            if (horiz) lp.setMargins(0, 0, i < n - 1 ? dp(4) : 0, 0);
            else lp.setMargins(0, 0, 0, i < n - 1 ? dp(4) : 0);
            c.setLayoutParams(lp);
        }
    }

    private Tile addTile(final Channel ch, int index) {
        final Tile t = new Tile();
        t.ch = ch;
        FrameLayout root = new FrameLayout(this);
        t.root = root;
        root.setBackground(tileBg(false));
        root.setClickable(true);
        root.setFocusable(true);
        FrameLayout videoHost = new FrameLayout(this);
        t.videoHost = videoHost;
        root.addView(videoHost, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout info = new LinearLayout(this);
        info.setOrientation(LinearLayout.VERTICAL);
        info.setPadding(dp(10), dp(6), dp(10), dp(7));
        info.setBackground(Ui.rounded(0x99000000, dp(10)));
        FrameLayout.LayoutParams ilp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        ilp.setMargins(dp(6), 0, dp(6), dp(6));
        t.name = Ui.text(this, ch.name == null ? "Channel" : ch.name, 14, Color.WHITE);
        t.name.setTypeface(t.name.getTypeface(), Typeface.BOLD);
        t.name.setMaxLines(1);
        t.name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        t.status = Ui.text(this, statusLine(ch), 11, 0xDDD6DEEA);
        t.status.setMaxLines(1);
        t.status.setEllipsize(android.text.TextUtils.TruncateAt.END);
        t.status.setPadding(0, dp(2), 0, 0);
        info.addView(t.name); info.addView(t.status);
        root.addView(info, ilp);

        t.badge = Ui.text(this, "Tap to switch audio", 11, Color.WHITE);
        t.badge.setTypeface(t.badge.getTypeface(), Typeface.BOLD);
        t.badge.setPadding(dp(9), dp(4), dp(9), dp(4));
        t.badge.setBackground(Ui.rounded(CHIP_BG, dp(999)));
        FrameLayout.LayoutParams blp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.START);
        blp.setMargins(dp(8), dp(8), 0, 0);
        root.addView(t.badge, blp);

        t.msg = Ui.text(this, "Loading " + (ch.name == null ? "channel" : ch.name) + "\u2026", 13, 0xFFDBE7FF);
        t.msg.setGravity(Gravity.CENTER);
        t.msg.setBackgroundColor(0x88000000);
        t.msg.setPadding(dp(16), dp(16), dp(16), dp(16));
        root.addView(t.msg, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        root.setContentDescription((ch.name == null ? "Channel" : ch.name) + " tile");
        root.setOnClickListener(v -> {
            int idx = tiles.indexOf(t);
            if (idx >= 0) setActive(idx);
        });
        tiles.add(t);
        grid.addView(root, tileLp());
        return t;
    }

    private void addPlaceholder() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFF0A101C);
        bg.setCornerRadius(dp(14));
        bg.setStroke(dp(2), 0x5558A6FF);
        box.setBackground(bg);
        box.setClickable(true);
        box.setFocusable(true);
        box.setContentDescription("Add second channel from Sports Hub");
        TextView a = Ui.text(this, "\uFF0B Add second channel", 15, 0xFFA9CBFF);
        a.setTypeface(a.getTypeface(), Typeface.BOLD);
        a.setGravity(Gravity.CENTER);
        TextView b = Ui.text(this, "Open Sports Hub to pick another live sports channel", 11, 0xFF8FA3C0);
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(14), dp(6), dp(14), 0);
        box.addView(a); box.addView(b);
        box.setOnClickListener(v -> openHub());
        placeholder = box;
        grid.addView(box, tileLp());
    }

    private String statusLine(Channel ch) {
        try {
            EpgRepository.Program n = EpgRepository.freeNow(ch);
            if (n != null && n.title != null && !n.title.isEmpty()) return n.title;
        } catch (Exception ignored) { }
        return (ch.category == null || ch.category.isEmpty() ? "Live" : ch.category) + "  \u00b7  " + (ch.hd ? "HD" : "SD");
    }

    private void updateStatuses() {
        for (Tile t : tiles) { try { t.status.setText(statusLine(t.ch)); } catch (Exception ignored) { } }
    }

    private StreamRef pickRef(Channel ch) {
        StreamRef ref = null;
        try { ref = ch.streamFor(prefs.activeSource()); } catch (Exception ignored) { }
        if (ref == null || ref.url == null || ref.url.trim().isEmpty()) {
            try { ref = ch.primaryStream(); } catch (Exception ignored) { }
        }
        if (ref == null || ref.url == null || ref.url.trim().isEmpty()) {
            try {
                for (StreamRef r : ch.streams.values()) {
                    if (r != null && r.url != null && !r.url.trim().isEmpty()) { ref = r; break; }
                }
            } catch (Exception ignored) { }
        }
        return ref;
    }

    private void startTile(final Tile t, final int index) {
        if (t == null || t.ch == null) return;
        final StreamRef ref = pickRef(t.ch);
        if (ref == null || ref.url == null || ref.url.trim().isEmpty()) {
            t.failed = true;
            showMsg(t, "No direct stream for " + t.ch.name + "\nOpen this channel once in the player, or pick a Free TV / StreamBox sports channel.");
            return;
        }
        try {
            Media3Engine eng = new Media3Engine(this);
            t.engine = eng;
            eng.applyAspect(0);
            eng.createView(this, t.videoHost);
            PlaybackEngine.Request req = new PlaybackEngine.Request();
            req.url = ref.url;
            req.headers = ref.headers;
            req.clearKeys = ref.clearKeys;
            req.licenseUrl = ref.isDash() ? ref.licenseUrl : "";
            req.dash = ref.isDash();
            String u = ref.url.toLowerCase(Locale.ROOT);
            req.mimeType = ref.isDash() ? "application/dash+xml" : (u.contains(".m3u8") ? "application/x-mpegURL" : "");
            req.speed = 1f;
            req.volume = index == active ? 1f : 0f;
            req.bufferSeconds = 15;
            eng.prepare(req, new PlaybackEngine.Listener() {
                @Override public void onReady(PlaybackEngine e) { runOnUiThread(() -> { if (!t.failed) t.msg.setVisibility(View.GONE); }); }
                @Override public void onBuffering(PlaybackEngine e, boolean buffering) {
                    runOnUiThread(() -> {
                        if (t.failed) return;
                        if (buffering) { t.msg.setText("Buffering " + t.ch.name + "\u2026"); t.msg.setVisibility(View.VISIBLE); }
                        else t.msg.setVisibility(View.GONE);
                    });
                }
                @Override public void onEnded(PlaybackEngine e) { }
                @Override public void onError(PlaybackEngine e, String message, boolean network) {
                    runOnUiThread(() -> {
                        t.failed = true;
                        String why = network ? "Network error" : (message == null ? "Stream unavailable" : message);
                        showMsg(t, t.ch.name + "\n" + why);
                    });
                }
                @Override public void onTracksChanged(PlaybackEngine e) { }
                @Override public void onPlayingChanged(PlaybackEngine e, boolean playing) {
                    runOnUiThread(() -> { if (playing && !t.failed) t.msg.setVisibility(View.GONE); });
                }
            });
        } catch (Throwable e) {
            t.failed = true;
            showMsg(t, t.ch.name + "\nCould not start player: " + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
        }
    }

    private void showMsg(Tile t, String text) {
        try { t.msg.setText(text); t.msg.setVisibility(View.VISIBLE); } catch (Exception ignored) { }
    }

    private void setActive(int idx) {
        if (idx < 0 || idx >= tiles.size()) return;
        active = idx;
        for (int i = 0; i < tiles.size(); i++) {
            Tile t = tiles.get(i);
            boolean on = i == active;
            try {
                if (t.engine != null) {
                    t.engine.setVolume(on ? 1f : 0f);
                    if (on && !t.engine.isPlaying()) t.engine.play();
                }
            } catch (Exception ignored) { }
        }
        paintTiles();
        if (fullscreen) applyFullscreen();
    }

    private void paintTiles() {
        for (int i = 0; i < tiles.size(); i++) {
            Tile t = tiles.get(i);
            boolean on = i == active;
            try {
                t.root.setBackground(tileBg(on));
                t.badge.setText(on ? "\uD83D\uDD0A Audio On" : "Tap to switch audio");
                t.badge.setBackground(Ui.rounded(on ? ui.accent : CHIP_BG, dp(999)));
                t.root.setContentDescription((t.ch.name == null ? "Channel" : t.ch.name) + (on ? " — audio on" : " — tap to switch audio"));
            } catch (Exception ignored) { }
        }
    }

    private void applyFullscreen() {
        for (int i = 0; i < tiles.size(); i++) tiles.get(i).root.setVisibility(fullscreen && i != active ? View.GONE : View.VISIBLE);
        if (placeholder != null) placeholder.setVisibility(fullscreen ? View.GONE : View.VISIBLE);
        if (grid != null) grid.setOrientation(fullscreen ? LinearLayout.VERTICAL : (isLandscape() ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL));
        applyGridMargins();
    }

    private void toggleFullscreen() {
        if (tiles.isEmpty()) return;
        fullscreen = !fullscreen;
        applyFullscreen();
        fullBtn.setText(fullscreen ? "Exit Fullscreen" : "Fullscreen");
        countView.setText(fullscreen ? ("Fullscreen \u00b7 " + (tiles.get(active).ch.name == null ? "Channel" : tiles.get(active).ch.name)) : (tiles.size() + " / 2 channels \u00b7 " + (isLandscape() ? "2-up landscape" : "stacked portrait") + " \u00b7 tap a tile for audio"));
    }

    private void openHub() {
        try { startActivity(new Intent(this, SportsHubActivity.class)); }
        catch (Exception e) { Ui.toast(this, "Could not open Sports Hub"); }
    }
}
