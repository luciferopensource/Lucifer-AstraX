package com.luciferopensource.iptv.ui;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.widget.AbsListView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.widget.NestedScrollView;
import androidx.recyclerview.widget.RecyclerView;

import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.luciferopensource.iptv.BrowseActivity;
import com.luciferopensource.iptv.EpgActivity;
import com.luciferopensource.iptv.FavouritesActivity;
import com.luciferopensource.iptv.MainActivity;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.SettingsActivity;
import com.luciferopensource.iptv.data.JioRepository;
import com.luciferopensource.iptv.data.Prefs;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Bottom tab navigation with four user-selectable styles (Settings > Appearance > Bottom tabs):
 *  - autohide: the bar shows briefly, then slides away; a small handle (tap) or an upward swipe from the
 *              bottom edge brings it back (default).
 *  - scroll:   the bar slides away while the content scrolls down and returns when it scrolls up / at top.
 *  - pill:     a small floating pill (current tab) opens the full tab list in a bottom sheet.
 *  - classic:  the bar is always visible.
 * Everything else (tab order, Jio TV tab only when signed in, active tab highlight) is shared.
 */
public final class BottomNav {
    private BottomNav() { }

    public static final String MODE_AUTOHIDE = "autohide";
    public static final String MODE_SCROLL = "scroll";
    public static final String MODE_PILL = "pill";
    public static final String MODE_CLASSIC = "classic";
    public static final String[] MODE_KEYS = {MODE_AUTOHIDE, MODE_SCROLL, MODE_PILL, MODE_CLASSIC};
    private static final String[] MODE_LABELS = {"Auto-hide + handle", "Hide on scroll", "Floating pill + menu", "Always visible"};
    private static final String[] MODE_OPTIONS = {
            "Auto-hide + handle  (recommended)",
            "Hide on scroll",
            "Floating pill + menu",
            "Always visible  (classic bar)",
    };

    public static String modeLabel(String mode) {
        for (int i = 0; i < MODE_KEYS.length; i++) if (MODE_KEYS[i].equals(mode)) return MODE_LABELS[i];
        return MODE_LABELS[0];
    }

    /** Shared picker used by Settings > Appearance and the Appearance screen. */
    public static void pick(Activity a, Prefs prefs, Runnable after) {
        int sel = 0;
        for (int i = 0; i < MODE_KEYS.length; i++) if (MODE_KEYS[i].equals(prefs.bottomNavMode())) sel = i;
        Dialogs.options(a, "Bottom tabs", MODE_OPTIONS, sel, i -> {
            int idx = Math.max(0, Math.min(MODE_KEYS.length - 1, i));
            prefs.setBottomNavMode(MODE_KEYS[idx]);
            if (after != null) after.run();
        });
    }

    // ------------------------------------------------------------------ tabs

    private static final class Tab {
        final String label;
        final int icon;
        final Class<?> cls;
        final String shortcut;
        final boolean active;
        Tab(String label, int icon, Class<?> cls, String shortcut, boolean active) {
            this.label = label;
            this.icon = icon;
            this.cls = cls;
            this.shortcut = shortcut;
            this.active = active;
        }
        void go(Activity a) {
            if (shortcut != null) Ui.openShortcut(a, shortcut);
            else Ui.start(a, cls);
        }
    }

    private static boolean tabActive(Activity a, Class<?> selected, Class<?> tabCls) {
        return selected != null ? tabCls == selected : a.getClass() == tabCls;
    }

    private static List<Tab> tabs(Activity a, Class<?> selected) {
        List<Tab> list = new ArrayList<>();
        String browseMode = a instanceof BrowseActivity ? ((BrowseActivity) a).shortcutMode() : "";
        list.add(new Tab("Home", R.drawable.ic_home, MainActivity.class, null, tabActive(a, selected, MainActivity.class)));
        // Jio TV appears only for a viewer signed in to their own Jio account (same rule as desktop Settings > Startup).
        if (JioRepository.get(a).loggedIn()) {
            list.add(new Tab("Jio TV", R.drawable.ic_play, BrowseActivity.class, "jio", "jio".equals(browseMode)));
        }
        list.add(new Tab("Free TV", R.drawable.ic_free_tv, BrowseActivity.class, "free", "free".equals(browseMode)));
        list.add(new Tab("HD", R.drawable.ic_hd, BrowseActivity.class, "hd", "hd".equals(browseMode)));
        list.add(new Tab("Guide", R.drawable.ic_guide, EpgActivity.class, null, tabActive(a, selected, EpgActivity.class)));
        list.add(new Tab("Favourites", R.drawable.ic_star, FavouritesActivity.class, null, tabActive(a, selected, FavouritesActivity.class)));
        list.add(new Tab("Settings", R.drawable.ic_settings, SettingsActivity.class, null, tabActive(a, selected, SettingsActivity.class)));
        return list;
    }

    // ------------------------------------------------------------------ entry point

    /**
     * Horizontal swipe between the main tabs (same order as the bottom bar):
     * dir +1 = next tab (finger swiped right-to-left), dir -1 = previous tab (swiped left-to-right).
     * Only the real tab screens are handled; returns true when the tab was switched.
     */
    public static boolean handleSwipe(Activity a, int dir) {
        if (a == null || dir == 0) return false;
        List<Tab> list = tabs(a, null);
        int cur = -1;
        for (int i = 0; i < list.size(); i++) {
            if (list.get(i).active) { cur = i; break; }
        }
        if (cur < 0 && a instanceof BrowseActivity) {
            // General Browse (no shortcut extra) behaves as Free TV for swiping.
            String mode = ((BrowseActivity) a).shortcutMode();
            for (int i = 0; i < list.size(); i++) {
                if (list.get(i).shortcut != null && list.get(i).shortcut.equals(mode)) { cur = i; break; }
            }
            if (cur < 0) {
                for (int i = 0; i < list.size(); i++) {
                    if ("free".equals(list.get(i).shortcut)) { cur = i; break; }
                }
            }
        }
        if (cur < 0) return false;
        int next = cur + dir;
        if (next < 0 || next >= list.size()) return false;
        list.get(next).go(a);
        try {
            if (dir > 0) a.overridePendingTransition(R.anim.tab_in_right, R.anim.tab_out_left);
            else a.overridePendingTransition(R.anim.tab_in_left, R.anim.tab_out_right);
        } catch (Exception ignored) { }
        return true;
    }

    /** Builds the bottom navigation view (the bar, handle or pill depending on the saved style). */
    public static View create(Activity a, Class<?> selected) {
        Ui.Palette p = Ui.palette(a);
        Prefs prefs = Ui.app(a).prefs();
        final String mode = prefs.bottomNavMode();
        List<Tab> tabs = tabs(a, selected);

        FrameLayout root = new FrameLayout(a);
        // Used by BaseActivity's horizontal tab-swipe handler so swipes on the bar itself don't switch tabs.
        root.setTag("vs-bottom-nav");
        root.setClipChildren(false);
        root.setClipToPadding(false);
        LinearLayout.LayoutParams rootLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(a, 74));
        rootLp.topMargin = -Ui.dp(a, 56);
        root.setLayoutParams(rootLp);

        // ---- the tab bar (classic / auto-hide / scroll styles)
        LinearLayout wrap = new LinearLayout(a);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(Ui.dp(a, 8), Ui.dp(a, 4), Ui.dp(a, 8), Ui.dp(a, 8));
        wrap.setClipChildren(false);
        wrap.setClipToPadding(false);

        LinearLayout bar = new LinearLayout(a);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER);
        bar.setBackground(Ui.surface(a, Ui.dp(a, 22)));
        bar.setElevation(Ui.dp(a, 10));
        bar.setClipChildren(false);
        bar.setPadding(Ui.dp(a, 4), Ui.dp(a, 4), Ui.dp(a, 4), Ui.dp(a, 4));
        for (Tab t : tabs) addTab(a, bar, p, t);
        wrap.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(a, 62)));
        FrameLayout.LayoutParams wrapLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        root.addView(wrap, wrapLp);

        if (MODE_PILL.equals(mode)) {
            wrap.setVisibility(View.GONE);
            Tab current = null;
            for (Tab t : tabs) if (t.active) { current = t; break; }
            final Tab active = current != null ? current : new Tab("Tabs", R.drawable.ic_more_vert, null, null, false);
            final Tab activeTab = active;
            LinearLayout pill = new LinearLayout(a);
            pill.setOrientation(LinearLayout.HORIZONTAL);
            pill.setGravity(Gravity.CENTER_VERTICAL);
            pill.setPadding(Ui.dp(a, 14), 0, Ui.dp(a, 16), 0);
            float r = Ui.dp(a, 22);
            pill.setBackground(Ui.tap(a, Ui.panelSurface(a, r), r));
            Ui.bindGlass(pill);
            pill.setElevation(Ui.dp(a, 8));
            pill.setClickable(true);
            pill.setFocusable(true);
            pill.setContentDescription("Tabs menu");
            ImageView icon = Ui.icon(a, active.icon, p.accent, 19);
            icon.setBackground(null);
            pill.addView(icon);
            TextView label = Ui.text(a, active.label, 13, p.text);
            label.setTypeface(label.getTypeface(), Typeface.BOLD);
            label.setPadding(Ui.dp(a, 8), 0, 0, 0);
            pill.addView(label);
            pill.setOnClickListener(v -> { Ui.haptic(v); showTabSheet(a, tabs, activeTab); });
            FrameLayout.LayoutParams plp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(a, 44), Gravity.BOTTOM | Gravity.END);
            plp.rightMargin = Ui.dp(a, 16);
            plp.bottomMargin = Ui.dp(a, 12);
            root.addView(pill, plp);
            return root;
        }

        View handle = null;
        if (MODE_AUTOHIDE.equals(mode)) {
            handle = buildHandle(a, p);
            handle.setVisibility(View.INVISIBLE);
            FrameLayout.LayoutParams hlp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(a, 28), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
            hlp.bottomMargin = Ui.dp(a, 5);
            root.addView(handle, hlp);
        }

        final Controller ctl = new Controller(a, root, wrap, handle, mode);
        root.addOnAttachStateChangeListener(ctl);
        if (handle != null) {
            handle.setOnClickListener(v -> {
                Ui.hapticTap(v);
                ctl.showBar(true);
                ctl.scheduleAutoHide();
            });
            root.setOnTouchListener(ctl);
        }
        return root;
    }

    private static void addTab(Activity a, LinearLayout bar, Ui.Palette p, final Tab tab) {
        LinearLayout item = new LinearLayout(a);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setGravity(Gravity.CENTER);
        item.setPadding(Ui.dp(a, 1), Ui.dp(a, 4), Ui.dp(a, 1), Ui.dp(a, 4));
        item.setContentDescription(tab.label);
        item.setOnClickListener(v -> {
            Ui.haptic(v);
            tab.go(a);
        });
        int radius = Ui.dp(a, 14);
        if (tab.active) {
            int tint = (p.accent & 0x00FFFFFF) | 0x26000000;
            item.setBackground(Ui.tap(a, Ui.rounded(tint, radius), radius));
        } else {
            item.setBackground(Ui.tap(a, new ColorDrawable(Color.TRANSPARENT), radius));
        }
        ImageView icon = Ui.icon(a, tab.icon, tab.active ? p.accent : p.text2, 21);
        icon.setBackground(null);
        item.addView(icon);
        TextView t = Ui.text(a, tab.label, 9, tab.active ? p.accent : p.text2);
        t.setGravity(Gravity.CENTER);
        t.setMaxLines(1);
        t.setIncludeFontPadding(false);
        t.setPadding(0, Ui.dp(a, 2), 0, 0);
        item.addView(t);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f);
        lp.setMargins(Ui.dp(a, 1), 0, Ui.dp(a, 1), 0);
        bar.addView(item, lp);
    }

    /** The small labelled grabber left at the bottom edge while the bar is hidden (auto-hide style). */
    private static View buildHandle(Activity a, Ui.Palette p) {
        LinearLayout handle = new LinearLayout(a);
        handle.setOrientation(LinearLayout.HORIZONTAL);
        handle.setGravity(Gravity.CENTER_VERTICAL);
        handle.setPadding(Ui.dp(a, 12), 0, Ui.dp(a, 14), 0);
        handle.setContentDescription("Show tabs");
        handle.setClickable(true);
        handle.setFocusable(true);
        handle.setElevation(Ui.dp(a, 6));
        handle.setBackground(Ui.tap(a,
                Ui.rounded((p.surface & 0x00FFFFFF) | 0xE6000000, Ui.dp(a, 14)), Ui.dp(a, 14)));
        ImageView up = Ui.icon(a, R.drawable.ic_chevron, p.text2, 14);
        up.setBackground(null);
        up.setRotation(-90f); // the chevron points right by default: rotate it to point up ("tabs are below")
        handle.addView(up);
        TextView label = Ui.text(a, "Tabs", 10, p.text2);
        label.setTypeface(label.getTypeface(), Typeface.BOLD);
        label.setLetterSpacing(0.06f);
        label.setPadding(Ui.dp(a, 3), 0, 0, 0);
        handle.addView(label);
        return handle;
    }

    // ------------------------------------------------------------------ floating pill: tab sheet

    private static void showTabSheet(final Activity a, List<Tab> tabs, Tab active) {
        final Ui.Palette p = Ui.palette(a);
        final BottomSheetDialog dialog = Sheets.create(a);
        LinearLayout root = new LinearLayout(a);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(Ui.dp(a, 16), Ui.dp(a, 14), Ui.dp(a, 16), Ui.dp(a, 18));
        root.setBackground(Ui.panelSurface(a, Ui.dp(a, 22)));
        root.setClickable(true);

        TextView title = Ui.text(a, "Go to", 13, p.muted);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        title.setLetterSpacing(0.08f);
        title.setPadding(Ui.dp(a, 8), Ui.dp(a, 4), Ui.dp(a, 8), Ui.dp(a, 8));
        root.addView(title);

        for (final Tab t : tabs) {
            LinearLayout row = new LinearLayout(a);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(Ui.dp(a, 14), 0, Ui.dp(a, 14), 0);
            float r = Ui.dp(a, 14);
            row.setBackground(Ui.tap(a, Ui.rounded(t.active ? ((p.accent & 0x00FFFFFF) | 0x26000000) : Color.TRANSPARENT, r), r));
            row.setClickable(true);
            row.setFocusable(true);
            row.setContentDescription("Tab: " + t.label);
            ImageView icon = Ui.icon(a, t.icon, t.active ? p.accent : p.text2, 22);
            icon.setBackground(null);
            row.addView(icon);
            TextView label = Ui.text(a, t.label, 15, t.active ? p.accent : p.text);
            label.setTypeface(label.getTypeface(), Typeface.BOLD);
            label.setPadding(Ui.dp(a, 14), 0, 0, 0);
            row.addView(label, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            if (t.active) {
                ImageView check = Ui.icon(a, R.drawable.ic_check, p.accent, 20);
                check.setBackground(null);
                row.addView(check);
            }
            row.setOnClickListener(v -> {
                Ui.haptic(v);
                dialog.dismiss();
                t.go(a);
            });
            LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(a, 52));
            rlp.setMargins(0, Ui.dp(a, 2), 0, Ui.dp(a, 2));
            root.addView(row, rlp);
        }

        dialog.setContentView(root);
        dialog.setOnShowListener(d -> {
            Ui.styleWindow(dialog.getWindow(), a);
            View sheet = dialog.findViewById(com.google.android.material.R.id.design_bottom_sheet);
            if (sheet != null) sheet.setBackgroundColor(Color.TRANSPARENT);
        });
        Ui.applyTypography(root);
        dialog.show();
    }

    // ------------------------------------------------------------------ behaviour (auto-hide + scroll styles)

    private static final class Controller implements View.OnAttachStateChangeListener, ViewTreeObserver.OnScrollChangedListener, View.OnTouchListener {
        private final Activity a;
        private final FrameLayout root;
        private final LinearLayout wrap;
        private final View handle;
        private final String mode;
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final float hiddenY;
        private final Map<View, Integer> offsets = new HashMap<>();
        private final List<RecyclerView> hooked = new ArrayList<>();
        private boolean attached;
        private boolean shown = true;
        private int scrollAcc;
        private float downY;
        private boolean edgeGesture;
        private View decor;

        private final Runnable autoHide = () -> hideBar(true);

        Controller(Activity a, FrameLayout root, LinearLayout wrap, View handle, String mode) {
            this.a = a;
            this.root = root;
            this.wrap = wrap;
            this.handle = handle;
            this.mode = mode;
            this.hiddenY = Ui.dp(a, 96);
        }

        // ---- attach / detach
        @Override public void onViewAttachedToWindow(View v) {
            attached = true;
            if (MODE_AUTOHIDE.equals(mode)) {
                shown = true;
                wrap.setVisibility(View.VISIBLE);
                wrap.setTranslationY(0f);
                wrap.setAlpha(1f);
                if (handle != null) handle.setVisibility(View.INVISIBLE);
                scheduleAutoHide();
            } else if (MODE_SCROLL.equals(mode)) {
                decor = a.getWindow().getDecorView();
                try { decor.getViewTreeObserver().addOnScrollChangedListener(this); } catch (Exception ignored) { }
                root.post(this::hookScrollers);
            }
        }

        @Override public void onViewDetachedFromWindow(View v) {
            attached = false;
            handler.removeCallbacksAndMessages(null);
            if (decor != null) {
                try {
                    if (decor.getViewTreeObserver().isAlive()) decor.getViewTreeObserver().removeOnScrollChangedListener(this);
                } catch (Exception ignored) { }
                decor = null;
            }
            for (RecyclerView rv : hooked) {
                try { rv.removeOnScrollListener(scrollListener); } catch (Exception ignored) { }
            }
            hooked.clear();
            offsets.clear();
        }

        private final RecyclerView.OnScrollListener scrollListener = new RecyclerView.OnScrollListener() {
            @Override public void onScrolled(RecyclerView rv, int dx, int dy) { onTreeScroll(); }
        };

        // ---- show / hide
        void scheduleAutoHide() {
            handler.removeCallbacks(autoHide);
            if (attached && MODE_AUTOHIDE.equals(mode)) handler.postDelayed(autoHide, 3500L);
        }

        void showBar(boolean animate) {
            if (shown) return;
            shown = true;
            wrap.animate().cancel();
            wrap.setVisibility(View.VISIBLE);
            if (handle != null) handle.setVisibility(View.INVISIBLE);
            if (animate && attached) {
                wrap.setTranslationY(hiddenY);
                wrap.setAlpha(0f);
                wrap.animate().translationY(0f).alpha(1f).setDuration(200).start();
            } else {
                wrap.setTranslationY(0f);
                wrap.setAlpha(1f);
            }
        }

        void hideBar(boolean animate) {
            if (!shown) return;
            shown = false;
            handler.removeCallbacks(autoHide);
            wrap.animate().cancel();
            final Runnable done = () -> {
                if (shown) return;
                wrap.setVisibility(View.INVISIBLE);
                wrap.setTranslationY(0f);
                wrap.setAlpha(1f);
                if (handle != null) {
                    handle.setVisibility(View.VISIBLE);
                    handle.setAlpha(0f);
                    handle.animate().alpha(1f).setDuration(160).start();
                }
            };
            if (animate && attached) {
                wrap.animate().translationY(hiddenY).alpha(0f).setDuration(180).withEndAction(done).start();
            } else {
                done.run();
            }
        }

        // ---- edge swipe (auto-hide style): swipe up from the bottom edge brings the bar back
        @Override public boolean onTouch(View v, android.view.MotionEvent ev) {
            if (!MODE_AUTOHIDE.equals(mode) || shown) return false;
            switch (ev.getActionMasked()) {
                case android.view.MotionEvent.ACTION_DOWN:
                    if (ev.getY() >= root.getHeight() - Ui.dp(a, 30)) {
                        edgeGesture = true;
                        downY = ev.getY();
                        return true;
                    }
                    return false;
                case android.view.MotionEvent.ACTION_MOVE:
                    if (edgeGesture && downY - ev.getY() > Ui.dp(a, 20)) {
                        edgeGesture = false;
                        showBar(true);
                        scheduleAutoHide();
                        return true;
                    }
                    return edgeGesture;
                case android.view.MotionEvent.ACTION_UP:
                case android.view.MotionEvent.ACTION_CANCEL:
                    boolean was = edgeGesture;
                    edgeGesture = false;
                    return was;
                default:
                    return edgeGesture;
            }
        }

        // ---- scroll style
        private void hookScrollers() {
            if (decor == null) return;
            List<View> all = new ArrayList<>();
            collectScrollers(decor, all);
            for (View v : all) {
                if (v instanceof RecyclerView) {
                    RecyclerView rv = (RecyclerView) v;
                    if (!hooked.contains(rv)) {
                        rv.addOnScrollListener(scrollListener);
                        hooked.add(rv);
                    }
                }
            }
            onTreeScroll();
        }

        private void collectScrollers(View v, List<View> out) {
            if (v instanceof RecyclerView) {
                RecyclerView.LayoutManager lm = ((RecyclerView) v).getLayoutManager();
                if (lm != null && lm.canScrollVertically()) out.add(v);
            } else if (v instanceof NestedScrollView || v instanceof ScrollView || v instanceof AbsListView) {
                if (v.canScrollVertically(1) || v.canScrollVertically(-1)) out.add(v);
            }
            if (v instanceof ViewGroup) {
                ViewGroup g = (ViewGroup) v;
                for (int i = 0; i < g.getChildCount(); i++) collectScrollers(g.getChildAt(i), out);
            }
        }

        private static int vOffset(View v) {
            if (v instanceof RecyclerView) return ((RecyclerView) v).computeVerticalScrollOffset();
            if (v instanceof AbsListView) {
                AbsListView lv = (AbsListView) v;
                if (lv.getChildCount() == 0) return 0;
                View first = lv.getChildAt(0);
                return lv.getFirstVisiblePosition() * Math.max(1, first.getHeight()) - first.getTop() + lv.getPaddingTop();
            }
            return v.getScrollY();
        }

        @Override public void onScrollChanged() { onTreeScroll(); }

        private void onTreeScroll() {
            if (!attached || !MODE_SCROLL.equals(mode) || decor == null) return;
            List<View> all = new ArrayList<>();
            collectScrollers(decor, all);
            if (all.isEmpty()) return;
            int delta = 0, total = 0;
            for (View v : all) {
                int off = vOffset(v);
                Integer prev = offsets.put(v, off);
                total += Math.max(0, off);
                if (prev != null) {
                    int d = off - prev;
                    if (Math.abs(d) < Ui.dp(a, 800)) delta += d;
                }
            }
            if (total <= Ui.dp(a, 4)) {
                scrollAcc = 0;
                showBar(true);
                return;
            }
            if (delta == 0) return;
            if ((delta > 0) == (scrollAcc > 0)) scrollAcc += delta; else scrollAcc = delta;
            int threshold = Ui.dp(a, 8);
            if (scrollAcc > threshold) {
                scrollAcc = 0;
                hideBar(true);
            } else if (scrollAcc < -threshold) {
                scrollAcc = 0;
                showBar(true);
            }
        }
    }
}
