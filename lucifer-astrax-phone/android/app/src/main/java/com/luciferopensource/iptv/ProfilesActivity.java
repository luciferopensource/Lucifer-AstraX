package com.luciferopensource.iptv;

import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.Ui;

import org.json.JSONArray;
import org.json.JSONObject;

/** Family / Personal / Kids profiles with separate favourites, folders and history. */
public class ProfilesActivity extends BaseActivity {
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
        TextView title = Ui.text(this, "Profiles & Kids Mode", 21, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Separate favourites, folders and history per profile", 11, ui.muted);
        titles.addView(title);
        titles.addView(sub);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView add = Ui.text(this, "+ Profile", 12, ui.text);
        add.setTypeface(add.getTypeface(), Typeface.BOLD);
        add.setGravity(Gravity.CENTER);
        add.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        add.setMinHeight(Ui.dp(this, 40));
        add.setBackground(Ui.surface(this, Ui.dp(this, 12)));
        add.setOnClickListener(v -> promptNewProfile());
        header.addView(add);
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
        boolean kidsActive = prefs.isKidsProfile();
        String activeId = prefs.activeProfileId();

        if (kidsActive) {
            LinearLayout banner = new LinearLayout(this);
            banner.setOrientation(LinearLayout.VERTICAL);
            banner.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 12));
            banner.setBackground(Ui.rounded(0x33F5B83D, Ui.dp(this, 16)));
            TextView b = Ui.text(this, "Kids Mode active", 14, 0xFFFFE2A3);
            b.setTypeface(b.getTypeface(), Typeface.BOLD);
            TextView b2 = Ui.text(this, "Adult, locked categories and locked sources are hidden. Leaving Kids Mode asks for the parent PIN.", 12, 0xFFFFE2A3);
            banner.addView(b);
            banner.addView(b2);
            content.addView(banner);
        }

        section("Profiles");
        JSONArray profiles = prefs.profiles();
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject p = profiles.optJSONObject(i);
            if (p == null) continue;
            String id = p.optString("id", "");
            boolean active = id.equals(activeId);
            String kind = p.optString("kind", "personal");
            String kindLabel = "kids".equals(kind) ? I18n.t(this, "Kids") : ("family".equals(kind) ? I18n.t(this, "Family") : I18n.t(this, "Personal"));
            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            card.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
            card.setBackground(active ? Ui.tap(this, Ui.rounded(0x337C5CFF, Ui.dp(this, 18)), Ui.dp(this, 18)) : Ui.surface(this, Ui.dp(this, 18)));
            LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            clp.setMargins(0, 0, 0, Ui.dp(this, 8));
            card.setLayoutParams(clp);

            TextView avatar = Ui.text(this, p.optString("avatar", "\uD83D\uDE42"), 24, ui.text);
            avatar.setGravity(Gravity.CENTER);
            card.addView(avatar, new LinearLayout.LayoutParams(Ui.dp(this, 48), Ui.dp(this, 48)));
            LinearLayout texts = new LinearLayout(this);
            texts.setOrientation(LinearLayout.VERTICAL);
            texts.setPadding(Ui.dp(this, 12), 0, 0, 0);
            TextView name = Ui.text(this, p.optString("name", "Profile"), 17, ui.text);
            name.setTypeface(name.getTypeface(), Typeface.BOLD);
            TextView meta = Ui.text(this, kindLabel + (active ? "  ·  " + I18n.t(this, "Active") : ""), 12, active ? ui.accent : ui.muted);
            texts.addView(name);
            texts.addView(meta);
            card.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            if (!active) {
                TextView sw = Ui.text(this, "Switch", 13, ui.text);
                sw.setTypeface(sw.getTypeface(), Typeface.BOLD);
                sw.setGravity(Gravity.CENTER);
                sw.setPadding(Ui.dp(this, 14), Ui.dp(this, 9), Ui.dp(this, 14), Ui.dp(this, 9));
                sw.setBackground(Ui.surface(this, Ui.dp(this, 12)));
                sw.setOnClickListener(v -> switchWithPin(id));
                card.addView(sw);
            } else {
                TextView badge = Ui.text(this, "Active", 11, ui.accent);
                badge.setTypeface(badge.getTypeface(), Typeface.BOLD);
                badge.setPadding(Ui.dp(this, 10), Ui.dp(this, 6), Ui.dp(this, 10), Ui.dp(this, 6));
                badge.setBackground(Ui.rounded(0x337C5CFF, Ui.dp(this, 10)));
                card.addView(badge);
            }
            card.setOnClickListener(v -> { if (!active) switchWithPin(id); });
            content.addView(card);
        }

        // Active profile actions + quick Kids Mode.
        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        TextView rename = smallBtn("Rename", false, v -> promptRenameActive());
        actions.addView(rename, new LinearLayout.LayoutParams(0, Ui.dp(this, 42), 1f));
        if (profiles.length() > 1) {
            TextView del = smallBtn("Delete profile", true, v -> {
                Dialogs.confirm(this, "Delete this profile?", prefs.activeProfileName() + " and its favourites, folders and history will be removed.", "Delete", () -> {
                    if (prefs.deleteProfile(prefs.activeProfileId())) rebuild();
                });
            });
            LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(0, Ui.dp(this, 42), 1f);
            dlp.setMargins(Ui.dp(this, 8), 0, 0, 0);
            actions.addView(del, dlp);
        }
        content.addView(actions);

        String kidsId = null;
        JSONArray list = prefs.profiles();
        for (int i = 0; i < list.length(); i++) {
            JSONObject p = list.optJSONObject(i);
            if (p != null && "kids".equals(p.optString("kind", ""))) { kidsId = p.optString("id", ""); break; }
        }
        if (!kidsActive) {
            final String existingKids = kidsId;
            TextView kidsBtn = smallBtn(kidsId == null ? "Create & use Kids Mode" : "Use Kids Mode now", false, v -> {
                String target = existingKids;
                if (target == null) target = prefs.addProfile("Kids", "kids");
                if (target != null && !target.isEmpty()) doSwitch(target);
            });
            kidsBtn.setTextColor(0xFF15100A);
            kidsBtn.setBackground(Ui.tap(this, Ui.rounded(0xFFF5B83D, Ui.dp(this, 14)), Ui.dp(this, 14)));
            LinearLayout.LayoutParams klp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 46));
            klp.setMargins(0, Ui.dp(this, 10), 0, 0);
            content.addView(kidsBtn, klp);
        }

        section("Parental lock");
        LinearLayout parentRow = row("Parental lock & PIN", prefs.hasParentPin() ? "PIN set  ·  " + (prefs.parentalEnabled() ? "Enabled" : "Off") : "Set a 4-digit parent PIN", v -> {
            guardParent(v2 -> Ui.start(this, ParentalActivity.class));
        });
        content.addView(parentRow);
        String lockSummary = (prefs.lockAdult() ? I18n.t(this, "Adult content") : I18n.t(this, "Adult content") + ": " + I18n.t(this, "Off"))
                + "  ·  " + I18n.t(this, prefs.lockedCategories().size() + " categories")
                + "  ·  " + I18n.t(this, prefs.lockedSources().size() + " sources");
        content.addView(row("Locked in Kids Mode", lockSummary, v -> guardParent(v2 -> Ui.start(this, ParentalActivity.class))));
        content.addView(row("UI Language", I18n.nativeName(prefs.uiLang()) + " (" + I18n.englishName(prefs.uiLang()) + ")", v -> pickLanguage()));

        Ui.applyTypography(content);
    }

    private void pickLanguage() {
        final String[] codes = I18n.codes();
        String[] labels = new String[codes.length];
        int sel = 0;
        for (int i = 0; i < codes.length; i++) {
            labels[i] = I18n.nativeName(codes[i]) + (codes[i].equals("en") ? "" : "  ·  " + I18n.englishName(codes[i]));
            if (codes[i].equals(prefs.uiLang())) sel = i;
        }
        Dialogs.options(this, "UI Language", labels, sel, i -> {
            prefs.setUiLang(codes[i]);
            recreate();
        });
    }

    private interface Click { void run(View v); }

    private void guardParent(Click click) {
        final View dummy = content;
        if (prefs.hasParentPin()) {
            Dialogs.requireParentPin(this, prefs, "Parent PIN required", "Enter parent PIN to manage profiles and parental lock", () -> click.run(dummy));
        } else click.run(dummy);
    }

    private TextView smallBtn(String label, boolean danger, View.OnClickListener click) {
        TextView b = Ui.text(this, label, 13, danger ? 0xFFFF6B81 : ui.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        b.setOnClickListener(click);
        return b;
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

    private void switchWithPin(String id) {
        final String target = id;
        Runnable go = () -> doSwitch(target);
        boolean leavingKids = prefs.isKidsProfile();
        String targetKind = "personal";
        JSONArray list = prefs.profiles();
        for (int i = 0; i < list.length(); i++) {
            JSONObject p = list.optJSONObject(i);
            if (p != null && target.equals(p.optString("id", ""))) { targetKind = p.optString("kind", "personal"); break; }
        }
        if (leavingKids && !"kids".equals(targetKind) && prefs.hasParentPin()) {
            Dialogs.requireParentPin(this, prefs, "PIN required to leave Kids Mode", "Enter parent PIN", go);
        } else go.run();
    }

    private void doSwitch(String id) {
        if (prefs.switchProfile(id)) {
            Ui.toast(this, "Profile switched");
            rebuild();
        }
    }

    private void promptRenameActive() {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setText(prefs.activeProfileName());
        input.setTextColor(ui.text);
        input.setHintTextColor(ui.muted);
        input.setHint("Profile name");
        input.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 12));
        LinearLayout wrap = new LinearLayout(this);
        wrap.setPadding(Ui.dp(this, 18), Ui.dp(this, 8), Ui.dp(this, 18), 0);
        wrap.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle("Profile name")
                .setView(wrap)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String name = input.getText().toString().trim();
                if (name.isEmpty()) { Ui.toast(this, "Enter a name first"); return; }
                prefs.renameProfile(prefs.activeProfileId(), name);
                dlg.dismiss();
                rebuild();
            });
        });
        dlg.show();
    }

    private void promptNewProfile() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(this, 20), Ui.dp(this, 8), Ui.dp(this, 20), 0);
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setHint("Profile name");
        input.setTextColor(ui.text);
        input.setHintTextColor(ui.muted);
        box.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        TextView hint = Ui.text(this, "Personal, Family or Kids — separate favourites, folders and history. Non-Kids profiles copy the current favourites.", 12, ui.muted);
        hint.setPadding(0, Ui.dp(this, 6), 0, Ui.dp(this, 8));
        box.addView(hint);
        final RadioGroup group = new RadioGroup(this);
        group.setOrientation(RadioGroup.VERTICAL);
        String[] labels = {"Personal", "Family", "Kids (restricted profile)"};
        String[] kinds = {"personal", "family", "kids"};
        final String[] chosen = {"personal"};
        for (int i = 0; i < labels.length; i++) {
            RadioButton rb = new RadioButton(this);
            rb.setText(Ui.app(this).prefs().uiLang().equals("en") ? labels[i] : I18n.t(this, i == 2 ? "Kids" : labels[i]));
            rb.setTextColor(ui.text);
            rb.setTextSize(15);
            rb.setTag(kinds[i]);
            rb.setId(android.view.View.generateViewId());
            rb.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 8));
            group.addView(rb);
            if (i == 0) group.check(rb.getId());
        }
        group.setOnCheckedChangeListener((g, checkedId) -> {
            RadioButton rb = g.findViewById(checkedId);
            if (rb != null && rb.getTag() != null) chosen[0] = String.valueOf(rb.getTag());
        });
        box.addView(group);
        AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle("New profile")
                .setView(box)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Create", (d, w) -> {
                    String name = input.getText().toString().trim();
                    if (prefs.addProfile(name, chosen[0]).isEmpty()) Ui.toast(this, "Could not create profile");
                    else { Ui.toast(this, "Profile created"); rebuild(); }
                })
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(ui.accent);
        });
        dlg.show();
    }
}
