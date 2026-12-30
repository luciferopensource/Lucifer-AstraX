package com.luciferopensource.iptv;

import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.ItemTouchHelper;
import androidx.recyclerview.widget.RecyclerView;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.ui.ChannelGridAdapter;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.PreviewSheet;
import com.luciferopensource.iptv.ui.Ui;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

public class FavouritesActivity extends BaseActivity implements ChannelGridAdapter.Listener {
    public static final String EXTRA_MODE = "collection_mode";
    public static final String EXTRA_ID = "collection_id";

    private RecyclerView grid;
    private ChannelGridAdapter adapter;
    private List<Channel> list = new ArrayList<>();
    private TextView count, titleView, addBtn, emptyTitle, emptySub;
    private LinearLayout empty;
    private LinearLayout chipsRow;
    private HorizontalScrollView chipsScroll;
    private String mode = "all";
    private String collectionId = "";
    private final Runnable catalogChanged = () -> {
        if (adapter != null && !isFinishing() && !isDestroyed()) rebuild();
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        mode = getIntent().getStringExtra(EXTRA_MODE);
        if (mode == null) mode = "all";
        collectionId = getIntent().getStringExtra(EXTRA_ID);
        if (collectionId == null) collectionId = "";

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 6));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setOnClickListener(v -> finish());
        bar.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 4), 0, 0, 0);
        titleView = Ui.text(this, "Favourites", 22, ui.text);
        titleView.setTypeface(titleView.getTypeface(), Typeface.BOLD);
        count = Ui.text(this, "", 12, ui.muted);
        titles.addView(titleView);
        titles.addView(count);
        bar.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        addBtn = Ui.text(this, "Add channels", 12, ui.text);
        addBtn.setTypeface(addBtn.getTypeface(), Typeface.BOLD);
        addBtn.setGravity(Gravity.CENTER);
        addBtn.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        addBtn.setMinHeight(Ui.dp(this, 40));
        addBtn.setBackground(Ui.surface(this, Ui.dp(this, 12)));
        addBtn.setVisibility(View.GONE);
        addBtn.setOnClickListener(v -> openAddChannels());
        bar.addView(addBtn);
        root.addView(bar);

        chipsScroll = new HorizontalScrollView(this);
        chipsScroll.setHorizontalScrollBarEnabled(false);
        chipsScroll.setClipToPadding(false);
        chipsRow = new LinearLayout(this);
        chipsRow.setOrientation(LinearLayout.HORIZONTAL);
        chipsRow.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 6));
        chipsScroll.addView(chipsRow);
        root.addView(chipsScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // Empty state with Lucifer AstraX art + quick actions.
        empty = new LinearLayout(this);
        empty.setOrientation(LinearLayout.VERTICAL);
        empty.setGravity(Gravity.CENTER);
        empty.setPadding(Ui.dp(this, 24), Ui.dp(this, 36), Ui.dp(this, 24), Ui.dp(this, 24));
        ImageView emptyArt = new ImageView(this);
        emptyArt.setImageResource(R.drawable.ic_splash_mark);
        LinearLayout.LayoutParams artLp = new LinearLayout.LayoutParams(Ui.dp(this, 84), Ui.dp(this, 84));
        artLp.gravity = Gravity.CENTER_HORIZONTAL;
        empty.addView(emptyArt, artLp);
        emptyTitle = Ui.text(this, "Abhi koi favourite nahi", 18, ui.text);
        emptyTitle.setTypeface(emptyTitle.getTypeface(), Typeface.BOLD);
        emptyTitle.setGravity(Gravity.CENTER);
        emptyTitle.setPadding(0, Ui.dp(this, 12), 0, Ui.dp(this, 4));
        empty.addView(emptyTitle);
        emptySub = Ui.text(this, "Use the star on a channel card or the preview panel.", 13, ui.muted);
        emptySub.setGravity(Gravity.CENTER);
        emptySub.setLineSpacing(0, 1.1f);
        empty.addView(emptySub);
        LinearLayout emptyActions = new LinearLayout(this);
        emptyActions.setOrientation(LinearLayout.HORIZONTAL);
        emptyActions.setGravity(Gravity.CENTER);
        emptyActions.setPadding(0, Ui.dp(this, 16), 0, 0);
        emptyActions.addView(Ui.chip(this, "Browse channels", true, v -> startActivity(new Intent(this, BrowseActivity.class))));
        TextView guideBtn = Ui.chip(this, "Open Guide", false, v -> startActivity(new Intent(this, EpgActivity.class)));
        LinearLayout.LayoutParams glp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        glp.leftMargin = Ui.dp(this, 8);
        emptyActions.addView(guideBtn, glp);
        empty.addView(emptyActions);
        root.addView(empty, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        grid = new RecyclerView(this);
        GridLayoutManager glm = new GridLayoutManager(this, spanCount());
        grid.setLayoutManager(glm);
        grid.setClipToPadding(false);
        grid.setPadding(Ui.dp(this, 8), 0, Ui.dp(this, 8), Ui.dp(this, 84));
        adapter = new ChannelGridAdapter(this, prefs, false);
        grid.setAdapter(adapter);
        new ItemTouchHelper(new ItemTouchHelper.SimpleCallback(
                ItemTouchHelper.UP | ItemTouchHelper.DOWN | ItemTouchHelper.LEFT | ItemTouchHelper.RIGHT, 0) {
            @Override public boolean onMove(@NonNull RecyclerView rv, @NonNull RecyclerView.ViewHolder vh, @NonNull RecyclerView.ViewHolder target) {
                int from = vh.getAdapterPosition(), to = target.getAdapterPosition();
                if (from == RecyclerView.NO_POSITION || to == RecyclerView.NO_POSITION) return false;
                Channel moved = list.remove(from);
                list.add(to, moved);
                saveOrder();
                adapter.submitList(new ArrayList<>(list));
                return true;
            }
            @Override public void onSwiped(@NonNull RecyclerView.ViewHolder vh, int direction) {}
            @Override public boolean isLongPressDragEnabled() { return true; }
        }).attachToRecyclerView(grid);
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        addBottom(root, FavouritesActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        rebuild();
    }

    private void saveOrder() {
        List<String> ids = new ArrayList<>();
        for (Channel c : list) ids.add(c.id);
        if ("folder".equals(mode) && !collectionId.isEmpty()) prefs.setFavFolderIds(collectionId, ids);
        else if ("group".equals(mode) && !collectionId.isEmpty()) prefs.setCustomGroupIds(collectionId, ids);
        else prefs.saveFavourites(ids);
    }

    private TextView chip(String label, boolean selected, View.OnClickListener click) {
        TextView c = Ui.chip(this, label, selected, click);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, Ui.dp(this, 8), 0);
        c.setLayoutParams(lp);
        return c;
    }

    private void rebuildChips() {
        if (chipsRow == null) return;
        chipsRow.removeAllViews();
        chipsRow.addView(chip("All favourites", "all".equals(mode), v -> { mode = "all"; collectionId = ""; rebuild(); }));
        JSONObject folders = prefs.favFolders();
        Iterator<String> it = folders.keys();
        while (it.hasNext()) {
            final String id = it.next();
            JSONObject o = folders.optJSONObject(id);
            final String name = o == null ? "Folder" : o.optString("name", "Folder");
            chipsRow.addView(chip(name, "folder".equals(mode) && id.equals(collectionId), v -> { mode = "folder"; collectionId = id; rebuild(); }));
        }
        if ("group".equals(mode)) {
            JSONObject g = prefs.customGroups().optJSONObject(collectionId);
            chipsRow.addView(chip("◆ " + (g == null ? "Group" : g.optString("name", "Group")), true, v -> {}));
        }
        chipsRow.addView(chip("＋ Folder", false, v -> promptNewFolder()));
    }

    private void promptNewFolder() {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setHint("Folder name");
        input.setTextColor(ui.text);
        input.setHintTextColor(ui.muted);
        input.setBackground(Ui.surface(this, Ui.dp(this, 12)));
        input.setPadding(Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 10));
        LinearLayout wrap = new LinearLayout(this);
        wrap.setPadding(Ui.dp(this, 20), Ui.dp(this, 8), Ui.dp(this, 20), 0);
        wrap.addView(input, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        androidx.appcompat.app.AlertDialog dlg = new MaterialAlertDialogBuilder(this)
                .setTitle("New favourites folder").setView(wrap)
                .setNegativeButton("Cancel", null).setPositiveButton("Create", null).create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setTextColor(ui.accent);
            dlg.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                String name = input.getText() == null ? "" : input.getText().toString().trim();
                if (name.isEmpty()) { Ui.toast(this, "Enter a folder name"); return; }
                String id = prefs.addFavFolder(name.length() > 36 ? name.substring(0, 36) : name);
                dlg.dismiss();
                mode = "folder";
                collectionId = id;
                rebuild();
            });
        });
        dlg.show();
    }

    private void openAddChannels() {
        if ("folder".equals(mode)) {
            List<Channel> favs = new ArrayList<>();
            for (String id : prefs.favourites()) { Channel c = repo().find(id); if (c != null && !prefs.isHidden(id)) favs.add(c); }
            Dialogs.multiChannelPicker(this, "Add favourites to folder",
                    "Choose which favourite channels belong to this folder.", favs, prefs.favFolderIds(collectionId), ids -> {
                        List<String> clean = new ArrayList<>();
                        for (String id : ids) { Channel c = repo().find(id); if (c != null && !prefs.isHidden(id)) clean.add(id); }
                        prefs.setFavFolderIds(collectionId, clean);
                        rebuild();
                    });
        } else if ("group".equals(mode)) {
            List<Channel> all = ChannelMeta.visibleOrdered(repo().channels(), prefs);
            Dialogs.multiChannelPicker(this, "Add channels to group",
                    "Groups can contain any channels. Type to search the full catalogue.", all, prefs.customGroupIds(collectionId), ids -> {
                        prefs.setCustomGroupIds(collectionId, ids);
                        rebuild();
                    });
        }
    }

    private void rebuild() {
        if (list == null) return;
        JSONObject folders = prefs.favFolders();
        JSONObject groups = prefs.customGroups();
        if ("folder".equals(mode) && folders.optJSONObject(collectionId) == null) { mode = "all"; collectionId = ""; }
        if ("group".equals(mode) && groups.optJSONObject(collectionId) == null) { mode = "all"; collectionId = ""; }
        rebuildChips();
        list = new ArrayList<>();
        String heading = "Favourites";
        String emptyMsg = "No favourites yet.\nUse the star on a channel card or the preview panel.";
        if ("folder".equals(mode)) {
            JSONObject f = folders.optJSONObject(collectionId);
            heading = "Folder: " + (f == null ? "Favourites" : f.optString("name", "Favourites"));
            emptyMsg = "This folder is empty.\nTap Add channels to pick from your favourites.";
            for (String id : prefs.favFolderIds(collectionId)) {
                Channel c = repo().find(id);
                if (c != null && !prefs.isHidden(id)) list.add(c);
            }
            addBtn.setText("Add favourites");
            addBtn.setVisibility(View.VISIBLE);
        } else if ("group".equals(mode)) {
            JSONObject g = groups.optJSONObject(collectionId);
            heading = "Group: " + (g == null ? "Group" : g.optString("name", "Group"));
            emptyMsg = "This custom group is empty.\nTap Add channels to build it from any channels.";
            for (String id : prefs.customGroupIds(collectionId)) {
                Channel c = repo().find(id);
                if (c != null && !prefs.isHidden(id)) list.add(c);
            }
            addBtn.setText("Add channels");
            addBtn.setVisibility(View.VISIBLE);
        } else {
            for (String id : prefs.favourites()) {
                Channel c = repo().find(id);
                if (c != null && !prefs.isHidden(id)) list.add(c);
            }
            addBtn.setVisibility(View.GONE);
        }
        titleView.setText(heading);
        count.setText(Ui.fmtCount(list.size()) + (list.size() == 1 ? " channel" : " channels"));
        String[] parts = emptyMsg.split("\n", 2);
        emptyTitle.setText(parts[0]);
        emptySub.setText(parts.length > 1 ? parts[1] : "Pick a channel and tap the star to save it here.");
        empty.setVisibility(list.isEmpty() ? View.VISIBLE : View.GONE);
        grid.setVisibility(list.isEmpty() ? View.GONE : View.VISIBLE);
        adapter.submitList(new ArrayList<>(list));
        Ui.applyTypography(empty);
    }

    private int spanCount() {
        Configuration c = getResources().getConfiguration();
        int width = c.screenWidthDp;
        boolean land = c.orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (width >= 900) return 6;
        if (width >= 700) return land ? 5 : 4;
        if (width >= 500) return land ? 4 : 3;
        return 2;
    }

    @Override
    public void onOpen(Channel channel) {
        new PreviewSheet(this, prefs, channel, list, new PreviewSheet.Listener() {
            @Override public void onWatch(Channel c, List<Channel> l) {
                prefs.addRecent(c.id);
                openPlayer(c, l);
            }
            @Override public void onFavourite(Channel c) {
                prefs.removeFavourite(c.id);
                rebuild();
                Dialogs.snackbar(FavouritesActivity.this, "Removed from favourites" + (c.name == null || c.name.isEmpty() ? "" : ": " + c.name), "Undo", () -> {
                    try { if (!prefs.isFavourite(c.id)) prefs.toggleFavourite(c.id); rebuild(); } catch (Exception ignored) { }
                });
            }
            @Override public void onHide(Channel c) {
                prefs.setHidden(c.id, true);
                rebuild();
            }
        }).show();
    }

    @Override
    public void onFavourite(Channel channel) {
        final String cid = channel.id;
        final String cname = channel.name == null ? "" : channel.name;
        if ("folder".equals(mode)) {
            List<String> ids = prefs.favFolderIds(collectionId);
            ids.remove(cid);
            prefs.setFavFolderIds(collectionId, ids);
            rebuild();
            Dialogs.snackbar(this, "Removed from folder" + (cname.isEmpty() ? "" : ": " + cname), "Undo", () -> {
                try { if (!prefs.favFolderIds(collectionId).contains(cid)) prefs.toggleFavFolderChannel(collectionId, cid); rebuild(); } catch (Exception ignored) { }
            });
        } else if ("group".equals(mode)) {
            List<String> ids = prefs.customGroupIds(collectionId);
            ids.remove(cid);
            prefs.setCustomGroupIds(collectionId, ids);
            rebuild();
            Dialogs.snackbar(this, "Removed from collection" + (cname.isEmpty() ? "" : ": " + cname), "Undo", () -> {
                try { if (!prefs.customGroupIds(collectionId).contains(cid)) prefs.toggleCustomGroupChannel(collectionId, cid); rebuild(); } catch (Exception ignored) { }
            });
        } else {
            boolean was = prefs.isFavourite(cid);
            prefs.toggleFavourite(cid);
            rebuild();
            Dialogs.snackbar(this, (was ? "Removed from favourites" : "Added to favourites") + (cname.isEmpty() ? "" : ": " + cname), "Undo", () -> {
                try { prefs.toggleFavourite(cid); rebuild(); } catch (Exception ignored) { }
            });
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        repo().addChangeListener(catalogChanged);
        if (adapter != null) rebuild();
    }

    @Override
    protected void onPause() {
        repo().removeChangeListener(catalogChanged);
        super.onPause();
    }
}
