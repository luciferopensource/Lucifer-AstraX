package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.Ui;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/** Manage favourites folders, custom groups, hidden channels and manual channel order. */
public class CollectionsActivity extends BaseActivity {
    private LinearLayout content;
    private TextView sub;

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
        back.setBackground(Ui.selectable(this));
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 6), 0, 0, 0);
        TextView title = Ui.text(this, "Favourites & Collections", 21, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        sub = Ui.text(this, "Folders, custom groups, hide and reorder channels", 11, ui.muted);
        titles.addView(title);
        titles.addView(sub);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView addFolder = headerBtn("+ Folder", v -> promptName("New favourites folder", "", name -> {
            prefs.addFavFolder(name);
            rebuild();
        }));
        header.addView(addFolder);
        TextView addGroup = headerBtn("+ Group", v -> promptName("New custom group", "", name -> {
            prefs.addCustomGroup(name);
            rebuild();
        }));
        LinearLayout.LayoutParams glp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 40));
        glp.setMargins(Ui.dp(this, 8), 0, 0, 0);
        header.addView(addGroup, glp);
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

    private TextView headerBtn(String label, View.OnClickListener click) {
        TextView b = Ui.text(this, label, 12, ui.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        b.setBackground(Ui.surface(this, Ui.dp(this, 12)));
        b.setMinHeight(Ui.dp(this, 40));
        b.setOnClickListener(click);
        return b;
    }

    private interface NamePick { void pick(String name); }

    private void promptName(String title, String initial, final NamePick pick) {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setHint("Name (max 36 characters)");
        input.setText(initial == null ? "" : initial);
        input.setTextColor(ui.text);
        input.setHintTextColor(ui.muted);
        input.setTextSize(16);
        input.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        input.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
        LinearLayout wrap = new LinearLayout(this);
        wrap.setPadding(Ui.dp(this, 20), Ui.dp(this, 8), Ui.dp(this, 20), 0);
        wrap.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        androidx.appcompat.app.AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle(title)
                .setView(wrap)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Save", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(androidx.appcompat.app.AlertDialog.BUTTON_NEGATIVE).setTextColor(ui.text2);
            dlg.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setTextColor(ui.accent);
            dlg.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String name = input.getText() == null ? "" : input.getText().toString().trim();
                if (name.isEmpty()) { Ui.toast(CollectionsActivity.this, "Enter a name first"); return; }
                if (name.length() > 36) name = name.substring(0, 36);
                dlg.dismiss();
                pick.pick(name);
            });
        });
        dlg.show();
    }

    private void addSection(String label) {
        TextView t = Ui.text(this, label.toUpperCase(java.util.Locale.ROOT), 10, ui.muted);
        t.setLetterSpacing(0.1f);
        t.setPadding(Ui.dp(this, 8), Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 6));
        content.addView(t);
    }

    private void addEmpty(String text) {
        TextView t = Ui.text(this, text, 13, ui.muted);
        t.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 12));
        content.addView(t);
    }

    private LinearLayout rowBase(String title, String desc, String value, Object unused) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 14), Ui.dp(this, 11), Ui.dp(this, 12), Ui.dp(this, 11));
        row.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        row.setLayoutParams(lp);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.text(this, title, 15, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setMaxLines(1);
        t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        TextView d = Ui.text(this, desc, 12, ui.muted);
        d.setPadding(0, Ui.dp(this, 2), 0, 0);
        texts.addView(t);
        texts.addView(d);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (value != null && !value.isEmpty()) {
            TextView v = Ui.text(this, value, 12, ui.text2);
            v.setPadding(Ui.dp(this, 6), 0, Ui.dp(this, 4), 0);
            row.addView(v);
        }
        return row;
    }

    private TextView smallBtn(String label, boolean danger, View.OnClickListener click) {
        TextView b = Ui.text(this, label, 11, danger ? 0xFFFFB3B3 : ui.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(Ui.dp(this, 10), 0, Ui.dp(this, 10), 0);
        b.setMinHeight(Ui.dp(this, 34));
        b.setBackground(Ui.rounded(danger ? 0x33FF5F5F : ui.surface, Ui.dp(this, 10)));
        b.setOnClickListener(click);
        return b;
    }

    private void addCollectionRow(JSONObject map, final String id, final boolean folder) {
        JSONObject o = map.optJSONObject(id);
        if (o == null) return;
        final String name = o.optString("name", folder ? "Folder" : "Group");
        List<String> ids = new ArrayList<>();
        org.json.JSONArray a = o.optJSONArray("ids");
        if (a != null) for (int i = 0; i < a.length(); i++) { String s = a.optString(i, ""); if (!s.isEmpty()) ids.add(s); }
        final LinearLayout row = rowBase((folder ? "▸ " : "◆ ") + name,
                (folder ? "Favourites folder" : "Custom group") + " · " + ids.size() + " channel" + (ids.size() == 1 ? "" : "s") + " · tap to open",
                "", null);
        row.setClickable(true);
        row.setOnClickListener(v -> openCollection(folder, id));
        TextView rename = smallBtn("Rename", false, v -> promptName(folder ? "Rename folder" : "Rename group", name, newName -> {
            if (folder) prefs.renameFavFolder(id, newName); else prefs.renameCustomGroup(id, newName);
            rebuild();
        }));
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 34));
        rlp.setMargins(Ui.dp(this, 6), 0, 0, 0);
        row.addView(rename, rlp);
        TextView del = smallBtn("Delete", true, v -> Dialogs.confirm(this, "Delete " + (folder ? "folder" : "group") + "?",
                "Delete “" + name + "”? Channels stay in your library, only this collection is removed.", "Delete", () -> {
                    if (folder) prefs.deleteFavFolder(id); else prefs.deleteCustomGroup(id);
                    rebuild();
                }));
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 34));
        dlp.setMargins(Ui.dp(this, 6), 0, 0, 0);
        row.addView(del, dlp);
        content.addView(row);
    }

    private void openCollection(boolean folder, String id) {
        Intent i = new Intent(this, FavouritesActivity.class);
        i.putExtra(FavouritesActivity.EXTRA_MODE, folder ? "folder" : "group");
        i.putExtra(FavouritesActivity.EXTRA_ID, id);
        startActivity(i);
    }

    private void rebuild() {
        if (content == null) return;
        content.removeAllViews();
        List<Channel> all = repo().channels();

        addSection("Favourites folders");
        JSONObject folders = prefs.favFolders();
        if (folders.length() == 0) addEmpty("No folders yet. Create a folder, then add your favourite channels to it.");
        Iterator<String> fi = folders.keys();
        while (fi.hasNext()) addCollectionRow(folders, fi.next(), true);

        addSection("Custom groups");
        JSONObject groups = prefs.customGroups();
        if (groups.length() == 0) addEmpty("No custom groups yet. Groups can hold any channels — news, sports, kids, a custom mix.");
        Iterator<String> gi = groups.keys();
        while (gi.hasNext()) addCollectionRow(groups, gi.next(), false);

        addSection("Channels");
        final List<String> hidden = prefs.hiddenIds();
        LinearLayout hideRow = rowBase("Hide channels", "Hidden channels are removed from Home, Browse, Search, Favourites, groups and guide results",
                hidden.size() + " hidden", null);
        hideRow.setClickable(true);
        hideRow.setOnClickListener(v -> {
            List<Channel> allVisible = new ArrayList<>();
            for (String id : hidden) { Channel c = repo().find(id); if (c != null) allVisible.add(c); }
            for (Channel c : ChannelMeta.visibleOrdered(all, prefs)) if (!allVisible.contains(c)) allVisible.add(c);
            Dialogs.multiChannelPicker(this, "Hide channels", "Checked channels are hidden. Uncheck to show them again.", allVisible, hidden, ids -> {
                java.util.Set<String> next = new java.util.LinkedHashSet<>(ids);
                java.util.Set<String> prev = new java.util.LinkedHashSet<>(prefs.hiddenIds());
                for (String id : prev) if (!next.contains(id)) prefs.setHidden(id, false);
                for (String id : next) if (!prev.contains(id)) prefs.setHidden(id, true);
                rebuild();
            });
        });
        content.addView(hideRow);

        LinearLayout reorderRow = rowBase("Reorder channels", "Move channels up or down. Used by Home rows, Browse, Search, Favourites, folders and groups",
                prefs.channelOrder().isEmpty() ? "Default" : prefs.channelOrder().size() + " ranked", null);
        reorderRow.setClickable(true);
        reorderRow.setOnClickListener(v -> startActivity(new Intent(this, ReorderActivity.class)));
        content.addView(reorderRow);

        Ui.applyTypography(content);
    }

    @Override
    protected void onResume() {
        super.onResume();
        rebuild();
    }
}
