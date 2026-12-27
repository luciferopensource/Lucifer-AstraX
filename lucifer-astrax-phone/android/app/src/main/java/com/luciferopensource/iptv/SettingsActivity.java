package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.widget.NestedScrollView;

import java.util.List;

import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.remote.RemoteActivity;
import com.luciferopensource.iptv.remote.RemoteDevice;
import com.luciferopensource.iptv.remote.RemoteStore;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.Ui;
import com.luciferopensource.iptv.update.AppUpdater;

public class SettingsActivity extends BaseActivity {
    private LinearLayout content;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.VERTICAL);
        header.setPadding(Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 8));
        TextView title = Ui.text(this, "Settings", 26, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "StreamBox, browsing and appearance", 12, ui.muted);
        header.addView(title);
        header.addView(sub);
        root.addView(header);

        NestedScrollView scroll = new NestedScrollView(this);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 84));
        scroll.addView(content, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, SettingsActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        rebuild();
    }

    private void rebuild() {
        if (content == null) return;
        content.removeAllViews();
        int ok = 0, expired = 0, slow = 0;
        for (CatalogRepository.SourceState s : repo().sources()) {
            if (s.expired) expired++;
            else if (s.ok()) ok++;
            if (s.latencyMs > 1500) slow++;
        }
        String healthValue = expired > 0
                ? expired + " expired · " + ok + "/" + Sources.ALL.size() + " healthy"
                : ok + "/" + Sources.ALL.size() + " healthy" + (slow > 0 ? " · " + slow + " slow" : "");
        addSection("Library");
        addRow(R.drawable.ic_source, "StreamBox sources",
                "Add, edit or choose active StreamBox & playlist sources",
                Ui.sourceLabel(this), v -> gate(() -> Dialogs.sourceManager(this, prefs, repo(), this::rebuild)));
        addRow(R.drawable.ic_source, "Free TV playlist link",
                "Paste an M3U/M3U8/PHP URL or StreamBox link as the Main source",
                mainSourceLabel(), v -> gate(() -> Dialogs.freeTvLinkDialog(this, prefs, repo(), this::rebuild)));
        addRow(R.drawable.ic_source, "Phone remote & sync",
                "Scan TV QR, control TV, send StreamBox links, sync and backup file/QR",
                remoteLabel(), v -> gate(() -> Ui.start(this, RemoteActivity.class)));
        addRow(R.drawable.ic_playback, "Playback & buffer",
                "Quality, subtitles, aspect, auto-reconnect, buffer size and PiP",
                playbackLabel(), v -> Dialogs.playbackSettings(this, prefs, this::rebuild));
        addRow(R.drawable.ic_playback, "Player engine",
                "Auto (Media3 preferred, mpv fallback), Media3 ExoPlayer or libmpv · auto-fallback · diagnostics",
                engineLabel(), v -> Dialogs.playerEngine(this, prefs, this::rebuild));
        addRow(R.drawable.ic_playback, "Player gestures",
                "Double-tap seek, vertical brightness/volume swipe and horizontal swipe seek",
                gestureLabel(), v -> Dialogs.playerGestures(this, prefs, this::rebuild));
        addRow(R.drawable.ic_playback, "Auto-rotate player",
                "Rotate automatically between portrait and landscape with the phone sensor (also in player More menu)",
                prefs.playerAutoRotate() ? "ON" : "OFF", v -> {
                    prefs.setPlayerAutoRotate(!prefs.playerAutoRotate());
                    Ui.toast(this, prefs.playerAutoRotate() ? "Auto-rotate ON" : "Auto-rotate OFF \u2014 locked to portrait");
                    rebuild();
                });
        addRow(R.drawable.ic_search, "TV Guide & Reminders",
                "EPG timeline grid, programme search, reminders and catch-up",
                guideLabel(), v -> Ui.start(this, EpgActivity.class));
        addRow(R.drawable.ic_refresh, "Source health", "Latency, channel counts, last success and expired ID detection",
                healthValue, v -> Dialogs.sourceHealth(this, prefs, repo(), this::rebuild));
        addRow(R.drawable.ic_language, "Languages", "Multi-select channel languages",
                Ui.languageLabel(this), v -> Dialogs.languagePicker(this, prefs, repo(), this::rebuild));
        addRow(R.drawable.ic_star, "Favourites folders & custom groups",
                "Create folders and groups, hide channels or change channel order",
                collectionsLabel(), v -> Ui.start(this, CollectionsActivity.class));
        addRow(R.drawable.ic_playback, "Hide & reorder channels",
                "Hide channels from Home/Browse/Search or move channels up and down",
                hiddenOrderLabel(), v -> Ui.start(this, CollectionsActivity.class));
        addRow(R.drawable.ic_appearance, "Appearance", "Fonts, theme and liquid glass",
                prefs.glass() ? "Glass " + prefs.glassIntensity() + "/" + prefs.glassLiquid()
                        + "/" + prefs.glassBlur() : "",
                v -> Ui.start(this, AppearanceActivity.class));
        addRow(R.drawable.ic_refresh, "Refresh StreamBox", "Fetch fresh links without losing working sources",
                repo().isLoading() ? "Refreshing…" : "All sources", v -> gate(() -> doRefresh()));

        addRow(R.drawable.ic_star, "Profiles & Kids mode",
                "Family, Personal and Kids profiles with separate favourites, folders and history",
                profileLabel(), v -> openGuarded(ProfilesActivity.class));
        addRow(R.drawable.ic_playback, "Parental lock & Kids Mode",
                "4-digit PIN, adult content filter, locked categories and sources",
                parentalLabel(), v -> openGuarded(ParentalActivity.class));
        addRow(R.drawable.ic_language, "UI Language",
                "Hindi, Marathi, Tamil, Telugu, Bengali, English",
                com.luciferopensource.iptv.data.I18n.nativeName(prefs.uiLang()), v -> pickLanguage());

        addRow(R.drawable.ic_download, "Downloads & recordings",
                "Active transfers with progress, speed, time left, saved files and save location",
                dvrLabel(), v -> Ui.start(this, DvrActivity.class));
        addRow(R.drawable.ic_info, "Diagnostics",
                "Why isn't a channel playing? HTTP status, DNS/TLS, DRM keys and copyable logs",
                diagLabel(), v -> openDiagnostics());

        addSection("General");
        addRow(R.drawable.ic_home, "Startup screen", "Choose where the app opens",
                startupLabel(), v -> startupPicker());
        addRow(R.drawable.ic_clear, "Clear favourites", "Remove every saved channel",
                prefs.favourites().size() + " saved", v -> gate(() -> Dialogs.confirm(this, "Clear favourites",
                        "Remove every saved channel?", "Clear", () -> {
                            prefs.clearFavourites();
                            rebuild();
                        })));
        addRow(R.drawable.ic_clear, "Clear recently watched", "Reset the recently watched row and resume points",
                prefs.recents().size() + " recent", v -> gate(() -> Dialogs.confirm(this, "Clear recently watched",
                        "Reset the recently watched list and all Continue watching resume points?", "Clear", () -> {
                            prefs.clearRecents();
                            prefs.clearAllVodProgress();
                            rebuild();
                        })));
        addRow(R.drawable.ic_refresh, "Reset filters", "Return source, language and category to defaults",
                "", v -> gate(() -> {
                    prefs.setActiveSource("all");
                    prefs.setLanguages(new java.util.ArrayList<>());
                    prefs.setBrowseCategory("*");
                    rebuild();
                    Ui.toast(this, "Filters reset");
                }));
        addRow(R.drawable.ic_refresh, "Update channel", "Stable releases or beta pre-release builds", updateChannelLabel(), v -> gate(this::pickUpdateChannel));
        addRow(R.drawable.ic_refresh, "Check for updates", "Look for a newer Lucifer AstraX release (auto-check runs on launch)",
                "v" + BuildConfig.VERSION_NAME, v -> AppUpdater.checkNow(this, prefs));

        addSection("Data & network");
        addRow(R.drawable.ic_playback, "Data saver", "Cap video to 480p while on mobile data (Wi-Fi stays full quality)",
                prefs.dataSaver() ? "On" : "Off", v -> { prefs.setDataSaver(!prefs.dataSaver()); rebuild(); });
        addRow(R.drawable.ic_playback, "Wi-Fi only", "Block playback on mobile data and ask before opening a channel",
                prefs.wifiOnly() ? "On" : "Off", v -> { prefs.setWifiOnly(!prefs.wifiOnly()); rebuild(); });
        addRow(R.drawable.ic_quality, "Mobile data quality cap", "Maximum video quality on mobile data - Data saver overrides to 480p",
                mobileCapLabel(), v -> pickMobileCap());

        addSection("Accessibility & captions");
        addRow(R.drawable.ic_appearance, "Larger text", "Scale the interface text to 125% for easier reading",
                prefs.largeText() ? "On (125%)" : "Off", v -> { prefs.setLargeText(!prefs.largeText()); recreate(); });
        addRow(R.drawable.ic_appearance, "High contrast", "Stronger colours, pure black/white text and brighter accents",
                prefs.highContrast() ? "On" : "Off", v -> { prefs.setHighContrast(!prefs.highContrast()); recreate(); });
        addRow(R.drawable.ic_subtitles, "Captions on by default", "Automatically turn on available subtitles in the player",
                prefs.captionsAlways() ? "On" : "Off", v -> { prefs.setCaptionsAlways(!prefs.captionsAlways()); rebuild(); });
        addRow(R.drawable.ic_search, "Voice search", "Use the microphone in Search to speak a channel, programme or VOD title",
                "Search", v -> Ui.start(this, SearchActivity.class));

        addSection("About");
        addRow(R.drawable.ic_info, "About Lucifer AstraX", "Open-source IPTV client · version " + BuildConfig.VERSION_NAME,
                "", v -> Dialogs.about(this, prefs, repo()));
        addRow(R.drawable.ic_info, "Account", "Jio account sign-in is not used by this StreamBox build",
                "Not required", v -> Ui.toast(this, "StreamBox sources are configured automatically"));
        Ui.applyTypography(content);
    }

    private void doRefresh() {
        Ui.toast(this, "Refreshing StreamBox sources…");
        repo().refreshAll((ok, message) -> {
            rebuild();
            Ui.toast(this, ok ? "Sources refreshed" : message);
        });
    }

    private String mainSourceLabel() {
        for (com.luciferopensource.iptv.data.SourceConfig s : prefs.sources()) {
            if (s.id.equals(Sources.MAIN_ID)) return s.name;
        }
        return "Paste link";
    }

    private String remoteLabel() {
        List<RemoteDevice> devices = new RemoteStore(this).devices();
        if (devices.isEmpty()) return "Pair";
        RemoteDevice active = new RemoteStore(this).active();
        if (active != null) return active.tvName;
        return devices.size() + " saved";
    }

    private String collectionsLabel() {
        int f = prefs.favFolders().length(), g = prefs.customGroups().length();
        if (f + g == 0) return "Create";
        return f + " folder" + (f == 1 ? "" : "s") + " · " + g + " group" + (g == 1 ? "" : "s");
    }

    private String hiddenOrderLabel() {
        int h = prefs.hiddenIds().size(), o = prefs.channelOrder().size();
        if (h == 0 && o == 0) return "Default";
        return h + " hidden" + (o > 0 ? " · " + o + " ranked" : "");
    }

    private String playbackLabel() {
        int q = prefs.playerQuality();
        String quality = q == 0 ? "Auto" : q + "p";
        return quality + "  -  Buffer " + prefs.bufferSeconds() + "s"
                + (prefs.autoReconnect() ? "  -  Reconnect on" : "  -  Reconnect off");
    }

    private String engineLabel() {
        String v = prefs.playerEngine();
        String pref = "mpv".equals(v) ? "mpv" : ("media3".equals(v) ? "Media3" : "Auto");
        String last = prefs.playerLastEngine();
        return pref + (prefs.playerAutoFallback() ? "  -  fallback on" : "  -  fallback off")
                + (last.isEmpty() ? "" : "  -  last: " + last);
    }

    private String gestureLabel() {
        int on = 0;
        if (prefs.gestureDoubleTap()) on++;
        if (prefs.gestureVertical()) on++;
        if (prefs.gestureSeekHorizontal()) on++;
        return on == 3 ? "All on" : on + " of 3 on";
    }

    private String guideLabel() {
        int n = com.luciferopensource.iptv.data.RemindersStore.upcoming(this).size();
        return n > 0 ? n + " reminder" + (n == 1 ? "" : "s") : "Open";
    }

    private String startupLabel() {
        String s = prefs.startup();
        if ("browse".equals(s)) return "Browse";
        if ("favourites".equals(s)) return "Favourites";
        return "Home";
    }

    private void startupPicker() {
        String[] items = {"Home", "Browse", "Favourites"};
        int selected = "browse".equals(prefs.startup()) ? 1 : "favourites".equals(prefs.startup()) ? 2 : 0;
        Dialogs.options(this, "Startup screen", items, selected, index -> {
            prefs.setStartup(index == 1 ? "browse" : index == 2 ? "favourites" : "home");
            rebuild();
        });
    }

    private void addSection(String label) {
        TextView t = Ui.text(this, label.toUpperCase(), 10, ui.muted);
        t.setLetterSpacing(0.1f);
        t.setPadding(Ui.dp(this, 8), Ui.dp(this, 18), Ui.dp(this, 8), Ui.dp(this, 6));
        content.addView(t);
    }

    private void addRow(int iconRes, String label, String desc, String value, View.OnClickListener click) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 12));
        row.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(click);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        row.setLayoutParams(lp);

        ImageView icon = Ui.icon(this, iconRes, ui.accent, 22);
        icon.setBackground(null);
        row.addView(icon);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(Ui.dp(this, 12), 0, 0, 0);
        TextView t = Ui.text(this, label, 15, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        TextView d = Ui.text(this, desc, 12, ui.muted);
        texts.addView(t);
        texts.addView(d);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (value != null && !value.isEmpty()) {
            TextView v = Ui.text(this, value, 12, ui.text2);
            v.setPadding(Ui.dp(this, 6), 0, Ui.dp(this, 4), 0);
            v.setMaxWidth(Ui.dp(this, 118));
            v.setSingleLine(true);
            v.setEllipsize(android.text.TextUtils.TruncateAt.END);
            row.addView(v);
        }
        ImageView chev = Ui.icon(this, R.drawable.ic_chevron, ui.muted, 18);
        chev.setBackground(null);
        row.addView(chev);
        content.addView(row);
    }

    @Override
    protected void onResume() {
        super.onResume();
        rebuild();
    }

    private void gate(final Runnable action) {
        if (prefs.restrictionsActive()) {
            Dialogs.requireParentPin(this, prefs, "Parent PIN required", "Enter parent PIN to change this setting in Kids Mode", action);
        } else action.run();
    }

    private void openGuarded(final Class<?> cls) {
        Runnable open = () -> { if (prefs.hasParentPin()) Dialogs.requireParentPin(this, prefs, "Parent PIN required", "Enter parent PIN to manage profiles and parental lock", () -> Ui.start(this, cls)); else Ui.start(this, cls); };
        open.run();
    }

    private String profileLabel() {
        String kind = prefs.activeProfileKind();
        String k = "kids".equals(kind) ? "Kids" : ("family".equals(kind) ? "Family" : "Personal");
        return prefs.activeProfileName() + "  ·  " + k;
    }

    private String parentalLabel() {
        if (!prefs.hasParentPin()) return "Set PIN";
        String s = prefs.parentalEnabled() ? "On" : "Off";
        int c = prefs.lockedCategories().size(), src = prefs.lockedSources().size();
        if (c + src > 0) s += " · " + c + " cat · " + src + " src";
        return s;
    }

    private void pickLanguage() {
        final String[] codes = com.luciferopensource.iptv.data.I18n.codes();
        String[] labels = new String[codes.length];
        int selected = 0;
        for (int i = 0; i < codes.length; i++) {
            labels[i] = com.luciferopensource.iptv.data.I18n.nativeName(codes[i]) + (codes[i].equals("en") ? "" : "  ·  " + com.luciferopensource.iptv.data.I18n.englishName(codes[i]));
            if (codes[i].equals(prefs.uiLang())) selected = i;
        }
        Dialogs.options(this, "UI Language", labels, selected, i -> {
            prefs.setUiLang(codes[i]);
            recreate();
        });
    }

    private String dvrLabel() {
        java.io.File rec = com.luciferopensource.iptv.data.DvrRecorder.folder(this, false);
        java.io.File dl = com.luciferopensource.iptv.data.DvrRecorder.folder(this, true);
        int a = rec.listFiles() == null ? 0 : rec.listFiles((d, n) -> !n.endsWith(".part")).length;
        int b = dl.listFiles() == null ? 0 : dl.listFiles((d, n) -> !n.endsWith(".part")).length;
        return (a + b) == 0 ? "Open" : a + " rec \u00b7 " + b + " VOD";
    }

    private String diagLabel() {
        return repo().channels().isEmpty() ? "Open" : "Run";
    }

    private void openDiagnostics() {
        Intent i = new Intent(this, DiagnosticsActivity.class);
        if (!prefs.recents().isEmpty()) i.putExtra(DiagnosticsActivity.EXTRA_CHANNEL_ID, prefs.recents().get(0));
        else if (!repo().channels().isEmpty()) i.putExtra(DiagnosticsActivity.EXTRA_CHANNEL_ID, repo().channels().get(0).id);
        startActivity(i);
    }

    private String updateChannelLabel() {
        return "beta".equals(prefs.updateChannel()) ? "Beta" : "Stable";
    }

    private void pickUpdateChannel() {
        String[] labels = {"Stable releases", "Beta pre-release builds"};
        int selected = "beta".equals(prefs.updateChannel()) ? 1 : 0;
        Dialogs.options(this, "Update channel", labels, selected, i -> {
            String ch = i == 1 ? "beta" : "stable";
            prefs.setUpdateChannel(ch);
            rebuild();
            Ui.toast(this, "Update channel: " + (ch.equals("beta") ? "Beta" : "Stable"));
        });
    }

    private String mobileCapLabel() {
        int cap = prefs.mobileQualityCap();
        return cap == 0 ? "Off" : cap + "p";
    }

    private void pickMobileCap() {
        final int[] caps = {0, 480, 720, 1080};
        String[] labels = {"Off (use player quality)", "480p - Data saver", "720p - HD", "1080p - Full HD"};
        int selected = 0;
        for (int i = 0; i < caps.length; i++) if (caps[i] == prefs.mobileQualityCap()) selected = i;
        Dialogs.options(this, "Mobile data quality cap", labels, selected, i -> {
            prefs.setMobileQualityCap(caps[Math.max(0, Math.min(caps.length - 1, i))]);
            rebuild();
        });
    }
}
