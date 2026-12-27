package com.luciferopensource.iptv.ui;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.luciferopensource.iptv.AppearanceActivity;
import com.luciferopensource.iptv.BrowseActivity;
import com.luciferopensource.iptv.EpgActivity;
import com.luciferopensource.iptv.FavouritesActivity;
import com.luciferopensource.iptv.MainActivity;
import com.luciferopensource.iptv.LuciferApp;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.SettingsActivity;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.SourceConfig;
import com.luciferopensource.iptv.data.Sources;

import java.util.List;
import java.util.Locale;

/** Small programmatic design system shared by all screens. */
public final class Ui {
    private Ui() {}

    public static final class Palette {
        public final int bg, surface, surface2, text, text2, muted, accent, accent2, live, star, hair;
        Palette(int bg, int surface, int surface2, int text, int text2, int muted,
                int accent, int accent2, int live, int star, int hair) {
            this.bg = bg; this.surface = surface; this.surface2 = surface2;
            this.text = text; this.text2 = text2; this.muted = muted;
            this.accent = accent; this.accent2 = accent2; this.live = live;
            this.star = star; this.hair = hair;
        }
    }

    public static Palette palette(Context context) {
        Prefs p = app(context).prefs();
        if (p.highContrast()) {
            if (p.isLight()) {
                return new Palette(0xFFFFFFFF, 0xFFFFFFFF, 0xFFEDEDED, 0xFF000000,
                        0xFF111111, 0xFF222222, 0xFF0033CC, 0xFFA3001B, 0xFFB00020,
                        0xFF8A5A00, 0x66000000);
            }
            return new Palette(0xFF000000, 0xFF0A0A0A, 0xFF151515, 0xFFFFFFFF,
                    0xFFF2F2F2, 0xFFCFCFCF, 0xFFFFE600, 0xFF00E5FF, 0xFFFF453A,
                    0xFFFFD60A, 0x66FFFFFF);
        }
        if (p.isLight()) {
            return new Palette(0xFFF3F6FB, 0xFFFFFFFF, 0xFFE7ECF5, 0xFF11151D,
                    0xFF4C5666, 0xFF6B7280, 0xFF5B3DF5, 0xFF007E9A, 0xFFC81E3A,
                    0xFFA66A00, 0x22111A28);
        }
        return new Palette(0xFF07080A, 0xFF12141A, 0xFF1A1D24, 0xFFF4F4F5,
                0xFFA1A1AA, 0xFF71717A, 0xFF7C5CFF, 0xFF38E8FF, 0xFFE11D48,
                0xFFF5B83D, 0x22FFFFFF);
    }

    public static LuciferApp app(Context context) {
        return (LuciferApp) context.getApplicationContext();
    }

    public static int dp(Context c, int value) {
        return Math.round(value * c.getResources().getDisplayMetrics().density);
    }

    public static void applySystemBars(Activity activity) {
        Palette p = palette(activity);
        activity.getWindow().setStatusBarColor(p.bg);
        activity.getWindow().setNavigationBarColor(p.bg);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(
                activity.getWindow(), activity.getWindow().getDecorView());
        c.setAppearanceLightStatusBars(p.text == 0xFF11151D);
        c.setAppearanceLightNavigationBars(p.text == 0xFF11151D);
    }

    public static Typeface typeface(Context context) {
        Prefs prefs = app(context).prefs();
        String family = prefs.fontFamily();
        String name;
        switch (family) {
            case "sf-mono": name = "monospace"; break;
            case "sf-compact": name = "sans-serif-condensed"; break;
            case "mono": name = "monospace"; break;
            default: name = "sans-serif"; break;
        }
        int style = Typeface.NORMAL;
        if ("semibold".equals(prefs.fontStyle())) style = Typeface.BOLD;
        else if ("bold".equals(prefs.fontStyle())) style = Typeface.BOLD;
        else if ("italic".equals(prefs.fontStyle())) style = Typeface.ITALIC;
        return Typeface.create(name, style);
    }

    /** Applies family/style and the 85-115% typography scale to every TextView. */
    public static void applyTypography(View root) {
        if (root == null) return;
        Context c = root.getContext();
        Prefs prefs = app(c).prefs();
        float scale = prefs.fontSize() / 100f;
        Typeface tf = typeface(c);
        walk(root, tf, scale);
        try { I18n.localize(root); } catch (Exception ignored) { }
    }

    private static void walk(View v, Typeface tf, float scale) {
        if (v instanceof TextView) {
            TextView t = (TextView) v;
            Object base = t.getTag(R.id.tag_base_text_size);
            float px;
            if (base instanceof Float) {
                px = (Float) base;
            } else {
                px = t.getTextSize();
                t.setTag(R.id.tag_base_text_size, px);
            }
            t.setTextSize(TypedValue.COMPLEX_UNIT_PX, px * scale);
            t.setTypeface(tf);
        }
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) walk(g.getChildAt(i), tf, scale);
        }
    }

    public static TextView text(Context c, String value, float sp, int color) {
        TextView t = new TextView(c);
        t.setText(value == null ? null : I18n.t(c, value));
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setIncludeFontPadding(false);
        return t;
    }

    public static ImageView icon(Context c, int res, int color, int sizeDp) {
        ImageView iv = new ImageView(c);
        iv.setImageResource(res);
        iv.setColorFilter(color);
        int s = dp(c, sizeDp);
        iv.setLayoutParams(new LinearLayout.LayoutParams(s, s));
        iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
        iv.setBackground(selectable(c));
        int p = dp(c, 4);
        iv.setPadding(p, p, p, p);
        return iv;
    }

    public static android.graphics.drawable.Drawable selectable(Context c) {
        TypedValue value = new TypedValue();
        c.getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, value, true);
        return ContextCompat.getDrawable(c, value.resourceId);
    }

    public static GradientDrawable rounded(int color, float radiusDp) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(radiusDp);
        return g;
    }

    public static boolean glassOn(Context c) {
        return app(c).prefs().glass();
    }

    public static int glassBlur(Context c) {
        return app(c).prefs().glassBlur();
    }

    public static int glassIntensity(Context c) {
        return app(c).prefs().glassIntensity();
    }

    public static int glassLiquid(Context c) {
        return app(c).prefs().glassLiquid();
    }

    public static Activity activity(Context context) {
        Context c = context;
        while (c instanceof ContextWrapper) {
            if (c instanceof Activity) return (Activity) c;
            c = ((ContextWrapper) c).getBaseContext();
        }
        return c instanceof Activity ? (Activity) c : null;
    }

    public static boolean isLowRam(Context c) {
        ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
        return am != null && am.isLowRamDevice();
    }

    /** Soft aurora backdrop that gives the frosted glass real structure to blur. */
    public static Drawable ambient(Context c) {
        return new AmbientDrawable(c);
    }

    public static void refreshGlass(Activity activity) {
        GlassBackdrop.refresh(activity);
    }

    /** Theme-aware surface; glass material when enabled, solid theme surface otherwise. */
    public static Drawable surface(Context c, float radiusPx) {
        Palette p = palette(c);
        if (glassOn(c)) {
            return new GlassDrawable(c, radiusPx, false);
        }
        GradientDrawable g = rounded(p.surface, radiusPx);
        g.setStroke(Math.max(1, dp(c, 1)), p.hair);
        return g;
    }

    /** More opaque glass for text-dense panels and dialogs. */
    public static Drawable panelSurface(Context c, float radiusPx) {
        if (!glassOn(c)) return surface(c, radiusPx);
        return new GlassDrawable(c, radiusPx, true);
    }

    /** Adds a restrained press ripple without changing the surface material. */
    public static Drawable tap(Context c, Drawable content, float radiusPx) {
        int ripple = app(c).prefs().isLight() ? 0x2411151D : 0x30FFFFFF;
        Drawable mask = rounded(Color.WHITE, radiusPx);
        return new RippleDrawable(ColorStateList.valueOf(ripple), content, mask);
    }

    /** RippleDrawable does not expose its child callback; bind its glass layer to the host view. */
    public static void bindGlass(View view) {
        if (view == null) return;
        GlassDrawable glass = findGlass(view.getBackground());
        if (glass != null) glass.attach(view);
    }

    private static GlassDrawable findGlass(Drawable drawable) {
        if (drawable instanceof GlassDrawable) return (GlassDrawable) drawable;
        if (drawable instanceof LayerDrawable) {
            LayerDrawable layer = (LayerDrawable) drawable;
            for (int i = 0; i < layer.getNumberOfLayers(); i++) {
                GlassDrawable found = findGlass(layer.getDrawable(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    /** Real window blur is available on API 31+; older devices keep the translucent material. */
    public static void styleDialog(AlertDialog dlg) {
        if (dlg == null) return;
        Window w = dlg.getWindow();
        if (w == null) return;
        Context c = dlg.getContext();
        if (!glassOn(c)) return;
        WindowManager.LayoutParams lp = w.getAttributes();
        lp.dimAmount = 0.38f;
        w.setAttributes(lp);
        View decor = w.getDecorView();
        decor.setBackground(panelSurface(c, dp(c, 26)));
        bindGlass(decor);
        int screen = c.getResources().getDisplayMetrics().widthPixels;
        int screenH = c.getResources().getDisplayMetrics().heightPixels;
        int width = Math.min(dp(c, 380), screen - dp(c, 40));
        int count = 0;
        android.widget.ListView list = dlg.getListView();
        if (list != null && list.getAdapter() != null) count = list.getAdapter().getCount();
        int height = count > 4 ? Math.min(dp(c, 420), screenH - dp(c, 160))
                : WindowManager.LayoutParams.WRAP_CONTENT;
        w.setLayout(width, height);
    }

    public static void styleWindow(Window w, Context c) {
        if (w == null || !glassOn(c)) return;
        WindowManager.LayoutParams lp = w.getAttributes();
        lp.dimAmount = 0.38f;
        w.setAttributes(lp);
    }

    /** Rounded player toolbar; theme-aware and translucent only when glass is on. */
    public static GradientDrawable playerPanel(Context c) {
        boolean light = app(c).prefs().isLight();
        boolean glass = glassOn(c);
        float v = Math.max(0f, Math.min(1f, glassIntensity(c) / 100f));
        int start, end, stroke;
        if (light) {
            int a = glass ? Math.round(255f * (0.62f + 0.30f * v)) : 255;
            int b = glass ? Math.round(255f * (0.58f + 0.30f * v)) : 255;
            start = (a << 24) | 0xFFFFFF;
            end = (b << 24) | 0xF1F4FA;
            stroke = 0x3311151D;
        } else {
            int a = glass ? Math.round(255f * (0.60f + 0.32f * v)) : 255;
            int b = glass ? Math.round(255f * (0.56f + 0.32f * v)) : 255;
            start = (a << 24) | 0x12141A;
            end = (b << 24) | 0x0A0C10;
            stroke = 0x33FFFFFF;
        }
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{start, end});
        g.setCornerRadius(dp(c, 24));
        g.setStroke(dp(c, 1), stroke);
        return g;
    }

    /**
     * Translucent player control surface (circular buttons / compact popups).
     * Follows the existing Liquid Glass master toggle and intensity; falls back to
     * a clean solid translucent dark surface when glass is off.
     */
    public static GradientDrawable playerGlass(Context c, float radiusDp, boolean circle) {
        boolean glass = glassOn(c);
        float v = Math.max(0f, Math.min(1f, glassIntensity(c) / 100f));
        int a1, a2, stroke;
        if (glass) {
            a1 = Math.round(255f * (0.34f + 0.22f * v));
            a2 = Math.round(255f * (0.28f + 0.20f * v));
            stroke = 0x55FFFFFF;
        } else {
            a1 = 0xB80E1118;
            a2 = 0xA60A0C10;
            stroke = 0x26FFFFFF;
        }
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{(a1 << 24) | 0x12151D, (a2 << 24) | 0x0A0C10});
        if (circle) g.setShape(GradientDrawable.OVAL);
        else g.setCornerRadius(dp(c, Math.round(radiusDp)));
        g.setStroke(Math.max(1, dp(c, 1)), stroke);
        return g;
    }

    public static int playerText(Context c) {
        return app(c).prefs().isLight() ? 0xFF11151D : 0xFFFFFFFF;
    }

    public static int playerTextMuted(Context c) {
        return app(c).prefs().isLight() ? 0xFF4C5666 : 0xFFD4DAE5;
    }

    public static TextView chip(Context c, String label, boolean selected, View.OnClickListener click) {
        Palette p = palette(c);
        TextView t = text(c, label, 13, selected ? Color.WHITE : p.text2);
        t.setGravity(Gravity.CENTER);
        t.setSingleLine(true);
        t.setPadding(dp(c, 16), 0, dp(c, 16), 0);
        t.setMinHeight(dp(c, 40));
        float radius = dp(c, 20);
        Drawable bg = selected ? rounded(p.accent, radius) : surface(c, radius);
        t.setBackground(tap(c, bg, radius));
        bindGlass(t);
        t.setOnClickListener(click);
        t.setClickable(true);
        t.setFocusable(true);
        return t;
    }

    public static View divider(Context c) {
        Palette p = palette(c);
        View v = new View(c);
        v.setBackgroundColor(p.hair);
        v.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(c, 1))));
        return v;
    }

    public static LinearLayout rowHeader(Context c, String title, String count, String action, View.OnClickListener onAction) {
        Palette p = palette(c);
        LinearLayout row = new LinearLayout(c);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(c, 16), dp(c, 8), dp(c, 16), dp(c, 8));
        LinearLayout left = new LinearLayout(c);
        left.setOrientation(LinearLayout.VERTICAL);
        TextView t = text(c, title, 20, p.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        left.addView(t);
        if (count != null && !count.isEmpty()) {
            TextView sub = text(c, count, 12, p.muted);
            left.addView(sub);
        }
        row.addView(left, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (action != null && onAction != null) {
            TextView a = text(c, action + "  ›", 13, p.accent);
            a.setPadding(dp(c, 12), dp(c, 8), 0, dp(c, 8));
            a.setOnClickListener(onAction);
            row.addView(a);
        }
        return row;
    }

    public static GradientDrawable cardGradient(Context c, String seed) {
        int h = Math.abs((seed == null ? "" : seed).hashCode());
        float hue = h % 360;
        int a = Color.HSVToColor(new float[]{hue, 0.55f, 0.22f});
        int b = Color.HSVToColor(new float[]{(hue + 42) % 360, 0.62f, 0.12f});
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{a, b});
        g.setCornerRadius(dp(c, 16));
        return g;
    }

    public static String sourceLabel(Context c) {
        Prefs p = app(c).prefs();
        List<String> ids = p.activeSources();
        if (ids.isEmpty()) return "All Sources";
        if (ids.size() == 1) {
            SourceConfig s = Sources.byId(ids.get(0));
            return s == null ? "All Sources" : s.name;
        }
        return ids.size() + " sources";
    }

    public static String languageLabel(Context c) {
        List<String> langs = app(c).prefs().languages();
        if (langs.isEmpty()) return "All Languages";
        if (langs.size() == 1) return langs.get(0);
        return langs.size() + " languages";
    }

    public static void start(Activity a, Class<?> cls) {
        if (a.getClass() == cls) return;
        Intent i = new Intent(a, cls);
        i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        a.startActivity(i);
    }

    public static void openShortcut(Activity a, String mode) {
        if (mode == null) mode = "";
        if (a instanceof BrowseActivity && mode.equals(((BrowseActivity) a).shortcutMode())) return;
        Intent i = new Intent(a, BrowseActivity.class);
        i.putExtra(BrowseActivity.EXTRA_SHORTCUT, mode);
        i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        a.startActivity(i);
    }

    public static LinearLayout bottomBar(Activity a, Class<?> selected) {
        Palette p = palette(a);
        LinearLayout wrap = new LinearLayout(a);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(dp(a, 8), dp(a, 4), dp(a, 8), dp(a, 8));
        wrap.setClipChildren(false);
        wrap.setClipToPadding(false);

        LinearLayout bar = new LinearLayout(a);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER);
        bar.setBackground(surface(a, dp(a, 22)));
        bar.setElevation(dp(a, 10));
        bar.setClipChildren(false);
        bar.setPadding(dp(a, 4), dp(a, 4), dp(a, 4), dp(a, 4));
        String browseMode = a instanceof BrowseActivity ? ((BrowseActivity) a).shortcutMode() : "";
        addTab(a, bar, "Home", R.drawable.ic_home, MainActivity.class, selected, p, null, tabActive(a, selected, MainActivity.class));
        // Jio TV appears only for a viewer signed in to their own Jio account (same rule as desktop Settings > Startup).
        if (com.luciferopensource.iptv.data.JioRepository.get(a).loggedIn()) {
            addTab(a, bar, "Jio TV", R.drawable.ic_play, BrowseActivity.class, selected, p, "jio", "jio".equals(browseMode));
        }
        addTab(a, bar, "Free TV", R.drawable.ic_free_tv, BrowseActivity.class, selected, p, "free", "free".equals(browseMode));
        addTab(a, bar, "HD", R.drawable.ic_hd, BrowseActivity.class, selected, p, "hd", "hd".equals(browseMode));
        addTab(a, bar, "Guide", R.drawable.ic_guide, EpgActivity.class, selected, p, null, tabActive(a, selected, EpgActivity.class));
        addTab(a, bar, "Favourites", R.drawable.ic_star, FavouritesActivity.class, selected, p, null, tabActive(a, selected, FavouritesActivity.class));
        addTab(a, bar, "Settings", R.drawable.ic_settings, SettingsActivity.class, selected, p, null, tabActive(a, selected, SettingsActivity.class));
        wrap.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(a, 62)));
        LinearLayout.LayoutParams wlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        wlp.topMargin = -dp(a, 56);
        wrap.setLayoutParams(wlp);
        return wrap;
    }

    private static boolean tabActive(Activity a, Class<?> selected, Class<?> tabCls) {
        return selected != null ? tabCls == selected : a.getClass() == tabCls;
    }

    private static void addTab(Activity a, LinearLayout bar, String label, int iconRes,
                               Class<?> cls, Class<?> selected, Palette p, String shortcut, boolean active) {
        LinearLayout item = new LinearLayout(a);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setGravity(Gravity.CENTER);
        item.setPadding(dp(a, 1), dp(a, 4), dp(a, 1), dp(a, 4));
        item.setContentDescription(label);
        if (shortcut != null) item.setOnClickListener(v -> openShortcut(a, shortcut));
        else item.setOnClickListener(v -> start(a, cls));
        int radius = dp(a, 14);
        if (active) {
            int tint = (p.accent & 0x00FFFFFF) | 0x26000000;
            item.setBackground(tap(a, rounded(tint, radius), radius));
        } else {
            item.setBackground(tap(a, new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT), radius));
        }
        ImageView icon = icon(a, iconRes, active ? p.accent : p.text2, 21);
        icon.setBackground(null);
        item.addView(icon);
        TextView t = text(a, label, 9, active ? p.accent : p.text2);
        t.setGravity(Gravity.CENTER);
        t.setMaxLines(1);
        t.setIncludeFontPadding(false);
        t.setPadding(0, dp(a, 2), 0, 0);
        item.addView(t);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.MATCH_PARENT, 1f);
        lp.setMargins(dp(a, 1), 0, dp(a, 1), 0);
        bar.addView(item, lp);
    }

    public static void toast(Context c, String msg) {
        if (!(c instanceof Activity) || msg == null || msg.isEmpty()) return;
        Activity a = (Activity) c;
        View content = a.findViewById(android.R.id.content);
        if (!(content instanceof android.widget.FrameLayout)) return;
        android.widget.FrameLayout host = (android.widget.FrameLayout) content;
        TextView t = text(a, msg, 13, Color.WHITE);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(a, 18), dp(a, 12), dp(a, 18), dp(a, 12));
        t.setBackground(rounded(0xE612141A, dp(a, 14)));
        t.setElevation(dp(a, 8));
        android.widget.FrameLayout.LayoutParams lp = new android.widget.FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        lp.bottomMargin = dp(a, 98);
        host.addView(t, lp);
        applyTypography(t);
        t.setAlpha(0f);
        t.animate().alpha(1f).setDuration(150).start();
        t.postDelayed(() -> t.animate().alpha(0f).setDuration(180)
                .withEndAction(() -> host.removeView(t)).start(), 2200);
    }

    public static ColorStateList tint(int color) {
        return ColorStateList.valueOf(color);
    }

    public static String fmtCount(int n) {
        return String.format(Locale.US, "%,d", n);
    }
}
