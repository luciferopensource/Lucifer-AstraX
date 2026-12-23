package com.luciferopensource.iptv;

import android.content.res.Configuration;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.ui.ChannelGridAdapter;
import com.luciferopensource.iptv.ui.PreviewSheet;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

public class ViewAllActivity extends BaseActivity implements ChannelGridAdapter.Listener {
    public static final String EXTRA_CATEGORY = "category";
    public static final String EXTRA_TITLE = "title";

    private RecyclerView grid;
    private GridLayoutManager glm;
    private ChannelGridAdapter adapter;
    private List<Channel> list = new ArrayList<>();
    private int restore = -1;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) restore = savedInstanceState.getInt("pos", -1);
        String category = getIntent().getStringExtra(EXTRA_CATEGORY);
        String title = getIntent().getStringExtra(EXTRA_TITLE);
        if (title == null || title.isEmpty()) title = category == null ? "All channels" : category;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setOnClickListener(v -> finish());
        bar.addView(back);
        LinearLayout titleBox = new LinearLayout(this);
        titleBox.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.text(this, title, 21, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, Ui.sourceLabel(this) + "  ·  " + Ui.languageLabel(this), 11, ui.muted);
        titleBox.addView(t);
        titleBox.addView(sub);
        titleBox.setPadding(Ui.dp(this, 6), 0, 0, 0);
        bar.addView(titleBox, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(bar);

        list = repo().filtered(prefs.activeSource(), prefs.languages(), category, "");
        TextView count = Ui.text(this, Ui.fmtCount(list.size()) + " channels in this category", 13, ui.text2);
        count.setPadding(Ui.dp(this, 16), 0, Ui.dp(this, 16), Ui.dp(this, 8));
        root.addView(count);

        grid = new RecyclerView(this);
        glm = new GridLayoutManager(this, spanCount());
        grid.setLayoutManager(glm);
        grid.setClipToPadding(false);
        grid.setPadding(Ui.dp(this, 8), 0, Ui.dp(this, 8), Ui.dp(this, 18));
        adapter = new ChannelGridAdapter(this, prefs);
        grid.setAdapter(adapter);
        adapter.submitList(list);
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, BrowseActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        Ui.applyTypography(root);
        if (restore >= 0) {
            final int p = restore;
            grid.post(() -> glm.scrollToPosition(p));
        }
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
                prefs.toggleFavourite(c.id);
                adapter.refreshFavourite(c);
            }
        }).show();
    }

    @Override
    public void onFavourite(Channel channel) {
        prefs.toggleFavourite(channel.id);
        adapter.refreshFavourite(channel);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (glm != null) restore = glm.findFirstVisibleItemPosition();
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (glm != null) outState.putInt("pos", glm.findFirstVisibleItemPosition());
    }
}
