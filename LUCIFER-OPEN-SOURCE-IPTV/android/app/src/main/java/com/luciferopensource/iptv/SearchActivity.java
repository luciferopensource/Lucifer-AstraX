package com.luciferopensource.iptv;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.recyclerview.widget.GridLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.ui.ChannelGridAdapter;
import com.luciferopensource.iptv.ui.PreviewSheet;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

public class SearchActivity extends BaseActivity implements ChannelGridAdapter.Listener {
    private EditText input;
    private ChannelGridAdapter adapter;
    private RecyclerView grid;
    private List<Channel> results = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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
        input = new EditText(this);
        input.setSingleLine(true);
        input.setHint("Search channels");
        input.setHintTextColor(ui.muted);
        input.setTextColor(ui.text);
        input.setTextSize(15);
        input.setBackground(Ui.rounded(ui.surface, Ui.dp(this, 14)));
        input.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 14), 0);
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(0, Ui.dp(this, 48), 1f);
        ilp.setMargins(Ui.dp(this, 6), 0, 0, 0);
        bar.addView(input, ilp);
        root.addView(bar);

        grid = new RecyclerView(this);
        grid.setLayoutManager(new GridLayoutManager(this, spanCount()));
        grid.setClipToPadding(false);
        grid.setPadding(Ui.dp(this, 8), Ui.dp(this, 6), Ui.dp(this, 8), Ui.dp(this, 18));
        adapter = new ChannelGridAdapter(this, prefs);
        grid.setAdapter(adapter);
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, BrowseActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        Ui.applyTypography(root);

        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                filter(s == null ? "" : s.toString());
            }
            @Override public void afterTextChanged(Editable s) {}
        });
        filter("");
        input.requestFocus();
    }

    private void filter(String q) {
        results = repo().filtered(prefs.activeSource(), prefs.languages(), "*", q);
        adapter.submitList(results);
        Ui.applyTypography(grid);
    }

    private int spanCount() {
        Configuration c = getResources().getConfiguration();
        int w = c.screenWidthDp;
        boolean land = c.orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (w >= 900) return 6;
        if (w >= 700) return land ? 5 : 4;
        if (w >= 500) return land ? 4 : 3;
        return 2;
    }

    @Override
    public void onOpen(Channel channel) {
        new PreviewSheet(this, prefs, channel, results, new PreviewSheet.Listener() {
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
}
