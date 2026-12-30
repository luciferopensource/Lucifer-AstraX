package com.luciferopensource.iptv;

import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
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
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.ui.ChannelRowAdapter;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.KidsMode;
import com.luciferopensource.iptv.ui.ProgressRingView;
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

    // Phase 3: hero Ken Burns / parallax + tablet two-pane Home
    private ObjectAnimator heroAnimator;
    private View heroArt;
    private View twoPaneRoot;
    private LinearLayout twoPaneLeftList;
    private LinearLayout twoPaneRight;
    private RecyclerView twoPaneRecycler;
    private TextView twoPaneListCount;
    private LinearLayout twoPaneChips;
    private String twoPaneCategory = "";
    private String twoPaneSelectedId = "";
    private List<Channel> twoPaneChannels = new ArrayList<>();
    private boolean twoPaneShown = false;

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

        // Subtle hero parallax: the Ken Burns artwork drifts slower than the page.
        scroll.setOnScrollChangeListener((NestedScrollView.OnScrollChangeListener) (v, sx, sy, osx, osy) -> {
            if (heroArt != null && prefs.heroMotion()) heroArt.setTranslationY(sy * 0.11f);
        });

        addBottom(root, MainActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);

        refresh.setOnRefreshListener(this::doRefresh);
        render();
        // Catalogue refresh runs automatically on every launch/foreground from LuciferApp.
        if (!prefs.disclaimerAccepted()) disclaimer();
        AppUpdater.autoCheck(this, prefs);
        maybeWhatsNew();
    }

    private void maybeWhatsNew() {
        if (!prefs.disclaimerAccepted()) return;
        String ver = BuildConfig.VERSION_NAME;
        if (ver == null || ver.equals(prefs.whatsNewSeen())) return;
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            try { if (!isFinishing()) Dialogs.whatsNewIfNeeded(this, prefs); } catch (Exception ignored) { }
        }, 900);
    }

    private void toggleFavouriteWithUndo(String channelId, String channelName) {
        boolean added = prefs.toggleFavourite(channelId);
        render();
        String msg = added ? ("Added to favourites" + (channelName == null || channelName.isEmpty() ? "" : ": " + channelName))
                : ("Removed from favourites" + (channelName == null || channelName.isEmpty() ? "" : ": " + channelName));
        Dialogs.snackbar(this, msg, "Undo", () -> { prefs.toggleFavourite(channelId); render(); });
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
        TextView sub = Ui.text(this, prefs.isKidsProfile() ? "KIDS ZONE \u00b7 SAFE CHANNELS" : "OPEN SOURCE IPTV", 8, ui.muted);
        sub.setLetterSpacing(0.14f);
        brand.addView(title);
        brand.addView(sub);
        h.addView(brand, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        ImageView search = Ui.icon(this, R.drawable.ic_search, ui.text2, 25);
        search.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        search.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        search.setContentDescription("Search channels");
        search.setOnClickListener(v -> { Ui.hapticTap(v); startActivity(new Intent(this, SearchActivity.class)); });
        h.addView(search);
        ImageView settings = Ui.icon(this, R.drawable.ic_settings, ui.text2, 25);
        settings.setContentDescription("Open settings");
        settings.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        settings.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        settings.setOnClickListener(v -> { Ui.hapticTap(v); Ui.start(this, SettingsActivity.class); });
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
                    maybeWhatsNew();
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

    private void stopHero() {
        if (heroAnimator != null) {
            try { heroAnimator.cancel(); } catch (Exception ignored) { }
            heroAnimator = null;
        }
        heroArt = null;
    }

    private void render() {
        if (content == null) return;
        if (Ui.isTwoPane(this)) {
            renderTwoPane();
            return;
        }
        // Single-pane (phone) layout: make sure the refresh host shows the scroll page again.
        if (twoPaneShown || (refresh.getChildCount() > 0 && refresh.getChildAt(0) != scroll)) {
            refresh.removeAllViews();
            refresh.addView(scroll, new SwipeRefreshLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            refresh.setEnabled(true);
            twoPaneShown = false;
        }
        stopHero();
        content.removeAllViews();
        List<Channel> all = repo().channels();
        if (all.isEmpty() && repo().isLoading()) {
            content.addView(loadingView("Loading StreamBox sources\u2026"));
            return;
        }
        if (all.isEmpty()) {
            content.addView(emptyView("No catalogue loaded.\nPull down to retry."));
            return;
        }

        content.addView(filterRow());
        content.addView(shortcutRow());
        if (prefs.isKidsProfile()) {
            LinearLayout.LayoutParams klp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            klp.setMargins(Ui.dp(this, 16), Ui.dp(this, 4), Ui.dp(this, 16), Ui.dp(this, 6));
            content.addView(KidsMode.banner(this, prefs), klp);
            Ui.applyTypography(content.getChildAt(content.getChildCount() - 1));
        }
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

        HorizontalScrollView hs = new HorizontalScrollView(this);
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

    /** Compact quick shortcuts that mirror the PC/TV top navigation. */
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
        LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hlp.setMargins(0, 0, Ui.dp(this, 8), 0);
        row.addView(hd, hlp);

        TextView downloads = Ui.chip(this, "Downloads", false, v -> Ui.start(this, DvrActivity.class));
        downloads.setContentDescription("Downloads and recordings");
        row.addView(downloads, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        hs.setClipToPadding(false);
        hs.addView(row);
        return hs;
    }

    private void openShortcut(String mode) {
        Ui.openShortcut(this, mode);
    }

    private Channel heroChannel() {
        List<Channel> recents = ChannelMeta.visibleOrdered(channelsByIds(prefs.recents()), prefs);
        if (!recents.isEmpty()) return recents.get(0);
        List<Channel> favs = ChannelMeta.visibleOrdered(channelsByIds(prefs.favourites()), prefs);
        if (!favs.isEmpty()) return favs.get(0);
        List<Channel> list = ChannelMeta.visibleOrdered(repo().channelsFor(prefs.activeSource()), prefs);
        return list.isEmpty() ? null : list.get(0);
    }

    /**
     * Phase 3 hero: gradient card with a large channel artwork layer that slowly
     * zooms/pans (Ken Burns) and drifts with the page scroll (parallax).
     */
    private View heroCard(Channel c) {
        final int dp = 0;
        FrameLayout hero = new FrameLayout(this);
        GradientDrawable bg = Ui.cardGradient(this, "hero:" + c.name);
        bg.setCornerRadius(Ui.dp(this, 20));
        hero.setBackground(bg);
        hero.setClipToOutline(true);

        ImageView art = new ImageView(this);
        art.setScaleType(ImageView.ScaleType.FIT_CENTER);
        art.setAlpha(0.34f);
        FrameLayout.LayoutParams alp = new FrameLayout.LayoutParams(Ui.dp(this, 210), Ui.dp(this, 210), Gravity.END | Gravity.CENTER_VERTICAL);
        alp.rightMargin = -Ui.dp(this, 14);
        hero.addView(art, alp);
        Glide.with(this).load(c.logo.isEmpty() ? null : c.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(art);
        heroArt = art;

        View scrim = new View(this);
        GradientDrawable sg = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{0xE607080A, 0xC407080A, 0x3307080A});
        scrim.setBackground(sg);
        hero.addView(scrim, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(Ui.dp(this, 18), Ui.dp(this, 16), Ui.dp(this, 18), Ui.dp(this, 16));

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
        TextView who = Ui.text(this, "FEATURED  \u00b7  " + c.category.toUpperCase(), 10, Color.parseColor("#D7DCFF"));
        who.setLetterSpacing(0.08f);
        TextView name = Ui.text(this, c.name, 24, Color.WHITE);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        name.setMaxLines(1);
        name.setEllipsize(TextUtils.TruncateAt.END);
        names.addView(who);
        names.addView(name);
        top.addView(names, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView live = Ui.text(this, "\u25CF LIVE", 9, Color.WHITE);
        live.setTypeface(live.getTypeface(), Typeface.BOLD);
        live.setGravity(Gravity.CENTER);
        live.setBackgroundResource(R.drawable.live_bg);
        live.setPadding(Ui.dp(this, 7), Ui.dp(this, 3), Ui.dp(this, 7), Ui.dp(this, 3));
        top.addView(live);
        card.addView(top);

        TextView meta = Ui.text(this, c.meta(), 13, Color.parseColor("#D4DAE5"));
        meta.setPadding(0, Ui.dp(this, 12), 0, Ui.dp(this, 12));
        card.addView(meta);

        // Live programme line with a slim progress bar (free EPG index).
        EpgRepository.Program now = c.vod || c.isVodLike() ? null : EpgRepository.freeNow(c);
        if (now != null && now.title != null && !now.title.isEmpty() && now.end > now.start) {
            long t = System.currentTimeMillis();
            float frac = Math.max(0f, Math.min(1f, (t - now.start) / (float) (now.end - now.start)));
            TextView nowLine = Ui.text(this, "Now: " + now.title + "  \u00b7  " + EpgRepository.fmtTime(now.start) + " \u2013 " + EpgRepository.fmtTime(now.end), 12, Color.parseColor("#D4DAE5"));
            nowLine.setMaxLines(1);
            nowLine.setEllipsize(TextUtils.TruncateAt.END);
            card.addView(nowLine);
            ProgressBar pb = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
            pb.setMax(1000);
            pb.setProgressTintList(Ui.tint(ui.accent2));
            pb.setProgressBackgroundTintList(Ui.tint(0x33FFFFFF));
            pb.setProgress(Math.round(frac * 1000));
            LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 4));
            plp.topMargin = Ui.dp(this, 6);
            plp.bottomMargin = Ui.dp(this, 10);
            plp.rightMargin = Ui.dp(this, 90);
            card.addView(pb, plp);
        }

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        TextView watch = Ui.text(this, "\u25B6  Watch now", 14, Color.WHITE);
        watch.setTypeface(watch.getTypeface(), Typeface.BOLD);
        watch.setGravity(Gravity.CENTER);
        watch.setBackground(Ui.rounded(ui.accent, Ui.dp(this, 14)));
        watch.setPadding(Ui.dp(this, 18), 0, Ui.dp(this, 18), 0);
        watch.setOnClickListener(v -> {
            Ui.haptic(v);
            prefs.addRecent(c.id);
            openPlayer(c, repo().channelsFor(prefs.activeSource()));
        });
        actions.addView(watch, new LinearLayout.LayoutParams(0, Ui.dp(this, 46), 1f));
        TextView fav = Ui.text(this, prefs.isFavourite(c.id) ? "\u2605  Favourite" : "\u2606  Favourite", 14, Color.WHITE);
        fav.setGravity(Gravity.CENTER);
        fav.setBackground(Ui.rounded(0x33FFFFFF, Ui.dp(this, 14)));
        fav.setOnClickListener(v -> {
            Ui.haptic(v);
            toggleFavouriteWithUndo(c.id, c.name);
        });
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(0, Ui.dp(this, 46), 1f);
        flp.setMargins(Ui.dp(this, 10), 0, 0, 0);
        actions.addView(fav, flp);
        card.addView(actions);

        hero.addView(card, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.setMargins(Ui.dp(this, 16), Ui.dp(this, 6), Ui.dp(this, 16), Ui.dp(this, 12));
        hero.setLayoutParams(clp);

        boolean animatorsOn = Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled();
        if (prefs.heroMotion() && animatorsOn) {
            art.setScaleX(1.06f);
            art.setScaleY(1.06f);
            art.setTranslationX(-Ui.dp(this, 6));
            ObjectAnimator anim = ObjectAnimator.ofPropertyValuesHolder(art,
                    PropertyValuesHolder.ofFloat(View.SCALE_X, 1.06f, 1.24f),
                    PropertyValuesHolder.ofFloat(View.SCALE_Y, 1.06f, 1.24f),
                    PropertyValuesHolder.ofFloat(View.TRANSLATION_X, Ui.dp(this, 8), -Ui.dp(this, 16)));
            anim.setDuration(14000L);
            anim.setRepeatCount(ValueAnimator.INFINITE);
            anim.setRepeatMode(ValueAnimator.REVERSE);
            anim.setInterpolator(new AccelerateDecelerateInterpolator());
            anim.start();
            heroAnimator = anim;
        }
        Ui.applyTypography(card);
        return hero;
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
        retry.setOnClickListener(v -> { Ui.haptic(v); doRefresh(); });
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
        toggleFavouriteWithUndo(c.id, c.name);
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

    @Override
    protected void onDestroy() {
        stopHero();
        super.onDestroy();
    }

    private void saveScroll() {
        if (scroll != null) restoreScroll = scroll.getScrollY();
    }

    // =====================================================================
    // Phase 3: tablet / foldable two-pane Home
    // Left: categories + channel list. Right: selected channel details + player actions.
    // =====================================================================

    private void buildTwoPaneShell() {
        twoPaneRoot = new LinearLayout(this);
        ((LinearLayout) twoPaneRoot).setOrientation(LinearLayout.HORIZONTAL);
        twoPaneRoot.setBackgroundColor(ui.bg);

        LinearLayout left = new LinearLayout(this);
        left.setOrientation(LinearLayout.VERTICAL);
        left.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 4), Ui.dp(this, 8));
        twoPaneLeftList = left;

        LinearLayout rightWrap = new LinearLayout(this);
        rightWrap.setOrientation(LinearLayout.VERTICAL);
        rightWrap.setPadding(Ui.dp(this, 10), 0, Ui.dp(this, 16), Ui.dp(this, 8));
        ScrollView rs = new ScrollView(this);
        rs.setFillViewport(true);
        twoPaneRight = new LinearLayout(this);
        twoPaneRight.setOrientation(LinearLayout.VERTICAL);
        twoPaneRight.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 24));
        rs.addView(twoPaneRight, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        rightWrap.addView(rs, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 0.42f);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 0.58f);
        ((LinearLayout) twoPaneRoot).addView(left, llp);
        View div = new View(this);
        div.setBackgroundColor(ui.hair);
        ((LinearLayout) twoPaneRoot).addView(div, new LinearLayout.LayoutParams(Math.max(1, Ui.dp(this, 1)), ViewGroup.LayoutParams.MATCH_PARENT));
        ((LinearLayout) twoPaneRoot).addView(rightWrap, rlp);
    }

    private void renderTwoPane() {
        if (twoPaneRoot == null) buildTwoPaneShell();
        refresh.setEnabled(false);
        if (refresh.getChildCount() == 0 || refresh.getChildAt(0) != twoPaneRoot) {
            refresh.removeAllViews();
            refresh.addView(twoPaneRoot, new SwipeRefreshLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        twoPaneShown = true;
        stopHero();
        populateTwoPaneLeft();
        populateTwoPaneRight();
        renderedCount = repo().channels().size();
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
    }

    private void populateTwoPaneLeft() {
        if (twoPaneLeftList == null) return;
        Ui.Palette p = Ui.palette(this);
        twoPaneLeftList.removeAllViews();

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(Ui.dp(this, 4), Ui.dp(this, 4), 0, Ui.dp(this, 4));
        TextView title = Ui.text(this, "Home", 22, p.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        top.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        ImageView refreshBtn = Ui.icon(this, R.drawable.ic_refresh, p.text2, 22);
        refreshBtn.setContentDescription("Refresh channels");
        refreshBtn.setOnClickListener(v -> { Ui.hapticTap(v); doRefresh(); });
        top.addView(refreshBtn, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));
        twoPaneLeftList.addView(top);

        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout chips = new LinearLayout(this);
        chips.setOrientation(LinearLayout.HORIZONTAL);
        chips.setPadding(0, 0, Ui.dp(this, 8), Ui.dp(this, 6));
        chips.addView(Ui.chip(this, "Source: " + Ui.sourceLabel(this), false, v ->
                Dialogs.sourcePicker(this, prefs, repo(), () -> render())));
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.setMargins(0, 0, Ui.dp(this, 8), 0);
        chips.addView(Ui.chip(this, "Language: " + Ui.languageLabel(this), false, v ->
                Dialogs.languagePicker(this, prefs, repo(), () -> render())), slp);
        hs.addView(chips);
        twoPaneLeftList.addView(hs);

        List<String> languages = prefs.languages();
        List<String> categories = repo().categories(prefs.activeSource(), languages);
        HorizontalScrollView cs = new HorizontalScrollView(this);
        cs.setHorizontalScrollBarEnabled(false);
        twoPaneChips = new LinearLayout(this);
        twoPaneChips.setOrientation(LinearLayout.HORIZONTAL);
        twoPaneChips.setPadding(0, 0, Ui.dp(this, 8), Ui.dp(this, 6));
        TextView allChip = Ui.chip(this, "All", twoPaneCategory.isEmpty(), v -> selectTwoPaneCategory(""));
        LinearLayout.LayoutParams allLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        allLp.setMargins(0, 0, Ui.dp(this, 8), 0);
        twoPaneChips.addView(allChip, allLp);
        for (String cat : categories) {
            TextView c = Ui.chip(this, cat, cat.equals(twoPaneCategory), v -> selectTwoPaneCategory(cat));
            LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            clp.setMargins(0, 0, Ui.dp(this, 8), 0);
            twoPaneChips.addView(c, clp);
        }
        cs.addView(twoPaneChips);
        twoPaneLeftList.addView(cs);

        List<Channel> list = repo().filtered(prefs.activeSource(), languages,
                twoPaneCategory.isEmpty() ? "*" : twoPaneCategory, "");
        list = ChannelMeta.visibleOrdered(list, prefs);
        twoPaneChannels = list;
        if (twoPaneSelectedId.isEmpty() || indexOfChannel(list, twoPaneSelectedId) < 0) {
            Channel first = null;
            for (String rid : prefs.recents()) { Channel c = findIn(list, rid); if (c != null) { first = c; break; } }
            if (first == null) for (String fid : prefs.favourites()) { Channel c = findIn(list, fid); if (c != null) { first = c; break; } }
            if (first == null && !list.isEmpty()) first = list.get(0);
            twoPaneSelectedId = first == null ? "" : first.id;
        }

        twoPaneListCount = Ui.text(this, list.size() + " channels" + (twoPaneCategory.isEmpty() ? "" : " \u00b7 " + twoPaneCategory), 11, p.muted);
        twoPaneListCount.setPadding(Ui.dp(this, 4), 0, 0, Ui.dp(this, 4));
        twoPaneLeftList.addView(twoPaneListCount);

        twoPaneRecycler = new RecyclerView(this);
        twoPaneRecycler.setLayoutManager(new LinearLayoutManager(this, LinearLayoutManager.VERTICAL, false));
        twoPaneRecycler.setClipToPadding(false);
        twoPaneRecycler.setPadding(0, 0, Ui.dp(this, 4), Ui.dp(this, 16));
        twoPaneRecycler.setAdapter(new TwoPaneAdapter());
        twoPaneLeftList.addView(twoPaneRecycler, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
    }

    private void selectTwoPaneCategory(String cat) {
        twoPaneCategory = cat == null ? "" : cat;
        populateTwoPaneLeft();
        populateTwoPaneRight();
    }

    private static int indexOfChannel(List<Channel> list, String id) {
        for (int i = 0; i < list.size(); i++) if (list.get(i).id.equals(id)) return i;
        return -1;
    }

    private static Channel findIn(List<Channel> list, String id) {
        int i = indexOfChannel(list, id);
        return i >= 0 ? list.get(i) : null;
    }

    private Channel twoPaneSelected() {
        Channel c = findIn(twoPaneChannels, twoPaneSelectedId);
        if (c == null && !twoPaneChannels.isEmpty()) c = twoPaneChannels.get(0);
        return c;
    }

    private void populateTwoPaneRight() {
        if (twoPaneRight == null) return;
        Ui.Palette p = Ui.palette(this);
        boolean light = prefs.isLight();
        twoPaneRight.removeAllViews();
        if (prefs.isKidsProfile()) {
            LinearLayout.LayoutParams klp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            klp.bottomMargin = Ui.dp(this, 12);
            twoPaneRight.addView(KidsMode.banner(this, prefs), klp);
        }
        Channel c = twoPaneSelected();
        if (c == null) {
            TextView empty = Ui.text(this, "No channels available for this selection.", 14, p.muted);
            empty.setPadding(Ui.dp(this, 12), Ui.dp(this, 40), 0, 0);
            twoPaneRight.addView(empty);
            return;
        }
        // --- details card ---
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(Ui.dp(this, 20), Ui.dp(this, 20), Ui.dp(this, 20), Ui.dp(this, 18));
        card.setBackground(Ui.tap(this, Ui.rounded(Ui.blend(p.surface, p.accent, light ? 0.05f : 0.09f), Ui.dp(this, 22)), Ui.dp(this, 22)));

        FrameLayout art = new FrameLayout(this);
        ProgressRingView ring = new ProgressRingView(this);
        int ringSize = Ui.dp(this, 124);
        FrameLayout.LayoutParams rlp = new FrameLayout.LayoutParams(ringSize, ringSize);
        rlp.gravity = Gravity.CENTER;
        art.addView(ring, rlp);
        ImageView logo = new ImageView(this);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 8));
        int logoSize = Ui.dp(this, 88);
        FrameLayout.LayoutParams llp = new FrameLayout.LayoutParams(logoSize, logoSize);
        llp.gravity = Gravity.CENTER;
        art.addView(logo, llp);
        Glide.with(logo).load(c.logo.isEmpty() ? null : c.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(logo);
        card.addView(art, new LinearLayout.LayoutParams(Ui.dp(this, 140), Ui.dp(this, 132)));

        int track = light ? 0x2A11151D : 0x4DFFFFFF;
        org.json.JSONObject vp = prefs.vodProgressFor(c.id);
        EpgRepository.Program now = c.vod || c.isVodLike() ? null : EpgRepository.freeNow(c);
        EpgRepository.Program next = c.vod || c.isVodLike() ? null : EpgRepository.freeNext(c);
        if (vp != null) {
            long pos = vp.optLong("p", 0L), dur = Math.max(1L, vp.optLong("d", 1L));
            ring.setRing(Math.max(0f, Math.min(1f, pos / (float) dur)), track, p.accent, true);
        } else if (now != null && now.end > now.start) {
            ring.setRing(Math.max(0f, Math.min(1f, (System.currentTimeMillis() - now.start) / (float) (now.end - now.start))), track, light ? p.accent : p.accent2, true);
        } else {
            ring.hideRing();
        }

        TextView name = Ui.text(this, c.name, 24, p.text);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        name.setGravity(Gravity.CENTER);
        name.setMaxLines(2);
        name.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        nlp.topMargin = Ui.dp(this, 8);
        card.addView(name, nlp);

        TextView meta = Ui.text(this, c.meta() + "  \u00b7  " + ChannelMeta.qualityOf(c), 13, p.text2);
        meta.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        mlp.topMargin = Ui.dp(this, 4);
        card.addView(meta, mlp);

        if (now != null && now.title != null && !now.title.isEmpty()) {
            LinearLayout nowBox = new LinearLayout(this);
            nowBox.setOrientation(LinearLayout.VERTICAL);
            nowBox.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
            nowBox.setBackground(Ui.rounded(light ? 0x1211151D : 0x1FFFFFFF, Ui.dp(this, 14)));
            LinearLayout.LayoutParams nblp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            nblp.topMargin = Ui.dp(this, 14);
            TextView nowT = Ui.text(this, "NOW  " + now.title + "  \u00b7  " + EpgRepository.fmtTime(now.start) + " \u2013 " + EpgRepository.fmtTime(now.end), 13, p.text);
            nowT.setTypeface(nowT.getTypeface(), Typeface.BOLD);
            nowT.setMaxLines(1);
            nowT.setEllipsize(TextUtils.TruncateAt.END);
            nowBox.addView(nowT);
            if (now.end > now.start) {
                long t = System.currentTimeMillis();
                float frac = Math.max(0f, Math.min(1f, (t - now.start) / (float) (now.end - now.start)));
                ProgressBar pb = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
                pb.setMax(1000);
                pb.setProgress(Math.round(frac * 1000));
                pb.setProgressTintList(Ui.tint(light ? p.accent : p.accent2));
                pb.setProgressBackgroundTintList(Ui.tint(track));
                LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 4));
                plp.topMargin = Ui.dp(this, 8);
                nowBox.addView(pb, plp);
            }
            if (next != null && next.title != null && !next.title.isEmpty()) {
                TextView nx = Ui.text(this, "NEXT  " + next.title + "  \u00b7  " + EpgRepository.fmtTime(next.start), 12, p.text2);
                nx.setPadding(0, Ui.dp(this, 8), 0, 0);
                nx.setMaxLines(1);
                nx.setEllipsize(TextUtils.TruncateAt.END);
                nowBox.addView(nx);
            }
            card.addView(nowBox, nblp);
        }

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams al = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        al.topMargin = Ui.dp(this, 16);
        TextView watch = Ui.text(this, "\u25B6  Watch now", 15, Color.WHITE);
        watch.setTypeface(watch.getTypeface(), Typeface.BOLD);
        watch.setGravity(Gravity.CENTER);
        watch.setBackground(Ui.tap(this, Ui.rounded(p.accent, Ui.dp(this, 16)), Ui.dp(this, 16)));
        watch.setOnClickListener(v -> {
            Ui.haptic(v);
            prefs.addRecent(c.id);
            openPlayer(c, twoPaneChannels.isEmpty() ? repo().channelsFor(prefs.activeSource()) : new ArrayList<>(twoPaneChannels));
        });
        actions.addView(watch, new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1f));
        TextView fav = Ui.text(this, prefs.isFavourite(c.id) ? "\u2605  Favourite" : "\u2606  Favourite", 14, p.text);
        fav.setGravity(Gravity.CENTER);
        fav.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 16)), Ui.dp(this, 16)));
        fav.setOnClickListener(v -> {
            Ui.haptic(v);
            toggleFavouriteWithUndo(c.id, c.name);
        });
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 0.8f);
        flp.setMargins(Ui.dp(this, 10), 0, 0, 0);
        actions.addView(fav, flp);
        card.addView(actions, al);
        twoPaneRight.addView(card, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // --- quick guide / up-next card ---
        LinearLayout guideCard = new LinearLayout(this);
        guideCard.setOrientation(LinearLayout.VERTICAL);
        guideCard.setPadding(Ui.dp(this, 18), Ui.dp(this, 16), Ui.dp(this, 18), Ui.dp(this, 16));
        LinearLayout.LayoutParams gclp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        gclp.topMargin = Ui.dp(this, 14);
        guideCard.setBackground(Ui.rounded(Ui.surfaceColor(this), Ui.dp(this, 20)));
        TextView gt = Ui.text(this, "GUIDE", 10, p.muted);
        gt.setLetterSpacing(0.1f);
        guideCard.addView(gt);
        TextView gline = Ui.text(this, now != null ? ("Now: " + now.title + "\n" + EpgRepository.fmtTime(now.start) + " \u2013 " + EpgRepository.fmtTime(now.end))
                : "No programme guide for this channel right now.", 14, p.text);
        gline.setPadding(0, Ui.dp(this, 8), 0, 0);
        gline.setLineSpacing(Ui.dp(this, 3), 1f);
        guideCard.addView(gline);
        if (next != null && next.title != null && !next.title.isEmpty()) {
            TextView gnext = Ui.text(this, "Next: " + next.title + "  \u00b7  " + EpgRepository.fmtTime(next.start), 13, p.text2);
            gnext.setPadding(0, Ui.dp(this, 8), 0, 0);
            guideCard.addView(gnext);
        }
        TextView openGuide = Ui.text(this, "Open full TV Guide  \u203a", 13, p.accent);
        openGuide.setPadding(0, Ui.dp(this, 12), 0, 0);
        openGuide.setOnClickListener(v -> { Ui.hapticTap(v); startActivity(new Intent(this, EpgActivity.class)); });
        guideCard.addView(openGuide);
        twoPaneRight.addView(guideCard, gclp);
        Ui.applyTypography(twoPaneRight);
    }

    /** Compact channel row used by the tablet two-pane left list. */
    private final class TwoPaneAdapter extends RecyclerView.Adapter<TwoPaneAdapter.VH> {
        final class VH extends RecyclerView.ViewHolder {
            VH(@NonNull View itemView) { super(itemView); }
        }

        @NonNull
        @Override
        public VH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            return new VH(new LinearLayout(parent.getContext()));
        }

        @Override
        public int getItemCount() { return twoPaneChannels.size(); }

        @Override
        public void onBindViewHolder(@NonNull VH holder, int position) {
            LinearLayout row = (LinearLayout) holder.itemView;
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(Ui.dp(MainActivity.this, 10), Ui.dp(MainActivity.this, 9), Ui.dp(MainActivity.this, 10), Ui.dp(MainActivity.this, 9));
            row.removeAllViews();
            Channel c = twoPaneChannels.get(position);
            Ui.Palette p = Ui.palette(MainActivity.this);
            boolean light = prefs.isLight();
            boolean sel = c.id.equals(twoPaneSelectedId);
            row.setBackground(Ui.tap(MainActivity.this, Ui.rounded(sel ? Ui.blend(p.surface2, p.accent, light ? 0.18f : 0.26f) : Color.TRANSPARENT, Ui.dp(MainActivity.this, 14)), Ui.dp(MainActivity.this, 14)));
            row.setClickable(true);
            row.setFocusable(true);

            FrameLayout logoWrap = new FrameLayout(MainActivity.this);
            logoWrap.setBackground(Ui.rounded(light ? 0xFFEDF1F8 : 0xFF0A0C11, Ui.dp(MainActivity.this, 12)));
            ImageView logo = new ImageView(MainActivity.this);
            logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
            logo.setPadding(Ui.dp(MainActivity.this, 4), Ui.dp(MainActivity.this, 4), Ui.dp(MainActivity.this, 4), Ui.dp(MainActivity.this, 4));
            FrameLayout.LayoutParams llp = new FrameLayout.LayoutParams(Ui.dp(MainActivity.this, 44), Ui.dp(MainActivity.this, 44));
            llp.gravity = Gravity.CENTER;
            logoWrap.addView(logo, llp);
            Glide.with(logo).load(c.logo.isEmpty() ? null : c.logo)
                    .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                    .fitCenter().into(logo);
            row.addView(logoWrap, new LinearLayout.LayoutParams(Ui.dp(MainActivity.this, 48), Ui.dp(MainActivity.this, 48)));

            LinearLayout texts = new LinearLayout(MainActivity.this);
            texts.setOrientation(LinearLayout.VERTICAL);
            texts.setPadding(Ui.dp(MainActivity.this, 10), 0, 0, 0);
            TextView name = Ui.text(MainActivity.this, c.name, 14, p.text);
            if (sel) name.setTypeface(name.getTypeface(), Typeface.BOLD);
            name.setMaxLines(1);
            name.setEllipsize(TextUtils.TruncateAt.END);
            texts.addView(name);
            TextView meta = Ui.text(MainActivity.this, c.meta(), 11, p.text2);
            meta.setMaxLines(1);
            meta.setEllipsize(TextUtils.TruncateAt.END);
            texts.addView(meta);
            if (!c.vod && !c.isVodLike()) {
                EpgRepository.Program now = EpgRepository.freeNow(c);
                if (now != null && now.title != null && !now.title.isEmpty()) {
                    TextView nw = Ui.text(MainActivity.this, "Now: " + now.title, 11, light ? p.accent : p.accent2);
                    nw.setTypeface(nw.getTypeface(), Typeface.BOLD);
                    nw.setMaxLines(1);
                    nw.setEllipsize(TextUtils.TruncateAt.END);
                    texts.addView(nw);
                }
            }
            row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            row.setOnClickListener(v -> {
                Ui.haptic(v);
                twoPaneSelectedId = c.id;
                notifyDataSetChanged();
                populateTwoPaneRight();
            });
            row.setOnLongClickListener(v -> {
                Ui.haptic(v);
                onFavourite(c);
                return true;
            });
            row.setContentDescription(c.name + ", " + c.meta() + (sel ? ", selected" : ""));
            Ui.applyTypography(row);
        }
    }
}
