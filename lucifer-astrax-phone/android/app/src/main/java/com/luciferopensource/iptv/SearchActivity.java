package com.luciferopensource.iptv;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.speech.RecognizerIntent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.ui.ChannelGridAdapter;
import com.luciferopensource.iptv.ui.ChannelRowAdapter;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.PreviewSheet;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Powerful Search: one query searches live channels, TV Guide programmes
 * (EPG) and VOD titles, with language / category / HD-4K / source / country
 * and favourites-only filters.
 */
public class SearchActivity extends BaseActivity implements ChannelGridAdapter.Listener, ChannelRowAdapter.Listener {
    private EditText input;
    private HorizontalScrollView chipsScroll;
    private LinearLayout chipsRow, content, channelsSection, vodSection, epgSection, epgList, emptyBox;
    private LinearLayout recentSection, recentRow;
    private RecyclerView channelRow, vodRow, vodGrid;
    private ChannelRowAdapter channelAdapter, vodAdapter;
    private ChannelGridAdapter vodGridAdapter;
    private TextView summary, channelsTitle, vodTitle, epgTitle, epgProgress, emptyText;
    private ScrollView scroll;

    private final List<Channel> allChannels = new ArrayList<>();
    private List<Channel> channelResults = new ArrayList<>();
    private List<Channel> vodResults = new ArrayList<>();
    private List<Channel> filteredPool = new ArrayList<>();
    private List<EpgRepository.SearchHit> epgHits = new ArrayList<>();

    private String fLang = "", fCategory = "", fQuality = "", fSource = "", fCountry = "";
    private boolean fFavOnly = false;
    // Phase 4: unified Search type chips + Guide toggle
    private String fKind = "all";
    private boolean guideOn = true;
    private String query = "";
    private boolean epgBusy;
    private int epgScanned, epgTotal, epgToken;
    private EpgRepository.SearchHandle epgHandle;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable epgStart = this::startEpgSearch;
    private final Runnable epgDebounce = () -> {
        handler.removeCallbacks(epgStart);
        handler.postDelayed(epgStart, 380);
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 6));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finish());
        bar.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 44)));
        input = new EditText(this);
        input.setSingleLine(true);
        input.setHint("Search channels, movies, shows, guide…");
        input.setContentDescription("Search channels, movies, shows and the TV Guide");
        input.setHintTextColor(ui.muted);
        input.setTextColor(ui.text);
        input.setTextSize(15);
        input.setBackground(Ui.rounded(ui.surface, Ui.dp(this, 14)));
        input.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 14), 0);
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(0, Ui.dp(this, 48), 1f);
        ilp.setMargins(Ui.dp(this, 4), 0, 0, 0);
        bar.addView(input, ilp);
        TextView copilotBtn = Ui.text(this, "\u2726", 20, ui.accent);
        copilotBtn.setGravity(Gravity.CENTER);
        copilotBtn.setContentDescription("Ask Lucifer Copilot");
        copilotBtn.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 14)), Ui.dp(this, 14)));
        copilotBtn.setOnClickListener(v -> { Ui.hapticTap(v); startActivity(new Intent(this, CopilotActivity.class)); });
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44));
        clp.setMargins(Ui.dp(this, 6), 0, 0, 0);
        bar.addView(copilotBtn, clp);
        ImageView voice = Ui.icon(this, R.drawable.ic_mic, ui.accent, 24);
        voice.setContentDescription("Voice search - speak a channel, movie or show");
        voice.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 14)), Ui.dp(this, 14)));
        voice.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        voice.setOnClickListener(v -> { Ui.hapticTap(v); startVoiceSearch(); });
        LinearLayout.LayoutParams vlp = new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44));
        vlp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        bar.addView(voice, vlp);
        root.addView(bar);

        chipsScroll = new HorizontalScrollView(this);
        chipsScroll.setHorizontalScrollBarEnabled(false);
        chipsScroll.setClipToPadding(false);
        chipsRow = new LinearLayout(this);
        chipsRow.setOrientation(LinearLayout.HORIZONTAL);
        chipsRow.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 6));
        chipsScroll.addView(chipsRow);
        root.addView(chipsScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        summary = Ui.text(this, "", 12, ui.muted);
        summary.setPadding(Ui.dp(this, 16), Ui.dp(this, 2), Ui.dp(this, 16), Ui.dp(this, 6));
        root.addView(summary);

        scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(0, 0, 0, Ui.dp(this, 90));

        // Recent searches (shown while the search box is empty)
        recentSection = new LinearLayout(this);
        recentSection.setOrientation(LinearLayout.VERTICAL);
        recentSection.setVisibility(View.GONE);
        TextView recentTitle = Ui.text(this, "Recent searches", 13, ui.muted);
        recentTitle.setTypeface(recentTitle.getTypeface(), Typeface.BOLD);
        recentTitle.setPadding(Ui.dp(this, 16), Ui.dp(this, 10), Ui.dp(this, 16), Ui.dp(this, 6));
        recentSection.addView(recentTitle);
        HorizontalScrollView recentScroll = new HorizontalScrollView(this);
        recentScroll.setHorizontalScrollBarEnabled(false);
        recentRow = new LinearLayout(this);
        recentRow.setOrientation(LinearLayout.HORIZONTAL);
        recentRow.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 6));
        recentScroll.addView(recentRow);
        recentSection.addView(recentScroll);
        content.addView(recentSection);

        // Channels (live) section
        channelsSection = new LinearLayout(this);
        channelsSection.setOrientation(LinearLayout.VERTICAL);
        channelsTitle = sectionHeader("Channels");
        channelsSection.addView(channelsTitle);
        channelRow = new RecyclerView(this);
        channelRow.setLayoutManager(new LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false));
        channelRow.setClipToPadding(false);
        channelRow.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        channelAdapter = new ChannelRowAdapter(this, prefs, 146);
        channelRow.setAdapter(channelAdapter);
        channelsSection.addView(channelRow, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 192)));
        content.addView(channelsSection);

        // VOD section
        vodSection = new LinearLayout(this);
        vodSection.setOrientation(LinearLayout.VERTICAL);
        vodTitle = sectionHeader("VOD & Movies");
        vodSection.addView(vodTitle);
        vodRow = new RecyclerView(this);
        vodRow.setLayoutManager(new LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false));
        vodRow.setClipToPadding(false);
        vodRow.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        vodAdapter = new ChannelRowAdapter(this, prefs, 146);
        vodRow.setAdapter(vodAdapter);
        vodSection.addView(vodRow, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 192)));
        content.addView(vodSection);

        // TV Guide / EPG section
        epgSection = new LinearLayout(this);
        epgSection.setOrientation(LinearLayout.VERTICAL);
        epgTitle = sectionHeader("TV Guide programmes");
        epgSection.addView(epgTitle);
        epgProgress = Ui.text(this, "", 11, ui.accent2);
        epgProgress.setPadding(Ui.dp(this, 16), 0, Ui.dp(this, 16), Ui.dp(this, 4));
        epgSection.addView(epgProgress);
        epgList = new LinearLayout(this);
        epgList.setOrientation(LinearLayout.VERTICAL);
        epgList.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 6));
        epgSection.addView(epgList);
        content.addView(epgSection);

        emptyBox = new LinearLayout(this);
        emptyBox.setOrientation(LinearLayout.VERTICAL);
        emptyBox.setGravity(Gravity.CENTER);
        emptyBox.setPadding(Ui.dp(this, 20), Ui.dp(this, 44), Ui.dp(this, 20), Ui.dp(this, 20));
        emptyText = Ui.text(this, "", 14, ui.muted);
        emptyText.setGravity(Gravity.CENTER);
        emptyBox.addView(emptyText);
        content.addView(emptyBox);

        scroll.addView(content, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, BrowseActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        Ui.applyTypography(root);

        input.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        input.setOnEditorActionListener((v, actionId, event) -> {
            boolean enter = event != null && event.getKeyCode() == android.view.KeyEvent.KEYCODE_ENTER
                    && event.getAction() == android.view.KeyEvent.ACTION_DOWN;
            if (actionId == EditorInfo.IME_ACTION_SEARCH || actionId == EditorInfo.IME_ACTION_DONE || enter) {
                rememberSearch();
                handler.removeCallbacks(epgStart);
                applySearch(false);
                return true;
            }
            return false;
        });
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                query = s == null ? "" : s.toString();
                applySearch(false);
                handler.removeCallbacks(epgDebounce);
                handler.postDelayed(epgDebounce, 420);
            }
            @Override public void afterTextChanged(Editable s) {}
        });
        reload();
        input.requestFocus();
    }

    private TextView sectionHeader(String text) {
        TextView t = Ui.text(this, text, 16, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 6));
        return t;
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (input != null && !allChannels.isEmpty()) reload();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        cancelEpg();
        super.onDestroy();
    }

    private void reload() {
        allChannels.clear();
        allChannels.addAll(repo().channels());
        renderChips();
        applySearch(true);
    }

    private void renderChips() {
        chipsRow.removeAllViews();
        // Phase 4: unified Search type chips + "Search this Guide" toggle
        addChip("All", "all".equals(fKind), v -> selectKind("all"));
        addChip("Live", "live".equals(fKind), v -> selectKind("live"));
        addChip("Movies", "movies".equals(fKind), v -> selectKind("movies"));
        addChip("Shows", "shows".equals(fKind), v -> selectKind("shows"));
        addChip("Channels", "channels".equals(fKind), v -> selectKind("channels"));
        addChip("Search this Guide: " + (guideOn ? "On" : "Off"), guideOn, v -> {
            guideOn = !guideOn;
            renderChips();
            if (!guideOn) { cancelEpg(); epgHits = new ArrayList<>(); }
            applySearch(false);
        });
        addChip("\u2605 Favourites only", fFavOnly, v -> { fFavOnly = !fFavOnly; renderChips(); applySearch(false); });
        addChip("Language: " + (fLang.isEmpty() ? "All" : fLang), !fLang.isEmpty(), v -> pickFilter("Language", "All languages", ChannelMeta.languages(allChannels), fLang, value -> { fLang = value; renderChips(); applySearch(false); }));
        addChip("Category: " + (fCategory.isEmpty() ? "All" : fCategory), !fCategory.isEmpty(), v -> pickFilter("Category", "All categories", ChannelMeta.categories(allChannels), fCategory, value -> { fCategory = value; renderChips(); applySearch(false); }));
        addChip("Quality: " + (fQuality.isEmpty() ? "Any" : fQuality), !fQuality.isEmpty(), v -> {
            String[] labels = {"Any quality", "4K / UHD", "HD & above (HD/4K)", "SD only"};
            String[] vals = {"", "4K", "HD", "SD"};
            int sel = 0;
            for (int i = 0; i < vals.length; i++) if (vals[i].equals(fQuality)) sel = i;
            Dialogs.options(this, "Quality", labels, sel, i -> { fQuality = vals[i]; renderChips(); applySearch(false); });
        });
        addChip("Source: " + (fSource.isEmpty() ? "All" : sourceName(fSource)), !fSource.isEmpty(), v -> pickSource());
        addChip("Country: " + (fCountry.isEmpty() ? "All" : fCountry), !fCountry.isEmpty(), v -> pickFilter("Country", "All countries", ChannelMeta.countries(allChannels), fCountry, value -> { fCountry = value; renderChips(); applySearch(false); }));
        addChip("Reset", false, v -> {
            fLang = ""; fCategory = ""; fQuality = ""; fSource = ""; fCountry = ""; fFavOnly = false;
            fKind = "all"; guideOn = true;
            renderChips(); applySearch(false);
        });
    }

    private void selectKind(String kind) {
        if (kind.equals(fKind)) return;
        fKind = kind;
        if (!"all".equals(fKind) && !"shows".equals(fKind)) { cancelEpg(); epgHits = new ArrayList<>(); }
        renderChips();
        applySearch(false);
    }


    private String sourceName(String id) {
        com.luciferopensource.iptv.data.SourceConfig cfg = Sources.byId(id);
        return cfg == null ? id : cfg.name;
    }

    private void addChip(String label, boolean selected, View.OnClickListener click) {
        TextView chip = Ui.chip(this, label, selected, click);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, Ui.dp(this, 8), 0);
        chipsRow.addView(chip, lp);
    }

    private interface ValuePick { void pick(String value); }

    private void pickFilter(String title, String allLabel, List<String> values, String current, ValuePick pick) {
        List<String> items = new ArrayList<>();
        items.add(allLabel);
        items.addAll(values);
        int sel = Math.max(0, items.indexOf(current));
        Dialogs.options(this, title, items.toArray(new String[0]), sel, i -> pick.pick(i <= 0 ? "" : items.get(i)));
    }

    private void pickSource() {
        List<String> ids = new ArrayList<>();
        List<String> labels = new ArrayList<>();
        labels.add("All sources");
        ids.add("");
        for (com.luciferopensource.iptv.data.SourceConfig s : Sources.ALL) {
            ids.add(s.id);
            labels.add(s.name);
        }
        int sel = Math.max(0, ids.indexOf(fSource));
        Dialogs.options(this, "Source", labels.toArray(new String[0]), sel, i -> {
            fSource = ids.get(Math.max(0, Math.min(ids.size() - 1, i)));
            renderChips();
            applySearch(false);
        });
    }

    private static List<String> tokens(String q) {
        List<String> out = new ArrayList<>();
        if (q == null) return out;
        for (String p : q.toLowerCase(Locale.ROOT).trim().split("\\s+")) if (!p.isEmpty()) out.add(p);
        return out;
    }

    private boolean matchesFilters(Channel c) {
        if (c == null || prefs.isHidden(c.id)) return false;
        if (fFavOnly && !prefs.isFavourite(c.id)) return false;
        if (!fLang.isEmpty() && !fLang.equals(c.language)) return false;
        if (!fCategory.isEmpty() && !fCategory.equals(c.category == null ? "General" : c.category)) return false;
        if (!fQuality.isEmpty()) {
            boolean is4k = ChannelMeta.is4k(c), isHd = c.hd || is4k;
            if (fQuality.equals("4K") && !is4k) return false;
            if (fQuality.equals("HD") && !isHd) return false;
            if (fQuality.equals("SD") && isHd) return false;
        }
        if (!fSource.isEmpty() && !c.sourceIds.contains(fSource) && !c.streams.containsKey(fSource)) return false;
        if (!fCountry.isEmpty() && !fCountry.equals(ChannelMeta.countryOf(c))) return false;
        return true;
    }

    private boolean matchesQuery(Channel c, List<String> toks) {
        if (toks.isEmpty()) return true;
        String hay = (c.name + " " + c.category + " " + c.language + " " + ChannelMeta.countryOf(c) + " "
                + ChannelMeta.sourcesLabel(c) + " " + ChannelMeta.qualityOf(c) + " "
                + (ChannelMeta.isVod(c) ? "vod movie video" : "live tv channel")).toLowerCase(Locale.ROOT);
        for (String t : toks) if (!hay.contains(t)) return false;
        return true;
    }

    private void applySearch(boolean reloadChips) {
        if (summary == null) return;
        List<String> toks = tokens(query);
        List<Channel> filtered = new ArrayList<>();
        for (Channel c : allChannels) if (matchesFilters(c)) filtered.add(c);
        List<Channel> ordered = ChannelMeta.visibleOrdered(filtered, prefs);
        filteredPool = new ArrayList<>();
        for (Channel c : ordered) if (!ChannelMeta.isVod(c)) filteredPool.add(c);

        boolean kindAll = "all".equals(fKind);
        boolean kindLive = "live".equals(fKind);
        boolean kindMovies = "movies".equals(fKind);
        boolean kindShows = "shows".equals(fKind);
        boolean kindChannels = "channels".equals(fKind);

        List<Channel> matchedCh = new ArrayList<>();
        List<Channel> matchedVod = new ArrayList<>();
        for (Channel c : ordered) {
            if (!matchesQuery(c, toks)) continue;
            boolean vod = ChannelMeta.isVod(c);
            if (!vod) {
                if (kindAll || kindLive || kindChannels) matchedCh.add(c);
            } else {
                boolean series = ChannelMeta.isSeries(c);
                if (kindAll || kindChannels || (kindMovies && !series) || (kindShows && series)) matchedVod.add(c);
            }
        }
        channelResults = matchedCh;
        vodResults = matchedVod;
        channelAdapter.setItems(new ArrayList<>(channelResults));
        vodAdapter.setItems(new ArrayList<>(vodResults));
        channelsSection.setVisibility(channelResults.isEmpty() ? View.GONE : View.VISIBLE);
        vodSection.setVisibility(vodResults.isEmpty() ? View.GONE : View.VISIBLE);
        channelsTitle.setText((kindLive ? "Live TV" : "Channels") + "  \u00b7  " + channelResults.size());
        vodTitle.setText((kindMovies ? "Movies" : kindShows ? "Shows" : "VOD & Movies") + "  \u00b7  " + vodResults.size());

        boolean wantEpg = !toks.isEmpty() && guideOn && (kindAll || kindShows);
        if (!wantEpg) {
            cancelEpg();
            epgHits = new ArrayList<>();
            renderEpg();
        } else if (epgHits.isEmpty() && !epgBusy) {
            renderEpg();
        }
        updateSummary();
        boolean empty = channelResults.isEmpty() && vodResults.isEmpty() && (epgHits.isEmpty() && !(wantEpg && epgBusy));
        emptyBox.setVisibility(empty ? View.VISIBLE : View.GONE);
        if (empty) {
            boolean noFilters = toks.isEmpty() && !fFavOnly && fLang.isEmpty() && fCategory.isEmpty() && fQuality.isEmpty() && fSource.isEmpty() && fCountry.isEmpty();
            if (noFilters && kindAll) {
                emptyText.setText("Start typing to search channels, movies, shows and the TV Guide, or pick a type chip above.");
            } else if (!toks.isEmpty() && kindMovies) {
                emptyText.setText("No movies match this search.\nTry a shorter keyword or switch to All / Channels.");
            } else if (!toks.isEmpty() && kindShows) {
                emptyText.setText("No shows match this search.\nTurn on \"Search this Guide\" or switch to All.");
            } else if (!toks.isEmpty() && kindLive) {
                emptyText.setText("No live channels match this search.\nTry a shorter keyword or switch to All.");
            } else {
                emptyText.setText("No results match your search and filters.\nTry a shorter keyword or reset a filter.");
            }
        }
        if (reloadChips) renderChips();
        refreshRecent();
        Ui.applyTypography(content);
    }


    private void rememberSearch() {
        String q = query == null ? "" : query.trim();
        if (q.length() >= 2) prefs.pushRecentSearch(q);
    }

    /** Recent searches row is visible only while the query box is empty. */
    private void refreshRecent() {
        if (recentSection == null || recentRow == null) return;
        boolean emptyQuery = tokens(query).isEmpty();
        List<String> list = emptyQuery ? prefs.recentSearches() : Collections.emptyList();
        if (list.isEmpty()) {
            recentSection.setVisibility(View.GONE);
            if (!"".equals(recentRow.getTag())) { recentRow.removeAllViews(); recentRow.setTag(""); }
            return;
        }
        String sig = list.toString();
        recentSection.setVisibility(View.VISIBLE);
        if (sig.equals(recentRow.getTag())) return;
        recentRow.setTag(sig);
        recentRow.removeAllViews();
        for (String q : list) {
            TextView chip = Ui.chip(this, q, false, v -> {
                query = q;
                input.setText(q);
                input.setSelection(input.getText().length());
                rememberSearch();
                applySearch(false);
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(0, 0, Ui.dp(this, 8), 0);
            recentRow.addView(chip, lp);
        }
        TextView clear = Ui.chip(this, "Clear", false, v -> {
            prefs.clearRecentSearches();
            recentRow.setTag("");
            refreshRecent();
        });
        recentRow.addView(clear, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
    }

    private void updateSummary() {
        if (summary == null) return;
        String kindLabel = "all".equals(fKind) ? "" : ("movies".equals(fKind) ? "Movies  \u00b7  " : "shows".equals(fKind) ? "Shows  \u00b7  "
                : "live".equals(fKind) ? "Live  \u00b7  " : "Channels  \u00b7  ");
        String s = kindLabel + channelResults.size() + " channels \u00b7 " + epgHits.size() + " programmes \u00b7 " + vodResults.size() + " VOD";
        if (epgBusy) s += "  \u00b7  searching TV Guide " + epgScanned + "/" + epgTotal;
        if (!guideOn) s += "  \u00b7  guide search off";
        summary.setText(s);
    }


    private void cancelEpg() {
        epgToken++;
        handler.removeCallbacks(epgStart);
        handler.removeCallbacks(epgDebounce);
        if (epgHandle != null) { epgHandle.cancel(); epgHandle = null; }
        epgBusy = false;
    }

    private void startEpgSearch() {
        cancelEpg();
        final List<String> toks = tokens(query);
        if (toks.isEmpty() || !guideOn || !("all".equals(fKind) || "shows".equals(fKind))) { renderEpg(); return; }
        final int token = ++epgToken;
        final String needle = query.trim().toLowerCase(Locale.ROOT);
        List<Channel> pool = new ArrayList<>(filteredPool);
        boolean anyEpg = false;
        for (Channel c : pool) if (!EpgRepository.epgId(c).isEmpty()) { anyEpg = true; break; }
        if (!anyEpg) { epgBusy = false; epgHits = new ArrayList<>(); renderEpg(); updateSummary(); return; }
        epgBusy = true; epgScanned = 0; epgTotal = 0; epgHits = new ArrayList<>();
        epgTitle.setText("Shows on TV");
        epgSection.setVisibility(View.VISIBLE);
        epgProgress.setText("Searching TV Guide…");
        renderEpgRows();
        updateSummary();
        EpgRepository.SearchHandle h = EpgRepository.searchAll(pool, needle, 0, new EpgRepository.SearchListener() {
            @Override public void onProgress(int scanned, int total, int hits) {
                if (token != epgToken) return;
                epgScanned = scanned; epgTotal = total;
                epgBusy = true;
                epgProgress.setText("Searching TV Guide… " + scanned + " / " + total + " channels · " + hits + " match" + (hits == 1 ? "" : "es"));
                updateSummary();
                if (scanned % 40 == 0) renderEpgRows();
            }
            @Override public void onDone(List<EpgRepository.SearchHit> results) {
                if (token != epgToken) return;
                epgBusy = false;
                epgHits = results == null ? new ArrayList<>() : results;
                renderEpgRows();
                epgTitle.setText("Shows on TV  ·  " + epgHits.size());
                epgProgress.setText(epgHits.isEmpty() ? "No matching programmes found in today's guide." : "Today's TV Guide · " + epgHits.size() + " match" + (epgHits.size() == 1 ? "" : "es"));
                updateSummary();
                checkEmpty();
            }
        });
        if (token == epgToken) epgHandle = h;
    }

    private void renderEpg() {
        epgTitle.setText("Shows on TV");
        boolean canGuide = guideOn && ("all".equals(fKind) || "shows".equals(fKind));
        if (tokens(query).isEmpty() || !canGuide) {
            epgSection.setVisibility(View.GONE);
            epgProgress.setText("");
            epgList.removeAllViews();
        } else {
            epgSection.setVisibility(View.VISIBLE);
            if (!epgBusy && epgHits.isEmpty()) epgProgress.setText("Type a programme or show name to search the guide.");
            renderEpgRows();
        }
        updateSummary();
    }


    private void renderEpgRows() {
        if (epgList == null) return;
        epgList.removeAllViews();
        List<EpgRepository.SearchHit> hits = new ArrayList<>(epgHits);
        Collections.sort(hits, (a, b) -> Long.compare(a.program.start, b.program.start));
        int shown = Math.min(50, hits.size());
        for (int i = 0; i < shown; i++) {
            final EpgRepository.SearchHit hit = hits.get(i);
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.VERTICAL);
            row.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
            row.setBackground(Ui.surface(this, Ui.dp(this, 12)));
            LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rlp.setMargins(0, 0, 0, Ui.dp(this, 6));
            row.setLayoutParams(rlp);
            row.setClickable(true);
            row.setFocusable(true);
            TextView title = Ui.text(this, hit.program.title == null || hit.program.title.isEmpty() ? "Programme" : hit.program.title, 14, ui.text);
            title.setTypeface(title.getTypeface(), Typeface.BOLD);
            title.setMaxLines(1);
            title.setEllipsize(android.text.TextUtils.TruncateAt.END);
            row.addView(title);
            String when = EpgRepository.fmtTime(hit.program.start) + " – " + EpgRepository.fmtTime(hit.program.end);
            TextView sub = Ui.text(this, hit.channel.name + "  ·  " + when + (hit.program.desc == null || hit.program.desc.isEmpty() ? "" : "  ·  " + hit.program.desc), 12, ui.text2);
            sub.setMaxLines(2);
            sub.setEllipsize(android.text.TextUtils.TruncateAt.END);
            sub.setPadding(0, Ui.dp(this, 3), 0, 0);
            row.addView(sub);
            row.setOnClickListener(v -> showProgram(hit));
            epgList.addView(row);
        }
        if (hits.size() > shown) {
            TextView more = Ui.text(this, "Showing first " + shown + " of " + hits.size() + " programmes. Refine the search to narrow results.", 11, ui.muted);
            more.setPadding(Ui.dp(this, 6), Ui.dp(this, 4), Ui.dp(this, 6), Ui.dp(this, 4));
            epgList.addView(more);
        }
        if (!epgBusy && hits.isEmpty() && !tokens(query).isEmpty() && guideOn) {
            epgSection.setVisibility(View.VISIBLE);
        }
    }

    private void checkEmpty() {
        boolean empty = channelResults.isEmpty() && vodResults.isEmpty() && epgHits.isEmpty() && !epgBusy;
        emptyBox.setVisibility(empty ? View.VISIBLE : View.GONE);
        if (empty) emptyText.setText("No results match your search and filters.\nTry a shorter keyword or reset a filter.");
    }

    private void showProgram(final EpgRepository.SearchHit hit) {
        rememberSearch();
        final String catchup = EpgRepository.catchupUrl(hit.channel, hit.program);
        StringBuilder msg = new StringBuilder();
        msg.append(hit.channel.name).append("\n");
        msg.append(EpgRepository.fmtTime(hit.program.start)).append(" – ").append(EpgRepository.fmtTime(hit.program.end)).append("\n\n");
        if (hit.program.desc != null && !hit.program.desc.isEmpty()) msg.append(hit.program.desc);
        MaterialAlertDialogBuilder b = new MaterialAlertDialogBuilder(this)
                .setTitle(hit.program.title == null || hit.program.title.isEmpty() ? "Programme" : hit.program.title)
                .setMessage(msg.toString())
                .setPositiveButton("Watch channel", (d, w) -> openPlayerFrom(hit.channel, channelResults))
                .setNegativeButton("Close", null);
        if (!catchup.isEmpty()) {
            b.setNeutralButton("Play catch-up", (d, w) -> {
                launchCatchup(hit.channel, catchup, (hit.program.title == null ? hit.channel.name : hit.program.title) + " · Catch-up");
            });
        }
        b.show();
    }

    private void openPlayerFrom(Channel c, List<Channel> list) {
        if (c == null) return;
        rememberSearch();
        prefs.addRecent(c.id);
        List<Channel> safe = list == null || list.isEmpty() ? Collections.singletonList(c) : new ArrayList<>(list);
        if (!safe.contains(c)) safe.add(0, c);
        openPlayer(c, safe);
    }

    private void launchCatchup(final Channel channel, final String catchup, final String title) {
        Runnable go = () -> {
            try {
                Intent i = new Intent(this, PlayerActivity.class);
                i.putExtra(PlayerActivity.EXTRA_ID, channel.id);
                i.putExtra(PlayerActivity.EXTRA_CATCHUP_URL, catchup);
                i.putExtra(PlayerActivity.EXTRA_CATCHUP_TITLE, title);
                startActivity(i);
            } catch (Exception e) { Ui.toast(this, "Could not start catch-up playback"); }
        };
        if (prefs.isChannelBlocked(channel)) Dialogs.requireParentPin(this, prefs, "Blocked by Parental Lock", "Enter parent PIN to watch this channel", () -> guardNetwork(go));
        else guardNetwork(go);
    }

    @Override
    public void onOpen(Channel channel) {
        rememberSearch();
        final List<Channel> list = ChannelMeta.isVod(channel) ? vodResults : channelResults;
        new PreviewSheet(this, prefs, channel, list, new PreviewSheet.Listener() {
            @Override public void onWatch(Channel c, List<Channel> l) {
                prefs.addRecent(c.id);
                openPlayer(c, l);
            }
            @Override public void onFavourite(Channel c) {
                prefs.toggleFavourite(c.id);
                refreshAdapters();
            }
            @Override public void onHide(Channel c) {
                prefs.setHidden(c.id, true);
                applySearch(false);
            }
        }).show();
    }

    @Override
    public void onFavourite(Channel channel) {
        prefs.toggleFavourite(channel.id);
        refreshAdapters();
    }

    public void onHide(Channel channel) {
        prefs.setHidden(channel.id, true);
        applySearch(false);
    }

    private void refreshAdapters() {
        channelAdapter.setItems(new ArrayList<>(channelResults));
        vodAdapter.setItems(new ArrayList<>(vodResults));
    }

    private static final int REQ_VOICE = 991;

    private void startVoiceSearch() {
        try {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak a channel, movie, show or programme");
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
            startActivityForResult(i, REQ_VOICE);
        } catch (ActivityNotFoundException e) {
            Ui.toast(this, "Voice search is not available on this device");
        } catch (Exception e) {
            Ui.toast(this, "Voice search is not available on this device");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_VOICE && resultCode == RESULT_OK && data != null) {
            java.util.ArrayList<String> results = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (results != null && !results.isEmpty()) {
                String text = results.get(0);
                if (text != null && !text.trim().isEmpty() && input != null) {
                    input.setText(text.trim());
                    input.setSelection(input.getText().length());
                    query = text.trim();
                    rememberSearch();
                    Ui.toast(this, "Voice: " + query);
                    handler.removeCallbacks(epgStart);
                    applySearch(true);
                }
            }
        }
    }

}
