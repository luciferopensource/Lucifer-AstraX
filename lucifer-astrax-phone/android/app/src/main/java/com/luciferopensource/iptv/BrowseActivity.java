package com.luciferopensource.iptv;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.ui.ChannelGridAdapter;
import com.luciferopensource.iptv.ui.ChannelRowAdapter;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.PreviewPane;
import com.luciferopensource.iptv.ui.PreviewSheet;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

public class BrowseActivity extends BaseActivity implements ChannelGridAdapter.Listener, PreviewPane.Listener {
    public static final String EXTRA_SHORTCUT = "shortcut_mode";
    private String shortcutMode = "";
    private TextView toolbarTitle;
    private RecyclerView grid;
    private GridLayoutManager glm;
    private ChannelGridAdapter adapter;
    private SwipeRefreshLayout refresh;
    private LinearLayout categoryBar;
    private LinearLayout sourceRow;
    private View filterOverlay;
    private int filterTop;
    private HorizontalScrollView categoryScroll;
    private TextView toolbarSub;
    private FrameLayout emptyBox;
    private ProgressBar loading;
    private LinearLayout paneHost;
    private PreviewPane previewPane;
    private List<Channel> current = new ArrayList<>();
    private int restorePosition = -1;
    private String renderedFavs = "";
    private String renderedSource = "";
    private String renderedLang = "";
    private String lastFilterKey = "";
    private int renderedSourcesVersion = -1;
    private String renderedHidden = "";
    private int renderedOrder = -1;
    private String renderedProfile = "";
    private TextView emptyLabel, emptyRetry;
    private boolean landscape;

    private boolean isJioMode() { return "jio".equals(shortcutMode); }

    private com.luciferopensource.iptv.data.JioRepository jio() {
        return com.luciferopensource.iptv.data.JioRepository.get(this);
    }
    private final Runnable catalogChanged = () -> {
        if (grid == null || isFinishing() || isDestroyed()) return;
        if (glm != null) {
            int first = glm.findFirstVisibleItemPosition();
            if (first >= 0) restorePosition = first;
        }
        renderedSource = prefs.activeSource();
        renderedLang = prefs.languages().toString();
        renderedSourcesVersion = prefs.sourcesVersion();
        renderedFavs = prefs.favourites().toString();
        renderedHidden = prefs.hiddenIds().toString();
        renderedOrder = prefs.channelOrder().hashCode();
        renderedProfile = prefs.activeProfileId() + "|" + prefs.parentalVersion();
        buildFilters();
        applyFilter();
        refreshToolbarLabel();
    };

    public String shortcutMode() {
        return shortcutMode == null ? "" : shortcutMode;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
        setIntent(intent);
        String sc = intent.getStringExtra(EXTRA_SHORTCUT);
        String next = "hd".equals(sc) || "free".equals(sc) || "jio".equals(sc) ? sc : "";
        if (!next.equals(shortcutMode())) recreate();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        landscape = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (savedInstanceState != null) restorePosition = savedInstanceState.getInt("pos", -1);
        String shortcut = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_SHORTCUT);
        shortcutMode = "hd".equals(shortcut) || "free".equals(shortcut) || "jio".equals(shortcut) ? shortcut : "";

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);
        root.addView(toolbar());

        refresh = new SwipeRefreshLayout(this);
        refresh.setColorSchemeColors(ui.accent, ui.accent2);
        refresh.setProgressBackgroundColorSchemeColor(ui.surface);
        refresh.setOnRefreshListener(this::doRefresh);

        paneHost = new LinearLayout(this);
        paneHost.setOrientation(LinearLayout.HORIZONTAL);
        FrameLayout gridHost = new FrameLayout(this);

        grid = new RecyclerView(this);
        glm = new GridLayoutManager(this, spanCount());
        grid.setLayoutManager(glm);
        grid.setClipToPadding(false);
        grid.setPadding(Ui.dp(this, 12), Ui.dp(this, 6), Ui.dp(this, 12), Ui.dp(this, 84));
        grid.addItemDecoration(new GridSpacingDecoration(Ui.dp(this, 10)));
        adapter = new ChannelGridAdapter(this, prefs);
        grid.setAdapter(adapter);
        gridHost.addView(grid, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        loading = new ProgressBar(this);
        loading.setIndeterminateTintList(Ui.tint(ui.accent));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42), Gravity.CENTER);
        gridHost.addView(loading, lp);

        emptyBox = emptyView();
        gridHost.addView(emptyBox, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        paneHost.addView(gridHost, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
        if (isTwoPane()) {
            previewPane = new PreviewPane(this, prefs, this);
            LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(Ui.dp(this, 320), ViewGroup.LayoutParams.MATCH_PARENT);
            plp.setMargins(0, Ui.dp(this, 4), Ui.dp(this, 12), Ui.dp(this, 12));
            paneHost.addView(previewPane, plp);
        }
        refresh.addView(paneHost, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        FrameLayout contentPane = new FrameLayout(this);
        contentPane.addView(refresh, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        filterOverlay = filters();
        contentPane.addView(filterOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP));
        filterOverlay.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            int height = b - t;
            if (height != filterTop && height > 0) {
                filterTop = height;
                grid.setPadding(Ui.dp(this, 12), height + Ui.dp(this, 4),
                        Ui.dp(this, 12), Ui.dp(this, 84));
            }
        });
        root.addView(contentPane, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, BrowseActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);

        buildFilters();
        applyFilter();
        renderedFavs = prefs.favourites().toString();
        renderedSource = prefs.activeSource();
        renderedLang = prefs.languages().toString();
        renderedSourcesVersion = prefs.sourcesVersion();
    }

    private View toolbar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10));
        bar.setMinimumHeight(Ui.dp(this, 64));
        bar.setBackgroundColor(ui.bg);

        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        back.setOnClickListener(v -> finish());
        bar.addView(back);

        LinearLayout titleBox = new LinearLayout(this);
        titleBox.setOrientation(LinearLayout.VERTICAL);
        titleBox.setPadding(Ui.dp(this, 8), 0, Ui.dp(this, 8), 0);
        toolbarTitle = Ui.text(this, shortcutTitle(), 22, ui.text);
        toolbarTitle.setTypeface(toolbarTitle.getTypeface(), Typeface.BOLD);
        toolbarTitle.setMaxLines(1);
        toolbarSub = Ui.text(this, shortcutMode.isEmpty() ? Ui.sourceLabel(this) + "  ·  " + Ui.languageLabel(this) : shortcutSubtitle(), 11, ui.muted);
        toolbarSub.setPadding(0, Ui.dp(this, 2), 0, 0);
        toolbarSub.setMaxLines(1);
        toolbarSub.setEllipsize(android.text.TextUtils.TruncateAt.END);
        titleBox.addView(toolbarTitle);
        titleBox.addView(toolbarSub);
        bar.addView(titleBox, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        ImageView search = Ui.icon(this, R.drawable.ic_search, ui.text2, 24);
        search.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        search.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        search.setContentDescription("Search channels");
        search.setOnClickListener(v -> startActivity(new Intent(this, SearchActivity.class)));
        bar.addView(search);

        TextView hubBtn = Ui.text(this, "\uD83C\uDFC6", 20, ui.accent);
        hubBtn.setGravity(Gravity.CENTER);
        hubBtn.setContentDescription("Sports Hub and Multiview");
        hubBtn.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        hubBtn.setOnClickListener(v -> { try { startActivity(new Intent(this, SportsHubActivity.class)); } catch (Exception e) { Ui.toast(this, "Could not open Sports Hub"); } });
        bar.addView(hubBtn);

        ImageView settings = Ui.icon(this, R.drawable.ic_settings, ui.text2, 24);
        settings.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        settings.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        settings.setContentDescription("Open settings");
        settings.setOnClickListener(v -> Ui.start(this, SettingsActivity.class));
        bar.addView(settings);
        Ui.applyTypography(bar);
        return bar;
    }

    private View filters() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(0, Ui.dp(this, 2), 0, 0);
        sourceRow = new LinearLayout(this);
        sourceRow.setOrientation(LinearLayout.HORIZONTAL);
        sourceRow.setGravity(Gravity.CENTER_VERTICAL);
        sourceRow.setPadding(Ui.dp(this, 16), Ui.dp(this, 2), Ui.dp(this, 16), Ui.dp(this, 6));
        categoryBar = new LinearLayout(this);
        categoryBar.setOrientation(LinearLayout.HORIZONTAL);
        categoryBar.setGravity(Gravity.CENTER_VERTICAL);
        categoryBar.setPadding(0, Ui.dp(this, 2), 0, Ui.dp(this, 2));
        categoryScroll = new HorizontalScrollView(this);
        categoryScroll.setHorizontalScrollBarEnabled(false);
        categoryScroll.setFillViewport(false);
        categoryScroll.setClipToPadding(false);
        categoryScroll.setPadding(Ui.dp(this, 16), Ui.dp(this, 4), Ui.dp(this, 16), Ui.dp(this, 6));
        categoryScroll.addView(categoryBar);
        if (!landscape) box.addView(sourceRow);
        box.addView(categoryScroll);
        return box;
    }

    private void buildFilters() {
        if (sourceRow == null) return;
        int scrollX = categoryScroll != null ? categoryScroll.getScrollX() : 0;
        sourceRow.removeAllViews();
        categoryBar.removeAllViews();

        if (isJioMode()) {
            // Jio TV: only the viewer's signed-in Jio channels, grouped by Jio genre; no StreamBox source picker.
            sourceRow.setOrientation(LinearLayout.HORIZONTAL);
            final Runnable pickLang = () -> Dialogs.languagePicker(this, prefs, repo(), () -> {
                buildFilters(); applyFilter(); refreshToolbarLabel();
            });
            if (landscape) {
                TextView languageChip = Ui.chip(this, "Language: " + Ui.languageLabel(this) + "  \u25be", false, v -> pickLang.run());
                LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40));
                llp.setMargins(0, 0, Ui.dp(this, 8), 0);
                categoryBar.addView(languageChip, llp);
            } else {
                sourceRow.addView(filterButton("LANGUAGE", Ui.languageLabel(this), pickLang),
                        new LinearLayout.LayoutParams(0, Ui.dp(this, 68), 1f));
            }
            java.util.LinkedHashMap<String, Integer> counts = new java.util.LinkedHashMap<>();
            List<Channel> jc = jio().visibleChannels(prefs);
            for (Channel c : jc) {
                String cat = c.category == null || c.category.isEmpty() ? "General" : c.category;
                Integer n = counts.get(cat);
                counts.put(cat, n == null ? 1 : n + 1);
            }
            if (!"*".equals(prefs.browseCategory()) && !counts.containsKey(prefs.browseCategory())) {
                prefs.setBrowseCategory("*");
            }
            TextView selectedChip = addCatChip("*", "All", jc.size());
            for (java.util.Map.Entry<String, Integer> e : counts.entrySet()) {
                TextView chip = addCatChip(e.getKey(), e.getKey(), e.getValue());
                if (e.getKey().equals(prefs.browseCategory())) selectedChip = chip;
            }
            Ui.applyTypography(sourceRow);
            Ui.applyTypography(categoryBar);
            final TextView target = selectedChip;
            categoryScroll.post(() -> {
                if (target != null) categoryScroll.smoothScrollTo(Math.max(0, target.getLeft() - Ui.dp(this, 16)), 0);
            });
            return;
        }

        if (landscape) {
            TextView sourceChip = Ui.chip(this, "Source: " + Ui.sourceLabel(this) + "  ▾", false,
                    v -> Dialogs.sourcePicker(this, prefs, repo(), () -> {
                        buildFilters(); applyFilter(); refreshToolbarLabel();
                    }));
            LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40));
            slp.setMargins(0, 0, Ui.dp(this, 8), 0);
            categoryBar.addView(sourceChip, slp);
            TextView languageChip = Ui.chip(this, "Language: " + Ui.languageLabel(this) + "  ▾", false,
                    v -> Dialogs.languagePicker(this, prefs, repo(), () -> {
                        buildFilters(); applyFilter(); refreshToolbarLabel();
                    }));
            LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40));
            llp.setMargins(0, 0, Ui.dp(this, 16), 0);
            categoryBar.addView(languageChip, llp);
        } else {
            int widthDp = getResources().getConfiguration().screenWidthDp;
            boolean stack = widthDp < 340;
            sourceRow.setOrientation(stack ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);

            View source = filterButton("SOURCE", Ui.sourceLabel(this),
                    () -> Dialogs.sourcePicker(this, prefs, repo(), () -> {
                        buildFilters(); applyFilter(); refreshToolbarLabel();
                    }));
            View language = filterButton("LANGUAGE", Ui.languageLabel(this),
                    () -> Dialogs.languagePicker(this, prefs, repo(), () -> {
                        buildFilters(); applyFilter(); refreshToolbarLabel();
                    }));
            if (stack) {
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 68));
                lp.setMargins(0, 0, 0, Ui.dp(this, 8));
                sourceRow.addView(source, lp);
                sourceRow.addView(language, new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 68)));
            } else {
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, Ui.dp(this, 68), 1f);
                lp.setMargins(0, 0, Ui.dp(this, 5), 0);
                sourceRow.addView(source, lp);
                LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(0, Ui.dp(this, 68), 1f);
                rp.setMargins(Ui.dp(this, 5), 0, 0, 0);
                sourceRow.addView(language, rp);
            }
        }

        List<String> cats = repo().categories(prefs.activeSource(), prefs.languages());
        if (!cats.contains(prefs.browseCategory()) && !prefs.browseCategory().equals("*")) {
            prefs.setBrowseCategory("*");
        }
        TextView selectedChip = addCatChip("*", "All",
                repo().filtered(prefs.activeSource(), prefs.languages(), "*", "").size());
        for (String cat : cats) {
            int count = repo().filtered(prefs.activeSource(), prefs.languages(), cat, "").size();
            TextView chip = addCatChip(cat, cat, count);
            if (cat.equals(prefs.browseCategory())) selectedChip = chip;
        }
        Ui.applyTypography(sourceRow);
        Ui.applyTypography(categoryBar);

        final TextView target = selectedChip;
        final int keepX = scrollX;
        categoryScroll.post(() -> {
            if (landscape && "*".equals(prefs.browseCategory())) {
                categoryScroll.scrollTo(0, 0);
            } else if (target != null) {
                int x = Math.max(0, target.getLeft() - Ui.dp(this, 16));
                categoryScroll.smoothScrollTo(x, 0);
            } else {
                categoryScroll.scrollTo(keepX, 0);
            }
        });
    }

    private View filterButton(String caption, String value, Runnable click) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.HORIZONTAL);
        box.setGravity(Gravity.CENTER_VERTICAL);
        box.setPadding(Ui.dp(this, 14), Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8));
        float radius = Ui.dp(this, 17);
        box.setBackground(Ui.tap(this, Ui.surface(this, radius), radius));
        Ui.bindGlass(box);
        box.setClickable(true);
        box.setFocusable(true);
        box.setContentDescription(caption + ": " + value);
        box.setOnClickListener(v -> click.run());

        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);

        TextView cap = Ui.text(this, caption, 9, ui.muted);
        cap.setLetterSpacing(0.12f);
        TextView val = Ui.text(this, value, 13, ui.text);
        val.setMaxLines(2);
        val.setEllipsize(android.text.TextUtils.TruncateAt.END);
        val.setPadding(0, Ui.dp(this, 2), 0, 0);
        texts.addView(cap);
        texts.addView(val);
        box.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        ImageView chev = Ui.icon(this, R.drawable.ic_chevron, ui.muted, 18);
        chev.setBackground(null);
        chev.setPadding(Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 2), Ui.dp(this, 4));
        box.addView(chev);
        return box;
    }

    private TextView addCatChip(String key, String label, int count) {
        boolean selected = key.equals(prefs.browseCategory());
        TextView chip = Ui.chip(this, label + "  " + count, selected, v -> {
            prefs.setBrowseCategory(key);
            buildFilters();
            applyFilter();
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40));
        lp.setMargins(0, 0, Ui.dp(this, 8), 0);
        categoryBar.addView(chip, lp);
        return chip;
    }

    private void refreshToolbarLabel() {
        if (toolbarSub != null) {
            toolbarSub.setText(shortcutMode.isEmpty()
                    ? Ui.sourceLabel(this) + "  ·  " + Ui.languageLabel(this)
                    : shortcutSubtitle());
        }
        if (toolbarTitle != null) toolbarTitle.setText(shortcutTitle());
    }

    private void doRefresh() {
        if (isJioMode()) {
            if (!jio().loggedIn()) {
                refresh.setRefreshing(false);
                Ui.toast(this, "Sign in to Jio from Settings, Account");
                return;
            }
            refresh.setRefreshing(true);
            jio().refresh(true);
            Ui.toast(this, "Re-checking your Jio channels\u2026");
            refresh.postDelayed(() -> {
                if (isFinishing() || refresh == null) return;
                refresh.setRefreshing(false);
                buildFilters(); applyFilter(); refreshToolbarLabel();
            }, 800);
            return;
        }
        refresh.setRefreshing(true);
        repo().refreshAll((ok, message) -> {
            refresh.setRefreshing(false);
            buildFilters();
            applyFilter();
            if (!ok) Ui.toast(this, message);
        });
    }

    private String shortcutTitle() {
        if ("hd".equals(shortcutMode)) return "HD Channels";
        if ("free".equals(shortcutMode)) return "Free TV";
        if ("jio".equals(shortcutMode)) return "Jio TV";
        return "Browse";
    }

    private String shortcutSubtitle() {
        if ("hd".equals(shortcutMode)) return "HD / 4K channels  ·  " + current.size() + " channels";
        if ("free".equals(shortcutMode)) return "Direct playlist URL sources  ·  " + current.size() + " channels";
        if ("jio".equals(shortcutMode)) {
            if (!jio().loggedIn()) return "Sign in from Settings, Account";
            if (jio().isScanning()) return "Checking your plan… " + jio().scanned() + "/" + jio().total();
            if (jio().allCount() == 0 && !jio().error().isEmpty() && current.isEmpty()) return jio().error();
            return "Channels on your Jio plan  ·  " + current.size();
        }
        return Ui.sourceLabel(this) + "  ·  " + Ui.languageLabel(this);
    }

    private static boolean isHdChannel(Channel c) {
        if (c == null) return false;
        if (c.hd || c.fourK || Channel.looks4k(c.name)) return true;
        return c.name != null && c.name.matches("(?i).*(\\bHD\\b|HD\\+|FHD|UHD|\\b4K\\b|1080p?|720p?).*");
    }

    private static boolean isFreeTvChannel(Channel c) {
        if (c == null || c.streams == null) return false;
        for (String sid : c.streams.keySet()) {
            com.luciferopensource.iptv.data.SourceConfig src = com.luciferopensource.iptv.data.Sources.byId(sid);
            if (src != null && (src.isDirectPlaylist() || com.luciferopensource.iptv.data.Sources.isValidToken(src.token()))) return true;
        }
        return false;
    }

    private boolean matchesShortcut(Channel c) {
        if ("hd".equals(shortcutMode)) return isHdChannel(c);
        if ("free".equals(shortcutMode)) return isFreeTvChannel(c);
        return true;
    }

    private void applyFilter() {
        String key = shortcutMode + "|" + prefs.activeSource() + "|" + prefs.languages() + "|" + prefs.browseCategory();
        boolean filtersChanged = !key.equals(lastFilterKey);
        lastFilterKey = key;
        List<Channel> base = ChannelMeta.visibleOrdered(repo().filtered(prefs.activeSource(), prefs.languages(),
                prefs.browseCategory(), ""), prefs);
        if (isJioMode()) {
            List<Channel> jc = jio().visibleChannels(prefs);
            String cat = prefs.browseCategory();
            if (cat != null && !cat.isEmpty() && !"*".equals(cat)) {
                List<Channel> only = new ArrayList<>();
                for (Channel c : jc) if (cat.equals(c.category == null || c.category.isEmpty() ? "General" : c.category)) only.add(c);
                jc = only;
            }
            current = ChannelMeta.visibleOrdered(jc, prefs);
        } else if (shortcutMode.isEmpty()) {
            current = base;
        } else {
            List<Channel> filtered = new ArrayList<>();
            for (Channel c : base) if (matchesShortcut(c)) filtered.add(c);
            current = filtered;
        }
        renderedHidden = prefs.hiddenIds().toString();
        renderedOrder = prefs.channelOrder().hashCode();
        adapter.submitList(current);
        boolean loadingNow = isJioMode() ? (jio().isLoading() && current.isEmpty()) : repo().isLoading();
        loading.setVisibility(loadingNow && current.isEmpty() ? View.VISIBLE : View.GONE);
        emptyBox.setVisibility(current.isEmpty() && !loadingNow ? View.VISIBLE : View.GONE);
        if (current.isEmpty() && emptyLabel != null) {
            if (isJioMode()) {
                if (!jio().loggedIn()) emptyLabel.setText("Sign in to Jio from Settings, Account to see your plan's channels here.");
                else if (jio().isScanning()) emptyLabel.setText("Checking which channels your Jio plan includes\u2026\n" + jio().scanned() + " / " + jio().total());
                else if (jio().allCount() == 0 && !jio().error().isEmpty()) emptyLabel.setText(jio().error());
                else if (jio().allCount() > 0 && jio().playableCount() == 0) emptyLabel.setText("Jio did not allow any channels on this plan.\nPull down to re-check, or sign out and in again from Settings, Account.");
                else emptyLabel.setText("No Jio channels match these filters.");
                if (emptyRetry != null) emptyRetry.setText(isJioMode() && jio().loggedIn() ? "Re-check Jio channels" : "Retry");
            } else {
                emptyLabel.setText("No channels match these filters.");
                if (emptyRetry != null) emptyRetry.setText("Retry sources");
            }
        }
        if (!current.isEmpty() && isTwoPane() && previewPane != null) {
            Channel selected = current.get(0);
            previewPane.bind(selected, current);
        }
        if (restorePosition >= 0) {
            final int p = restorePosition;
            restorePosition = -1;
            grid.post(() -> glm.scrollToPosition(p));
        } else if (filtersChanged) {
            grid.post(() -> grid.scrollToPosition(0));
        }
        Ui.applyTypography(grid);
        refreshToolbarLabel();
    }

    private FrameLayout emptyView() {
        FrameLayout f = new FrameLayout(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        TextView t = Ui.text(this, "No channels match these filters.", 14, ui.muted);
        t.setGravity(Gravity.CENTER);
        emptyLabel = t;
        box.addView(t);
        TextView retry = Ui.text(this, "Retry sources", 14, Color.WHITE);
        retry.setGravity(Gravity.CENTER);
        retry.setBackground(Ui.rounded(ui.accent, Ui.dp(this, 14)));
        retry.setPadding(Ui.dp(this, 22), Ui.dp(this, 12), Ui.dp(this, 22), Ui.dp(this, 12));
        retry.setOnClickListener(v -> doRefresh());
        emptyRetry = retry;
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Ui.dp(this, 16);
        box.addView(retry, lp);
        f.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        f.setVisibility(View.GONE);
        return f;
    }

    @Override
    public void onOpen(Channel channel) {
        if (isTwoPane()) {
            previewPane.bind(channel, current);
        } else {
            new PreviewSheet(this, prefs, channel, current, new PreviewSheet.Listener() {
                @Override public void onWatch(Channel c, List<Channel> list) {
                    prefs.addRecent(c.id);
                    openPlayer(c, list);
                }
                @Override public void onFavourite(Channel c) {
                    toggleFav(c);
                }
            }).show();
        }
    }

    @Override
    public void onFavourite(Channel channel) {
        toggleFav(channel);
    }

    private void toggleFav(Channel c) {
        prefs.toggleFavourite(c.id);
        adapter.refreshFavourite(c);
        if (previewPane != null) previewPane.bind(c, current);
        Ui.toast(this, prefs.isFavourite(c.id) ? "Added to favourites" : "Removed from favourites");
    }

    @Override
    public void onWatch(Channel channel, List<Channel> list) {
        prefs.addRecent(channel.id);
        openPlayer(channel, list != null && !list.isEmpty() ? list : current);
    }

    private boolean isTwoPane() {
        return getResources().getConfiguration().screenWidthDp >= 720;
    }

    private int spanCount() {
        Configuration c = getResources().getConfiguration();
        int width = c.screenWidthDp;
        boolean land = c.orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (isTwoPane()) return width >= 1100 ? 4 : 3;
        if (width >= 900) return 5;
        if (land && width >= 560) return 4;
        if (width >= 700) return 4;
        if (width >= 500) return 3;
        return 2;
    }

    @Override
    protected void onPause() {
        repo().removeChangeListener(catalogChanged);
        super.onPause();
        if (glm != null) restorePosition = glm.findFirstVisibleItemPosition();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (grid == null) return;
        repo().addChangeListener(catalogChanged);
        refreshToolbarLabel();
        if (isJioMode()) {
            renderedLang = prefs.languages().toString();
            buildFilters(); applyFilter(); refreshToolbarLabel();
        }
        if (!prefs.activeSource().equals(renderedSource) || !prefs.languages().toString().equals(renderedLang)
                || prefs.sourcesVersion() != renderedSourcesVersion) {
            renderedSource = prefs.activeSource(); renderedLang = prefs.languages().toString();
            renderedSourcesVersion = prefs.sourcesVersion();
            buildFilters(); applyFilter(); refreshToolbarLabel();
        }
        if (!prefs.favourites().toString().equals(renderedFavs)) {
            renderedFavs = prefs.favourites().toString();
            adapter.notifyDataSetChanged();
        }
        if (!prefs.hiddenIds().toString().equals(renderedHidden) || prefs.channelOrder().hashCode() != renderedOrder) {
            applyFilter();
        }
        String nowProfile = prefs.activeProfileId() + "|" + prefs.parentalVersion();
        if (!nowProfile.equals(renderedProfile)) {
            renderedProfile = nowProfile;
            buildFilters();
            applyFilter();
            refreshToolbarLabel();
        }
        if (previewPane != null && !current.isEmpty()) previewPane.bind(current.get(0), current);
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (glm != null) outState.putInt("pos", glm.findFirstVisibleItemPosition());
    }

    /** Even gutters without edge padding on the first/last column. */
    private static final class GridSpacingDecoration extends RecyclerView.ItemDecoration {
        private final int gap;
        GridSpacingDecoration(int gap) { this.gap = gap; }

        @Override
        public void getItemOffsets(@NonNull Rect out, @NonNull View view,
                                   @NonNull RecyclerView parent, @NonNull RecyclerView.State state) {
            int position = parent.getChildAdapterPosition(view);
            if (position < 0) return;
            RecyclerView.LayoutManager lm = parent.getLayoutManager();
            int span = lm instanceof GridLayoutManager ? ((GridLayoutManager) lm).getSpanCount() : 1;
            int column = position % span;
            out.left = column == 0 ? 0 : gap / 2;
            out.right = column == span - 1 ? 0 : gap / 2;
            out.top = position < span ? 0 : gap;
            out.bottom = 0;
        }
    }
}
