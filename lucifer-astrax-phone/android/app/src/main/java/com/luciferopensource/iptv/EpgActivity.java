package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.DvrRecorder;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.MultiviewStore;
import com.luciferopensource.iptv.data.StreamRef;
import com.luciferopensource.iptv.data.RemindersStore;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.EpgGridView;
import com.luciferopensource.iptv.ui.IosSwitch;
import com.luciferopensource.iptv.ui.ReminderNotifier;
import com.luciferopensource.iptv.ui.ReminderUi;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Phone EPG Mini Guide: full timeline grid, programme search, reminders,
 * auto-switch setting and catch-up launch.
 */
public class EpgActivity extends BaseActivity implements EpgGridView.Listener {
    private static final int[] DAY_OFFSETS = {0, 1, 2, 3};
    private static final int GUIDE_BLUE = 0xFF3D68EE;
    private static final String[] LANGUAGE_NAMES = {
            "Hindi", "English", "Tamil", "Telugu", "Bengali", "Marathi", "Punjabi", "Gujarati",
            "Kannada", "Malayalam", "Odia", "Urdu", "Bhojpuri", "Assamese", "Nepali", "French"
    };

    private static final class Chip {
        final String type, label, value;
        final boolean active;
        Chip(String type, String label, String value, boolean active) {
            this.type = type; this.label = label; this.value = value; this.active = active;
        }
    }

    private EpgGridView grid;
    private TextView guideQuickInfo;
    private int visibleFirstRow = 0, visibleLastRow = 0;
    private TextView guideCount, remindersBtn, langPill, catPill;
    private LinearLayout chipsRow;
    private final List<TextView> dayChips = new ArrayList<>();
    private final List<Channel> epgChannels = new ArrayList<>();
    private List<EpgGridView.Row> currentRows = new ArrayList<>();
    private int dayOffset = 0;

    private final List<String> langValues = new ArrayList<>();
    private final List<String> catValues = new ArrayList<>();
    private final Map<String, Integer> langCounts = new HashMap<>();
    private final Map<String, Integer> catCounts = new HashMap<>();
    private final List<Chip> guideChips = new ArrayList<>();
    private String langFilter = "";
    private String catFilter = "";
    private String quickChannelId = "";
    private boolean popularFilter = false;
    private boolean forYouFilter = false;
    private String favSig = "";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable ticker;
    private EpgRepository.SearchHandle searchHandle;
    private AlertDialog searchDialog;

    // ---- Phase 3: pull-to-refresh + tablet two-pane Guide state ----
    private com.luciferopensource.iptv.ui.EpgRefreshLayout refreshLayout;
    private LinearLayout tabletListHost;
    private LinearLayout tabletScheduleHost;
    private TextView tabletRightTitle, tabletCount, tabletLangChip, tabletCatChip;
    private final List<TextView> tabletDayChips = new ArrayList<>();
    private final List<Channel> tabletFiltered = new ArrayList<>();
    private String tabletSelectedId = "";
    private String tabletLang = "";
    private String tabletCat = "";
    private int tabletDay = 0;
    private int tabletScheduleSeq = 0;

    private void refreshGuideNow() {
        EpgRepository.refreshFree(this, () -> {
            if (refreshLayout != null) refreshLayout.setRefreshing(false);
            rebuildRows(true);
            if (grid != null) grid.refreshNow();
            guideCount.setText(EpgRepository.dayLabel(dayOffset) + " \u00b7 refreshed");
            Ui.toast(this, "Guide refreshed");
        });
    }

    // ------------------------------------------------------------------
    // Tablet / foldable two-pane Guide: channels on the left, day schedule on the right
    // ------------------------------------------------------------------
    private View buildTabletGuide() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 4));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 22);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setBackground(Ui.selectable(this));
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 6), 0, Ui.dp(this, 6), 0);
        TextView title = Ui.text(this, "TV Guide", 22, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        tabletCount = Ui.text(this, "", 11, ui.muted);
        tabletCount.setMaxLines(1);
        tabletCount.setEllipsize(android.text.TextUtils.TruncateAt.END);
        titles.addView(title);
        titles.addView(tabletCount);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView reminders = Ui.text(this, "Reminders", 12, ui.text);
        reminders.setTypeface(reminders.getTypeface(), Typeface.BOLD);
        reminders.setGravity(Gravity.CENTER);
        reminders.setPadding(Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        reminders.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 14)), Ui.dp(this, 14)));
        reminders.setOnClickListener(v -> openRemindersDialog());
        header.addView(reminders);
        TextView sportsHub = Ui.text(this, "\uD83C\uDFC6 Sports", 12, ui.text);
        sportsHub.setTypeface(sportsHub.getTypeface(), Typeface.BOLD);
        sportsHub.setGravity(Gravity.CENTER);
        sportsHub.setPadding(Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8));
        sportsHub.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 14)), Ui.dp(this, 14)));
        sportsHub.setContentDescription("Sports Hub and Multiview");
        sportsHub.setOnClickListener(v -> { try { startActivity(new Intent(this, SportsHubActivity.class)); } catch (Exception e) { Ui.toast(this, "Could not open Sports Hub"); } });
        LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hlp.setMargins(Ui.dp(this, 6), 0, 0, 0);
        header.addView(sportsHub, hlp);
        ImageView search = Ui.icon(this, R.drawable.ic_search, ui.text, 22);
        search.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        search.setBackground(Ui.selectable(this));
        search.setContentDescription("Search programmes");
        search.setOnClickListener(v -> openSearchDialog());
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42));
        slp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        header.addView(search, slp);
        ImageView refresh = Ui.icon(this, R.drawable.ic_refresh, ui.text2, 22);
        refresh.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        refresh.setBackground(Ui.selectable(this));
        refresh.setContentDescription("Refresh guide");
        refresh.setOnClickListener(v -> {
            Ui.hapticTap(v);
            refreshTabletGuide();
        });
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42));
        rlp.setMargins(Ui.dp(this, 6), 0, 0, 0);
        header.addView(refresh, rlp);
        root.addView(header);

        // Filters
        LinearLayout filters = new LinearLayout(this);
        filters.setOrientation(LinearLayout.HORIZONTAL);
        filters.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 6));
        tabletLangChip = Ui.chip(this, "Language: All", false, v -> pickTabletFilter(true));
        tabletCatChip = Ui.chip(this, "Category: All", false, v -> pickTabletFilter(false));
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40));
        flp.setMargins(0, 0, Ui.dp(this, 8), 0);
        filters.addView(tabletLangChip, flp);
        filters.addView(tabletCatChip, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40)));
        root.addView(filters);

        // Split body
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.HORIZONTAL);
        body.setPadding(0, 0, 0, 0);

        android.widget.ScrollView ls = new android.widget.ScrollView(this);
        ls.setFillViewport(true);
        tabletListHost = new LinearLayout(this);
        tabletListHost.setOrientation(LinearLayout.VERTICAL);
        tabletListHost.setPadding(Ui.dp(this, 8), 0, Ui.dp(this, 4), Ui.dp(this, 84));
        ls.addView(tabletListHost, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        body.addView(ls, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 0.36f));

        View div = new View(this);
        div.setBackgroundColor(ui.hair);
        body.addView(div, new LinearLayout.LayoutParams(Math.max(1, Ui.dp(this, 1)), ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout right = new LinearLayout(this);
        right.setOrientation(LinearLayout.VERTICAL);
        right.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 14), 0);
        HorizontalScrollView dayScroll = new HorizontalScrollView(this);
        dayScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout dayRow = new LinearLayout(this);
        dayRow.setOrientation(LinearLayout.HORIZONTAL);
        dayRow.setPadding(0, 0, 0, Ui.dp(this, 6));
        for (int off : DAY_OFFSETS) {
            final int d = off;
            TextView chip = Ui.chip(this, EpgRepository.dayLabel(off), off == tabletDay, v -> {
                tabletDay = d;
                for (int i = 0; i < tabletDayChips.size(); i++) {
                    TextView c = tabletDayChips.get(i);
                    boolean sel = i < DAY_OFFSETS.length && DAY_OFFSETS[i] == tabletDay;
                    c.setTextColor(sel ? Color.WHITE : ui.text2);
                    c.setBackground(Ui.tap(EpgActivity.this, sel ? Ui.rounded(ui.accent, Ui.dp(EpgActivity.this, 18)) : Ui.surface(EpgActivity.this, Ui.dp(EpgActivity.this, 18)), Ui.dp(EpgActivity.this, 18)));
                }
                loadTabletSchedule();
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
            lp.setMargins(0, 0, Ui.dp(this, 8), 0);
            chip.setMinHeight(Ui.dp(this, 36));
            dayRow.addView(chip, lp);
            tabletDayChips.add(chip);
        }
        dayScroll.addView(dayRow);
        right.addView(dayScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        tabletRightTitle = Ui.text(this, "", 18, ui.text);
        tabletRightTitle.setTypeface(tabletRightTitle.getTypeface(), Typeface.BOLD);
        tabletRightTitle.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 6));
        tabletRightTitle.setMaxLines(1);
        tabletRightTitle.setEllipsize(android.text.TextUtils.TruncateAt.END);
        right.addView(tabletRightTitle);

        android.widget.ScrollView rs = new android.widget.ScrollView(this);
        rs.setFillViewport(true);
        tabletScheduleHost = new LinearLayout(this);
        tabletScheduleHost.setOrientation(LinearLayout.VERTICAL);
        tabletScheduleHost.setPadding(0, 0, Ui.dp(this, 4), Ui.dp(this, 84));
        rs.addView(tabletScheduleHost, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        right.addView(rs, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        body.addView(right, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 0.64f));
        root.addView(body, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        addBottom(root, EpgActivity.class);
        tabletRefreshList();
        return root;
    }

    private void pickTabletFilter(boolean language) {
        Ui.Palette p = Ui.palette(this);
        List<String> values = language ? langValues : catValues;
        List<String> labels = new ArrayList<>();
        labels.add("All");
        labels.addAll(values);
        String current = language ? tabletLang : tabletCat;
        int sel = 0;
        for (int i = 0; i < values.size(); i++) if (values.get(i).equalsIgnoreCase(current)) sel = i + 1;
        String[] items = labels.toArray(new String[0]);
        int selected = sel;
        Dialogs.options(this, language ? "Language" : "Category", items, selected, i -> {
            String picked = i == 0 ? "" : values.get(i - 1);
            if (language) { tabletLang = picked; tabletLangChip.setText("Language: " + (picked.isEmpty() ? "All" : picked)); }
            else { tabletCat = picked; tabletCatChip.setText("Category: " + (picked.isEmpty() ? "All" : picked)); }
            tabletRefreshList();
        });
    }

    private void refreshTabletGuide() {
        EpgRepository.refreshFree(this, () -> {
            rebuildRows(true);
            tabletRefreshList();
            if (tabletCount != null) tabletCount.setText("Guide refreshed \u00b7 " + EpgRepository.dayLabel(tabletDay));
            Ui.toast(this, "Guide refreshed");
        });
    }

    private void tabletRefreshList() {
        if (tabletListHost == null) return;
        Ui.Palette p = Ui.palette(this);
        tabletFiltered.clear();
        for (Channel c : epgChannels) {
            if (!tabletLang.isEmpty() && !tabletLang.equalsIgnoreCase(safe(c.language))) continue;
            if (!tabletCat.isEmpty() && !safe(c.category).equalsIgnoreCase(tabletCat)) continue;
            tabletFiltered.add(c);
        }
        if (tabletSelectedId.isEmpty() || tabletIndexOf(tabletSelectedId) < 0) {
            tabletSelectedId = tabletFiltered.isEmpty() ? "" : tabletFiltered.get(0).id;
        }
        if (tabletCount != null) {
            tabletCount.setText(EpgRepository.dayLabel(tabletDay) + " \u00b7 " + tabletFiltered.size() + " channels");
        }
        tabletListHost.removeAllViews();
        if (tabletFiltered.isEmpty()) {
            TextView em = Ui.text(this, epgChannels.isEmpty() ? "Loading channels\u2026" : "No channels match these filters.", 13, p.muted);
            em.setPadding(Ui.dp(this, 10), Ui.dp(this, 24), Ui.dp(this, 10), 0);
            tabletListHost.addView(em);
        }
        for (Channel c : tabletFiltered) {
            boolean sel = c.id.equals(tabletSelectedId);
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
            row.setBackground(Ui.tap(this, Ui.rounded(sel ? Ui.blend(p.surface2, p.accent, p.isLight() ? 0.18f : 0.26f) : Color.TRANSPARENT, Ui.dp(this, 14)), Ui.dp(this, 14)));
            ImageView logo = new ImageView(this);
            logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
            logo.setBackground(Ui.rounded(p.isLight() ? 0xFFEDF1F8 : 0xFF0A0C11, Ui.dp(this, 10)));
            logo.setPadding(Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4));
            com.bumptech.glide.Glide.with(logo).load(c.logo.isEmpty() ? null : c.logo)
                    .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                    .fitCenter().into(logo);
            row.addView(logo, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));
            LinearLayout texts = new LinearLayout(this);
            texts.setOrientation(LinearLayout.VERTICAL);
            texts.setPadding(Ui.dp(this, 10), 0, 0, 0);
            TextView nm = Ui.text(this, c.name, 14, p.text);
            if (sel) nm.setTypeface(nm.getTypeface(), Typeface.BOLD);
            nm.setMaxLines(1);
            nm.setEllipsize(android.text.TextUtils.TruncateAt.END);
            texts.addView(nm);
            TextView mt = Ui.text(this, safe(c.category) + (!safe(c.language).isEmpty()
                    && !"Unknown".equalsIgnoreCase(c.language)
                    && !safe(c.language).equalsIgnoreCase(safe(c.category)) ? "  \u00b7  " + safe(c.language) : ""), 11, p.text2);
            mt.setMaxLines(1);
            mt.setEllipsize(android.text.TextUtils.TruncateAt.END);
            texts.addView(mt);
            EpgRepository.Program nw = EpgRepository.freeNow(c);
            if (nw != null && nw.title != null && !nw.title.isEmpty()) {
                TextView nowT = Ui.text(this, "Now: " + nw.title, 11, p.isLight() ? p.accent : p.accent2);
                nowT.setTypeface(nowT.getTypeface(), Typeface.BOLD);
                nowT.setMaxLines(1);
                nowT.setEllipsize(android.text.TextUtils.TruncateAt.END);
                texts.addView(nowT);
            }
            row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            row.setClickable(true);
            row.setFocusable(true);
            row.setContentDescription(c.name + (sel ? ", selected" : ""));
            row.setOnClickListener(v -> {
                Ui.haptic(v);
                tabletSelectedId = c.id;
                tabletRefreshList();
            });
            LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rlp.setMargins(0, 0, 0, Ui.dp(this, 2));
            tabletListHost.addView(row, rlp);
        }
        Ui.applyTypography(tabletListHost);
        loadTabletSchedule();
    }

    private int tabletIndexOf(String id) {
        for (int i = 0; i < tabletFiltered.size(); i++) if (tabletFiltered.get(i).id.equals(id)) return i;
        return -1;
    }

    private void loadTabletSchedule() {
        if (tabletScheduleHost == null) return;
        Ui.Palette p = Ui.palette(this);
        tabletScheduleHost.removeAllViews();
        Channel ch = null;
        for (Channel c : tabletFiltered) if (c.id.equals(tabletSelectedId)) { ch = c; break; }
        final int seq = ++tabletScheduleSeq;
        if (ch == null) {
            tabletRightTitle.setText("");
            TextView em = Ui.text(this, "Select a channel to see its schedule.", 13, p.muted);
            em.setPadding(0, Ui.dp(this, 18), 0, 0);
            tabletScheduleHost.addView(em);
            return;
        }
        final Channel selected = ch;
        tabletRightTitle.setText(ch.name + "  \u00b7  " + EpgRepository.dayLabel(tabletDay));
        String eid = EpgRepository.epgId(ch);
        if (eid != null && !eid.isEmpty()) {
            List<EpgRepository.Program> cachedList = EpgRepository.cached(eid, tabletDay);
            if (cachedList != null && !cachedList.isEmpty()) {
                renderTabletSchedule(selected, cachedList);
                return;
            }
        }
        TextView loading = Ui.text(this, "Loading schedule\u2026", 13, p.muted);
        loading.setPadding(0, Ui.dp(this, 18), 0, 0);
        tabletScheduleHost.addView(loading);
        if (eid == null || eid.isEmpty()) {
            tabletScheduleHost.removeAllViews();
            renderTabletSchedule(selected, new ArrayList<>());
            return;
        }
        EpgRepository.fetchAsync(eid, tabletDay, list -> {
            if (seq != tabletScheduleSeq || isFinishing()) return;
            tabletScheduleHost.removeAllViews();
            renderTabletSchedule(selected, list == null ? new ArrayList<>() : list);
        });
    }

    private void renderTabletSchedule(final Channel channel, final List<EpgRepository.Program> list) {
        Ui.Palette p = Ui.palette(this);
        if (list.isEmpty()) {
            TextView em = Ui.text(this, "No schedule available for this channel on " + EpgRepository.dayLabel(tabletDay) + ".", 13, p.muted);
            em.setPadding(0, Ui.dp(this, 18), 0, 0);
            tabletScheduleHost.addView(em);
            Ui.applyTypography(tabletScheduleHost);
            return;
        }
        long now = System.currentTimeMillis();
        for (EpgRepository.Program prog : list) {
            boolean live = now >= prog.start && now < prog.end;
            boolean past = now >= prog.end;
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.VERTICAL);
            row.setPadding(Ui.dp(this, 14), Ui.dp(this, 11), Ui.dp(this, 14), Ui.dp(this, 11));
            int bgColor = live ? Ui.blend(p.surface2, p.accent, p.isLight() ? 0.18f : 0.28f) : p.surface;
            row.setBackground(Ui.tap(this, Ui.rounded(bgColor, Ui.dp(this, 14)), Ui.dp(this, 14)));
            if (past) row.setAlpha(0.62f);
            LinearLayout topRow = new LinearLayout(this);
            topRow.setOrientation(LinearLayout.HORIZONTAL);
            topRow.setGravity(Gravity.CENTER_VERTICAL);
            TextView time = Ui.text(this, EpgRepository.fmtTime(prog.start) + " \u2013 " + EpgRepository.fmtTime(prog.end), 12, live ? (p.isLight() ? p.accent : p.accent2) : p.text2);
            time.setTypeface(time.getTypeface(), Typeface.BOLD);
            topRow.addView(time, new LinearLayout.LayoutParams(Ui.dp(this, 142), ViewGroup.LayoutParams.WRAP_CONTENT));
            time.setPadding(0, 0, Ui.dp(this, 8), 0);
            TextView title = Ui.text(this, prog.title == null || prog.title.isEmpty() ? "Programme" : prog.title, 15, p.text);
            if (live) title.setTypeface(title.getTypeface(), Typeface.BOLD);
            title.setMaxLines(1);
            title.setEllipsize(android.text.TextUtils.TruncateAt.END);
            topRow.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            if (live) {
                TextView badge = Ui.text(this, "\u25CF LIVE", 9, Color.WHITE);
                badge.setTypeface(badge.getTypeface(), Typeface.BOLD);
                badge.setPadding(Ui.dp(this, 7), Ui.dp(this, 2), Ui.dp(this, 7), Ui.dp(this, 2));
                badge.setBackground(Ui.rounded(p.live, Ui.dp(this, 6)));
                topRow.addView(badge);
            }
            row.addView(topRow);
            if (prog.desc != null && !prog.desc.isEmpty()) {
                TextView d = Ui.text(this, prog.desc, 12, p.text2);
                d.setMaxLines(2);
                d.setEllipsize(android.text.TextUtils.TruncateAt.END);
                d.setPadding(0, Ui.dp(this, 4), 0, 0);
                row.addView(d);
            }
            if (live && prog.end > prog.start) {
                float frac = Math.max(0f, Math.min(1f, (now - prog.start) / (float) (prog.end - prog.start)));
                ProgressBar pb = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
                pb.setMax(1000);
                pb.setProgress(Math.round(frac * 1000));
                pb.setProgressTintList(Ui.tint(p.isLight() ? p.accent : p.accent2));
                pb.setProgressBackgroundTintList(Ui.tint(p.isLight() ? 0x2211151D : 0x40FFFFFF));
                LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 4));
                plp.topMargin = Ui.dp(this, 8);
                row.addView(pb, plp);
            }
            row.setClickable(true);
            row.setFocusable(true);
            row.setOnClickListener(v -> {
                Ui.haptic(v);
                showProgramDialog(channel, prog);
            });
            LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rlp.setMargins(0, 0, 0, Ui.dp(this, 6));
            tabletScheduleHost.addView(row, rlp);
        }
        Ui.applyTypography(tabletScheduleHost);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ReminderNotifier.ensureChannel(this);
        if (!RemindersStore.upcoming(this).isEmpty()) ReminderUi.askNotificationPermission(this);

        // Deduplicate EPG-capable channels by numeric tvg-id / EPG id.
        loadEpgChannelList();
        buildFacets();
        favSig = prefs.favourites().toString();
        if (Ui.isTwoPane(this)) {
            // Phase 3: tablet / foldable two-pane Guide (channels left, schedule right).
            View tablet = buildTabletGuide();
            setContentView(tablet);
            Ui.applyTypography(tablet);
            Ui.applySystemBars(this);
            return;
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        // ---- header ----
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 4));

        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 22);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setBackground(Ui.selectable(this));
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));

        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 6), 0, Ui.dp(this, 6), 0);
        TextView title = Ui.text(this, "TV Guide", 21, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        guideCount = Ui.text(this, "", 11, ui.muted);
        guideCount.setMaxLines(1);
        guideCount.setEllipsize(android.text.TextUtils.TruncateAt.END);
        titles.addView(title);
        titles.addView(guideCount);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        remindersBtn = Ui.text(this, "Reminders", 12, ui.text);
        remindersBtn.setTypeface(remindersBtn.getTypeface(), Typeface.BOLD);
        remindersBtn.setGravity(Gravity.CENTER);
        remindersBtn.setPadding(Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        remindersBtn.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 14)), Ui.dp(this, 14)));
        remindersBtn.setOnClickListener(v -> openRemindersDialog());
        header.addView(remindersBtn);
        TextView sportsHub2 = Ui.text(this, "\uD83C\uDFC6 Sports", 12, ui.text);
        sportsHub2.setTypeface(sportsHub2.getTypeface(), Typeface.BOLD);
        sportsHub2.setGravity(Gravity.CENTER);
        sportsHub2.setPadding(Ui.dp(this, 9), Ui.dp(this, 8), Ui.dp(this, 9), Ui.dp(this, 8));
        sportsHub2.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 14)), Ui.dp(this, 14)));
        sportsHub2.setContentDescription("Sports Hub and Multiview");
        sportsHub2.setOnClickListener(v -> { try { startActivity(new Intent(this, SportsHubActivity.class)); } catch (Exception e) { Ui.toast(this, "Could not open Sports Hub"); } });
        LinearLayout.LayoutParams hlp2 = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hlp2.setMargins(Ui.dp(this, 6), 0, 0, 0);
        header.addView(sportsHub2, hlp2);

        ImageView search = Ui.icon(this, R.drawable.ic_search, ui.text, 22);
        search.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        search.setBackground(Ui.selectable(this));
        search.setContentDescription("Search programmes");
        search.setOnClickListener(v -> openSearchDialog());
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42));
        slp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        header.addView(search, slp);
        root.addView(header);

        // ---- Languages / Categories selectors ----
        LinearLayout selectors = new LinearLayout(this);
        selectors.setOrientation(LinearLayout.HORIZONTAL);
        selectors.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 6));
        langPill = guideSelector(v -> showFacetDialog("lang"));
        catPill = guideSelector(v -> showFacetDialog("cat"));
        LinearLayout.LayoutParams lpLang = new LinearLayout.LayoutParams(0, Ui.dp(this, 44), 1f);
        lpLang.setMargins(0, 0, Ui.dp(this, 8), 0);
        selectors.addView(langPill, lpLang);
        selectors.addView(catPill, new LinearLayout.LayoutParams(0, Ui.dp(this, 44), 1f));
        root.addView(selectors);

        // ---- quick filter chips ----
        HorizontalScrollView chipScroll = new HorizontalScrollView(this);
        chipScroll.setHorizontalScrollBarEnabled(false);
        chipScroll.setClipToPadding(false);
        chipsRow = new LinearLayout(this);
        chipsRow.setOrientation(LinearLayout.HORIZONTAL);
        chipsRow.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 6));
        chipScroll.addView(chipsRow);
        root.addView(chipScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ---- day chips + Now ----
        HorizontalScrollView dayScroll = new HorizontalScrollView(this);
        dayScroll.setHorizontalScrollBarEnabled(false);
        dayScroll.setClipToPadding(false);
        LinearLayout dayRow = new LinearLayout(this);
        dayRow.setOrientation(LinearLayout.HORIZONTAL);
        dayRow.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 4));
        for (int off : DAY_OFFSETS) {
            TextView chip = Ui.chip(this, EpgRepository.dayLabel(off), off == 0, v -> setDay(off));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
            lp.setMargins(0, 0, Ui.dp(this, 8), 0);
            chip.setMinHeight(Ui.dp(this, 36));
            dayRow.addView(chip, lp);
            dayChips.add(chip);
        }
        TextView nowBtn = Ui.chip(this, "Now", false, v -> { if (grid != null) grid.centerOn(System.currentTimeMillis()); });
        LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
        nlp.setMargins(0, 0, Ui.dp(this, 8), 0);
        nowBtn.setMinHeight(Ui.dp(this, 36));
        dayRow.addView(nowBtn, nlp);
        dayScroll.addView(dayRow);
        root.addView(dayScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ---- Next-Gen Quick Info strip: focused channel + live/next programme ----
        guideQuickInfo = Ui.text(this, "Quick info \u00b7 guide load ho raha hai\u2026", 11, ui.muted);
        guideQuickInfo.setMaxLines(2);
        guideQuickInfo.setEllipsize(android.text.TextUtils.TruncateAt.END);
        guideQuickInfo.setPadding(Ui.dp(this, 16), Ui.dp(this, 4), Ui.dp(this, 16), Ui.dp(this, 6));
        guideQuickInfo.setContentDescription("Guide quick info");
        root.addView(guideQuickInfo, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ---- timeline grid with pull-to-refresh ----
        grid = new EpgGridView(this);
        grid.setContentDescription("TV Guide grid. Swipe left and right to move through times, up and down through channels.");
        grid.setListener(this);
        grid.setFavourites(new HashSet<>(prefs.favourites()));
        refreshLayout = new com.luciferopensource.iptv.ui.EpgRefreshLayout(this, grid, ui.accent, ui.accent2, ui.surface);
        refreshLayout.addView(grid, new androidx.swiperefreshlayout.widget.SwipeRefreshLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        refreshLayout.setOnRefreshListener(this::refreshGuideNow);
        FrameLayout guideWrap = new FrameLayout(this);
        guideWrap.addView(refreshLayout, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        TextView jumpNow = Ui.chip(this, "\u23f1  Jump to Now", true, v -> {
            if (dayOffset != 0) setDay(0);
            if (grid != null) {
                grid.postDelayed(() -> { try { grid.centerOn(System.currentTimeMillis()); } catch (Exception ignored) { } }, 120);
                grid.postDelayed(() -> { try { grid.centerOn(System.currentTimeMillis()); } catch (Exception ignored) { } }, 700);
            }
        });
        jumpNow.setContentDescription("Jump to Now");
        FrameLayout.LayoutParams jlp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40), Gravity.BOTTOM | Gravity.END);
        jlp.setMargins(0, 0, Ui.dp(this, 16), Ui.dp(this, 96));
        guideWrap.addView(jumpNow, jlp);
        root.addView(guideWrap, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // Let the grid run down to the floating bottom bar (like the other
        // tabs); no helper text underneath it, where it would be hidden or
        // clipped behind the bar.
        addBottom(root, EpgActivity.class);

        setContentView(root);
        Ui.applyTypography(root);
        Ui.applySystemBars(this);
        // Keep the soft keyboard closed until the user opens Search or a filter dialog.
        root.setFocusableInTouchMode(true);
        root.requestFocus();
        try {
            getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        } catch (Exception ignored) { }

        rebuildChips();
        rebuildRows(true);
        refreshReminderBadge();
    }

    private void setDay(int off) {
        if (off == dayOffset) return;
        dayOffset = off;
        for (int i = 0; i < dayChips.size(); i++) {
            TextView c = dayChips.get(i);
            boolean sel = DAY_OFFSETS[i] == off;
            c.setTextColor(sel ? Color.WHITE : ui.text2);
            float r = Ui.dp(this, 20);
            c.setBackground(Ui.tap(this, sel ? Ui.rounded(ui.accent, r) : Ui.surface(this, r), r));
            Ui.bindGlass(c);
        }
        rebuildRows(true);
    }

    private void loadEpgChannelList() {
        epgChannels.clear();
        List<Channel> all = new ArrayList<>(repo().channels());
        all.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
        Set<String> seen = new HashSet<>();
        for (Channel c : all) {
            String eid = EpgRepository.epgId(c);
            if (eid.isEmpty() || !seen.add(eid)) continue;
            epgChannels.add(c);
        }
    }

    private static String safe(String s) { return s == null ? "" : s.trim(); }

    private TextView guideSelector(View.OnClickListener click) {
        TextView t = Ui.text(this, "", 13.5f, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setGravity(Gravity.CENTER_VERTICAL);
        t.setSingleLine(true);
        t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        t.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 12), 0);
        float r = Ui.dp(this, 11);
        t.setBackground(Ui.tap(this, Ui.surface(this, r), r));
        Ui.bindGlass(t);
        t.setClickable(true);
        t.setFocusable(true);
        t.setOnClickListener(click);
        return t;
    }

    private String selectorLabel(String title, String value) {
        // Keep the reference-style static selector labels; the active value is shown
        // by the blue quick-chip and selected in the dialog.
        return title + "  \u203a";
    }

    private void updateSelectorLabels() {
        if (langPill != null) langPill.setText(selectorLabel("Languages", langFilter));
        if (catPill != null) catPill.setText(selectorLabel("Categories", catFilter));
    }

    private static List<String> sortedKeys(Map<String, Integer> map) {
        List<String> keys = new ArrayList<>(map.keySet());
        keys.sort((a, b) -> {
            int ca = map.get(a) == null ? 0 : map.get(a);
            int cb = map.get(b) == null ? 0 : map.get(b);
            if (ca != cb) return cb - ca;
            return a.compareToIgnoreCase(b);
        });
        return keys;
    }

    private void buildFacets() {
        langCounts.clear();
        catCounts.clear();
        for (Channel c : epgChannels) {
            String la = safe(c.language);
            if (!la.isEmpty() && !la.equalsIgnoreCase("unknown") && !la.equalsIgnoreCase("none")) {
                Integer old = langCounts.get(la);
                langCounts.put(la, old == null ? 1 : old + 1);
            }
            String ca = safe(c.category);
            if (ca.isEmpty()) ca = "General";
            Integer oldC = catCounts.get(ca);
            catCounts.put(ca, oldC == null ? 1 : oldC + 1);
        }
        langValues.clear();
        langValues.addAll(sortedKeys(langCounts));
        catValues.clear();
        catValues.addAll(sortedKeys(catCounts));
        if (!langFilter.isEmpty() && !langValues.contains(langFilter)) langFilter = "";
        if (!catFilter.isEmpty() && !catValues.contains(catFilter)) catFilter = "";
    }

    private boolean isKnownLanguage(String value) {
        if (value == null) return false;
        for (String lang : LANGUAGE_NAMES) if (lang.equalsIgnoreCase(value.trim())) return true;
        return false;
    }

    private Channel findEpgChannel(String id) {
        if (id == null || id.isEmpty()) return null;
        for (Channel c : epgChannels) if (id.equals(c.id)) return c;
        return null;
    }

    private static String shortChannelName(String name) {
        if (name == null) return "Channel";
        String s = name.replaceAll("(?i)\\s+(?:HD|FHD|UHD|4K|1080p?|720p?)\\+?\\s*$", "").trim();
        if (s.isEmpty()) s = name.trim();
        return s.length() > 22 ? s.substring(0, 21) + "\u2026" : s;
    }

    private boolean hasForYouItems() {
        return !prefs.favourites().isEmpty() || !prefs.recents().isEmpty();
    }

    private void buildChips() {
        guideChips.clear();
        guideChips.add(new Chip("clear", "Clear All", "", false));
        guideChips.add(new Chip("popular", "Most Popular", "", popularFilter));
        guideChips.add(new Chip("forYou", "For You", "", forYouFilter));

        Set<String> seenFav = new HashSet<>();
        int added = 0;
        for (String id : prefs.favourites()) {
            if (added >= 3) break;
            if (id == null || !seenFav.add(id)) continue;
            Channel c = findEpgChannel(id);
            if (c == null) continue;
            guideChips.add(new Chip("fav", shortChannelName(c.name), id, id.equals(quickChannelId)));
            added++;
        }
        if (!quickChannelId.isEmpty() && !seenFav.contains(quickChannelId)) {
            Channel c = findEpgChannel(quickChannelId);
            if (c != null) guideChips.add(new Chip("fav", shortChannelName(c.name), c.id, true));
            else quickChannelId = "";
        }

        Set<String> shownLang = new HashSet<>();
        int maxLang = langFilter.isEmpty() ? 4 : 5;
        for (int i = 0; i < langValues.size() && i < maxLang; i++) {
            String v = langValues.get(i);
            shownLang.add(v);
            guideChips.add(new Chip("lang", v, v, v.equals(langFilter)));
        }
        if (!langFilter.isEmpty() && !shownLang.contains(langFilter)) {
            guideChips.add(new Chip("lang", langFilter, langFilter, true));
        }

        Set<String> shownCat = new HashSet<>();
        int addedCat = 0;
        for (String v : catValues) {
            if (addedCat >= 8) break;
            if (langValues.contains(v) || isKnownLanguage(v) || shownLang.contains(v)) continue;
            shownCat.add(v);
            guideChips.add(new Chip("cat", v, v, v.equals(catFilter)));
            addedCat++;
        }
        if (!catFilter.isEmpty() && !shownCat.contains(catFilter)) {
            guideChips.add(new Chip("cat", catFilter, catFilter, true));
        }
    }

    private void rebuildChips() {
        if (chipsRow == null) return;
        chipsRow.removeAllViews();
        buildChips();
        for (final Chip ch : guideChips) {
            TextView chip = Ui.text(this, ch.label, 13f, ch.active ? Color.WHITE : ui.text);
            chip.setTypeface(chip.getTypeface(), Typeface.BOLD);
            chip.setGravity(Gravity.CENTER);
            chip.setSingleLine(true);
            chip.setPadding(Ui.dp(this, 15), 0, Ui.dp(this, 15), 0);
            chip.setMinHeight(Ui.dp(this, 38));
            float r = Ui.dp(this, 10);
            Drawable bg = ch.active ? Ui.rounded(GUIDE_BLUE, r) : Ui.surface(this, r);
            chip.setBackground(Ui.tap(this, bg, r));
            Ui.bindGlass(chip);
            chip.setClickable(true);
            chip.setFocusable(true);
            chip.setOnClickListener(v -> onGuideChip(ch));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 38));
            lp.setMargins(0, 0, Ui.dp(this, 8), 0);
            chipsRow.addView(chip, lp);
        }
    }

    private void onGuideChip(Chip ch) {
        if ("clear".equals(ch.type)) {
            langFilter = "";
            catFilter = "";
            quickChannelId = "";
            popularFilter = false;
            forYouFilter = false;
        } else if ("popular".equals(ch.type)) {
            popularFilter = !popularFilter;
        } else if ("forYou".equals(ch.type)) {
            if (forYouFilter) forYouFilter = false;
            else if (hasForYouItems()) forYouFilter = true;
            else {
                Ui.toast(this, "No favourites or recent channels yet");
                return;
            }
        } else if ("fav".equals(ch.type)) {
            quickChannelId = quickChannelId.equals(ch.value) ? "" : ch.value;
        } else if ("lang".equals(ch.type)) {
            langFilter = langFilter.equals(ch.value) ? "" : ch.value;
        } else if ("cat".equals(ch.type)) {
            catFilter = catFilter.equals(ch.value) ? "" : ch.value;
        }
        rebuildChips();
        rebuildRows(true);
    }

    private void showFacetDialog(final String type) {
        final boolean isLang = "lang".equals(type);
        final List<String> values = isLang ? langValues : catValues;
        final Map<String, Integer> counts = isLang ? langCounts : catCounts;
        String[] labels = new String[values.size() + 1];
        labels[0] = isLang ? "All languages" : "All categories";
        int checked = 0;
        String cur = isLang ? langFilter : catFilter;
        for (int i = 0; i < values.size(); i++) {
            String v = values.get(i);
            Integer count = counts.get(v);
            labels[i + 1] = v + "  \u00b7  " + (count == null ? 0 : count) + " channels";
            if (v.equals(cur)) checked = i + 1;
        }
        AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle(isLang ? "Languages" : "Categories")
                .setSingleChoiceItems(labels, checked, (d, which) -> {
                    String val = which == 0 ? "" : values.get(which - 1);
                    if (isLang) langFilter = val; else catFilter = val;
                    d.dismiss();
                    rebuildChips();
                    rebuildRows(true);
                })
                .setNegativeButton("Back", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
        });
        dlg.show();
    }

    private void rebuildRows(boolean resetGrid) {
        if (Ui.isTwoPane(this)) {
            if (epgChannels.isEmpty() && !repo().channels().isEmpty()) {
                loadEpgChannelList();
                buildFacets();
            }
            if (tabletListHost != null) tabletRefreshList();
            return;
        }
        if (epgChannels.isEmpty() && !repo().channels().isEmpty()) {
            loadEpgChannelList();
            buildFacets();
        }
        LinkedHashSet<String> favs = new LinkedHashSet<>(prefs.favourites());
        List<String> recents = prefs.recents();
        Set<String> recentSet = new HashSet<>(recents);
        List<Channel> filtered = new ArrayList<>();
        Map<String, Channel> byId = new LinkedHashMap<>();
        for (Channel c : epgChannels) {
            if (!langFilter.isEmpty() && !langFilter.equalsIgnoreCase(safe(c.language))) continue;
            if (!catFilter.isEmpty() && !safe(c.category).equalsIgnoreCase(catFilter)) continue;
            if (!quickChannelId.isEmpty() && !quickChannelId.equals(c.id)) continue;
            if (forYouFilter && !favs.contains(c.id) && !recentSet.contains(c.id)) continue;
            filtered.add(c);
            byId.put(c.id, c);
        }
        if (popularFilter) {
            LinkedHashMap<String, Channel> ordered = new LinkedHashMap<>();
            for (String id : favs) {
                Channel c = byId.get(id);
                if (c != null) ordered.put(id, c);
            }
            for (String id : recents) {
                Channel c = byId.get(id);
                if (c != null) ordered.put(id, c);
            }
            for (Channel c : filtered) ordered.put(c.id, c);
            filtered = new ArrayList<>(ordered.values());
        }
        List<EpgGridView.Row> rows = new ArrayList<>();
        for (Channel c : filtered) rows.add(new EpgGridView.Row(c));
        currentRows = rows;
        if (guideCount != null) {
            if (epgChannels.isEmpty()) {
                guideCount.setText(repo().isLoading() ? "Loading channels\u2026"
                        : repo().channels().isEmpty() ? "Waiting for channels\u2026"
                        : "No EPG channels in the current playlist");
            } else {
                String dayLabel = EpgRepository.dayLabel(dayOffset);
                // Keep the day visible on 360dp phones: the full
                // "1338 of 1338 channels · Tomorrow" subtitle was clipped.
                guideCount.setText(rows.size() == epgChannels.size()
                        ? dayLabel + " \u00b7 " + rows.size() + " channels"
                        : dayLabel + " \u00b7 " + rows.size() + "/" + epgChannels.size() + " channels");
            }
        }
        updateSelectorLabels();
        if (resetGrid) grid.setDay(dayOffset, rows);
        else grid.setRowsOnly(rows);
    }
    // ------------------------------------------------------------------
    // Grid callbacks (lazy EPG loading for visible rows only)
    // ------------------------------------------------------------------
    @Override
    public void onVisibleRows(int first, int last) {
        if (first < 0) first = 0;
        if (last >= currentRows.size()) last = currentRows.size() - 1;
        visibleFirstRow = first; visibleLastRow = last;
        for (int i = first; i <= last; i++) {
            final EpgGridView.Row row = currentRows.get(i);
            if (row == null || row.programs != null || row.loading) continue;
            row.loading = true;
            final int dayAtRequest = dayOffset;
            final List<EpgGridView.Row> rowsAtRequest = currentRows;
            grid.setLoading(row);
            EpgRepository.fetchAsync(row.epgId, dayAtRequest, list -> {
                if (dayAtRequest != dayOffset || currentRows != rowsAtRequest) return;
                grid.applyPrograms(row, list);
                refreshGuideQuickInfo();
            });
        }
        refreshGuideQuickInfo();
    }

    /** Quick Info strip: pehli visible channel ka LIVE programme + time left + Up next. */
    private void refreshGuideQuickInfo() {
        if (guideQuickInfo == null) return;
        try {
            int from = Math.max(0, Math.min(visibleFirstRow, currentRows.size() - 1));
            int to = Math.min(Math.max(visibleLastRow, from + 2), currentRows.size() - 1);
            long now = System.currentTimeMillis();
            for (int i = from; i <= to; i++) {
                EpgGridView.Row row = currentRows.get(i);
                if (row == null || row.programs == null || row.programs.isEmpty()) continue;
                EpgRepository.Program live = null, next = null;
                for (EpgRepository.Program p : row.programs) {
                    if (p.start <= now && p.end > now && live == null) live = p;
                    if (p.start > now && (next == null || p.start < next.start)) next = p;
                }
                StringBuilder sb = new StringBuilder("Quick info \u00b7 ").append(row.channel.name);
                java.text.SimpleDateFormat hm = new java.text.SimpleDateFormat("h:mm a", Locale.getDefault());
                if (live != null) {
                    long mins = Math.max(1L, (live.end - now + 59999L) / 60000L);
                    sb.append(" \u00b7 LIVE ").append(live.title).append(" \u00b7 ").append(mins).append("m left");
                } else if (next != null) {
                    sb.append(" \u00b7 Next ").append(next.title).append(" at ").append(hm.format(new java.util.Date(next.start)));
                } else {
                    sb.append(" \u00b7 schedule available nahi");
                }
                if (next != null && live != null) sb.append(" \u00b7 Up next: ").append(next.title).append(" at ").append(hm.format(new java.util.Date(next.start)));
                guideQuickInfo.setText(sb.toString());
                return;
            }
            guideQuickInfo.setText("Quick info \u00b7 schedule load ho raha hai\u2026");
        } catch (Exception ignored) { }
    }

    @Override
    public void onProgramTap(Channel channel, EpgRepository.Program program) {
        showProgramDialog(channel, program);
    }

    @Override
    public void onChannelTap(Channel channel) {
        openPlayer(channel);
    }

    // ------------------------------------------------------------------
    // Program dialog: remind me / catch-up / watch live
    // ------------------------------------------------------------------
    private TextView actionButton(String label, boolean primary) {
        TextView b = Ui.text(this, label, 15, primary ? Color.WHITE : ui.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
        setActionStyle(b, primary);
        b.setClickable(true);
        b.setFocusable(true);
        return b;
    }

    private void setActionStyle(TextView b, boolean primary) {
        float r = Ui.dp(this, 14);
        b.setTextColor(primary ? Color.WHITE : ui.text);
        b.setBackground(Ui.tap(this, primary ? Ui.rounded(ui.accent, r) : Ui.surface(this, r), r));
        Ui.bindGlass(b);
    }

    private void addAction(LinearLayout parent, TextView b) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, Ui.dp(this, 8), 0, 0);
        parent.addView(b, lp);
    }

    private void showProgramDialog(final Channel channel, final EpgRepository.Program program) {
        final long now = System.currentTimeMillis();
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(this, 20), Ui.dp(this, 16), Ui.dp(this, 20), Ui.dp(this, 14));

        TextView title = Ui.text(this, program.title.isEmpty() ? "Programme" : program.title, 19, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        box.addView(title);

        boolean live = now >= program.start && now < program.end;
        TextView sub = Ui.text(this, channel.name + " · " + EpgRepository.fmtDay(program.start) + " · "
                + EpgRepository.fmtTime(program.start) + " – " + EpgRepository.fmtTime(program.end)
                + (live ? " · ● LIVE NOW" : ""), 12, live ? ui.live : ui.accent2);
        sub.setTypeface(sub.getTypeface(), Typeface.BOLD);
        sub.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 8));
        box.addView(sub);

        TextView desc = Ui.text(this, program.desc.isEmpty() ? "No description available." : program.desc, 13, ui.text2);
        desc.setLineSpacing(Ui.dp(this, 2), 1f);
        box.addView(desc);

        final AlertDialog[] dlgRef = new AlertDialog[1];

        boolean canRemind = program.end > now && (program.start >= now - 95000L
                || RemindersStore.has(this, channel, program));
        if (canRemind || RemindersStore.has(this, channel, program)) {
            final TextView remind = actionButton("", false);
            final boolean[] set = {RemindersStore.has(this, channel, program)};
            final Runnable refreshRemind = () -> {
                remind.setText(set[0] ? "✓ Reminder set · tap to remove" : "Remind me");
                setActionStyle(remind, !set[0]);
            };
            refreshRemind.run();
            remind.setOnClickListener(v -> {
                if (set[0]) {
                    RemindersStore.remove(this, RemindersStore.idFor(channel, program));
                    set[0] = false;
                    com.luciferopensource.iptv.ui.Dialogs.snackbar(this, "Reminder removed" + (program.title == null || program.title.isEmpty() ? "" : ": " + program.title), "Undo", () -> {
                        try { set[0] = RemindersStore.add(this, channel, program); refreshRemind.run(); refreshReminderBadge(); } catch (Exception ignored) { }
                    });
                } else {
                    long n = System.currentTimeMillis();
                    if (program.start < n - 95000L) { Ui.toast(this, "That programme has already started"); return; }
                    if (program.end < n) { Ui.toast(this, "That programme has already ended"); return; }
                    set[0] = RemindersStore.add(this, channel, program);
                    if (set[0]) {
                        final String remMsg = "Reminder set for " + EpgRepository.fmtTime(program.start);
                        com.luciferopensource.iptv.ui.Dialogs.snackbar(this, remMsg, "Undo", () -> {
                            try { RemindersStore.remove(this, RemindersStore.idFor(channel, program)); set[0] = false; refreshRemind.run(); refreshReminderBadge(); } catch (Exception ignored) { }
                        });
                        // Springy reminder bell bounce.
                        try {
                            remind.animate().cancel();
                            remind.setScaleX(1f); remind.setScaleY(1f);
                            remind.animate().scaleX(1.22f).scaleY(1.22f).setDuration(130)
                                    .withEndAction(() -> remind.animate().scaleX(1f).scaleY(1f).setDuration(240).start()).start();
                        } catch (Exception ignored) { }
                        ReminderUi.askNotificationPermission(this);
                    } else Ui.toast(this, "Reminder already set");
                }
                refreshRemind.run();
                refreshReminderBadge();
            });
            addAction(box, remind);
        }

        TextView addMv = actionButton("Add to Multiview", false);
        addMv.setContentDescription("Add " + channel.name + " to Multiview");
        addMv.setOnClickListener(v -> {
            if (dlgRef[0] != null) dlgRef[0].dismiss();
            addChannelToMultiview(channel);
        });
        addAction(box, addMv);

        String catchupUrl = EpgRepository.catchupUrl(channel, program);
        if (!catchupUrl.isEmpty()) {
            TextView cu = actionButton("Play catch-up", false);
            cu.setOnClickListener(v -> {
                if (dlgRef[0] != null) dlgRef[0].dismiss();
                launchCatchup(channel, program, catchupUrl);
            });
            addAction(box, cu);
            // Phase 4: save the catch-up episode for offline viewing (Downloads tab).
            TextView dl = actionButton("Download episode", false);
            dl.setOnClickListener(v -> {
                if (dlgRef[0] != null) dlgRef[0].dismiss();
                startCatchupDownload(channel, program, catchupUrl);
            });
            addAction(box, dl);
        } else if (program.catchup) {
            TextView note = Ui.text(this, "Catch-up is offered by this channel (needs Jio sign-in for this programme).",
                    11, ui.muted);
            note.setPadding(0, Ui.dp(this, 8), 0, 0);
            box.addView(note);
        }

        if (live) {
            TextView watch = actionButton("Watch live now", true);
            watch.setOnClickListener(v -> {
                if (dlgRef[0] != null) dlgRef[0].dismiss();
                openPlayer(channel);
            });
            addAction(box, watch);
        }

        TextView close = actionButton("Close", false);
        close.setOnClickListener(v -> { if (dlgRef[0] != null) dlgRef[0].dismiss(); });
        addAction(box, close);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(box);

        AlertDialog dlg = new MaterialAlertDialogBuilder(this).setView(scroll).create();
        dlgRef[0] = dlg;
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
        });
        dlg.show();
    }

    private void addChannelToMultiview(final Channel channel) {
        if (channel == null) return;
        if (prefs.isChannelBlocked(channel)) { Ui.toast(this, "Blocked by Parental Lock \u2014 open the channel with the parent PIN first"); return; }
        int res = MultiviewStore.add(this, channel);
        if (res == -1) { Ui.toast(this, "Phone Multiview holds 2 channels \u2014 remove one in Sports Hub first"); return; }
        if (res == 0) Ui.toast(this, channel.name + " is already in Multiview");
        else Ui.toast(this, "Added " + channel.name + " to Multiview");
        try { startActivity(new Intent(this, MultiviewActivity.class)); }
        catch (Exception e) { Ui.toast(this, "Could not open Multiview"); }
    }

    /** Phase 4: saves a catch-up episode into the Downloads folder via DvrRecorder (HLS or direct HTTP). */
    private void startCatchupDownload(final Channel channel, final EpgRepository.Program program, final String url) {
        final String title = channel.name + " – " + (program.title == null || program.title.isEmpty() ? "Catch-up" : program.title);
        final String fmt = url.toLowerCase(Locale.ROOT).contains(".mpd") ? "dash" : "hls";
        final StreamRef ref = new StreamRef("catchup", url, fmt,
                java.util.Collections.<String, String>emptyMap(), java.util.Collections.<String, String>emptyMap());
        final String why = DvrRecorder.restriction(ref);
        if (why != null) { Ui.toast(this, why); return; }
        guardNetwork(() -> {
            DvrRecorder job = new DvrRecorder(getApplicationContext(), ref, title, true, new DvrRecorder.Listener() {
                @Override public void onUpdate(String message) { }
                @Override public void onDone(boolean ok, String path, String message) {
                    if (isFinishing() || isDestroyed()) return;
                    Ui.toast(EpgActivity.this, ok
                            ? "Downloaded: " + title + " — open Downloads to play offline"
                            : "Download failed: " + (message == null ? "unknown error" : message));
                }
            });
            job.start();
            Ui.toast(this, "Download started · see Downloads");
        });
    }

    private void launchCatchup(final Channel channel, final EpgRepository.Program program, String url) {
        Runnable go = () -> {
            try {
                Intent i = new Intent(this, PlayerActivity.class);
                i.putExtra(PlayerActivity.EXTRA_ID, channel.id);
                i.putExtra(PlayerActivity.EXTRA_CATCHUP_URL, url);
                i.putExtra(PlayerActivity.EXTRA_CATCHUP_TITLE,
                        channel.name + " · " + (program.title.isEmpty() ? "Catch-up" : program.title));
                startActivity(i);
            } catch (Exception e) {
                Ui.toast(this, "Could not start catch-up playback");
            }
        };
        if (prefs.isChannelBlocked(channel)) Dialogs.requireParentPin(this, prefs, "Blocked by Parental Lock", "Enter parent PIN to watch this channel", () -> guardNetwork(go));
        else guardNetwork(go);
    }

    // ------------------------------------------------------------------
    // Programme search
    // ------------------------------------------------------------------
    private void openSearchDialog() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(this, 18), Ui.dp(this, 16), Ui.dp(this, 18), Ui.dp(this, 12));

        TextView title = Ui.text(this, "Search TV Guide", 20, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        box.addView(title);

        TextView lead = Ui.text(this, "Search programme titles and descriptions across "
                + epgChannels.size() + " EPG channels for " + EpgRepository.dayLabel(dayOffset) + ".",
                12, ui.muted);
        lead.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 10));
        box.addView(lead);

        LinearLayout qrow = new LinearLayout(this);
        qrow.setOrientation(LinearLayout.HORIZONTAL);
        qrow.setGravity(Gravity.CENTER_VERTICAL);
        final EditText query = new EditText(this);
        query.setHint("Programme or show name");
        query.setSingleLine(true);
        query.setTextSize(15);
        query.setTextColor(ui.text);
        query.setHintTextColor(ui.muted);
        query.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        query.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
        qrow.addView(query, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        final TextView searchBtn = actionButton("Search", true);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        searchBtn.setPadding(Ui.dp(this, 18), Ui.dp(this, 10), Ui.dp(this, 18), Ui.dp(this, 10));
        qrow.addView(searchBtn, slp);
        box.addView(qrow);

        final TextView progress = Ui.text(this, "Type a programme name and press Search.", 12, ui.accent2);
        progress.setPadding(0, Ui.dp(this, 10), 0, Ui.dp(this, 6));
        box.addView(progress);

        final LinearLayout results = new LinearLayout(this);
        results.setOrientation(LinearLayout.VERTICAL);
        ScrollView resultScroll = new ScrollView(this);
        resultScroll.addView(results);
        box.addView(resultScroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 300)));

        final AlertDialog dlg = new MaterialAlertDialogBuilder(this).setView(box).create();
        searchDialog = dlg;

        final Runnable run = () -> {
            String q = query.getText().toString().trim();
            if (q.isEmpty()) { Ui.toast(this, "Type a programme name first"); return; }
            if (searchHandle != null) { searchHandle.cancel(); searchHandle = null; }
            results.removeAllViews();
            progress.setText("Searching 0 / " + epgChannels.size() + " channels…");
            searchHandle = EpgRepository.searchAll(epgChannels, q, dayOffset, new EpgRepository.SearchListener() {
                @Override public void onProgress(int scanned, int total, int hits) {
                    if (!dlg.isShowing()) return;
                    progress.setText("Searching " + scanned + " / " + total + " channels · " + hits
                            + (hits == 1 ? " match…" : " matches…"));
                }
                @Override public void onDone(List<EpgRepository.SearchHit> hits) {
                    if (!dlg.isShowing()) return;
                    searchHandle = null;
                    progress.setText("Search finished · " + hits.size()
                            + (hits.size() == 1 ? " match" : " matches"));
                    renderSearchResults(results, hits, dlg);
                }
            });
        };
        searchBtn.setOnClickListener(v -> run.run());
        query.setOnEditorActionListener((v, actionId, event) -> { run.run(); return true; });

        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
        });
        dlg.setOnDismissListener(d -> {
            if (searchHandle != null) { searchHandle.cancel(); searchHandle = null; }
            if (searchDialog == dlg) searchDialog = null;
        });
        dlg.show();
    }

    private void renderSearchResults(LinearLayout results, final List<EpgRepository.SearchHit> hits,
                                     final AlertDialog dlg) {
        results.removeAllViews();
        if (hits.isEmpty()) {
            results.addView(Ui.text(this, "No matching programmes found.", 14, ui.muted));
            return;
        }
        int shown = Math.min(hits.size(), 120);
        for (int i = 0; i < shown; i++) {
            final EpgRepository.SearchHit hit = hits.get(i);
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.VERTICAL);
            row.setPadding(Ui.dp(this, 12), Ui.dp(this, 9), Ui.dp(this, 12), Ui.dp(this, 9));
            row.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 12)), Ui.dp(this, 12)));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(0, 0, 0, Ui.dp(this, 6));

            TextView t = Ui.text(this, hit.program.title.isEmpty() ? "Programme" : hit.program.title, 15, ui.text);
            t.setTypeface(t.getTypeface(), Typeface.BOLD);
            t.setMaxLines(1);
            t.setEllipsize(android.text.TextUtils.TruncateAt.END);
            String subText = hit.channel.name + " · " + EpgRepository.fmtDay(hit.program.start) + " · "
                    + EpgRepository.fmtTime(hit.program.start) + " – " + EpgRepository.fmtTime(hit.program.end);
            if (!hit.program.desc.isEmpty()) {
                String d = hit.program.desc.length() > 90 ? hit.program.desc.substring(0, 90) + "…" : hit.program.desc;
                subText += " · " + d;
            }
            TextView s = Ui.text(this, subText, 11, ui.muted);
            s.setMaxLines(2);
            s.setEllipsize(android.text.TextUtils.TruncateAt.END);
            row.addView(t);
            row.addView(s);
            row.setOnClickListener(v -> {
                dlg.dismiss();
                showProgramDialog(hit.channel, hit.program);
            });
            results.addView(row, lp);
        }
        if (hits.size() > shown) {
            TextView more = Ui.text(this, "Showing first " + shown + " of " + hits.size()
                    + " matches. Refine the search for more specific results.", 12, ui.muted);
            more.setPadding(0, Ui.dp(this, 4), 0, 0);
            results.addView(more);
        }
    }

    // ------------------------------------------------------------------
    // Reminders list + auto-switch toggle
    // ------------------------------------------------------------------
    private void refreshReminderBadge() {
        int n = RemindersStore.upcoming(this).size();
        if (remindersBtn != null) remindersBtn.setText(n > 0 ? "Reminders (" + n + ")" : "Reminders");
    }

    private void openRemindersDialog() {
        final LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(this, 20), Ui.dp(this, 16), Ui.dp(this, 20), Ui.dp(this, 14));

        TextView title = Ui.text(this, "TV Reminders", 20, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        box.addView(title);

        TextView lead = Ui.text(this, "Reminders show a popup and notification when a programme starts. "
                + "Auto-switch can move the TV to that channel automatically.", 12, ui.muted);
        lead.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 10));
        box.addView(lead);

        final List<RemindersStore.Reminder> upcoming = RemindersStore.upcoming(this);
        final AlertDialog[] dlgRef = new AlertDialog[1];
        if (upcoming.isEmpty()) {
            TextView empty = Ui.text(this, "No reminders set. Open the guide, choose a programme and press Remind me.",
                    13, ui.muted);
            empty.setPadding(0, Ui.dp(this, 6), 0, Ui.dp(this, 10));
            box.addView(empty);
        } else {
            ScrollView scroll = new ScrollView(this);
            LinearLayout list = new LinearLayout(this);
            list.setOrientation(LinearLayout.VERTICAL);
            for (final RemindersStore.Reminder r : upcoming) {
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.VERTICAL);
                row.setPadding(Ui.dp(this, 12), Ui.dp(this, 9), Ui.dp(this, 12), Ui.dp(this, 9));
                row.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 12)), Ui.dp(this, 12)));
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                lp.setMargins(0, 0, 0, Ui.dp(this, 6));
                TextView t = Ui.text(this, (r.programTitle.isEmpty() ? "Programme" : r.programTitle)
                        + " · " + (r.channelName.isEmpty() ? "Channel" : r.channelName), 14, ui.text);
                t.setTypeface(t.getTypeface(), Typeface.BOLD);
                TextView s = Ui.text(this, EpgRepository.fmtDay(r.startMs) + " · "
                        + EpgRepository.fmtTime(r.startMs) + " – " + EpgRepository.fmtTime(r.endMs)
                        + "  (tap to remove)", 11, ui.muted);
                row.addView(t);
                row.addView(s);
                row.setOnClickListener(v -> {
                    RemindersStore.remove(this, r.id);
                    Ui.toast(this, "Reminder removed");
                    if (dlgRef[0] != null) dlgRef[0].dismiss();
                    refreshReminderBadge();
                    openRemindersDialog();
                });
                list.addView(row, lp);
            }
            scroll.addView(list);
            int maxH = Ui.dp(this, Math.min(260, 64 * upcoming.size() + 8));
            box.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, maxH));
        }

        LinearLayout autoRow = new LinearLayout(this);
        autoRow.setOrientation(LinearLayout.HORIZONTAL);
        autoRow.setGravity(Gravity.CENTER_VERTICAL);
        autoRow.setPadding(Ui.dp(this, 4), Ui.dp(this, 10), Ui.dp(this, 4), Ui.dp(this, 4));
        TextView autoLabel = Ui.text(this, "Auto-switch to reminder channel", 14, ui.text);
        autoRow.addView(autoLabel, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        IosSwitch autoSw = new IosSwitch(this);
        autoSw.setChecked(RemindersStore.autoSwitch(this));
        autoSw.setContentDescription("Auto-switch to reminder channel");
        autoSw.setOnCheckedChangeListener((view, isChecked) -> {
            RemindersStore.setAutoSwitch(this, isChecked);
            Ui.toast(this, "Reminder auto-switch " + (isChecked ? "on" : "off"));
        });
        autoRow.addView(autoSw);
        autoRow.setOnClickListener(v -> autoSw.toggle());
        LinearLayout.LayoutParams arlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        arlp.setMargins(0, Ui.dp(this, 8), 0, 0);
        box.addView(autoRow, arlp);

        TextView close = actionButton("Close", true);
        close.setOnClickListener(v -> { if (dlgRef[0] != null) dlgRef[0].dismiss(); });
        addAction(box, close);

        AlertDialog dlg = new MaterialAlertDialogBuilder(this).setView(box).create();
        dlgRef[0] = dlg;
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
        });
        dlg.show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!prefs.favourites().toString().equals(favSig)) {
            favSig = prefs.favourites().toString();
            if (grid != null) grid.setFavourites(new HashSet<>(prefs.favourites()));
            rebuildChips();
        }
        if (grid != null) { grid.refreshTheme(); grid.refreshNow(); }
        if (epgChannels.isEmpty()) {
            if (!repo().channels().isEmpty()) {
                loadEpgChannelList();
                buildFacets();
                rebuildChips();
                if (!epgChannels.isEmpty()) rebuildRows(true);
            } else if (guideCount != null) {
                guideCount.setText(repo().isLoading() ? "Loading channels…" : "Waiting for channels…");
            }
        }
        refreshReminderBadge();
        if (ticker == null) {
            ticker = new Runnable() {
                @Override public void run() {
                    ReminderUi.checkForeground(EpgActivity.this);
                    if (epgChannels.isEmpty() && !repo().channels().isEmpty()) {
                        loadEpgChannelList();
                        buildFacets();
                        rebuildChips();
                        if (!epgChannels.isEmpty()) rebuildRows(true);
                    }
                    String fsNow = prefs.favourites().toString();
                    if (!fsNow.equals(favSig)) {
                        favSig = fsNow;
                        if (grid != null) grid.setFavourites(new HashSet<>(prefs.favourites()));
                        rebuildChips();
                    }
                    if (grid != null) grid.refreshNow();
                    refreshGuideQuickInfo();
                    refreshReminderBadge();
                    handler.postDelayed(this, 5000);
                }
            };
        }
        handler.removeCallbacks(ticker);
        handler.postDelayed(ticker, 1200);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (ticker != null) handler.removeCallbacks(ticker);
        if (searchHandle != null) { searchHandle.cancel(); searchHandle = null; }
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }
}
