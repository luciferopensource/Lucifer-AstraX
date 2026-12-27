package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.core.widget.NestedScrollView;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.bumptech.glide.Glide;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.ui.ChannelRowAdapter;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.Ui;
import com.luciferopensource.iptv.update.AppUpdater;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class MainActivity extends BaseActivity implements ChannelRowAdapter.Listener {
    private NestedScrollView scroll;
    private LinearLayout content;
    private SwipeRefreshLayout refresh;
    private int restoreScroll = -1;
    private int renderedCount = -1;
    private String renderedFavs = "";
    private String renderedSource = "";
    private String renderedLang = "";
    private String renderedRecents = "";
    private int renderedSourcesVersion = -1;
    private int renderedVod = -1;
    private String renderedHidden = "";
    private String renderedWatchLater = "";
    private int renderedOrder = -1;
    private String renderedProfile = "";
    private final Runnable catalogChanged = () -> {
        if (isFinishing() || isDestroyed() || content == null) return;
        saveScroll();
        render();
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) restoreScroll = savedInstanceState.getInt("scroll", -1);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        root.addView(header());

        refresh = new SwipeRefreshLayout(this);
        refresh.setColorSchemeColors(ui.accent, ui.accent2);
        refresh.setProgressBackgroundColorSchemeColor(ui.surface);

        scroll = new NestedScrollView(this);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(0, 0, 0, Ui.dp(this, 84));
        scroll.addView(content, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        refresh.addView(scroll, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(refresh, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        addBottom(root, MainActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);

        refresh.setOnRefreshListener(this::doRefresh);
        render();
        // Catalogue refresh runs automatically on every launch/foreground from LuciferApp.
        if (!prefs.disclaimerAccepted()) disclaimer();
        AppUpdater.autoCheck(this, prefs);
    }

    private View header() {
        LinearLayout h = new LinearLayout(this);
        h.setOrientation(LinearLayout.HORIZONTAL);
        h.setGravity(Gravity.CENTER_VERTICAL);
        h.setPadding(Ui.dp(this, 16), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        h.setBackgroundColor(ui.bg);

        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.ic_splash_mark);
        int ms = Ui.dp(this, 34);
        h.addView(mark, new LinearLayout.LayoutParams(ms, ms));

        LinearLayout brand = new LinearLayout(this);
        brand.setOrientation(LinearLayout.VERTICAL);
        brand.setPadding(Ui.dp(this, 10), 0, 0, 0);
        TextView title = Ui.text(this, "LUCIFER ASTRAX", 16, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        title.setLetterSpacing(0.12f);
        TextView sub = Ui.text(this, "OPEN SOURCE IPTV", 8, ui.muted);
        sub.setLetterSpacing(0.14f);
        brand.addView(title);
        brand.addView(sub);
        h.addView(brand, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        ImageView search = Ui.icon(this, R.drawable.ic_search, ui.text2, 25);
        search.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        search.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        search.setContentDescription("Search channels");
        search.setOnClickListener(v -> startActivity(new Intent(this, SearchActivity.class)));
        h.addView(search);
        ImageView settings = Ui.icon(this, R.drawable.ic_settings, ui.text2, 25);
        settings.setContentDescription("Open settings");
        settings.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        settings.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        settings.setOnClickListener(v -> Ui.start(this, SettingsActivity.class));
        h.addView(settings);
        Ui.applyTypography(h);
        return h;
    }

    private void disclaimer() {
        new MaterialAlertDialogBuilder(this)
                .setTitle("Before you start")
                .setMessage("Lucifer AstraX is an independent open-source IPTV client. "
                        + "It only plays streams supplied by the configured StreamBox sources, plus Jio channels when you sign in with your own Jio subscription (Settings, Account). "
                        + "It does not provide, sell or bypass any subscription, authentication or DRM. "
                        + "Channel logos and stream references belong to their providers.")
                .setCancelable(false)
                .setNegativeButton("Exit", (d, w) -> finish())
                .setPositiveButton("Accept and continue", (d, w) -> {
                    prefs.acceptDisclaimer();
                    render();
                    AppUpdater.autoCheck(this, prefs);
                })
                .show();
    }

    private void doRefresh() {
        refresh.setRefreshing(true);
        repo().refreshAll((ok, message) -> {
            refresh.setRefreshing(false);
            if (!ok) Ui.toast(this, message);
            render();
        });
    }

    private void render() {
        if (content == null) return;
        content.removeAllViews();
        List<Channel> all = repo().channels();
        int active = repo().channelsFor(prefs.activeSource()).size();
        if (all.isEmpty() && repo().isLoading()) {
            content.addView(loadingView("Loading StreamBox sources…"));
            return;
        }
        if (all.isEmpty()) {
            content.addView(emptyView("No catalogue loaded.\nPull down to retry."));
            return;
        }

        content.addView(filterRow());
        content.addView(shortcutRow());
        Channel hero = heroChannel();
        if (hero != null) content.addView(heroCard(hero));

        List<Channel> continueList = channelsByIds(prefs.continueWatchingIds());
        if (!continueList.isEmpty()) addSection("Continue watching", continueList.size() + " videos", continueList, null, false);
        List<Channel> watchLater = channelsByIds(prefs.watchLater());
        if (!watchLater.isEmpty()) addSection("Watch later", watchLater.size() + " videos", watchLater, null, false);
        List<Channel> recents = channelsByIds(prefs.recents());
        addSection("Recently watched", recents.size() + " channels", recents, null, false);
        List<Channel> favs = channelsByIds(prefs.favourites());
        addSection("Your favourites", favs.size() + " channels", favs, null, false);

        List<String> languages = prefs.languages();
        List<String> categories = repo().categories(prefs.activeSource(), languages);
        int sections = 0;
        for (String category : categories) {
            if (sections >= 18) break;
            List<Channel> list = repo().filtered(prefs.activeSource(), languages, category, "");
            if (list.isEmpty()) continue;
            addSection(category, list.size() + " channels", list, category, true);
            sections++;
        }
        renderedCount = all.size();
        renderedFavs = prefs.favourites().toString();
        renderedSource = prefs.activeSource();
        renderedLang = prefs.languages().toString();
        renderedRecents = prefs.recents().toString();
        renderedSourcesVersion = prefs.sourcesVersion();
        renderedVod = prefs.vodVersion();
        renderedHidden = prefs.hiddenIds().toString();
        renderedWatchLater = prefs.watchLater().toString();
        renderedOrder = prefs.channelOrder().hashCode();
        renderedProfile = prefs.activeProfileId() + "|" + prefs.parentalVersion();
        Ui.applyTypography(content);
        if (restoreScroll >= 0) {
            final int y = restoreScroll;
            restoreScroll = -1;
            scroll.post(() -> scroll.scrollTo(0, y));
        }
    }

    private View filterRow() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        TextView label = Ui.text(this, "CURATED FOR " + Ui.sourceLabel(this).toUpperCase(), 10, ui.muted);
        label.setLetterSpacing(0.08f);
        label.setPadding(Ui.dp(this, 16), Ui.dp(this, 4), Ui.dp(this, 16), Ui.dp(this, 6));
        wrap.addView(label);

        android.widget.HorizontalScrollView hs = new android.widget.HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout row = new LinearLayout(this);
        row.setPadding(Ui.dp(this, 16), 0, Ui.dp(this, 16), Ui.dp(this, 4));
        TextView source = Ui.chip(this, "Source: " + Ui.sourceLabel(this), false, v ->
                Dialogs.sourcePicker(this, prefs, repo(), () -> { render(); }));
        TextView language = Ui.chip(this, "Language: " + Ui.languageLabel(this), false, v ->
                Dialogs.languagePicker(this, prefs, repo(), () -> { render(); }));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, Ui.dp(this, 8), 0);
        row.addView(source, lp);
        row.addView(language, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        hs.addView(row);
        wrap.addView(hs);
        return wrap;
    }

    /** Compact Free TV and HD shortcuts that mirror the PC/TV top navigation. */
    private View shortcutRow() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 16), Ui.dp(this, 0), Ui.dp(this, 16), Ui.dp(this, 6));

        // Jio TV is listed only for a viewer signed in to their own Jio account.
        if (com.luciferopensource.iptv.data.JioRepository.get(this).loggedIn()) {
            TextView jioChip = Ui.chip(this, "Jio TV", false, v -> openShortcut("jio"));
            LinearLayout.LayoutParams jlp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            jlp.setMargins(0, 0, Ui.dp(this, 8), 0);
            row.addView(jioChip, jlp);
        }
        TextView free = Ui.chip(this, "Free TV", false, v -> openShortcut("free"));
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        flp.setMargins(0, 0, Ui.dp(this, 8), 0);
        row.addView(free, flp);

        TextView hd = Ui.chip(this, "HD", false, v -> openShortcut("hd"));
        row.addView(hd, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return row;
    }

    private void openShortcut(String mode) {
        com.luciferopensource.iptv.ui.Ui.openShortcut(this, mode);
    }

    private Channel heroChannel() {
        List<Channel> recents = ChannelMeta.visibleOrdered(channelsByIds(prefs.recents()), prefs);
        if (!recents.isEmpty()) return recents.get(0);
        List<Channel> favs = ChannelMeta.visibleOrdered(channelsByIds(prefs.favourites()), prefs);
        if (!favs.isEmpty()) return favs.get(0);
        List<Channel> list = ChannelMeta.visibleOrdered(repo().channelsFor(prefs.activeSource()), prefs);
        return list.isEmpty() ? null : list.get(0);
    }

    private View heroCard(Channel c) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(Ui.dp(this, 18), Ui.dp(this, 16), Ui.dp(this, 18), Ui.dp(this, 16));
        card.setBackground(Ui.cardGradient(this, "hero:" + c.name));
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.setMargins(Ui.dp(this, 16), Ui.dp(this, 6), Ui.dp(this, 16), Ui.dp(this, 12));
        card.setLayoutParams(clp);

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        ImageView logo = new ImageView(this);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int ls = Ui.dp(this, 58);
        top.addView(logo, new LinearLayout.LayoutParams(ls, ls));
        Glide.with(this).load(c.logo.isEmpty() ? null : c.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(logo);
        LinearLayout names = new LinearLayout(this);
        names.setOrientation(LinearLayout.VERTICAL);
        names.setPadding(Ui.dp(this, 12), 0, 0, 0);
        TextView who = Ui.text(this, "FEATURED  ·  " + c.category.toUpperCase(), 10, Color.parseColor("#D7DCFF"));
        who.setLetterSpacing(0.08f);
        TextView name = Ui.text(this, c.name, 24, Color.WHITE);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        name.setMaxLines(1);
        name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        names.addView(who);
        names.addView(name);
        top.addView(names, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView live = Ui.text(this, "LIVE", 9, Color.WHITE);
        live.setTypeface(live.getTypeface(), Typeface.BOLD);
        live.setGravity(Gravity.CENTER);
        live.setBackgroundResource(R.drawable.live_bg);
        live.setPadding(Ui.dp(this, 7), Ui.dp(this, 3), Ui.dp(this, 7), Ui.dp(this, 3));
        top.addView(live);
        card.addView(top);

        TextView meta = Ui.text(this, c.meta(), 13, Color.parseColor("#D4DAE5"));
        meta.setPadding(0, Ui.dp(this, 12), 0, Ui.dp(this, 12));
        card.addView(meta);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        TextView watch = Ui.text(this, "▶  Watch now", 14, Color.WHITE);
        watch.setTypeface(watch.getTypeface(), Typeface.BOLD);
        watch.setGravity(Gravity.CENTER);
        watch.setBackground(Ui.rounded(ui.accent, Ui.dp(this, 14)));
        watch.setPadding(Ui.dp(this, 18), 0, Ui.dp(this, 18), 0);
        watch.setOnClickListener(v -> {
            prefs.addRecent(c.id);
            openPlayer(c, repo().channelsFor(prefs.activeSource()));
        });
        actions.addView(watch, new LinearLayout.LayoutParams(0, Ui.dp(this, 46), 1f));
        TextView fav = Ui.text(this, prefs.isFavourite(c.id) ? "★  Favourite" : "☆  Favourite", 14, Color.WHITE);
        fav.setGravity(Gravity.CENTER);
        fav.setBackground(Ui.rounded(0x33FFFFFF, Ui.dp(this, 14)));
        fav.setOnClickListener(v -> {
            prefs.toggleFavourite(c.id);
            render();
        });
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(0, Ui.dp(this, 46), 1f);
        flp.setMargins(Ui.dp(this, 10), 0, 0, 0);
        actions.addView(fav, flp);
        card.addView(actions);
        Ui.applyTypography(card);
        return card;
    }

    private void addSection(String title, String count, List<Channel> channels, String category, boolean viewAll) {
        channels = ChannelMeta.visibleOrdered(channels, prefs);
        if ("Continue watching".equals(title) || "Watch later".equals(title)) count = channels.size() + " videos";
        else count = channels.size() + " channels";
        LinearLayout.LayoutParams hp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hp.setMargins(0, Ui.dp(this, 4), 0, 0);
        View header = Ui.rowHeader(this, title, count, viewAll ? "View All" : null, viewAll ? v -> {
            Intent i = new Intent(this, ViewAllActivity.class);
            i.putExtra(ViewAllActivity.EXTRA_CATEGORY, category);
            i.putExtra(ViewAllActivity.EXTRA_TITLE, title);
            startActivity(i);
        } : null);
        header.setLayoutParams(hp);
        content.addView(header);
        if (channels.isEmpty()) {
            TextView empty = Ui.text(this, "Nothing here yet", 13, ui.muted);
            empty.setPadding(Ui.dp(this, 16), Ui.dp(this, 4), Ui.dp(this, 16), Ui.dp(this, 10));
            content.addView(empty);
            return;
        }
        RecyclerView rv = new RecyclerView(this);
        rv.setLayoutManager(new LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false));
        rv.setClipToPadding(false);
        rv.setPadding(Ui.dp(this, 16), 0, Ui.dp(this, 16), 0);
        ChannelRowAdapter adapter = new ChannelRowAdapter(this, prefs, 152);
        adapter.setItems(channels.subList(0, Math.min(14, channels.size())));
        rv.setAdapter(adapter);
        int height = Ui.dp(this, 198);
        content.addView(rv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height));
    }

    private List<Channel> channelsByIds(List<String> ids) {
        List<Channel> out = new ArrayList<>();
        for (String id : ids) {
            Channel c = repo().find(id);
            if (c != null) out.add(c);
        }
        return out;
    }

    private View loadingView(String text) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(Ui.dp(this, 24), Ui.dp(this, 80), Ui.dp(this, 24), Ui.dp(this, 24));
        ProgressBar bar = new ProgressBar(this);
        bar.setIndeterminateTintList(Ui.tint(ui.accent));
        box.addView(bar, new LinearLayout.LayoutParams(Ui.dp(this, 40), Ui.dp(this, 40)));
        TextView t = Ui.text(this, text, 14, ui.muted);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, Ui.dp(this, 14), 0, 0);
        box.addView(t);
        return box;
    }

    private View emptyView(String text) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(Ui.dp(this, 24), Ui.dp(this, 80), Ui.dp(this, 24), Ui.dp(this, 24));
        TextView t = Ui.text(this, text, 14, ui.muted);
        t.setGravity(Gravity.CENTER);
        box.addView(t);
        TextView retry = Ui.text(this, "Retry", 14, Color.WHITE);
        retry.setGravity(Gravity.CENTER);
        retry.setBackground(Ui.rounded(ui.accent, Ui.dp(this, 14)));
        retry.setPadding(Ui.dp(this, 24), Ui.dp(this, 12), Ui.dp(this, 24), Ui.dp(this, 12));
        retry.setOnClickListener(v -> doRefresh());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = Ui.dp(this, 18);
        box.addView(retry, lp);
        return box;
    }

    @Override
    public void onOpen(Channel c) {
        prefs.addRecent(c.id);
        openPlayer(c, repo().channelsFor(prefs.activeSource()));
    }

    @Override
    public void onFavourite(Channel c) {
        prefs.toggleFavourite(c.id);
        render();
        Ui.toast(this, prefs.isFavourite(c.id) ? "Added to favourites" : "Removed from favourites");
    }

    @Override
    protected void onPause() {
        repo().removeChangeListener(catalogChanged);
        super.onPause();
        saveScroll();
    }

    @Override
    protected void onResume() {
        super.onResume();
        repo().addChangeListener(catalogChanged);
        AppUpdater.resumePendingInstall(this, prefs);
        if (content != null) {
            List<String> favs = prefs.favourites();
            if (repo().channels().size() != renderedCount || !favs.toString().equals(renderedFavs)
                    || !prefs.activeSource().equals(renderedSource)
                    || !prefs.languages().toString().equals(renderedLang)
                    || !prefs.recents().toString().equals(renderedRecents)
                    || prefs.sourcesVersion() != renderedSourcesVersion
                    || prefs.vodVersion() != renderedVod
                    || !prefs.hiddenIds().toString().equals(renderedHidden)
                    || !prefs.watchLater().toString().equals(renderedWatchLater)
                    || prefs.channelOrder().hashCode() != renderedOrder
                    || !(prefs.activeProfileId() + "|" + prefs.parentalVersion()).equals(renderedProfile)) {
                render();
            }
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (scroll != null) outState.putInt("scroll", scroll.getScrollY());
    }

    private void saveScroll() {
        if (scroll != null) restoreScroll = scroll.getScrollY();
    }
}
