package com.luciferopensource.iptv;

import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputFilter;
import android.text.InputType;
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
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.SourceConfig;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.IosSwitch;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Parental lock: 4-digit PIN, adult content filter, locked categories and sources for Kids Mode. */
public class ParentalActivity extends BaseActivity {
    private LinearLayout content;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 8));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 6), 0, 0, 0);
        TextView title = Ui.text(this, "Parental lock & Kids Mode", 21, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "PIN, adult categories and blocked sources", 11, ui.muted);
        titles.addView(title);
        titles.addView(sub);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(header);

        ScrollView scroll = new ScrollView(this);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 90));
        scroll.addView(content, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, SettingsActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        rebuild();
    }

    @Override
    protected void onResume() {
        super.onResume();
        rebuild();
    }

    private void section(String label) {
        TextView t = Ui.text(this, label.toUpperCase(), 10, ui.muted);
        t.setLetterSpacing(0.1f);
        t.setPadding(Ui.dp(this, 8), Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 6));
        content.addView(t);
    }

    private void rebuild() {
        if (content == null) return;
        content.removeAllViews();
        boolean hasPin = prefs.hasParentPin();
        boolean enabled = prefs.parentalEnabled();

        // Status banner
        LinearLayout banner = new LinearLayout(this);
        banner.setOrientation(LinearLayout.VERTICAL);
        banner.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 12));
        banner.setBackground(Ui.rounded(hasPin && enabled ? 0x337C5CFF : 0x22FFFFFF, Ui.dp(this, 16)));
        TextView bt = Ui.text(this, hasPin ? (enabled ? "Parental lock enabled" : "Parental lock is off") : "Set a 4-digit parent PIN", 15, ui.text);
        bt.setTypeface(bt.getTypeface(), Typeface.BOLD);
        TextView bd = Ui.text(this, hasPin
                ? "Leaving Kids Mode and opening restricted channels/settings asks for this PIN."
                : "Create a PIN first, then choose which adult content, categories and sources are hidden in Kids Mode.", 12, ui.text2);
        banner.addView(bt);
        banner.addView(bd);
        content.addView(banner);

        section("Security");
        content.addView(row("Parent PIN", hasPin ? I18n.t(this, "PIN set") : I18n.t(this, "Set a 4-digit parent PIN"), v -> {
            if (prefs.hasParentPin()) {
                Dialogs.requireParentPin(this, prefs, "Enter parent PIN", "", () -> promptNewPin());
            } else promptNewPin();
        }));
        content.addView(toggleRow("Enable Parental Lock", "Require PIN to leave Kids Mode and open blocked items", hasPin && enabled, () -> prefs.hasParentPin() && prefs.parentalEnabled(), v -> {
            if (prefs.parentalEnabled()) {
                prefs.setParentalEnabled(false);
                rebuild();
            } else if (!prefs.hasParentPin()) {
                promptNewPin();
            } else {
                prefs.setParentalEnabled(true);
                rebuild();
            }
        }));
        if (hasPin) {
            content.addView(row("Remove parent PIN", "Delete the PIN and turn parental lock off", v -> {
                Dialogs.requireParentPin(this, prefs, "Enter parent PIN", "", () -> {
                    prefs.clearParentPin();
                    Ui.toast(this, "Parent PIN removed");
                    rebuild();
                });
            }));
        }

        section("Kids Mode restrictions");
        content.addView(toggleRow("Block adult content", "Extra TV / Movies / Hot and 18+ adult categories are hidden", prefs.lockAdult(), () -> prefs.lockAdult(), v -> {
            prefs.setLockAdult(!prefs.lockAdult());
            rebuild();
        }));
        List<String> lockedCats = prefs.lockedCategories();
        content.addView(row("Locked categories", lockedCats.isEmpty() ? I18n.t(this, "None") : join(lockedCats, 3), v -> pickCategories()));
        List<String> lockedSrc = prefs.lockedSources();
        content.addView(row("Locked sources", lockedSrc.isEmpty() ? I18n.t(this, "None") : sourceNames(lockedSrc), v -> pickSources()));

        section("How it works");
        TextView note = Ui.text(this, "Kids Mode hides adult categories plus the categories and sources locked here. The PIN is asked when leaving Kids Mode, opening a blocked channel or managing profiles. Favourites folders, custom groups, hide/reorder and UI language stay available inside the profile.", 12, ui.muted);
        note.setLineSpacing(0, 1.15f);
        note.setPadding(Ui.dp(this, 8), Ui.dp(this, 4), Ui.dp(this, 8), Ui.dp(this, 10));
        content.addView(note);
        content.addView(row("Profiles & Kids Mode", "Create profiles or switch the active profile", v -> Ui.start(this, ProfilesActivity.class)));

        Ui.applyTypography(content);
    }

    private String join(List<String> list, int max) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < list.size() && i < max; i++) {
            if (i > 0) sb.append(", ");
            sb.append(list.get(i));
        }
        if (list.size() > max) sb.append(" +").append(list.size() - max);
        return sb.toString();
    }

    private String sourceNames(List<String> ids) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < ids.size(); i++) {
            if (i > 0) sb.append(", ");
            SourceConfig cfg = Sources.byId(ids.get(i));
            sb.append(cfg == null ? ids.get(i) : cfg.name);
        }
        return sb.toString();
    }

    private LinearLayout row(String label, String value, View.OnClickListener click) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setGravity(Gravity.CENTER_VERTICAL);
        r.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 12));
        r.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        r.setLayoutParams(lp);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.text(this, label, 15, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        TextView v = Ui.text(this, value, 12, ui.text2);
        texts.addView(t);
        texts.addView(v);
        r.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        ImageView chev = Ui.icon(this, R.drawable.ic_chevron, ui.muted, 18);
        chev.setBackground(null);
        r.addView(chev);
        r.setOnClickListener(click);
        r.setClickable(true);
        return r;
    }

    private interface BoolState { boolean get(); }

    private LinearLayout toggleRow(String label, String desc, boolean on, BoolState state, View.OnClickListener click) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setGravity(Gravity.CENTER_VERTICAL);
        r.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 12));
        r.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        r.setLayoutParams(lp);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.text(this, label, 15, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        TextView v = Ui.text(this, desc, 12, ui.muted);
        texts.addView(t);
        texts.addView(v);
        r.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        IosSwitch sw = new IosSwitch(this);
        sw.setChecked(on);
        sw.setContentDescription(label);
        sw.setOnCheckedChangeListener((view, isChecked) -> {
            Ui.haptic(view);
            if (click != null) click.onClick(view);
            if (state != null) r.postDelayed(() -> {
                boolean now = state.get();
                if (sw.isChecked() != now) sw.setChecked(now, true, false);
            }, 450);
        });
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.setMarginStart(Ui.dp(this, 10));
        r.addView(sw, slp);
        r.setClickable(true);
        r.setOnClickListener(v2 -> sw.toggle());
        return r;
    }

    private interface PinPick { void pick(String pin); }

    private void promptPin(final String title, final PinPick pick) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(this, 20), Ui.dp(this, 8), Ui.dp(this, 20), 0);
        TextView msg = Ui.text(this, "Enter a 4-digit PIN", 12, ui.muted);
        box.addView(msg);
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(4)});
        input.setGravity(Gravity.CENTER);
        input.setTextSize(24);
        input.setTextColor(ui.text);
        input.setHintTextColor(ui.muted);
        input.setHint("••••");
        box.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 56)));
        final TextView err = Ui.text(this, "", 12, 0xFFFF6B81);
        box.addView(err);
        AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle(title)
                .setView(box)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("OK", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(ui.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String pin = input.getText().toString().trim();
                if (!pin.matches("[0-9]{4}")) { err.setText(I18n.t(this, "PIN must be 4 digits")); return; }
                dlg.dismiss();
                pick.pick(pin);
            });
        });
        dlg.show();
    }

    private void promptNewPin() {
        promptPin("Set PIN", pin1 -> promptPin("Confirm PIN", pin2 -> {
            if (!pin1.equals(pin2)) {
                Ui.toast(this, "PINs do not match");
                promptNewPin();
                return;
            }
            prefs.setParentPin(pin1);
            Ui.toast(this, "PIN set");
            rebuild();
        }));
    }

    private void pickCategories() {
        final List<String> all = new ArrayList<>();
        Set<String> set = new LinkedHashSet<>();
        for (Channel c : repo().allChannels()) {
            String cat = c.category == null ? "General" : c.category.trim();
            if (!cat.isEmpty()) set.add(cat);
        }
        all.addAll(set);
        Collections.sort(all, String.CASE_INSENSITIVE_ORDER);
        if (all.isEmpty()) { Ui.toast(this, "No categories loaded"); return; }
        final String[] labels = all.toArray(new String[0]);
        final List<String> locked = prefs.lockedCategories();
        final boolean[] checked = new boolean[labels.length];
        for (int i = 0; i < labels.length; i++) checked[i] = locked.contains(labels[i]);
        AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle("Locked categories")
                .setMultiChoiceItems(labels, checked, (d, which, isChecked) -> checked[which] = isChecked)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Apply", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(ui.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                List<String> picked = new ArrayList<>();
                for (int i = 0; i < labels.length; i++) if (checked[i]) picked.add(labels[i]);
                prefs.setLockedCategories(picked);
                dlg.dismiss();
                rebuild();
            });
        });
        dlg.show();
    }

    private void pickSources() {
        List<SourceConfig> sources = prefs.sources();
        if (sources.isEmpty()) { Ui.toast(this, "No sources configured"); return; }
        final String[] ids = new String[sources.size()];
        final String[] labels = new String[sources.size()];
        final List<String> locked = prefs.lockedSources();
        final boolean[] checked = new boolean[sources.size()];
        for (int i = 0; i < sources.size(); i++) {
            ids[i] = sources.get(i).id;
            labels[i] = sources.get(i).name;
            checked[i] = locked.contains(ids[i]);
        }
        AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle("Locked sources")
                .setMultiChoiceItems(labels, checked, (d, which, isChecked) -> checked[which] = isChecked)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Apply", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(ui.accent);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                List<String> picked = new ArrayList<>();
                for (int i = 0; i < ids.length; i++) if (checked[i]) picked.add(ids[i]);
                prefs.setLockedSources(picked);
                dlg.dismiss();
                rebuild();
            });
        });
        dlg.show();
    }
}
