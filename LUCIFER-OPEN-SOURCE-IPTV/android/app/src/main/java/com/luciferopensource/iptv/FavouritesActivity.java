package com.luciferopensource.iptv;

import android.content.res.Configuration;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.ItemTouchHelper;
import androidx.recyclerview.widget.RecyclerView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.ui.ChannelGridAdapter;
import com.luciferopensource.iptv.ui.PreviewSheet;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

public class FavouritesActivity extends BaseActivity implements ChannelGridAdapter.Listener {
    private RecyclerView grid;
    private ChannelGridAdapter adapter;
    private List<Channel> list = new ArrayList<>();
    private TextView count;
    private TextView empty;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 16), Ui.dp(this, 12), Ui.dp(this, 16), Ui.dp(this, 6));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        TextView title = Ui.text(this, "Favourites", 24, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        count = Ui.text(this, "", 12, ui.muted);
        titles.addView(title);
        titles.addView(count);
        bar.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(bar);

        empty = Ui.text(this, "No favourites yet.\nUse the star on a channel card or the preview panel.", 14, ui.muted);
        empty.setGravity(Gravity.CENTER);
        empty.setPadding(Ui.dp(this, 24), Ui.dp(this, 60), Ui.dp(this, 24), Ui.dp(this, 24));
        root.addView(empty, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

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
                java.util.List<String> ids = new ArrayList<>();
                for (Channel c : list) ids.add(c.id);
                prefs.saveFavourites(ids);
                adapter.submitList(new ArrayList<>(list));
                return true;
            }
            @Override public void onSwiped(@NonNull RecyclerView.ViewHolder vh, int direction) {}
            @Override public boolean isLongPressDragEnabled() { return true; }
        }).attachToRecyclerView(grid);
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // Reorder by long-press drag is enabled through the same card long-press;
        // the star remains the explicit remove action.
        addBottom(root, FavouritesActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        rebuild();
    }

    private void rebuild() {
        list = new ArrayList<>();
        for (String id : prefs.favourites()) {
            Channel c = repo().find(id);
            if (c != null) list.add(c);
        }
        adapter.submitList(list);
        count.setText(Ui.fmtCount(list.size()) + (list.size() == 1 ? " channel" : " channels"));
        empty.setVisibility(list.isEmpty() ? View.VISIBLE : View.GONE);
        grid.setVisibility(list.isEmpty() ? View.GONE : View.VISIBLE);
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
            }
        }).show();
    }

    @Override
    public void onFavourite(Channel channel) {
        prefs.removeFavourite(channel.id);
        rebuild();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (adapter != null) rebuild();
    }
}
