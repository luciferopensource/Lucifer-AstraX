package com.luciferopensource.iptv;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.widget.NestedScrollView;

import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.data.JioRepository;
import com.luciferopensource.iptv.data.M3uTools;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.remote.RemoteActivity;
import com.luciferopensource.iptv.remote.RemoteDevice;
import com.luciferopensource.iptv.remote.RemoteStore;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.IosSwitch;
import com.luciferopensource.iptv.ui.Ui;
import com.luciferopensource.iptv.update.AppUpdater;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Settings grouped like the desktop app: Library, Appearance, Startup, Account and About.
 * Library holds the phone's own tools too (engine, gestures, data saver, captions, downloads).
 * Jio TV rows and plan details appear only while a Jio account is signed in on this phone.
 */
public class SettingsActivity extends BaseActivity {
    private static final String[] CAT_KEYS = {"library", "appearance", "startup", "account", "about"};
    private static final String[] CAT_LABELS = {"Library", "Appearance", "Startup", "Account", "About"};

    private LinearLayout chipRow;
    private LinearLayout content;
    private NestedScrollView scroll;
    private String currentCat = "library";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            String saved = savedInstanceState.getString("cat", "library");
            for (String k : CAT_KEYS) if (k.equals(saved)) currentCat = saved;
        }
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.VERTICAL);
        header.setPadding(Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 6));
        TextView title = Ui.text(this, "Settings", 26, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Library, Appearance, Startup, Account and About", 12, ui.muted);
        header.addView(title);
        header.addView(sub);
        root.addView(header);

        HorizontalScrollView catScroll = new HorizontalScrollView(this);
        catScroll.setHorizontalScrollBarEnabled(false);
        chipRow = new LinearLayout(this);
        chipRow.setOrientation(LinearLayout.HORIZONTAL);
        chipRow.setGravity(Gravity.CENTER_VERTICAL);
        chipRow.setPadding(Ui.dp(this, 16), Ui.dp(this, 6), Ui.dp(this, 16), Ui.dp(this, 8));
        catScroll.addView(chipRow, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(catScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        scroll = new NestedScrollView(this);
        scroll.setClipToPadding(false);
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

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("cat", currentCat);
    }

    private JioRepository jio() { return JioRepository.get(this); }

    private int catIndex() {
        for (int i = 0; i < CAT_KEYS.length; i++) if (CAT_KEYS[i].equals(currentCat)) return i;
        return 0;
    }

    private void buildCats() {
        if (chipRow == null) return;
        chipRow.removeAllViews();
        for (int i = 0; i < CAT_KEYS.length; i++) {
            final String key = CAT_KEYS[i];
            final boolean on = key.equals(currentCat);
            TextView chip = Ui.chip(this, CAT_LABELS[i], on, v -> {
                if (key.equals(currentCat)) return;
                currentCat = key;
                if (scroll != null) scroll.scrollTo(0, 0);
                rebuild();
            });
            chip.setContentDescription("Settings tab: " + CAT_LABELS[i] + (on ? ", selected" : ""));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            if (i > 0) lp.leftMargin = Ui.dp(this, 8);
            chipRow.addView(chip, lp);
        }
    }

    private void rebuild() {
        if (content == null) return;
        buildCats();
        content.removeAllViews();
        int idx = catIndex();
        String intro;
        switch (CAT_KEYS[idx]) {
            case "appearance": intro = "Personalise Lucifer AstraX on this phone. Changes apply immediately and persist after restart."; break;
            case "startup": intro = "Choose the screen Lucifer AstraX opens on."; break;
            case "account": intro = jio().loggedIn() ? "Manage the Jio account this phone is signed in to." : "You are using the free and StreamBox channels only."; break;
            case "about": intro = "Share these details if something isn't working."; break;
            default: intro = "Keep the channel list, your saved channels and playback tidy."; break;
        }
        TextView introView = Ui.text(this, intro, 12, ui.muted);
        introView.setLineSpacing(0, 1.1f);
        introView.setPadding(Ui.dp(this, 8), Ui.dp(this, 4), Ui.dp(this, 8), Ui.dp(this, 8));
        content.addView(introView);
        switch (CAT_KEYS[idx]) {
            case "appearance": buildAppearance(); break;
            case "startup": buildStartup(); break;
            case "account": buildAccount(); break;
            case "about": buildAbout(); break;
            default: buildLibrary(); break;
        }
        Ui.applyTypography(content);
    }

    // ------------------------------------------------------------------ Library (desktop rows first, then phone tools)

    private void buildLibrary() {
        boolean jioOn = jio().loggedIn();
        addRow(R.drawable.ic_refresh, "Refresh channels",
                jioOn ? "Re-check which channels your plan includes" : "Reload the StreamBox and free channel lists",
                refreshValue(), v -> gate(this::doRefresh));
        addRow(R.drawable.ic_language, "Languages", "Only channels in these languages are listed",
                Ui.languageLabel(this), v -> gate(() -> Dialogs.languagePicker(this, prefs, repo(), this::rebuild)));
        addRow(R.drawable.ic_source, "Free TV playlist",
                "Choose a free playlist or paste any M3U / StreamBox link as the Main source",
                mainSourceLabel(), v -> gate(() -> Dialogs.freeTvLinkDialog(this, prefs, repo(), this::rebuild)));
        addRow(R.drawable.ic_source, "StreamBox sources",
                "Add, edit or choose active StreamBox & playlist sources",
                Ui.sourceLabel(this), v -> gate(() -> Dialogs.sourceManager(this, prefs, repo(), this::rebuild)));
        addRow(R.drawable.ic_playback, "Phone remote & sync",
                "Scan TV QR, control TV, send StreamBox links, sync and backup file/QR",
                remoteLabel(), v -> gate(() -> Ui.start(this, RemoteActivity.class)));
        addRow(R.drawable.ic_guide, "TV Guide & Reminders",
                "EPG timeline grid, programme search, reminders and catch-up",
                guideLabel(), v -> Ui.start(this, EpgActivity.class));
        addRow(R.drawable.ic_refresh, "Source health",
                "Latency, channel counts, last success and expired ID detection",
                healthValue(), v -> gate(() -> Dialogs.sourceHealth(this, prefs, repo(), this::rebuild)));
        addRow(R.drawable.ic_playback, "Playback & buffer",
                "Quality, subtitles, aspect, auto-reconnect, buffer size and PiP",
                playbackLabel(), v -> Dialogs.playbackSettings(this, prefs, this::rebuild));
        addRow(R.drawable.ic_playback, "Player engine",
                "Auto (Media3 preferred, mpv fallback), Media3 ExoPlayer or libmpv · auto-fallback · diagnostics",
                engineLabel(), v -> Dialogs.playerEngine(this, prefs, this::rebuild));
        addRow(R.drawable.ic_playback, "Player gestures",
                "Double-tap seek, vertical brightness/volume swipe and horizontal swipe seek",
                gestureLabel(), v -> Dialogs.playerGestures(this, prefs, this::rebuild));
        addSwitchRow(R.drawable.ic_playback, "Auto-rotate player",
                "Rotate automatically between portrait and landscape with the phone sensor (also in player More menu)",
                prefs.playerAutoRotate(), on -> {
                    prefs.setPlayerAutoRotate(on);
                    Ui.toast(this, on ? "Auto-rotate ON" : "Auto-rotate OFF \u2014 locked to portrait");
                });
        addRow(R.drawable.ic_star, "Profiles & Kids mode",
                "Family, Personal and Kids profiles with separate favourites, folders and history",
                profileLabel(), v -> openGuarded(ProfilesActivity.class));
        addRow(R.drawable.ic_group, "Parental lock & Kids Mode",
                "4-digit PIN, adult content filter, locked categories and sources",
                parentalLabel(), v -> openGuarded(ParentalActivity.class));
        addRow(R.drawable.ic_language, "UI Language",
                "Hindi, Marathi, Tamil, Telugu, Bengali, English",
                I18n.nativeName(prefs.uiLang()), v -> pickLanguage());
        addRow(R.drawable.ic_star, "Favourites folders & custom groups",
                "Create folders and groups, hide channels or change channel order",
                collectionsLabel(), v -> Ui.start(this, CollectionsActivity.class));
        addRow(R.drawable.ic_playback, "Hide & reorder channels",
                "Hide channels from Home/Browse/Search or move channels up and down",
                hiddenOrderLabel(), v -> Ui.start(this, CollectionsActivity.class));
        addRow(R.drawable.ic_star, "Clear favourites", "Remove every saved channel",
                prefs.favourites().size() + " saved", v -> gate(() -> Dialogs.confirm(this, "Clear favourites",
                        "Remove every saved channel?", "Clear", () -> {
                            prefs.clearFavourites();
                            rebuild();
                        })));
        addRow(R.drawable.ic_refresh, "Reset order",
                "Put the tabs and categories back in their usual order", "", v -> gate(() -> {
                    prefs.resetChannelOrder();
                    prefs.setBrowseCategory("*");
                    rebuild();
                    Ui.toast(this, "Order reset");
                }));
        addRow(R.drawable.ic_clear, "Clear recently watched",
                "Resets Home and the Continue watching resume points",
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
        addSwitchRow(R.drawable.ic_playback, "Data saver", "Cap video to 480p while on mobile data (Wi-Fi stays full quality)",
                prefs.dataSaver(), on -> prefs.setDataSaver(on));
        addSwitchRow(R.drawable.ic_playback, "Wi-Fi only", "Block playback on mobile data and ask before opening a channel",
                prefs.wifiOnly(), on -> prefs.setWifiOnly(on));
        addRow(R.drawable.ic_quality, "Mobile data quality cap", "Maximum video quality on mobile data - Data saver overrides to 480p",
                mobileCapLabel(), v -> pickMobileCap());
        addSwitchRow(R.drawable.ic_appearance, "Larger text", "Scale the interface text to 125% for easier reading",
                prefs.largeText(), on -> { prefs.setLargeText(on); recreate(); });
        addSwitchRow(R.drawable.ic_appearance, "High contrast", "Stronger colours, pure black/white text and brighter accents",
                prefs.highContrast(), on -> { prefs.setHighContrast(on); recreate(); });
        addSwitchRow(R.drawable.ic_subtitles, "Captions on by default", "Automatically turn on available subtitles in the player",
                prefs.captionsAlways(), on -> prefs.setCaptionsAlways(on));
        addRow(R.drawable.ic_search, "Voice search", "Use the microphone in Search to speak a channel, programme or VOD title",
                "Search", v -> Ui.start(this, SearchActivity.class));
        addRow(R.drawable.ic_download, "Downloads & recordings",
                "Active transfers with progress, speed, time left, saved files and save location",
                dvrLabel(), v -> Ui.start(this, DvrActivity.class));
        addRow(R.drawable.ic_info, "Diagnostics",
                "Why isn't a channel playing? HTTP status, DNS/TLS, DRM keys and copyable logs",
                diagLabel(), v -> openDiagnostics());
    }

    private String refreshValue() {
        if (jio().loggedIn() && jio().isScanning()) {
            return "Checking " + jio().scanned() + "/" + jio().total();
        }
        if (repo().isLoading()) return "Refreshing\u2026";
        if (jio().loggedIn()) return "Checked " + checkedLabel();
        return "";
    }

    private void doRefresh() {
        Ui.toast(this, "Refreshing channels\u2026");
        if (jio().loggedIn()) jio().refresh(true);
        repo().refreshAll((ok, message) -> {
            rebuild();
            if (!ok) Ui.toast(this, message);
        });
    }

    // ------------------------------------------------------------------ Appearance (same pickers as desktop)

    private void buildAppearance() {
        addRow(R.drawable.ic_appearance, "Font Family", "SF Pro, SF Mono, SF Compact, Mono",
                AppearanceActivity.familyShortLabel(prefs),
                v -> AppearanceActivity.pickFamily(this, prefs, this::recreate));
        addRow(R.drawable.ic_appearance, "Font Style", "Normal, SemiBold, Bold or Italic",
                AppearanceActivity.styleLabel(prefs),
                v -> AppearanceActivity.pickStyle(this, prefs, this::recreate));
        addRow(R.drawable.ic_appearance, "Font Size", "85% to 150%; 125% / 150% accessibility presets; the video canvas is never scaled",
                prefs.fontSize() + "%",
                v -> AppearanceActivity.pickSize(this, prefs, this::recreate));
        addRow(R.drawable.ic_appearance, "Theme", "Channel logos and media artwork are never filtered",
                prefs.isLight() ? "Light Mode" : "Dark Mode",
                v -> AppearanceActivity.pickTheme(this, prefs, this::recreate));
        addRow(R.drawable.ic_appearance, "Liquid Glass",
                "Glass, Liquid and Blur controls with material preview",
                glassSummary(), v -> Ui.start(this, AppearanceActivity.class));
        addRow(R.drawable.ic_appearance, "Bottom tabs",
                "Auto-hide + handle, hide on scroll, floating pill menu, or always visible",
                com.luciferopensource.iptv.ui.BottomNav.modeLabel(prefs.bottomNavMode()),
                v -> com.luciferopensource.iptv.ui.BottomNav.pick(this, prefs, this::recreate));
        addSwitchRow(R.drawable.ic_appearance, "Dynamic colour", "Wallpaper-based accent palette (Android 8.1+)",
                prefs.dynamicColor(), on -> {
                    prefs.setDynamicColor(on);
                    Ui.invalidateDynamicColors();
                    recreate();
                });
        addSwitchRow(R.drawable.ic_appearance, "Haptic feedback", "Gentle vibration on cards, chips, tabs and player gestures",
                prefs.haptics(), on -> {
                    prefs.setHaptics(on);
                    recreate();
                });
        addSwitchRow(R.drawable.ic_appearance, "Edge-to-edge", "Content draws behind the status and navigation bars",
                prefs.edgeToEdge(), on -> {
                    prefs.setEdgeToEdge(on);
                    recreate();
                });
        addSwitchRow(R.drawable.ic_appearance, "Hero motion", "Ken Burns zoom and parallax on the Home hero artwork",
                prefs.heroMotion(), on -> {
                    prefs.setHeroMotion(on);
                    recreate();
                });
        addSwitchRow(R.drawable.ic_appearance, "Colour-blind palette", "Blue / orange / yellow status colours instead of red-green",
                prefs.colourBlindSafe(), on -> {
                    prefs.setColourBlindSafe(on);
                    recreate();
                });
        addRow(R.drawable.ic_playback, "Watch stats", "Local device-only watch time, estimated data usage and top channels",
                watchSummary(), v -> showWatchStats());
        addRow(R.drawable.ic_download, "M3U cleanup tool", "Copy an M3U to clipboard, then tap to remove duplicates, dead/expired links and clean HD tags",
                "Open", v -> m3uCleanupFromClipboard());
    }

    private String watchSummary() {
        try {
            org.json.JSONObject w = prefs.watchStats();
            int sec = w.optInt("totalSec", 0);
            if (sec <= 0) return "No activity yet";
            int h = sec / 3600, m = (sec % 3600) / 60;
            String dur = h > 0 ? h + "h " + m + "m" : (m > 0 ? m + "m" : sec + "s");
            org.json.JSONObject ch = w.optJSONObject("channels");
            return dur + " · " + (ch == null ? 0 : ch.length()) + " channels";
        } catch (Exception e) { return "No activity yet"; }
    }

    private void showWatchStats() {
        String[] lines = prefs.watchStatsSummary();
        String[] items = new String[lines.length + 1];
        System.arraycopy(lines, 0, items, 0, lines.length);
        items[lines.length] = "Reset watch stats";
        Dialogs.actions(this, "Watch stats (local · device only)", items, i -> {
            if (i == lines.length) {
                prefs.resetWatchStats();
                rebuild();
                Ui.toast(this, "Watch stats reset");
            }
        });
    }

    private void m3uCleanupFromClipboard() {
        ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
        String text = "";
        try {
            if (cm != null && cm.getPrimaryClip() != null && cm.getPrimaryClip().getItemCount() > 0) {
                CharSequence cs = cm.getPrimaryClip().getItemAt(0).coerceToText(this);
                if (cs != null) text = cs.toString();
            }
        } catch (Exception ignored) { }
        if (!text.contains("#EXTM3U") && !text.contains("#EXTINF")) {
            Ui.toast(this, "Pehle M3U playlist copy karein, phir yahan tap karein");
            return;
        }
        final M3uTools.Result r = M3uTools.clean(text);
        final ClipboardManager clip = cm;
        String[] items = {
                "Total: " + r.total + " · Kept: " + r.kept,
                "Duplicates removed: " + r.duplicates + " · Dead/expired: " + (r.dead + r.expired),
                "Copy cleaned M3U",
                "Cancel"
        };
        Dialogs.actions(this, "M3U cleanup (device only)", items, i -> {
            if (i == 2 && clip != null) {
                clip.setPrimaryClip(ClipData.newPlainText("Cleaned M3U", r.output));
                Ui.toast(this, "Cleaned M3U copied (" + r.kept + " channels)");
            }
        });
    }

    private String glassSummary() {
        if (!prefs.glass()) return "Off";
        return "On " + prefs.glassIntensity() + "/" + prefs.glassLiquid() + "/" + prefs.glassBlur();
    }

    // ------------------------------------------------------------------ Startup (Home, Jio TV, Free TV, HD, Guide, Favourites)

    private void buildStartup() {
        boolean jioOn = jio().loggedIn();
        String chosen = prefs.startup();
        if ("jiotv".equals(chosen) && !jioOn) chosen = "home"; // Jio TV and its startup choice need a signed-in account
        addChoiceRow("startup-home", "Home", "Channels, favourites and recommendations", "home".equals(chosen), () -> {
            prefs.setStartup("home"); rebuild();
        });
        if (jioOn) {
            addChoiceRow("startup-jiotv", "Jio TV", "Channels on your Jio plan", "jiotv".equals(chosen), () -> {
                prefs.setStartup("jiotv"); rebuild();
            });
        }
        addChoiceRow("startup-freetv", "Free TV", "Direct playlist URL and StreamBox sources", "freetv".equals(chosen), () -> {
            prefs.setStartup("freetv"); rebuild();
        });
        addChoiceRow("startup-hd", "HD", "HD and 4K channels", "hd".equals(chosen), () -> {
            prefs.setStartup("hd"); rebuild();
        });
        addChoiceRow("startup-guide", "Guide", "TV Guide with reminders and catch-up", "guide".equals(chosen), () -> {
            prefs.setStartup("guide"); rebuild();
        });
        addChoiceRow("startup-favourites", "Favourites", "Your saved channels", "favourites".equals(chosen), () -> {
            prefs.setStartup("favourites"); rebuild();
        });
        TextView note = Ui.text(this, jioOn
                ? "Choose the screen the app opens on. Jio TV appears here because this phone is signed in to Jio."
                : "Choose the screen the app opens on. Sign in to Jio from Account to add Jio TV.",
                11, ui.muted);
        note.setPadding(Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8), 0);
        note.setLineSpacing(0, 1.1f);
        content.addView(note);
    }

    // ------------------------------------------------------------------ Account

    private void buildAccount() {
        if (jio().loggedIn()) {
            addRow(R.drawable.ic_group, "Sign out",
                    "Frees this phone on your Jio account and lets you use a different number",
                    "", v -> {
                        jio().logout();
                        if ("jiotv".equals(prefs.startup())) prefs.setStartup("home");
                        Ui.toast(this, "Signed out of Jio");
                        refreshBottomBarForJio();
                        rebuild();
                    });
        } else {
            addRow(R.drawable.ic_group, "Sign in to Jio",
                    "Add your Jio channels, guide and HD", "",
                    v -> startActivity(new Intent(this, LoginActivity.class)));
        }
        addRow(R.drawable.ic_clear, "Exit app", "Close the app", "", v ->
                Dialogs.confirm(this, "Exit the app?", "You'll need to reopen it to keep watching.", "Exit", this::finishAffinity));
    }

    // ------------------------------------------------------------------ About

    private void buildAbout() {
        addInfoRow(R.drawable.ic_info, "App version", BuildConfig.VERSION_NAME);
        addRow(R.drawable.ic_refresh, "Check for updates",
                "Look for a newer Lucifer AstraX release (auto-check runs on launch)",
                "v" + BuildConfig.VERSION_NAME, v -> AppUpdater.checkNow(this, prefs));
        addRow(R.drawable.ic_refresh, "Update channel", "Stable releases or beta pre-release builds",
                updateChannelLabel(), v -> gate(this::pickUpdateChannel));
        addRow(R.drawable.ic_info, "About & disclaimer",
                "What Lucifer AstraX is, and is not", "", v -> Dialogs.about(this, prefs, repo()));
        addRow(R.drawable.ic_info, "GitHub", "Source code and releases",
                "github.com/luciferopensource/Lucifer-AstraX",
                v -> openUrl("https://github.com/luciferopensource/Lucifer-AstraX"));
        addRow(R.drawable.ic_info, "Documentation", "Guides and how it works",
                "README on GitHub",
                v -> openUrl("https://github.com/luciferopensource/Lucifer-AstraX#readme"));
        addInfoRow(R.drawable.ic_info, "Device",
                (Build.MANUFACTURER + " " + Build.MODEL).trim() + " \u00b7 Android " + Build.VERSION.RELEASE);
        // Plan details, like the desktop About list, appear only while signed in to Jio.
        if (jio().loggedIn()) {
            addInfoRow(R.drawable.ic_info, "Channels on your plan",
                    jio().playableCount() + " of " + jio().allCount());
            addInfoRow(R.drawable.ic_info, "Plan last checked", checkedLabel());
        }
    }

    private String checkedLabel() {
        long t = jio().lastChecked();
        if (t <= 0) return "never";
        try {
            return new SimpleDateFormat("d MMM, h:mm a", Locale.getDefault()).format(new Date(t));
        } catch (Exception e) {
            return "never";
        }
    }

    private void openUrl(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            Ui.toast(this, "No browser available");
        }
    }

    // ------------------------------------------------------------------ labels

    private String healthValue() {
        int ok = 0, expired = 0, slow = 0;
        for (CatalogRepository.SourceState s : repo().sources()) {
            if (s.expired) expired++;
            else if (s.ok()) ok++;
            if (s.latencyMs > 1500) slow++;
        }
        return expired > 0
                ? expired + " expired \u00b7 " + ok + "/" + Sources.ALL.size() + " healthy"
                : ok + "/" + Sources.ALL.size() + " healthy" + (slow > 0 ? " \u00b7 " + slow + " slow" : "");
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
        return f + " folder" + (f == 1 ? "" : "s") + " \u00b7 " + g + " group" + (g == 1 ? "" : "s");
    }

    private String hiddenOrderLabel() {
        int h = prefs.hiddenIds().size(), o = prefs.channelOrder().size();
        if (h == 0 && o == 0) return "Default";
        return h + " hidden" + (o > 0 ? " \u00b7 " + o + " ranked" : "");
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

    private String profileLabel() {
        String kind = prefs.activeProfileKind();
        String k = "kids".equals(kind) ? "Kids" : ("family".equals(kind) ? "Family" : "Personal");
        return prefs.activeProfileName() + "  \u00b7  " + k;
    }

    private String parentalLabel() {
        if (!prefs.hasParentPin()) return "Set PIN";
        String s = prefs.parentalEnabled() ? "On" : "Off";
        int c = prefs.lockedCategories().size(), src = prefs.lockedSources().size();
        if (c + src > 0) s += " \u00b7 " + c + " cat \u00b7 " + src + " src";
        return s;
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

    private String updateChannelLabel() {
        return "beta".equals(prefs.updateChannel()) ? "Beta" : "Stable";
    }

    private String mobileCapLabel() {
        int cap = prefs.mobileQualityCap();
        return cap == 0 ? "Off" : cap + "p";
    }

    // ------------------------------------------------------------------ pickers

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

    private void pickLanguage() {
        final String[] codes = I18n.codes();
        String[] labels = new String[codes.length];
        int selected = 0;
        for (int i = 0; i < codes.length; i++) {
            labels[i] = I18n.nativeName(codes[i]) + (codes[i].equals("en") ? "" : "  \u00b7  " + I18n.englishName(codes[i]));
            if (codes[i].equals(prefs.uiLang())) selected = i;
        }
        Dialogs.options(this, "UI Language", labels, selected, i -> {
            prefs.setUiLang(codes[i]);
            recreate();
        });
    }

    private void openDiagnostics() {
        Intent i = new Intent(this, DiagnosticsActivity.class);
        if (!prefs.recents().isEmpty()) i.putExtra(DiagnosticsActivity.EXTRA_CHANNEL_ID, prefs.recents().get(0));
        else if (!repo().channels().isEmpty()) i.putExtra(DiagnosticsActivity.EXTRA_CHANNEL_ID, repo().channels().get(0).id);
        startActivity(i);
    }

    // ------------------------------------------------------------------ rows

    private void addRow(int iconRes, String label, String desc, String value, View.OnClickListener click) {
        LinearLayout row = baseRow(iconRes, label, desc, value);
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(click);
        row.setContentDescription(label);
        ImageView chev = Ui.icon(this, R.drawable.ic_chevron, ui.muted, 18);
        chev.setBackground(null);
        row.addView(chev);
        content.addView(row);
    }

    private interface ToggleAction { void onToggle(boolean on); }

    /** Settings row with an iOS-style sliding switch instead of an On/Off text value. */
    private void addSwitchRow(int iconRes, String label, String desc, boolean checked, ToggleAction onChange) {
        LinearLayout row = baseRow(iconRes, label, desc, "");
        IosSwitch sw = new IosSwitch(this);
        sw.setChecked(checked);
        sw.setContentDescription(label);
        sw.setOnCheckedChangeListener((v, isChecked) -> {
            Ui.haptic(v);
            if (onChange != null) onChange.onToggle(isChecked);
        });
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.setMarginStart(Ui.dp(this, 8));
        row.addView(sw, slp);
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(v -> sw.toggle());
        row.setContentDescription(label + (checked ? ", On" : ", Off"));
        content.addView(row);
    }

    /** Read-only row (no chevron, not clickable) like the desktop About details. */
    private void addInfoRow(int iconRes, String label, String value) {
        LinearLayout row = baseRow(iconRes, label, "", value);
        row.setContentDescription(label + ": " + value);
        content.addView(row);
    }

    /** One-of-many choice row with a tick, used by Startup. */
    private void addChoiceRow(String id, String label, String desc, boolean selected, Runnable click) {
        LinearLayout row = baseRow(R.drawable.ic_play, label, desc, "");
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(v -> { if (click != null) click.run(); });
        row.setContentDescription(id + (selected ? ", selected" : ""));
        ImageView check = Ui.icon(this, R.drawable.ic_check, ui.accent, 22);
        check.setBackground(null);
        check.setAlpha(selected ? 1f : 0f);
        check.setContentDescription(selected ? "Selected" : "");
        row.addView(check);
        content.addView(row);
    }

    private LinearLayout baseRow(int iconRes, String label, String desc, String value) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 12));
        row.setBackground(Ui.surface(this, Ui.dp(this, 14)));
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
        texts.addView(t);
        if (desc != null && !desc.isEmpty()) {
            TextView d = Ui.text(this, desc, 12, ui.muted);
            d.setLineSpacing(0, 1.05f);
            texts.addView(d);
        }
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (value != null && !value.isEmpty()) {
            TextView v = Ui.text(this, value, 12, ui.text2);
            v.setPadding(Ui.dp(this, 6), 0, Ui.dp(this, 4), 0);
            v.setMaxWidth(Ui.dp(this, 128));
            v.setSingleLine(true);
            v.setEllipsize(TextUtils.TruncateAt.END);
            row.addView(v);
        }
        return row;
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
        Runnable open = () -> {
            if (prefs.hasParentPin()) Dialogs.requireParentPin(this, prefs, "Parent PIN required", "Enter parent PIN to manage profiles and parental lock", () -> Ui.start(this, cls));
            else Ui.start(this, cls);
        };
        open.run();
    }
}
