package com.luciferopensource.iptv.ui;

import android.content.Context;

import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

/** Pull-to-refresh wrapper for the Guide grid: only triggers when the channel rows are at the top. */
public class EpgRefreshLayout extends SwipeRefreshLayout {
    private EpgGridView grid;

    public EpgRefreshLayout(Context c, EpgGridView grid, int accent, int accent2, int surface) {
        super(c);
        this.grid = grid;
        setColorSchemeColors(accent, accent2);
        setProgressBackgroundColorSchemeColor(surface);
        setDistanceToTriggerSync(Ui.dp(c, 96));
    }

    public void setGrid(EpgGridView g) { grid = g; }

    @Override
    public boolean canChildScrollUp() {
        if (grid != null) return grid.canScrollUp();
        return super.canChildScrollUp();
    }
}
