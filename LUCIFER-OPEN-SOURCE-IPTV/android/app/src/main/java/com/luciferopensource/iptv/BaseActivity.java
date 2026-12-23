package com.luciferopensource.iptv;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;

import androidx.appcompat.app.AppCompatActivity;

import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.ui.GlassBackdrop;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

public abstract class BaseActivity extends AppCompatActivity {
    protected Prefs prefs;
    protected Ui.Palette ui;
    private String appearanceKey;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        prefs = ((LuciferApp) getApplication()).prefs();
        if (this instanceof PlayerActivity) {
            setTheme(R.style.Theme_Lucifer_Player);
        } else {
            setTheme(prefs.isLight() ? R.style.Theme_Lucifer_Light : R.style.Theme_Lucifer_Dark);
        }
        super.onCreate(savedInstanceState);
        ui = Ui.palette(this);
        appearanceKey = appearanceKey();
        Ui.applySystemBars(this);
    }

    private String appearanceKey() {
        return prefs.theme() + "|" + prefs.fontFamily() + "|" + prefs.fontStyle() + "|"
                + prefs.fontSize() + "|" + prefs.glass() + "|" + prefs.glassLiquid() + "|"
                + prefs.glassBlur();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (this instanceof PlayerActivity) return;
        String now = appearanceKey();
        if (appearanceKey != null && !now.equals(appearanceKey)) {
            appearanceKey = now;
            recreate();
            return;
        }
        if (prefs.glass()) {
            getWindow().getDecorView().postDelayed(() -> Ui.refreshGlass(this), 260);
        }
        try {
            com.luciferopensource.iptv.ui.ReminderUi.checkForeground(this);
        } catch (Exception ignored) { }
    }

    @Override
    public void setContentView(View view) {
        super.setContentView(view);
        if (!(this instanceof PlayerActivity) && prefs != null && prefs.glass()) {
            view.setBackground(Ui.ambient(this));
            Ui.refreshGlass(this);
        }
    }

    @Override
    protected void onDestroy() {
        GlassBackdrop.release(this);
        super.onDestroy();
    }

    protected CatalogRepository repo() {
        return ((LuciferApp) getApplication()).repo();
    }

    protected void fit(View root) {
        Ui.applyTypography(root);
    }

    protected void addBottom(android.widget.LinearLayout parent, Class<?> selected) {
        parent.addView(Ui.bottomBar(this, selected));
    }

    protected void openPlayer(Channel channel, List<Channel> list) {
        if (channel == null) return;
        ArrayList<String> ids = new ArrayList<>();
        int index = 0;
        if (list != null) {
            for (int i = 0; i < list.size(); i++) {
                Channel c = list.get(i);
                ids.add(c.id);
                if (c.id.equals(channel.id)) index = i;
            }
        }
        if (ids.isEmpty()) ids.add(channel.id);
        Intent i = new Intent(this, PlayerActivity.class);
        i.putExtra(PlayerActivity.EXTRA_ID, channel.id);
        i.putStringArrayListExtra(PlayerActivity.EXTRA_IDS, ids);
        i.putExtra(PlayerActivity.EXTRA_INDEX, index);
        startActivity(i);
    }

    protected void openPlayer(Channel channel) {
        openPlayer(channel, null);
    }

    protected void openBrowse() {
        Ui.start(this, BrowseActivity.class);
    }
}
