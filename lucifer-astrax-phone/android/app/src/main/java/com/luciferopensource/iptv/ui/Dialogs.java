package com.luciferopensource.iptv.ui;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;

import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.snackbar.Snackbar;
import com.luciferopensource.iptv.BuildConfig;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.data.LinkExpiry;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.SourceConfig;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.player.MpvSupport;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public final class Dialogs {
    private Dialogs() {}

    public interface Pick { void pick(int index); }
    public interface Done { void done(); }

    /** Readable Snackbar with an optional Undo action (favourites, reminders, source actions). */
    public static void snackbar(Activity a, String msg, String action, Runnable undo) {
        if (a == null || a.isFinishing()) return;
        try {
            View root = a.findViewById(android.R.id.content);
            if (root == null) { Ui.toast(a, msg); return; }
            Snackbar sb = Snackbar.make(root, msg == null ? "" : msg, Snackbar.LENGTH_LONG);
            if (undo != null) {
                sb.setActionTextColor(Ui.palette(a).accent2);
                sb.setAction(action == null || action.isEmpty() ? "Undo" : action, v -> { try { undo.run(); } catch (Exception ignored) { } });
            }
            sb.show();
        } catch (Exception e) {
            Ui.toast(a, msg);
        }
    }

    /** "What's New" sheet shown once per installed version after an update. */
    public static void whatsNewIfNeeded(Activity a, Prefs prefs) {
        if (a == null || a.isFinishing() || prefs == null) return;
        final String ver = BuildConfig.VERSION_NAME;
        if (ver == null || ver.isEmpty() || ver.equals(prefs.whatsNewSeen())) return;
        prefs.setWhatsNewSeen(ver);
        Ui.Palette p = Ui.palette(a);
        try {
            BottomSheetDialog sheet = Sheets.create(a);
            LinearLayout root = Sheets.container(a, p, "What\u2019s New \u00b7 Lucifer AstraX " + ver,
                    "Naye updates aa gaye hain \u2014 ye naya hai:");
            String[][] items = {
                    {"\u26a1", "Smooth Motion Pack", "180ms transitions, spring sheets, poster-to-player animation + Reduce Motion."},
                    {"\ud83d\udd17", "Link Expiry Trust UI", "Source health expiry pills, Stream Info TOKEN + Copy expiry time, expired par Refresh tokens."},
                    {"\ud83c\udfe0", "Home Poster-First + Continue Watching", "Trending Live hero, category chips, Continue Watching cards, Aapke liye picks."},
                    {"\ud83c\udfac", "Player & Watch Party", "Double-tap ripple, 2x pill, brightness/volume bubbles, mini player, mirror dots, floating reactions."},
                    {"\ud83d\udcfa", "Guide Enhancements", "Live NOW line + clock, sticky chips, Jump to Now button, collapsible colour legend."},
                    {"\ud83c\udf9b\ufe0f", "What\u2019s New + Undo Snackbars", "Favourite/reminder par Undo snackbar, empty states me AstraX art + quick actions."}
            };
            for (String[] it : items) {
                LinearLayout row = new LinearLayout(a);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(Ui.dp(a, 10), Ui.dp(a, 6), Ui.dp(a, 10), Ui.dp(a, 6));
                float r = Ui.dp(a, 14);
                row.setBackground(Ui.surface(a, r));
                LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                rlp.bottomMargin = Ui.dp(a, 5);
                row.setLayoutParams(rlp);
                TextView emoji = Ui.text(a, it[0], 17, p.text);
                row.addView(emoji);
                LinearLayout texts = new LinearLayout(a);
                texts.setOrientation(LinearLayout.VERTICAL);
                texts.setPadding(Ui.dp(a, 10), 0, 0, 0);
                TextView title = Ui.text(a, it[1], 13.5f, p.text);
                title.setTypeface(title.getTypeface(), Typeface.BOLD);
                TextView desc = Ui.text(a, it[2], 11.5f, p.text2);
                desc.setLineSpacing(0, 1.0f);
                texts.addView(title);
                texts.addView(desc);
                row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
                root.addView(row);
            }
            TextView gotIt = Sheets.action(a, p, "Got it", true, v -> sheet.dismiss());
            LinearLayout.LayoutParams glp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(a, 44));
            glp.topMargin = Ui.dp(a, 6);
            gotIt.setPadding(Ui.dp(a, 16), 0, Ui.dp(a, 16), 0);
            root.addView(gotIt, glp);
            ScrollView scroll = new ScrollView(a);
            scroll.addView(root);
            sheet.setContentView(scroll);
            sheet.show();
        } catch (Exception e) {
            Ui.toast(a, "What\u2019s New: Lucifer AstraX " + ver);
        }
    }

    /** Active-source multi-select. "Manage" opens the full editable source list. */
    public static void sourcePicker(Context c, Prefs prefs, CatalogRepository repo, Done after) {
        Ui.Palette p = Ui.palette(c);
        final List<SourceConfig> list = new ArrayList<>(Sources.ALL);
        List<String> initial = prefs.activeSources();
        boolean all = initial.isEmpty();
        final boolean[] checked = new boolean[list.size() + 1];
        checked[0] = all;
        for (int i = 0; i < list.size(); i++) checked[i + 1] = all || initial.contains(list.get(i).id);

        BottomSheetDialog sheet = Sheets.create(c);
        LinearLayout root = Sheets.container(c, p, "StreamBox sources",
                "Tick the sources to merge. Manage opens the editable source list.");
        LinearLayout rowsHost = new LinearLayout(c);
        rowsHost.setOrientation(LinearLayout.VERTICAL);
        rowsHost.setPadding(0, Ui.dp(c, 6), 0, 0);
        Runnable[] rebuild = new Runnable[1];
        rebuild[0] = () -> {
            rowsHost.removeAllViews();
            for (int i = 0; i <= list.size(); i++) {
                final int idx = i;
                String label, hint;
                if (i == 0) {
                    label = "All Sources";
                    hint = "Merged \u00b7 " + Ui.fmtCount(repo.channels().size()) + " channels";
                } else {
                    SourceConfig src = list.get(i - 1);
                    CatalogRepository.SourceState state = null;
                    for (CatalogRepository.SourceState st : repo.sources()) if (st.id.equals(src.id)) state = st;
                    label = src.name;
                    hint = state == null ? "" : (state.error.isEmpty() ? Ui.fmtCount(state.count) + " channels" : state.error);
                }
                rowsHost.addView(Sheets.row(c, p, label, hint, checked[i], true, v -> {
                    if (idx == 0) {
                        for (int k = 0; k < checked.length; k++) checked[k] = !checked[0];
                    } else {
                        checked[idx] = !checked[idx];
                        if (checked[0]) checked[0] = false;
                        boolean every = true;
                        for (int k = 1; k < checked.length; k++) if (!checked[k]) every = false;
                        if (every) checked[0] = true;
                    }
                    rebuild[0].run();
                }), Sheets.rowLp(c));
            }
        };
        rebuild[0].run();
        ScrollView scroll = new ScrollView(c);
        scroll.addView(rowsHost);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Math.min(Ui.dp(c, 380), c.getResources().getDisplayMetrics().heightPixels * 42 / 100)));

        LinearLayout buttons = new LinearLayout(c);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setPadding(0, Ui.dp(c, 10), 0, 0);
        buttons.addView(Sheets.action(c, p, "Manage", false, v -> {
            sheet.dismiss();
            sourceManager(c, prefs, repo, after);
        }), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 0.8f));
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 0.8f);
        blp.setMargins(Ui.dp(c, 8), 0, 0, 0);
        buttons.addView(Sheets.action(c, p, "Cancel", false, v -> sheet.dismiss()), blp);
        LinearLayout.LayoutParams blp2 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        blp2.setMargins(Ui.dp(c, 8), 0, 0, 0);
        buttons.addView(Sheets.action(c, p, "Apply", true, v -> {
            List<String> ids = new ArrayList<>();
            for (int i = 1; i < checked.length; i++) if (checked[i]) ids.add(list.get(i - 1).id);
            if (checked[0] || ids.size() == list.size()) ids.clear();
            prefs.setActiveSources(ids);
            sheet.dismiss();
            if (after != null) after.done();
        }), blp2);
        root.addView(buttons);
        sheet.setContentView(root);
        sheet.show();
    }

    /**
     * Editable StreamBox source manager: choose active sources, add a new
     * source, rename/replace a link and remove a source. All edits persist in
     * SharedPreferences and trigger a catalogue refresh.
     */
    public static void sourceManager(Context ctx, Prefs prefs, CatalogRepository repo, Done after) {
        Ui.Palette p = Ui.palette(ctx);
        final boolean[] allSelected = { prefs.activeSources().isEmpty() };
        final List<String> selected = new ArrayList<>(prefs.activeSources());

        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(ctx, 20), Ui.dp(ctx, 8), Ui.dp(ctx, 20), Ui.dp(ctx, 8));
        TextView hint = Ui.text(ctx, "Check the sources to show; leave every source unchecked for "
                + "All Sources (merged). Tap Edit to rename or replace a link; Remove deletes a source.",
                12, p.text2);
        hint.setLineSpacing(0, 1.08f);
        hint.setPadding(0, 0, 0, Ui.dp(ctx, 6));
        box.addView(hint);

        final LinearLayout listBox = new LinearLayout(ctx);
        listBox.setOrientation(LinearLayout.VERTICAL);
        box.addView(listBox);

        TextView reset = actionText(ctx, "Reset built-in sources", p.accent);
        reset.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rlp.topMargin = Ui.dp(ctx, 10);
        box.addView(reset, rlp);

        ScrollView scroll = new ScrollView(ctx);
        scroll.addView(box);

        AlertDialog dlg = new MaterialAlertDialogBuilder(ctx)
                .setTitle("StreamBox sources")
                .setView(scroll)
                .setNegativeButton("Close", null)
                .setNeutralButton("Add Source", null)
                .setPositiveButton("Apply", null)
                .create();

        final Runnable[] renderRef = new Runnable[1];
        renderRef[0] = () -> {
            final List<SourceConfig> list = new ArrayList<>(Sources.ALL);
            Set<String> valid = new LinkedHashSet<>();
            for (SourceConfig s : list) valid.add(s.id);
            for (int i = selected.size() - 1; i >= 0; i--) {
                if (!valid.contains(selected.get(i))) selected.remove(i);
            }
            if (allSelected[0]) selected.clear();
            listBox.removeAllViews();

            CheckBox allBox = new CheckBox(ctx);
            allBox.setText("All Sources  (merged · " + Ui.fmtCount(repo.channels().size()) + ")");
            allBox.setTextColor(p.text);
            allBox.setChecked(allSelected[0]);
            allBox.setOnCheckedChangeListener((b, checked) -> {
                allSelected[0] = checked;
                if (checked) selected.clear();
                renderRef[0].run();
            });
            listBox.addView(allBox);

            for (SourceConfig s : list) {
                LinearLayout row = new LinearLayout(ctx);
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setPadding(0, Ui.dp(ctx, 3), 0, Ui.dp(ctx, 3));

                CheckBox cb = new CheckBox(ctx);
                cb.setChecked(allSelected[0] || selected.contains(s.id));
                cb.setContentDescription("Select " + s.name);
                cb.setOnCheckedChangeListener((b, checked) -> {
                    if (checked) {
                        allSelected[0] = false;
                        if (!selected.contains(s.id)) selected.add(s.id);
                        if (selected.size() >= Sources.ALL.size()) {
                            allSelected[0] = true;
                            selected.clear();
                        }
                    } else if (allSelected[0]) {
                        allSelected[0] = false;
                        selected.clear();
                        for (SourceConfig x : Sources.ALL) if (!x.id.equals(s.id)) selected.add(x.id);
                    } else {
                        selected.remove(s.id);
                    }
                    renderRef[0].run();
                });
                row.addView(cb, new LinearLayout.LayoutParams(Ui.dp(ctx, 44), Ui.dp(ctx, 44)));

                LinearLayout texts = new LinearLayout(ctx);
                texts.setOrientation(LinearLayout.VERTICAL);
                TextView name = Ui.text(ctx, s.name, 14, p.text);
                name.setTypeface(name.getTypeface(), Typeface.BOLD);
                TextView sub = Ui.text(ctx, "ID: " + s.id + "  ·  " + maskLink(s.uri), 11, p.muted);
                texts.addView(name);
                texts.addView(sub);
                CatalogRepository.SourceState hst = repo.sourceState(s.id);
                TextView replace = null;
                if (hst != null && (!hst.error.isEmpty() || hst.expired)) {
                    String healthText = hst.expired ? "EXPIRED ID — tap Replace ID" : hst.error;
                    if (hst.latencyMs >= 0) healthText += "  ·  " + hst.latencyMs + " ms";
                    TextView health = Ui.text(ctx, healthText, 11, p.live);
                    texts.addView(health);
                    replace = actionText(ctx, "Replace link", p.accent);
                    replace.setContentDescription("Replace link for " + s.name);
                    replace.setOnClickListener(v -> replaceSourceDialog(ctx, prefs, repo, s, () -> renderRef[0].run()));
                }
                row.addView(texts, new LinearLayout.LayoutParams(
                        0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
                if (replace != null) row.addView(replace);

                TextView edit = actionText(ctx, "Edit", p.accent);
                edit.setContentDescription("Edit " + s.name);
                edit.setOnClickListener(v -> sourceEditor(ctx, prefs, repo, s,
                        () -> renderRef[0].run()));
                row.addView(edit);
                listBox.addView(row);
            }
            Ui.applyTypography(listBox);
        };

        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                if (allSelected[0] || selected.size() >= Sources.ALL.size()) {
                    prefs.setActiveSources(new ArrayList<>());
                } else {
                    prefs.setActiveSources(selected);
                }
                dlg.dismiss();
                if (after != null) after.done();
            });
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener(v -> {
                dlg.dismiss();
                if (after != null) after.done();
            });
            dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v ->
                    sourceEditor(ctx, prefs, repo, null, () -> renderRef[0].run()));
            reset.setOnClickListener(v -> confirm(ctx, "Reset built-in sources",
                    "Restore the built-in StreamBox and Premium PlugX playlist sources and discard custom names, links and added sources?",
                    "Reset", () -> {
                        prefs.saveSources(Sources.defaults());
                        allSelected[0] = true;
                        selected.clear();
                        prefs.setActiveSources(new ArrayList<>());
                        repo.refreshAll(null);
                        renderRef[0].run();
                        toast(ctx, "Built-in sources restored");
                        if (after != null) after.done();
                    }));
        });
        renderRef[0].run();
        dlg.show();
    }

    /** Add or edit one source: rename, replace link/token, or remove it. */
    private static void sourceEditor(Context ctx, Prefs prefs, CatalogRepository repo,
                                     SourceConfig existing, Runnable onChanged) {
        Ui.Palette p = Ui.palette(ctx);
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(ctx, 20), Ui.dp(ctx, 8), Ui.dp(ctx, 20), Ui.dp(ctx, 4));

        TextView hint = Ui.text(ctx, existing == null
                ? "Add a playlist source. Paste an http(s) M3U / M3U8 / PHP / JSON playlist URL, a streambox://open/ link or its 32-character token."
                : "Rename this source, replace its playlist URL / StreamBox link, or remove it from the source list.",
                12, p.text2);
        hint.setLineSpacing(0, 1.08f);
        box.addView(hint);

        box.addView(fieldLabel(ctx, "SOURCE TITLE", p));
        final EditText nameInput = editText(ctx, existing == null ? "" : existing.name,
                "Source name", true);
        box.addView(nameInput);

        box.addView(fieldLabel(ctx, "PLAYLIST URL / STREAMBOX LINK", p));
        final EditText linkInput = editText(ctx, existing == null ? "" : existing.uri,
                "https://... .m3u | .m3u8 | .php | streambox://open/... or 32-character token", false);
        linkInput.setMinLines(2);
        linkInput.setMaxLines(4);
        box.addView(linkInput);

        final TextView error = Ui.text(ctx, "", 12, p.live);
        error.setPadding(0, Ui.dp(ctx, 6), 0, 0);
        error.setVisibility(View.GONE);
        box.addView(error);

        ScrollView scroll = new ScrollView(ctx);
        scroll.addView(box);

        MaterialAlertDialogBuilder builder = new MaterialAlertDialogBuilder(ctx)
                .setTitle(existing == null ? "Add StreamBox source" : "Edit StreamBox source")
                .setView(scroll)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save", null);
        if (existing != null) builder.setNeutralButton("Remove", null);
        final AlertDialog dlg = builder.create();

        dlg.setOnShowListener(x -> {
            resizeForKeyboard(dlg);
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String name = nameInput.getText().toString().trim();
                String uri = SourceConfig.normalizeUri(linkInput.getText().toString());
                if (name.isEmpty()) {
                    error.setText("Enter a source name.");
                    error.setVisibility(View.VISIBLE);
                    nameInput.requestFocus();
                    return;
                }
                if (uri.isEmpty()) {
                    error.setText("Enter an http(s):// playlist URL, a streambox://open/… link or a 32-character token.");
                    error.setVisibility(View.VISIBLE);
                    linkInput.requestFocus();
                    return;
                }
                List<SourceConfig> list = new ArrayList<>(prefs.sources());
                for (SourceConfig s : list) {
                    if (existing != null && s.id.equals(existing.id)) continue;
                    if (s.uri.equalsIgnoreCase(uri)) {
                        error.setText("This playlist / StreamBox link is already in the source list.");
                        error.setVisibility(View.VISIBLE);
                        return;
                    }
                }
                List<SourceConfig> next = new ArrayList<>();
                if (existing == null) {
                    next.addAll(list);
                    SourceConfig added = new SourceConfig(uniqueId(name, list), name, uri);
                    next.add(added);
                    prefs.saveSources(next);
                    if (!prefs.activeSources().isEmpty()) {
                        List<String> active = new ArrayList<>(prefs.activeSources());
                        if (!active.contains(added.id)) active.add(added.id);
                        prefs.setActiveSources(active);
                    }
                } else {
                    for (SourceConfig s : list) {
                        if (s.id.equals(existing.id)) next.add(new SourceConfig(s.id, name, uri));
                        else next.add(s);
                    }
                    prefs.saveSources(next);
                }
                repo.refreshAll(null);
                dlg.dismiss();
                toast(ctx, existing == null ? "Source added — refreshing…" : "Source updated — refreshing…");
                if (onChanged != null) onChanged.run();
            });
            if (existing != null) {
                dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setTextColor(p.live);
                dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v ->
                        confirm(ctx, "Remove StreamBox source",
                                "Remove \"" + existing.name + "\"? Its channels will be removed from the merged catalogue.",
                                "Remove", () -> {
                                    List<SourceConfig> list = new ArrayList<>(prefs.sources());
                                    if (list.size() <= 1) {
                                        toast(ctx, "Keep at least one source");
                                        return;
                                    }
                                    List<SourceConfig> next = new ArrayList<>();
                                    for (SourceConfig s : list) {
                                        if (!s.id.equals(existing.id)) next.add(s);
                                    }
                                    prefs.saveSources(next);
                                    repo.refreshAll(null);
                                    dlg.dismiss();
                                    toast(ctx, "Source removed — refreshing…");
                                    if (onChanged != null) onChanged.run();
                                }));
            }
        });
        dlg.show();
    }

    /**
     * Free TV / StreamBox playlist field: paste a StreamBox share link, check
     * it with the resolver, then save it as the Main StreamBox source.
     */
    public static void freeTvLinkDialog(Context ctx, Prefs prefs, CatalogRepository repo, Done after) {
        Ui.Palette p = Ui.palette(ctx);
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(ctx, 20), Ui.dp(ctx, 8), Ui.dp(ctx, 20), Ui.dp(ctx, 4));

        TextView desc = Ui.text(ctx, "Paste an http(s) playlist URL (M3U / M3U8 / PHP / JSON), a "
                + "StreamBox share link (streambox://open/…) or its 32-character token. Saving checks "
                + "the link and stores it as the Main source.", 12, p.text2);
        desc.setLineSpacing(0, 1.08f);
        box.addView(desc);

        box.addView(fieldLabel(ctx, "FREE TV · PLAYLIST / STREAMBOX LINK", p));
        final EditText linkInput = editText(ctx, currentMainUri(prefs), "https://…m3u or streambox://open/…", false);
        linkInput.setMinLines(2);
        linkInput.setMaxLines(4);
        linkInput.setGravity(Gravity.TOP | Gravity.START);
        box.addView(linkInput);

        LinearLayout tools = new LinearLayout(ctx);
        tools.setOrientation(LinearLayout.HORIZONTAL);
        tools.setGravity(Gravity.CENTER_VERTICAL);
        tools.setPadding(0, Ui.dp(ctx, 4), 0, 0);
        final TextView paste = actionText(ctx, "Paste", p.accent);
        final TextView clear = actionText(ctx, "Clear", p.text2);
        tools.addView(paste);
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.leftMargin = Ui.dp(ctx, 6);
        tools.addView(clear, clp);
        box.addView(tools);

        final TextView status = Ui.text(ctx, "", 12, p.text2);
        status.setPadding(0, Ui.dp(ctx, 6), 0, 0);
        status.setVisibility(View.GONE);
        box.addView(status);
        final TextView error = Ui.text(ctx, "", 12, p.live);
        error.setPadding(0, Ui.dp(ctx, 6), 0, 0);
        error.setVisibility(View.GONE);
        box.addView(error);

        ScrollView scroll = new ScrollView(ctx);
        scroll.addView(box);

        final AlertDialog dlg = new MaterialAlertDialogBuilder(ctx)
                .setTitle("Free TV playlist link")
                .setView(scroll)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save", null)
                .create();

        dlg.setOnShowListener(x -> {
            resizeForKeyboard(dlg);
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            final Button save = dlg.getButton(AlertDialog.BUTTON_POSITIVE);
            save.setTextColor(p.accent);

            paste.setOnClickListener(v -> {
                String clip = readClipboard(ctx);
                if (clip == null || clip.trim().isEmpty()) {
                    toast(ctx, "Clipboard is empty");
                    return;
                }
                linkInput.setText(clip.trim());
                linkInput.setSelection(linkInput.getText().length());
                error.setVisibility(View.GONE);
            });
            clear.setOnClickListener(v -> {
                linkInput.setText("");
                linkInput.requestFocus();
                error.setVisibility(View.GONE);
            });
            save.setOnClickListener(v -> {
                final String uri = SourceConfig.normalizeUri(linkInput.getText().toString());
                if (uri.isEmpty()) {
                    error.setText("Enter an http(s):// playlist URL, a streambox://open/… link or a 32-character token.");
                    error.setVisibility(View.VISIBLE);
                    return;
                }
                error.setVisibility(View.GONE);
                save.setEnabled(false);
                save.setAlpha(0.5f);
                status.setText("Checking playlist link…");
                status.setVisibility(View.VISIBLE);
                final SourceConfig candidate = new SourceConfig(Sources.MAIN_ID, "JioTv Plus", uri);
                new Thread(() -> {
                    final CatalogRepository.Validation result = repo.validate(candidate);
                    new Handler(Looper.getMainLooper()).post(() -> {
                        if (!dlg.isShowing()) return;
                        save.setEnabled(true);
                        save.setAlpha(1f);
                        status.setVisibility(View.GONE);
                        // A syntactically valid StreamBox link is always saved. The
                        // resolver/provider can be briefly offline or rate-limited while
                        // a fresh ID is still valid; hard-blocking here made replacing an
                        // expired StreamBox ID appear to work only some of the time. The
                        // source now refreshes in the background and can be retried any time.
                        List<SourceConfig> list = new ArrayList<>(prefs.sources());
                        boolean found = false;
                        for (int i = 0; i < list.size(); i++) {
                            SourceConfig s = list.get(i);
                            if (s.id.equals(Sources.MAIN_ID)) {
                                list.set(i, new SourceConfig(s.id, s.name, uri));
                                found = true;
                                break;
                            }
                        }
                        if (!found) {
                            list.add(0, new SourceConfig(Sources.MAIN_ID, "JioTv Plus", uri));
                        }
                        prefs.saveSources(list);
                        List<String> active = new ArrayList<>(prefs.activeSources());
                        if (!active.isEmpty() && !active.contains(Sources.MAIN_ID)) {
                            active.add(0, Sources.MAIN_ID);
                            prefs.setActiveSources(active);
                        }
                        dlg.dismiss();
                        if (result.ok) {
                            toast(ctx, "Link saved to Main source ("
                                    + Ui.fmtCount(result.channels) + " channels)");
                        } else {
                            toast(ctx, "Link saved — feed check failed ("
                                    + (result.error.isEmpty() ? "provider unavailable" : result.error)
                                    + "). Refreshing…");
                        }
                        if (after != null) after.done();
                        repo.refreshAll((ok, message) -> {
                            if (after != null) after.done();
                            if (!ok && message != null && !message.isEmpty()) toast(ctx, message);
                        });
                    });
                }, "lucifer-link-validate").start();
            });
        });
        dlg.show();
    }

    private static String currentMainUri(Prefs prefs) {
        for (SourceConfig s : prefs.sources()) {
            if (s.id.equals(Sources.MAIN_ID)) return s.uri;
        }
        return Sources.DEFAULT_MAIN_URI;
    }

    private static String readClipboard(Context ctx) {
        try {
            ClipboardManager cm = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null || !cm.hasPrimaryClip()) return "";
            ClipData clip = cm.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return "";
            CharSequence text = clip.getItemAt(0).coerceToText(ctx);
            return text == null ? "" : text.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static TextView fieldLabel(Context ctx, String label, Ui.Palette p) {
        TextView t = Ui.text(ctx, label, 10, p.muted);
        t.setLetterSpacing(0.08f);
        t.setPadding(0, Ui.dp(ctx, 12), 0, Ui.dp(ctx, 5));
        return t;
    }

    private static void resizeForKeyboard(AlertDialog dlg) {
        Window w = dlg == null ? null : dlg.getWindow();
        if (w != null) w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }

    private static EditText editText(Context ctx, String value, String hint, boolean singleLine) {
        Ui.Palette p = Ui.palette(ctx);
        EditText e = new EditText(ctx);
        e.setText(value == null ? "" : value);
        e.setSelection(e.getText().length());
        e.setHint(hint);
        e.setTextColor(p.text);
        e.setHintTextColor(p.muted);
        e.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        e.setSingleLine(singleLine);
        int type = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS;
        if (!singleLine) type |= InputType.TYPE_TEXT_FLAG_MULTI_LINE;
        e.setInputType(type);
        e.setImeOptions(EditorInfo.IME_ACTION_DONE);
        int pad = Ui.dp(ctx, 12);
        e.setPadding(pad, pad, pad, pad);
        GradientDrawable bg = Ui.rounded(p.surface2, Ui.dp(ctx, 12));
        bg.setStroke(Math.max(1, Ui.dp(ctx, 1)), p.hair);
        e.setBackground(bg);
        return e;
    }

    private static TextView actionText(Context ctx, String label, int color) {
        TextView t = Ui.text(ctx, label, 12, color);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setPadding(Ui.dp(ctx, 10), Ui.dp(ctx, 8), Ui.dp(ctx, 10), Ui.dp(ctx, 8));
        t.setBackground(Ui.selectable(ctx));
        t.setClickable(true);
        t.setFocusable(true);
        return t;
    }

    private static String uniqueId(String name, List<SourceConfig> list) {
        String base = name == null ? "" : name.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (base.isEmpty()) base = "source";
        if (base.length() > 24) base = base.substring(0, 24).replaceAll("-+$", "");
        String id = base;
        int n = 2;
        while (idExists(id, list)) {
            id = base + "-" + n;
            n++;
        }
        return id;
    }

    private static boolean idExists(String id, List<SourceConfig> list) {
        for (SourceConfig s : list) if (s.id.equalsIgnoreCase(id)) return true;
        return false;
    }

    private static String maskLink(String uri) {
        if (Sources.isPlaylistUrl(uri)) {
            String s = uri == null ? "" : uri.trim();
            return s.length() <= 62 ? s : s.substring(0, 30) + "…" + s.substring(s.length() - 24);
        }
        String token = new SourceConfig("x", "x", uri).token();
        if (token.length() <= 4) return "streambox://open/…";
        return "streambox://open/…" + token.substring(token.length() - 4);
    }

    private static void toast(Context ctx, String message) {
        Activity a = Ui.activity(ctx);
        if (a != null) Ui.toast(a, message);
    }

    public static void languagePicker(Context c, Prefs prefs, CatalogRepository repo, Done after) {
        Ui.Palette p = Ui.palette(c);
        List<String> languages = repo.languages(prefs.activeSource());
        List<String> initial = prefs.languages();
        Set<String> selected = new LinkedHashSet<>(initial);
        boolean all = initial.isEmpty();

        BottomSheetDialog sheet = Sheets.create(c);
        LinearLayout root = Sheets.container(c, p, "Languages",
                "Select one or more languages. No selection means All Languages.");

        LinearLayout box = new LinearLayout(c);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(0, Ui.dp(c, 6), 0, 0);
        CheckBox master = new CheckBox(c);
        master.setText("All Languages");
        master.setTextColor(p.text);
        master.setChecked(all);
        box.addView(master);
        List<CheckBox> boxes = new ArrayList<>();
        for (String lang : languages) {
            CheckBox cb = new CheckBox(c);
            cb.setText(lang);
            cb.setTextColor(p.text);
            cb.setChecked(all || selected.contains(lang));
            cb.setTag(lang);
            boxes.add(cb);
            box.addView(cb);
        }
        master.setOnCheckedChangeListener((buttonView, checked) -> {
            Ui.haptic(buttonView);
            for (CheckBox cb : boxes) cb.setChecked(checked);
        });
        for (CheckBox cb : boxes) {
            cb.setOnCheckedChangeListener((buttonView, checked) -> {
                Ui.haptic(buttonView);
                boolean allChecked = true;
                for (CheckBox x : boxes) if (!x.isChecked()) allChecked = false;
                master.setOnCheckedChangeListener(null);
                master.setChecked(allChecked);
                master.setOnCheckedChangeListener((bv, v) -> {
                    for (CheckBox x : boxes) x.setChecked(v);
                });
            });
        }
        ScrollView scroll = new ScrollView(c);
        scroll.addView(box);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Math.min(Ui.dp(c, 360), c.getResources().getDisplayMetrics().heightPixels * 45 / 100));
        root.addView(scroll, slp);

        LinearLayout buttons = new LinearLayout(c);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setPadding(0, Ui.dp(c, 10), 0, 0);
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        buttons.addView(Sheets.action(c, p, "Cancel", false, v -> sheet.dismiss()), blp);
        LinearLayout.LayoutParams blp2 = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        blp2.setMargins(Ui.dp(c, 10), 0, 0, 0);
        buttons.addView(Sheets.action(c, p, "OK", true, v -> {
            List<String> out = new ArrayList<>();
            if (!master.isChecked()) {
                for (CheckBox cb : boxes) if (cb.isChecked()) out.add(String.valueOf(cb.getTag()));
            }
            prefs.setLanguages(out);
            sheet.dismiss();
            if (after != null) after.done();
        }), blp2);
        root.addView(buttons);
        sheet.setContentView(root);
        sheet.show();
    }

    public static void options(Context c, String title, String[] items, int selected, Pick pick) {
        Ui.Palette p = Ui.palette(c);
        BottomSheetDialog sheet = Sheets.create(c);
        LinearLayout root = Sheets.container(c, p, title, null);
        ScrollView scroll = new ScrollView(c);
        LinearLayout list = new LinearLayout(c);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(0, Ui.dp(c, 8), 0, 0);
        for (int i = 0; i < items.length; i++) {
            final int idx = i;
            list.addView(Sheets.row(c, p, items[i], null, i == selected, true, v -> {
                sheet.dismiss();
                if (pick != null) pick.pick(idx);
            }), Sheets.rowLp(c));
        }
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        sheet.setContentView(root);
        sheet.show();
    }

    /** Clean action list without radio buttons (player More menu, secondary popups). */
    public static void actions(Context c, String title, String[] items, Pick pick) {
        Ui.Palette p = Ui.palette(c);
        BottomSheetDialog sheet = Sheets.create(c);
        LinearLayout root = Sheets.container(c, p, title, null);
        ScrollView scroll = new ScrollView(c);
        LinearLayout list = new LinearLayout(c);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(0, Ui.dp(c, 8), 0, 0);
        for (int i = 0; i < items.length; i++) {
            final int idx = i;
            list.addView(Sheets.row(c, p, items[i], null, false, false, v -> {
                sheet.dismiss();
                if (pick != null) pick.pick(idx);
            }), Sheets.rowLp(c));
        }
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        sheet.setContentView(root);
        sheet.show();
    }

    private static LinearLayout switchRow(Context c, Ui.Palette p, String label, boolean checked, IosSwitch.OnCheckedChangeListener onChange) {
        LinearLayout row = new LinearLayout(c);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(c, 14), Ui.dp(c, 10), Ui.dp(c, 12), Ui.dp(c, 10));
        TextView t = Ui.text(c, label, 14, p.text);
        row.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        IosSwitch sw = new IosSwitch(c);
        sw.setChecked(checked);
        sw.setContentDescription(label);
        sw.setOnCheckedChangeListener(onChange);
        row.addView(sw);
        row.setOnClickListener(v -> sw.toggle());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, Ui.dp(c, 2), 0, Ui.dp(c, 2));
        row.setLayoutParams(lp);
        return row;
    }

    private static LinearLayout sheetList(Context c, BottomSheetDialog sheet, Ui.Palette p, String title) {
        LinearLayout root = Sheets.container(c, p, title, null);
        LinearLayout list = new LinearLayout(c);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(0, Ui.dp(c, 8), 0, 0);
        ScrollView scroll = new ScrollView(c);
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        sheet.setContentView(root);
        return list;
    }

    public static void playbackSettings(Context c, Prefs prefs, Runnable after) {
        int[] buffers = {15, 30, 45, 60};
        String[] bufferLabels = {
                "Buffer 15s  -  Data saver",
                "Buffer 30s  -  Balanced (default)",
                "Buffer 45s  -  Smooth",
                "Buffer 60s  -  Maximum",
        };
        Ui.Palette p = Ui.palette(c);
        BottomSheetDialog sheet = Sheets.create(c);
        LinearLayout list = sheetList(c, sheet, p, "Playback & buffer");
        list.addView(switchRow(c, p, "Auto-reconnect on network drop", prefs.autoReconnect(), (v, on) -> {
            prefs.setAutoReconnect(on);
            Ui.toast(c, on ? "Auto-reconnect on" : "Auto-reconnect off");
            if (after != null) after.run();
        }));
        for (int i = 0; i < buffers.length; i++) {
            final int sec = buffers[i];
            list.addView(Sheets.row(c, p, bufferLabels[i], null, prefs.bufferSeconds() == sec, true, v -> {
                prefs.setBufferSeconds(sec);
                Ui.toast(c, "Player buffer: " + sec + "s");
                sheet.dismiss();
                if (after != null) after.run();
            }), Sheets.rowLp(c));
        }
        list.addView(switchRow(c, p, "Picture-in-Picture when leaving app", prefs.pipEnabled(), (v, on) -> {
            prefs.setPipEnabled(on);
            Ui.toast(c, on ? "Picture-in-Picture on" : "Picture-in-Picture off");
            if (after != null) after.run();
        }));
        sheet.show();
    }

    /** Settings → Playback → Player engine: Auto / Media3 / real libmpv + fallback + diagnostics. */
    public static void playerEngine(Context c, final Prefs prefs, final Runnable after) {
        final boolean mpvOk = MpvSupport.isAvailable(c);
        Ui.Palette p = Ui.palette(c);
        BottomSheetDialog sheet = Sheets.create(c);
        LinearLayout list = sheetList(c, sheet, p, "Player engine");
        String[] labels = {
                "Auto  -  Media3 preferred, mpv only as fallback",
                "Media3  -  ExoPlayer (HLS, DASH, ClearKey)",
                mpvOk ? "mpv  -  libmpv native player (HLS, MP4/MKV/WebM)" : "mpv  -  not available: " + MpvSupport.reason(c),
        };
        int selected = "media3".equals(prefs.playerEngine()) ? 1 : ("mpv".equals(prefs.playerEngine()) && mpvOk ? 2 : 0);
        for (int i = 0; i < labels.length; i++) {
            final int idx = i;
            list.addView(Sheets.row(c, p, labels[i], null, idx == selected, true, v -> {
                if (idx == 2 && !mpvOk) {
                    Ui.toast(c, "mpv is not available: " + MpvSupport.reason(c));
                    return;
                }
                prefs.setPlayerEngine(idx == 0 ? "auto" : (idx == 1 ? "media3" : "mpv"));
                Ui.toast(c, "Player engine: " + (idx == 0 ? "Auto" : (idx == 1 ? "Media3" : "mpv")));
                sheet.dismiss();
                if (after != null) after.run();
            }), Sheets.rowLp(c));
        }
        list.addView(switchRow(c, p, "Auto-fallback between engines", prefs.playerAutoFallback(), (v, on) -> {
            prefs.setPlayerAutoFallback(on);
            Ui.toast(c, on ? "Auto-fallback on" : "Auto-fallback off");
            if (after != null) after.run();
        }));
        list.addView(Sheets.row(c, p, "Engine diagnostics", null, false, false, v -> {
            sheet.dismiss();
            engineDiagnostics(c, prefs);
            if (after != null) after.run();
        }), Sheets.rowLp(c));
        list.addView(Sheets.row(c, p, "Troubleshooting", null, false, false, v -> {
            sheet.dismiss();
            troubleshooting(c);
            if (after != null) after.run();
        }), Sheets.rowLp(c));
        sheet.show();
    }

    public static void playerGestures(Context c, final Prefs prefs, final Runnable after) {
        Ui.Palette p = Ui.palette(c);
        BottomSheetDialog sheet = Sheets.create(c);
        LinearLayout list = sheetList(c, sheet, p, "Player gestures");
        list.addView(switchRow(c, p, "Double-tap left/right seek ±10s", prefs.gestureDoubleTap(), (v, on) -> {
            prefs.setGestureDoubleTap(on);
            Ui.toast(c, on ? "Double-tap seek on" : "Double-tap seek off");
            if (after != null) after.run();
        }));
        list.addView(switchRow(c, p, "Vertical swipe (left brightness / right volume)", prefs.gestureVertical(), (v, on) -> {
            prefs.setGestureVertical(on);
            Ui.toast(c, on ? "Vertical swipe on" : "Vertical swipe off");
            if (after != null) after.run();
        }));
        list.addView(switchRow(c, p, "Horizontal swipe left/right seek", prefs.gestureSeekHorizontal(), (v, on) -> {
            prefs.setGestureSeekHorizontal(on);
            Ui.toast(c, on ? "Swipe seek on" : "Swipe seek off");
            if (after != null) after.run();
        }));
        sheet.show();
    }

    public static void engineDiagnostics(Context c, Prefs prefs) {
        boolean mpvOk = MpvSupport.isAvailable(c);
        StringBuilder sb = new StringBuilder();
        sb.append("Requested engine: ").append(engineLabel(prefs.playerEngine())).append("\n");
        sb.append("Auto-fallback: ").append(prefs.playerAutoFallback() ? "ON" : "OFF").append("\n");
        String last = prefs.playerLastEngine();
        sb.append("Last used engine: ").append(last.isEmpty() ? "—" : last).append("\n");
        sb.append("Media3: ExoPlayer 1.4.1 (HLS, DASH, ClearKey, StreamBox headers)\n");
        sb.append("mpv library: libmpv-android 0.5.1 AAR · ABIs arm64-v8a, armeabi-v7a, x86, x86_64\n");
        sb.append("mpv on this device: ").append(mpvOk ? "available" : "not available — " + MpvSupport.reason(c)).append("\n");
        sb.append("Device: Android ").append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT)
                .append(") · ").append(MpvSupport.abiSummary()).append("\n");
        sb.append("Buffer: ").append(prefs.bufferSeconds()).append("s · Auto-reconnect: ")
                .append(prefs.autoReconnect() ? "ON" : "OFF");
        new MaterialAlertDialogBuilder(c)
                .setTitle("Engine diagnostics")
                .setMessage(sb.toString())
                .setPositiveButton("Close", null)
                .setNeutralButton("Troubleshooting", (d, w) -> troubleshooting(c))
                .show();
    }

    public static void troubleshooting(Context c) {
        String msg = "• Auto prefers Media3 (ExoPlayer) for every stream. mpv is tried only when Media3 fails to decode/parse an eligible non-DRM stream.\n\n"
                + "• mpv cannot play DASH or ClearKey streams; AstraX uses Media3 for those automatically when auto-fallback is ON.\n\n"
                + "• mpv requires Android 8.0 or newer.\n\n"
                + "• Switching engine while playing restarts the same source from the last position.\n\n"
                + "• Network drops are retried by Auto-reconnect; failing sources fail over to the next StreamBox source.\n\n"
                + "• For HTTP/DNS/DRM details open Settings → Diagnostics.";
        new MaterialAlertDialogBuilder(c)
                .setTitle("Player troubleshooting")
                .setMessage(msg)
                .setPositiveButton("Close", null)
                .show();
    }

    private static String engineLabel(String pref) {
        if ("mpv".equals(pref)) return "mpv (libmpv)";
        if ("media3".equals(pref)) return "Media3 (ExoPlayer)";
        return "Auto (Media3 → mpv fallback)";
    }

    public interface IdsPick { void done(java.util.List<String> ids); }

    /**
     * Searchable multi-select channel picker used for folders, custom groups
     * and hidden channels. Shows up to 80 matches at a time.
     */
    public static void multiChannelPicker(Context c, final String title, final String message,
                                          final List<Channel> channels, final List<String> selectedIds,
                                          final IdsPick pick) {
        Ui.Palette p = Ui.palette(c);
        final java.util.LinkedHashSet<String> selected = new java.util.LinkedHashSet<>();
        if (selectedIds != null) selected.addAll(selectedIds);
        LinearLayout root = new LinearLayout(c);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(Ui.dp(c, 18), Ui.dp(c, 8), Ui.dp(c, 18), Ui.dp(c, 6));
        if (message != null && !message.isEmpty()) {
            TextView msg = Ui.text(c, message, 12, p.text2);
            msg.setPadding(0, 0, 0, Ui.dp(c, 8));
            root.addView(msg);
        }
        final EditText filter = new EditText(c);
        filter.setSingleLine(true);
        filter.setHint("Filter channels…");
        filter.setHintTextColor(p.muted);
        filter.setTextColor(p.text);
        filter.setTextSize(14);
        filter.setBackground(Ui.surface(c, Ui.dp(c, 12)));
        filter.setPadding(Ui.dp(c, 12), Ui.dp(c, 8), Ui.dp(c, 12), Ui.dp(c, 8));
        root.addView(filter, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        final TextView hint = Ui.text(c, "", 11, p.muted);
        hint.setPadding(Ui.dp(c, 4), Ui.dp(c, 6), Ui.dp(c, 4), Ui.dp(c, 4));
        root.addView(hint);
        ScrollView scroll = new ScrollView(c);
        final LinearLayout list = new LinearLayout(c);
        list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(c, 350));
        root.addView(scroll, slp);

        final List<Channel> sorted = new ArrayList<>(channels == null ? Collections.emptyList() : channels);
        Collections.sort(sorted, (a, b) -> a.name.compareToIgnoreCase(b.name));

        final Runnable render = new Runnable() {
            @Override public void run() {
                list.removeAllViews();
                String q = filter.getText() == null ? "" : filter.getText().toString().trim().toLowerCase(Locale.ROOT);
                String[] toks = q.isEmpty() ? new String[0] : q.split("\\s+");
                List<Channel> matched = new ArrayList<>();
                for (Channel ch : sorted) {
                    if (toks.length > 0) {
                        String hay = (ch.name + " " + ch.category + " " + ch.language + " " + ChannelMeta.countryOf(ch)).toLowerCase(Locale.ROOT);
                        boolean ok = true;
                        for (String t : toks) if (!hay.contains(t)) { ok = false; break; }
                        if (!ok) continue;
                    }
                    matched.add(ch);
                }
                int shown = Math.min(80, matched.size());
                hint.setText("Showing " + shown + " of " + matched.size() + " · selected " + selected.size()
                        + (matched.size() > shown ? " · type to narrow the list" : ""));
                if (matched.isEmpty()) {
                    TextView none = Ui.text(c, "No channels match this filter.", 13, p.muted);
                    none.setPadding(Ui.dp(c, 8), Ui.dp(c, 16), Ui.dp(c, 8), Ui.dp(c, 16));
                    list.addView(none);
                    return;
                }
                for (int i = 0; i < shown; i++) {
                    final Channel ch = matched.get(i);
                    CheckBox cb = new CheckBox(c);
                    cb.setText(ch.name + "  ·  " + ChannelMeta.countryOf(ch) + "  ·  " + ChannelMeta.qualityOf(ch)
                            + (ChannelMeta.isVod(ch) ? "  ·  VOD" : ""));
                    cb.setTextColor(p.text);
                    cb.setTextSize(14);
                    cb.setChecked(selected.contains(ch.id));
                    cb.setPadding(Ui.dp(c, 4), Ui.dp(c, 3), Ui.dp(c, 4), Ui.dp(c, 3));
                    cb.setOnCheckedChangeListener((buttonView, isChecked) -> {
                        if (isChecked) selected.add(ch.id); else selected.remove(ch.id);
                        hint.setText("Showing " + shown + " of " + matched.size() + " · selected " + selected.size()
                                + (matched.size() > shown ? " · type to narrow the list" : ""));
                    });
                    list.addView(cb);
                }
            }
        };
        filter.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { render.run(); }
            @Override public void afterTextChanged(Editable s) {}
        });
        render.run();
        AlertDialog dlg = new MaterialAlertDialogBuilder(c)
                .setTitle(title)
                .setView(root)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Apply", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                dlg.dismiss();
                if (pick != null) pick.done(new ArrayList<>(selected));
            });
        });
        dlg.show();
    }

    public static void confirm(Context c, String title, String message, String positive, Runnable action) {
        Ui.Palette p = Ui.palette(c);
        AlertDialog dlg = new MaterialAlertDialogBuilder(c)
                .setTitle(title)
                .setMessage(message)
                .setNegativeButton("Cancel", null)
                .setPositiveButton(positive, (d, w) -> { if (action != null) action.run(); })
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
        });
        dlg.show();
    }

    public static void about(Context c, Prefs prefs, CatalogRepository repo) {
        Ui.Palette p = Ui.palette(c);
        int sourcesOk = 0;
        for (CatalogRepository.SourceState s : repo.sources()) if (s.ok()) sourcesOk++;
        String text = "LUCIFER ASTRAX\n"
                + "Version " + com.luciferopensource.iptv.BuildConfig.VERSION_NAME + "\n\n"
                + "Premium open-source IPTV for Android.\n\n"
                + "Channels: " + Ui.fmtCount(repo.channels().size()) + "\n"
                + "Sources: " + sourcesOk + " / " + Sources.ALL.size() + " available\n"
                + "Data location: app-private storage\n"
                + "Playback: AndroidX Media3 / ExoPlayer\n\n"
                + "Original channel logos and stream references remain the property of their providers. "
                + "This app does not bypass DRM or provider authentication. Some DASH/Widevine channels "
                + "may be unavailable on devices without the required CDM.";
        AlertDialog dlg = new MaterialAlertDialogBuilder(c)
                .setTitle("About")
                .setMessage(text)
                .setPositiveButton("Close", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
        });
        dlg.show();
    }

    private static String healthWhen(long ms) {
        if (ms <= 0) return "never";
        long d = System.currentTimeMillis() - ms;
        if (d < 0) d = 0;
        if (d < 60000L) return "just now";
        if (d < 3600000L) return (d / 60000L) + "m ago";
        if (d < 86400000L) return (d / 3600000L) + "h ago";
        return new java.text.SimpleDateFormat("d MMM, HH:mm", java.util.Locale.US).format(new java.util.Date(ms));
    }

    private static String healthBadge(CatalogRepository.SourceState st) {
        if (st == null) return "UNKNOWN";
        if (st.expired) return "EXPIRED ID";
        if (!st.error.isEmpty()) return "OFFLINE";
        if (st.latencyMs > 1500) return "SLOW";
        return "HEALTHY";
    }

    private static TextView expiryPill(Context c, LinkExpiry.Pill pill, Ui.Palette p) {
        int fg = "good".equals(pill.status) ? p.accent2 : ("soon".equals(pill.status) ? p.star : ("bad".equals(pill.status) ? p.live : p.text2));
        TextView t = Ui.text(c, pill.text, 11, fg);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setSingleLine(true);
        t.setGravity(Gravity.CENTER);
        t.setPadding(Ui.dp(c, 10), Ui.dp(c, 3), Ui.dp(c, 10), Ui.dp(c, 3));
        t.setBackground(Ui.rounded(Ui.blend(p.surface2, fg, 0.22f), Ui.dp(c, 20)));
        return t;
    }

    /** Source health dashboard: latency, channel count, last success and expired-ID detection. */
    public static void sourceHealth(final Context c, final Prefs prefs, final CatalogRepository repo, final Done after) {
        final Ui.Palette p = Ui.palette(c);
        LinearLayout box = new LinearLayout(c);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(c, 20), Ui.dp(c, 8), Ui.dp(c, 20), Ui.dp(c, 8));
        final TextView hint = Ui.text(c, "Latency, channel count, link token expiry, last success and expired StreamBox ID detection. Use Replace ID when a source is expired or failing.", 12, p.text2);
        hint.setLineSpacing(0, 1.08f);
        box.addView(hint);
        final LinearLayout listBox = new LinearLayout(c);
        listBox.setOrientation(LinearLayout.VERTICAL);
        listBox.setPadding(0, Ui.dp(c, 6), 0, 0);
        box.addView(listBox);
        ScrollView scroll = new ScrollView(c);
        scroll.addView(box);

        final AlertDialog dlg = new MaterialAlertDialogBuilder(c)
                .setTitle("Source health")
                .setView(scroll)
                .setNegativeButton("Close", null)
                .setNeutralButton("Refresh", null)
                .setPositiveButton("Replace StreamBox ID", null)
                .create();
        final Runnable[] renderRef = new Runnable[1];
        renderRef[0] = () -> {
            listBox.removeAllViews();
            List<CatalogRepository.SourceState> states = repo.sources();
            for (final CatalogRepository.SourceState st : states) {
                LinearLayout card = new LinearLayout(c);
                card.setOrientation(LinearLayout.VERTICAL);
                card.setPadding(Ui.dp(c, 12), Ui.dp(c, 10), Ui.dp(c, 12), Ui.dp(c, 10));
                float rr = Ui.dp(c, 14);
                card.setBackground(Ui.surface(c, rr));
                LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                clp.setMargins(0, 0, 0, Ui.dp(c, 8));
                card.setLayoutParams(clp);

                LinearLayout top = new LinearLayout(c);
                top.setOrientation(LinearLayout.HORIZONTAL);
                top.setGravity(Gravity.CENTER_VERTICAL);
                TextView name = Ui.text(c, st.name, 15, p.text);
                name.setTypeface(name.getTypeface(), Typeface.BOLD);
                top.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
                TextView badge = Ui.text(c, healthBadge(st), 11, st.expired ? p.live : (st.error.isEmpty() ? p.accent2 : p.star));
                badge.setTypeface(badge.getTypeface(), Typeface.BOLD);
                top.addView(badge);
                card.addView(top);

                String latency = st.latencyMs >= 0 ? st.latencyMs + " ms" : "—";
                TextView stats = Ui.text(c, "Latency: " + latency + "  ·  Channels: " + Ui.fmtCount(st.count)
                        + "\nLast success: " + healthWhen(st.lastSuccess), 12, p.text2);
                stats.setLineSpacing(0, 1.08f);
                stats.setPadding(0, Ui.dp(c, 4), 0, 0);
                card.addView(stats);
                SourceConfig cfgE = Sources.byId(st.id);
                boolean tokenSrc = LinkExpiry.isTokenUri(cfgE == null ? "" : cfgE.uri);
                LinkExpiry.Info directInfo = cfgE != null ? LinkExpiry.infoText(cfgE.uri) : null;
                LinkExpiry.Pill pill = LinkExpiry.pill(st.expiry, directInfo, tokenSrc);
                String expTxt = LinkExpiry.summaryText(st.expiry, tokenSrc);
                int expClr = p.text2;
                if (!tokenSrc && (st.expiry == null || st.expiry.total <= 0) && directInfo != null && directInfo.present()) {
                    expTxt = ("expired".equals(directInfo.status) ? "\u26a0 " : "\u23f1 ") + directInfo.text;
                }
                if (st.expiry != null) {
                    String es = st.expiry.status();
                    if ("expired".equals(es)) expClr = p.live; else if ("soon".equals(es)) expClr = p.star;
                } else if ("bad".equals(pill.status)) expClr = p.live;
                else if ("soon".equals(pill.status)) expClr = p.star;
                else if ("good".equals(pill.status)) expClr = p.accent2;
                TextView pillView = expiryPill(c, pill, p);
                LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                plp.topMargin = Ui.dp(c, 7);
                card.addView(pillView, plp);
                TextView exp = Ui.text(c, expTxt, 12, expClr);
                exp.setPadding(0, Ui.dp(c, 5), 0, 0);
                exp.setLineSpacing(0, 1.08f);
                card.addView(exp);
                if (!st.error.isEmpty()) {
                    TextView err = Ui.text(c, (st.expired ? "Expired / rejected: " : "Last error: ") + st.error, 12, p.live);
                    err.setPadding(0, Ui.dp(c, 4), 0, 0);
                    card.addView(err);
                }
                LinearLayout actions = new LinearLayout(c);
                actions.setOrientation(LinearLayout.HORIZONTAL);
                actions.setGravity(Gravity.END);
                if ("bad".equals(pill.status) || "soon".equals(pill.status)) {
                    TextView refresh = actionText(c, "Refresh tokens", p.accent);
                    refresh.setPadding(Ui.dp(c, 6), Ui.dp(c, 6), Ui.dp(c, 8), Ui.dp(c, 2));
                    refresh.setOnClickListener(v -> {
                        if (repo.isLoading()) { toast(c, "Already checking sources…"); return; }
                        toast(c, "Refreshing tokens…");
                        repo.refreshAll((ok, msg) -> {
                            toast(c, ok ? "Tokens refreshed" : (msg.isEmpty() ? "No source could be refreshed" : msg));
                            try { renderRef[0].run(); } catch (Exception ignored) { }
                            if (after != null) after.done();
                        });
                    });
                    actions.addView(refresh);
                }
                TextView replace = actionText(c, "Replace ID", p.accent);
                replace.setPadding(Ui.dp(c, 10), Ui.dp(c, 6), 0, Ui.dp(c, 2));
                replace.setOnClickListener(v -> {
                    SourceConfig cfg = Sources.byId(st.id);
                    if (cfg != null) replaceSourceDialog(c, prefs, repo, cfg, () -> {
                        renderRef[0].run();
                        if (after != null) after.done();
                    });
                });
                actions.addView(replace);
                LinearLayout.LayoutParams alp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                alp.topMargin = Ui.dp(c, 4);
                card.addView(actions, alp);
                listBox.addView(card);
            }
            Ui.applyTypography(listBox);
            String sum = "Last checked: " + healthWhen(repo.lastUpdated());
            hint.setText("Latency, channel count, link token expiry, last success and expired StreamBox ID detection. " + sum);
        };
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener(v -> dlg.dismiss());
            dlg.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v -> {
                if (repo.isLoading()) { toast(c, "Already checking sources…"); return; }
                toast(c, "Checking source health…");
                renderRef[0].run();
                repo.refreshAll((ok, msg) -> {
                    toast(c, ok ? "Source health updated" : (msg.isEmpty() ? "No source could be refreshed" : msg));
                    renderRef[0].run();
                    if (after != null) after.done();
                });
            });
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                dlg.dismiss();
                sourceManager(c, prefs, repo, after);
            });
        });
        renderRef[0].run();
        dlg.show();
        if (!repo.isLoading() && (repo.lastUpdated() == 0L
                || System.currentTimeMillis() - repo.lastUpdated() > 2 * 60 * 1000L)) {
            hint.setText("Checking source health…");
            repo.refreshAll((ok, msg) -> {
                try { renderRef[0].run(); } catch (Exception ignored) { }
                if (after != null) after.done();
            });
        }
    }

    public static void status(Context c, CatalogRepository repo) {
        status(c, null, repo, null);
    }

    public static void status(Context c, Prefs prefs, CatalogRepository repo, Done after) {
        if (prefs != null) { sourceHealth(c, prefs, repo, after); return; }
        Ui.Palette p = Ui.palette(c);
        StringBuilder b = new StringBuilder();
        for (CatalogRepository.SourceState s : repo.sources()) {
            b.append(s.name).append(": ");
            if (s.error.isEmpty()) b.append(Ui.fmtCount(s.count)).append(" channels");
            else b.append(s.error);
            b.append('\n');
        }
        AlertDialog dlg = new MaterialAlertDialogBuilder(c)
                .setTitle("StreamBox source status")
                .setMessage(b.toString().trim())
                .setPositiveButton("Close", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
        });
        dlg.show();
    }

    /** Shortcut: replace only the playlist URL / StreamBox link of an existing source. */
    public static void replaceSourceDialog(final Context ctx, final Prefs prefs, final CatalogRepository repo,
                                           final SourceConfig existing, final Runnable onChanged) {
        final Ui.Palette p = Ui.palette(ctx);
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(ctx, 20), Ui.dp(ctx, 8), Ui.dp(ctx, 20), Ui.dp(ctx, 4));
        TextView hint = Ui.text(ctx, "Paste a new http(s) playlist URL, a streambox://open/ link or its 32-character token for \""
                + existing.name + "\". The source name and position stay the same; its channels refresh immediately.", 12, p.text2);
        hint.setLineSpacing(0, 1.08f);
        box.addView(hint);
        box.addView(fieldLabel(ctx, "NEW PLAYLIST URL / STREAMBOX LINK", p));
        final EditText input = editText(ctx, existing.uri, "https://… .m3u | .m3u8 | .php or streambox://open/…", false);
        box.addView(input);
        final TextView error = Ui.text(ctx, "", 12, p.live);
        error.setVisibility(View.GONE);
        error.setPadding(0, Ui.dp(ctx, 6), 0, 0);
        box.addView(error);
        ScrollView scroll = new ScrollView(ctx);
        scroll.addView(box);
        final AlertDialog dlg = new MaterialAlertDialogBuilder(ctx)
                .setTitle("Replace source link")
                .setView(scroll)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Replace link", null)
                .create();
        dlg.setOnShowListener(x -> {
            resizeForKeyboard(dlg);
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String uri = SourceConfig.normalizeUri(input.getText().toString());
                if (uri.isEmpty()) {
                    error.setText("Enter an http(s):// playlist URL, a streambox://open/… link or a 32-character token.");
                    error.setVisibility(View.VISIBLE);
                    input.requestFocus();
                    return;
                }
                List<SourceConfig> list = new ArrayList<>(prefs.sources());
                for (SourceConfig s : list) {
                    if (!s.id.equals(existing.id) && s.uri.equalsIgnoreCase(uri)) {
                        error.setText("This link is already used by \"" + s.name + "\".");
                        error.setVisibility(View.VISIBLE);
                        return;
                    }
                }
                List<SourceConfig> next = new ArrayList<>();
                for (SourceConfig s : list) {
                    next.add(s.id.equals(existing.id) ? new SourceConfig(s.id, s.name, uri) : s);
                }
                prefs.saveSources(next);
                repo.refreshAll(null);
                dlg.dismiss();
                toast(ctx, "Source link replaced — refreshing…");
                if (onChanged != null) onChanged.run();
            });
        });
        dlg.show();
    }

    /** Asks for the 4-digit parent PIN (Kids Mode exit, restricted channels, locked settings). */
    public static void requireParentPin(final Context ctx, final Prefs prefs, final String title,
                                        final String message, final Runnable onOk) {
        if (!prefs.hasParentPin()) { onOk.run(); return; }
        Ui.Palette p = Ui.palette(ctx);
        LinearLayout box = new LinearLayout(ctx);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(ctx, 22), Ui.dp(ctx, 8), Ui.dp(ctx, 22), Ui.dp(ctx, 4));
        TextView msg = Ui.text(ctx, message == null || message.isEmpty() ? "Enter parent PIN" : message, 13, p.text2);
        msg.setPadding(0, 0, 0, Ui.dp(ctx, 10));
        box.addView(msg);
        final EditText input = new EditText(ctx);
        input.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        input.setFilters(new android.text.InputFilter[]{ new android.text.InputFilter.LengthFilter(4) });
        input.setHint("4-digit PIN");
        input.setHintTextColor(p.muted);
        input.setTextColor(p.text);
        input.setGravity(Gravity.CENTER);
        input.setTextSize(24);
        box.addView(input, new LinearLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(ctx, 54)));
        final TextView err = Ui.text(ctx, "", 12, 0xFFFF6B81);
        err.setPadding(0, Ui.dp(ctx, 6), 0, 0);
        box.addView(err);
        AlertDialog dlg = new MaterialAlertDialogBuilder(ctx)
                .setTitle(title == null || title.isEmpty() ? "Parent PIN required" : title)
                .setView(box)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("OK", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String pin = input.getText().toString().trim();
                if (!prefs.verifyParentPin(pin)) {
                    err.setText(com.luciferopensource.iptv.data.I18n.t(ctx, "Incorrect PIN"));
                    input.setText("");
                    input.requestFocus();
                    return;
                }
                dlg.dismiss();
                if (onOk != null) onOk.run();
            });
        });
        dlg.show();
    }


    /** Shown when Wi-Fi only blocks playback on mobile data. */
    public static void wifiOnlyDialog(final android.app.Activity activity, final Prefs prefs, final Runnable afterDisable) {
        if (activity == null || activity.isFinishing()) return;
        new MaterialAlertDialogBuilder(activity)
                .setTitle(I18n.t(activity, "Wi-Fi only is on"))
                .setMessage(I18n.t(activity, "Playback is blocked on mobile data. Connect to Wi-Fi, open Wi-Fi settings, or turn off Wi-Fi only."))
                .setNegativeButton(I18n.t(activity, "Cancel"), null)
                .setNeutralButton(I18n.t(activity, "Turn off Wi-Fi only"), (d, w) -> {
                    prefs.setWifiOnly(false);
                    if (afterDisable != null) afterDisable.run();
                })
                .setPositiveButton(I18n.t(activity, "Wi-Fi settings"), (d, w) -> {
                    try { activity.startActivity(new android.content.Intent(android.provider.Settings.ACTION_WIFI_SETTINGS)); } catch (Exception ignored) { }
                })
                .show();
    }

}
