package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.widget.AbsSeekBar;
import android.widget.HorizontalScrollView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.recyclerview.widget.RecyclerView;

import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.data.NetworkPolicy;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.ui.BottomNav;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.GlassBackdrop;
import com.luciferopensource.iptv.ui.IosSwitch;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

public abstract class BaseActivity extends AppCompatActivity {
    protected Prefs prefs;
    protected Ui.Palette ui;
    private String appearanceKey;
    private String languageKey;
    private View bottomBarView;
    private Class<?> bottomBarSelected;
    private boolean bottomBarJio;

    // Horizontal swipe between main bottom-bar tabs (Home / Jio TV / Free TV / HD / Guide / Favourites / Settings).
    private float swipeX0;
    private float swipeY0;
    private long swipeT0;
    private int swipePointer0 = -1;
    private boolean swipeIgnored;
    private final Rect swipeHit = new Rect();

    /** Only the real bottom-bar tab screens take part in horizontal tab swiping. */
    private boolean isTabSwipeScreen() {
        return this instanceof MainActivity || this instanceof BrowseActivity || this instanceof EpgActivity
                || this instanceof FavouritesActivity || this instanceof SettingsActivity;
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        if (ev == null) return super.dispatchTouchEvent(ev);
        if (isTabSwipeScreen()) {
            final int action = ev.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                swipeIgnored = false;
                swipeX0 = ev.getX();
                swipeY0 = ev.getY();
                swipeT0 = SystemClock.uptimeMillis();
                swipePointer0 = ev.getPointerId(0);
                try {
                    View hit = findTouchTarget(getWindow().getDecorView(), ev.getRawX(), ev.getRawY());
                    if (hit != null && isSwipeExcluded(hit)) swipeIgnored = true;
                } catch (Exception ignored) { swipeIgnored = false; }
            } else if (action == MotionEvent.ACTION_POINTER_DOWN) {
                swipeIgnored = true;
            } else if (action == MotionEvent.ACTION_UP) {
                boolean fire = false;
                int dir = 0;
                if (!swipeIgnored && swipePointer0 == ev.getPointerId(0) && ev.getPointerCount() == 1) {
                    float dx = ev.getX() - swipeX0;
                    float dy = ev.getY() - swipeY0;
                    long dt = SystemClock.uptimeMillis() - swipeT0;
                    float minDx = Math.max(Ui.dp(this, 64), getResources().getDisplayMetrics().widthPixels * 0.16f);
                    if (dt > 0 && dt <= 850 && Math.abs(dx) >= minDx && Math.abs(dx) > Math.abs(dy) * 1.6f && Math.abs(dy) <= Ui.dp(this, 110)) {
                        fire = true;
                        dir = dx < 0 ? 1 : -1; // swipe left -> next tab, swipe right -> previous tab
                    }
                }
                swipeIgnored = false;
                swipePointer0 = -1;
                if (fire) {
                    final int swipeDir = dir;
                    try {
                        if (prefs != null && prefs.haptics()) {
                            getWindow().getDecorView().performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                        }
                    } catch (Exception ignored) { }
                    // Swallow the finger-up so the view under it doesn't fire a click, then switch tabs.
                    getWindow().getDecorView().post(() -> {
                        try { BottomNav.handleSwipe(BaseActivity.this, swipeDir); } catch (Exception ignored) { }
                    });
                    return true;
                }
            } else if (action == MotionEvent.ACTION_CANCEL) {
                swipeIgnored = false;
                swipePointer0 = -1;
            }
        }
        return super.dispatchTouchEvent(ev);
    }

    /** Deepest visible view under a screen point (topmost child first). */
    private View findTouchTarget(View v, float rawX, float rawY) {
        if (v == null || v.getVisibility() != View.VISIBLE) return null;
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = g.getChildCount() - 1; i >= 0; i--) {
                View found = findTouchTarget(g.getChildAt(i), rawX, rawY);
                if (found != null) return found;
            }
        }
        return v.getGlobalVisibleRect(swipeHit) && swipeHit.contains((int) rawX, (int) rawY) ? v : null;
    }

    /** Touch starting on these views belongs to that control: horizontal scrollers, sliders, iOS switches, EPG grid, bottom bar. */
    private boolean isSwipeExcluded(View view) {
        View cur = view;
        while (cur != null) {
            if ("vs-bottom-nav".equals(cur.getTag())) return true;
            if (cur instanceof HorizontalScrollView || cur instanceof AbsSeekBar || cur instanceof IosSwitch) return true;
            if (cur instanceof RecyclerView) {
                RecyclerView.LayoutManager lm = ((RecyclerView) cur).getLayoutManager();
                if (lm != null && lm.canScrollHorizontally()) return true;
            }
            String cn = cur.getClass().getName();
            if (cn.contains("ViewPager") || cn.contains("EpgGrid") || cn.contains("WebView")
                    || cn.contains("SwitchCompat") || cn.contains("Slider")) return true;
            ViewParent parent = cur.getParent();
            cur = parent instanceof View ? (View) parent : null;
        }
        return false;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        prefs = ((LuciferApp) getApplication()).prefs();
        languageKey = prefs.uiLang();
        if (this instanceof PlayerActivity) {
            setTheme(R.style.Theme_Lucifer_Player);
        } else {
            // Kids Zone always uses the bright deep-space dark theme for strong contrast.
            setTheme(prefs.isLight() && !prefs.isKidsProfile() ? R.style.Theme_Lucifer_Light : R.style.Theme_Lucifer_Dark);
        }
        super.onCreate(savedInstanceState);
        ui = Ui.palette(this);
        appearanceKey = appearanceKey();
        Ui.applySystemBars(this);
    }

    private String appearanceKey() {
        return prefs.theme() + "|" + prefs.fontFamily() + "|" + prefs.fontStyle() + "|"
                + prefs.fontSize() + "|" + prefs.glass() + "|" + prefs.glassLiquid() + "|"
                + prefs.glassBlur() + "|" + prefs.highContrast() + "|" + prefs.bottomNavMode() + "|"
                + prefs.dynamicColor() + "|" + prefs.edgeToEdge() + "|" + prefs.heroMotion() + "|" + prefs.activeProfileId();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (this instanceof PlayerActivity) return;
        refreshBottomBarForJio();
        String nowLang = prefs.uiLang();
        if (languageKey != null && !nowLang.equals(languageKey)) {
            languageKey = nowLang;
            recreate();
            return;
        }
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
        if (!(this instanceof PlayerActivity)) {
            try { I18n.localize(view); } catch (Exception ignored) { }
        }
        if (!(this instanceof PlayerActivity) && prefs != null && prefs.glass()) {
            view.setBackground(Ui.ambient(this));
            Ui.refreshGlass(this);
        }
        if (!(this instanceof PlayerActivity)) {
            // Material 3 Expressive edge-to-edge: content draws behind the status and
            // navigation bars; the root view is padded with the system bar insets.
            try { Ui.applyEdgeToEdge(this, view); } catch (Exception ignored) { }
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
        bottomBarSelected = selected;
        bottomBarJio = com.luciferopensource.iptv.data.JioRepository.get(this).loggedIn();
        bottomBarView = Ui.bottomBar(this, selected);
        parent.addView(bottomBarView);
    }

    /** After signing in or out in Settings, the bottom bar (and other open tabs on resume) rebuild so Jio TV appears/disappears. */
    protected void refreshBottomBarForJio() {
        if (bottomBarView == null || bottomBarSelected == null) return;
        boolean jio = com.luciferopensource.iptv.data.JioRepository.get(this).loggedIn();
        if (jio == bottomBarJio) return;
        if (!(bottomBarView.getParent() instanceof android.widget.LinearLayout)) return;
        android.widget.LinearLayout parent = (android.widget.LinearLayout) bottomBarView.getParent();
        int idx = parent.indexOfChild(bottomBarView);
        if (idx < 0) return;
        android.view.ViewGroup.LayoutParams lp = bottomBarView.getLayoutParams();
        parent.removeViewAt(idx);
        bottomBarJio = jio;
        bottomBarView = Ui.bottomBar(this, bottomBarSelected);
        if (lp != null) parent.addView(bottomBarView, idx, lp);
        else parent.addView(bottomBarView, idx);
    }

    protected void openPlayer(Channel channel, List<Channel> list) {
        if (channel == null) return;
        if (prefs.isChannelBlocked(channel)) {
            final Channel target = channel;
            final List<Channel> keep = list;
            Dialogs.requireParentPin(this, prefs, "Blocked by Parental Lock", "Enter parent PIN to watch this channel", () -> openPlayerRaw(target, keep));
            return;
        }
        openPlayerRaw(channel, list);
    }

    /** Runs playback launch after enforcing the Wi-Fi only preference. */
    protected void guardNetwork(Runnable proceed) {
        if (NetworkPolicy.blockedByWifiOnly(this, prefs)) Dialogs.wifiOnlyDialog(this, prefs, proceed);
        else proceed.run();
    }

    private void openPlayerRaw(Channel channel, List<Channel> list) {
        ArrayList<String> ids = new ArrayList<>();
        int index = 0;
        if (list != null) {
            for (int i = 0; i < list.size(); i++) {
                Channel c = list.get(i);
                if (c == null || prefs.isChannelBlocked(c)) continue;
                ids.add(c.id);
                if (c.id.equals(channel.id)) index = ids.size() - 1;
            }
        }
        if (ids.isEmpty()) ids.add(channel.id);
        final ArrayList<String> sendIds = ids;
        final int sendIndex = index;
        guardNetwork(() -> {
            Intent i = new Intent(this, PlayerActivity.class);
            i.putExtra(PlayerActivity.EXTRA_ID, channel.id);
            i.putStringArrayListExtra(PlayerActivity.EXTRA_IDS, sendIds);
            i.putExtra(PlayerActivity.EXTRA_INDEX, sendIndex);
            startActivity(i);
        });
    }

    protected void openPlayer(Channel channel) {
        openPlayer(channel, null);
    }

    protected void openBrowse() {
        Ui.start(this, BrowseActivity.class);
    }
}
