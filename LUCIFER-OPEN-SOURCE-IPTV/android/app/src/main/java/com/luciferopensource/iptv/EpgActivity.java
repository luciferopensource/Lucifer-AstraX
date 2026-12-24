package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.RemindersStore;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.EpgGridView;
import com.luciferopensource.iptv.ui.ReminderNotifier;
import com.luciferopensource.iptv.ui.ReminderUi;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Phone EPG Mini Guide: full timeline grid, programme search, reminders,
 * auto-switch setting and catch-up launch.
 */
public class EpgActivity extends BaseActivity implements EpgGridView.Listener {
    private static final int[] DAY_OFFSETS = {0, 1, 2, 3};

    private EpgGridView grid;
    private EditText filterBox;
    private TextView guideCount, remindersBtn;
    private final List<TextView> dayChips = new ArrayList<>();
    private final List<Channel> epgChannels = new ArrayList<>();
    private List<EpgGridView.Row> currentRows = new ArrayList<>();
    private int dayOffset = 0;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable ticker;
    private EpgRepository.SearchHandle searchHandle;
    private AlertDialog searchDialog;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ReminderNotifier.ensureChannel(this);
        if (!RemindersStore.upcoming(this).isEmpty()) ReminderUi.askNotificationPermission(this);

        // Deduplicate EPG-capable channels by numeric tvg-id / EPG id.
        loadEpgChannelList();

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

        ImageView search = Ui.icon(this, R.drawable.ic_search, ui.text, 22);
        search.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        search.setBackground(Ui.selectable(this));
        search.setContentDescription("Search programmes");
        search.setOnClickListener(v -> openSearchDialog());
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42));
        slp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        header.addView(search, slp);
        root.addView(header);

        // ---- day chips ----
        LinearLayout dayRow = new LinearLayout(this);
        dayRow.setOrientation(LinearLayout.HORIZONTAL);
        dayRow.setPadding(Ui.dp(this, 12), Ui.dp(this, 4), Ui.dp(this, 12), Ui.dp(this, 4));
        for (int off : DAY_OFFSETS) {
            TextView chip = Ui.chip(this, EpgRepository.dayLabel(off), off == 0, v -> setDay(off));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 38));
            lp.setMargins(0, 0, Ui.dp(this, 8), 0);
            chip.setMinHeight(Ui.dp(this, 38));
            dayRow.addView(chip, lp);
            dayChips.add(chip);
        }
        root.addView(dayRow);

        // ---- channel filter + jump to now ----
        LinearLayout filterRow = new LinearLayout(this);
        filterRow.setOrientation(LinearLayout.HORIZONTAL);
        filterRow.setGravity(Gravity.CENTER_VERTICAL);
        filterRow.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 6));

        filterBox = new EditText(this);
        filterBox.setHint("Filter channels");
        filterBox.setSingleLine(true);
        filterBox.setTextSize(14);
        filterBox.setTextColor(ui.text);
        filterBox.setHintTextColor(ui.muted);
        filterBox.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        filterBox.setPadding(Ui.dp(this, 14), Ui.dp(this, 9), Ui.dp(this, 14), Ui.dp(this, 9));
        filterRow.addView(filterBox, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView nowBtn = Ui.chip(this, "Now", false, v -> grid.centerOn(System.currentTimeMillis()));
        nowBtn.setTextSize(13);
        LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40));
        nlp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        nowBtn.setMinHeight(Ui.dp(this, 40));
        filterRow.addView(nowBtn, nlp);
        root.addView(filterRow);

        filterBox.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { }
            @Override public void afterTextChanged(Editable s) { applyFilter(); }
        });

        // ---- timeline grid ----
        grid = new EpgGridView(this);
        grid.setListener(this);
        root.addView(grid, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        TextView hint = Ui.text(this, "Tap a programme for Remind me · Catch-up · Watch live. Tap a channel name to watch.",
                10.5f, ui.muted);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(Ui.dp(this, 12), Ui.dp(this, 4), Ui.dp(this, 12), Ui.dp(this, 8));
        root.addView(hint);

        setContentView(root);
        Ui.applyTypography(root);
        Ui.applySystemBars(this);
        // Keep the soft keyboard closed until the user taps the filter box.
        root.setFocusableInTouchMode(true);
        root.requestFocus();
        if (filterBox != null) filterBox.clearFocus();
        try {
            getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        } catch (Exception ignored) { }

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

    private void rebuildRows(boolean resetGrid) {
        if (epgChannels.isEmpty() && !repo().channels().isEmpty()) loadEpgChannelList();
        String q = filterBox == null ? "" : filterBox.getText().toString().trim().toLowerCase(Locale.ROOT);
        List<EpgGridView.Row> rows = new ArrayList<>();
        for (Channel c : epgChannels) {
            if (!q.isEmpty()) {
                String hay = (c.name + " " + c.category + " " + c.language).toLowerCase(Locale.ROOT);
                if (!hay.contains(q)) continue;
            }
            rows.add(new EpgGridView.Row(c));
        }
        currentRows = rows;
        if (guideCount != null) {
            if (epgChannels.isEmpty()) {
                guideCount.setText(repo().isLoading() ? "Loading channels…"
                        : repo().channels().isEmpty() ? "Waiting for channels…"
                        : "No EPG channels in the current playlist");
            } else {
                guideCount.setText(rows.size() + " of " + epgChannels.size() + " EPG channels · "
                        + EpgRepository.dayLabel(dayOffset));
            }
        }
        if (resetGrid) grid.setDay(dayOffset, rows);
        else grid.setRowsOnly(rows);
    }

    private void applyFilter() { rebuildRows(false); }

    // ------------------------------------------------------------------
    // Grid callbacks (lazy EPG loading for visible rows only)
    // ------------------------------------------------------------------
    @Override
    public void onVisibleRows(int first, int last) {
        if (first < 0) first = 0;
        if (last >= currentRows.size()) last = currentRows.size() - 1;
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
            });
        }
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
                + (live ? " · LIVE NOW" : ""), 12, live ? ui.live : ui.accent2);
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
                    Ui.toast(this, "Reminder removed");
                } else {
                    long n = System.currentTimeMillis();
                    if (program.start < n - 95000L) { Ui.toast(this, "That programme has already started"); return; }
                    if (program.end < n) { Ui.toast(this, "That programme has already ended"); return; }
                    set[0] = RemindersStore.add(this, channel, program);
                    if (set[0]) {
                        Ui.toast(this, "Reminder set for " + EpgRepository.fmtTime(program.start));
                        ReminderUi.askNotificationPermission(this);
                    } else Ui.toast(this, "Reminder already set");
                }
                refreshRemind.run();
                refreshReminderBadge();
            });
            addAction(box, remind);
        }

        String catchupUrl = EpgRepository.catchupUrl(channel, program);
        if (!catchupUrl.isEmpty()) {
            TextView cu = actionButton("Play catch-up", false);
            cu.setOnClickListener(v -> {
                if (dlgRef[0] != null) dlgRef[0].dismiss();
                launchCatchup(channel, program, catchupUrl);
            });
            addAction(box, cu);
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

        final TextView autoBtn = actionButton("", false);
        final Runnable refreshAuto = () -> {
            boolean on = RemindersStore.autoSwitch(this);
            autoBtn.setText("Auto-switch: " + (on ? "On" : "Off"));
        };
        refreshAuto.run();
        autoBtn.setOnClickListener(v -> {
            boolean next = !RemindersStore.autoSwitch(this);
            RemindersStore.setAutoSwitch(this, next);
            refreshAuto.run();
            Ui.toast(this, "Reminder auto-switch " + (next ? "on" : "off"));
        });
        addAction(box, autoBtn);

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
        if (grid != null) { grid.refreshTheme(); grid.refreshNow(); }
        if (epgChannels.isEmpty()) {
            if (!repo().channels().isEmpty()) {
                loadEpgChannelList();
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
                        if (!epgChannels.isEmpty()) rebuildRows(true);
                    }
                    if (grid != null) grid.refreshNow();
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
