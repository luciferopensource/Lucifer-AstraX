package com.luciferopensource.iptv.ui;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.WallpaperColors;
import android.app.WallpaperManager;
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
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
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

        /** True for the light theme (dark text on light surfaces). */
        public boolean isLight() {
            return (text & 0x00FFFFFF) < 0x808080;
        }
    }

    public static Palette palette(Context context) {
        Prefs p = app(context).prefs();
        Palette out = basePalette(context);
        if (!p.colourBlindSafe()) return out;
        // Okabe-Ito inspired colour-blind-safe status palette: blue accent, orange live, yellow star.
        return new Palette(out.bg, out.surface, out.surface2, out.text, out.text2, out.muted,
                0xFF0072B2, 0xFF56B4E9, 0xFFD55E00, 0xFFE6C200, out.hair);
    }

    private static Palette basePalette(Context context) {
        Prefs p = app(context).prefs();
        if (p.isKidsProfile()) {
            // Phase 4 Kids Zone: bright deep-space theme (indigo + berry + mint) regardless of the adult theme.
            return new Palette(0xFF0F1B3D, 0xFF1A2A5C, 0xFF24397A, 0xFFFFFFFF,
                    0xFFD3E0FF, 0xFF9FB3E6, 0xFFE84A8A, 0xFF3FD9C4, 0xFFFF5A67, 0xFFFFD23F, 0x33FFFFFF);
        }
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
        Palette pk = themePackPalette(p, p.effectiveThemePack(), p.isLight());
        if (pk != null) return pk;
        int dynA = dynamicAccent(context, p.isLight(), false);
        int dynB = dynamicAccent(context, p.isLight(), true);
        if (p.isLight()) {
            return new Palette(0xFFF3F6FB, 0xFFFFFFFF, 0xFFE7ECF5, 0xFF11151D,
                    0xFF4C5666, 0xFF6B7280, dynA != 0 ? dynA : 0xFF5B3DF5, dynB != 0 ? dynB : 0xFF007E9A, 0xFFC81E3A,
                    0xFFA66A00, 0x22111A28);
        }
        return new Palette(0xFF07080A, 0xFF12141A, 0xFF1A1D24, 0xFFF4F4F5,
                0xFFA1A1AA, 0xFF71717A, dynA != 0 ? dynA : 0xFF7C5CFF, dynB != 0 ? dynB : 0xFF38E8FF, 0xFFE11D48,
                0xFFF5B83D, 0x22FFFFFF);
    }

    // ---- Chameleon Glass theme packs (seasonal + Kids + per-profile via Prefs) ----
    /** Returns the theme-pack palette, or null for Classic / Chameleon Live (which keep the base + wallpaper palette). */
    private static Palette themePackPalette(Prefs p, String pack, boolean light) {
        if (pack == null || "classic".equals(pack) || "chameleon".equals(pack)) return null;
        if ("kids".equals(pack)) {
            // Kids Sunny pack: can also be chosen on any profile; Kids profiles get the Kids Zone palette above.
            if (light) return new Palette(0xFFFFF8E7, 0xFFFFFFFF, 0xFFFFEFC7, 0xFF2A1B04, 0xFF5A4218, 0xFF7A6538, 0xFFD98F00, 0xFF0E9E8A, 0xFFC81E3A, 0xFFB57A00, 0x22FFB300);
            return new Palette(0xFF160F26, 0xFF211838, 0xFF2E2350, 0xFFFFFFFF, 0xFFF0E7FF, 0xFFBDAEE0, 0xFFFFC638, 0xFF38D6BE, 0xFFFF5A67, 0xFFFFD23F, 0x33FFFFFF);
        }
        int bg, sf, sf2, c1, c2;
        if (light) {
            switch (pack) {
                case "winter": bg = 0xFFEEF4FB; sf = 0xFFFFFFFF; sf2 = 0xFFDDE9F7; c1 = 0xFF1F6FD0; c2 = 0xFF5A4FD8; break;
                case "spring": bg = 0xFFFFF2F7; sf = 0xFFFFFFFF; sf2 = 0xFFFFE0EC; c1 = 0xFFD6336C; c2 = 0xFF1F9D6B; break;
                case "monsoon": bg = 0xFFEEF6FA; sf = 0xFFFFFFFF; sf2 = 0xFFDDEDF5; c1 = 0xFF0E7C9E; c2 = 0xFF2F5FD8; break;
                case "festive": bg = 0xFFFFF5EA; sf = 0xFFFFFFFF; sf2 = 0xFFFFE6CC; c1 = 0xFFB36A00; c2 = 0xFFD12A6A; break;
                case "summer": bg = 0xFFFFF3EC; sf = 0xFFFFFFFF; sf2 = 0xFFFFE0D0; c1 = 0xFFC2481A; c2 = 0xFFD62F7A; break;
                default: return null;
            }
            return new Palette(bg, sf, sf2, 0xFF11151D, 0xFF4C5666, 0xFF6B7280, c1, c2, 0xFFC81E3A, 0xFFA66A00, 0x22111A28);
        }
        switch (pack) {
            case "winter": bg = 0xFF070B14; sf = 0xFF101A2A; sf2 = 0xFF17263D; c1 = 0xFF7CC4FF; c2 = 0xFF968CFF; break;
            case "spring": bg = 0xFF120A10; sf = 0xFF1E1019; sf2 = 0xFF2A1624; c1 = 0xFFFF80B2; c2 = 0xFF68E2A8; break;
            case "monsoon": bg = 0xFF060C12; sf = 0xFF0D1820; sf2 = 0xFF12242F; c1 = 0xFF40C4E8; c2 = 0xFF4684FF; break;
            case "festive": bg = 0xFF120B07; sf = 0xFF1E120B; sf2 = 0xFF2A1A10; c1 = 0xFFFFA840; c2 = 0xFFF0508E; break;
            case "summer": bg = 0xFF120A08; sf = 0xFF1E110D; sf2 = 0xFF2A1712; c1 = 0xFFFF7640; c2 = 0xFFFF54A4; break;
            default: return null;
        }
        return new Palette(bg, sf, sf2, 0xFFF4F4F5, 0xFFA1A1AA, 0xFF71717A, c1, c2, 0xFFE11D48, 0xFFF5B83D, 0x22FFFFFF);
    }

    // ---- Material You / dynamic colour (wallpaper accent) ----
    private static volatile int dynDarkA, dynDarkB, dynLightA, dynLightB;
    private static volatile boolean dynLoaded;

    public static void invalidateDynamicColors() {
        dynLoaded = false;
        dynDarkA = dynDarkB = dynLightA = dynLightB = 0;
    }

    private static int dynamicAccent(Context c, boolean light, boolean second) {
        try {
            if (!app(c).prefs().dynamicColor()) return 0;
            if (!dynLoaded) loadDynamicColors(c);
        } catch (Throwable ignored) { return 0; }
        return light ? (second ? dynLightB : dynLightA) : (second ? dynDarkB : dynDarkA);
    }

    private static void loadDynamicColors(Context c) {
        dynLoaded = true;
        try {
            if (Build.VERSION.SDK_INT < 27) return;
            WallpaperManager wm = WallpaperManager.getInstance(app(c));
            WallpaperColors wc = wm.getWallpaperColors(WallpaperManager.FLAG_SYSTEM);
            if (wc == null || wc.getPrimaryColor() == null) return;
            int pa = wc.getPrimaryColor().toArgb();
            int sa = wc.getTertiaryColor() != null ? wc.getTertiaryColor().toArgb()
                    : (wc.getSecondaryColor() != null ? wc.getSecondaryColor().toArgb() : pa);
            float[] hsv = new float[3];
            Color.colorToHSV(pa, hsv);
            dynDarkA = Color.HSVToColor(new float[]{hsv[0], Math.min(1f, Math.max(0.58f, 0.60f + hsv[1] * 0.25f)), 0.95f});
            dynLightA = Color.HSVToColor(new float[]{hsv[0], Math.min(1f, Math.max(0.62f, 0.66f + hsv[1] * 0.20f)), 0.55f});
            Color.colorToHSV(sa, hsv);
            dynDarkB = Color.HSVToColor(new float[]{hsv[0], Math.min(1f, Math.max(0.52f, hsv[1])), 0.96f});
            dynLightB = Color.HSVToColor(new float[]{hsv[0], Math.min(1f, Math.max(0.58f, hsv[1])), 0.44f});
        } catch (Throwable ignored) { }
    }

    public static LuciferApp app(Context context) {
        return (LuciferApp) context.getApplicationContext();
    }

    /** Solid themed surface colour (for rows/panels drawn without glass). */
    public static int surfaceColor(Context c) {
        return palette(c).surface;
    }

    public static int dp(Context c, int value) {
        return Math.round(value * c.getResources().getDisplayMetrics().density);
    }

    public static void applySystemBars(Activity activity) {
        Palette p = palette(activity);
        boolean edge = edgeToEdgeOn(activity);
        activity.getWindow().setStatusBarColor(edge ? Color.TRANSPARENT : p.bg);
        activity.getWindow().setNavigationBarColor(edge ? Color.TRANSPARENT : p.bg);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(
                activity.getWindow(), activity.getWindow().getDecorView());
        c.setAppearanceLightStatusBars(p.text == 0xFF11151D);
        c.setAppearanceLightNavigationBars(p.text == 0xFF11151D);
    }

    // ---- Edge-to-edge (draw behind system bars, pad content with insets) ----

    public static boolean edgeToEdgeOn(Context c) {
        try { return app(c).prefs().edgeToEdge(); } catch (Throwable ignored) { return false; }
    }

    public static boolean isTwoPane(Context c) {
        return c != null && c.getResources().getConfiguration().smallestScreenWidthDp >= 600;
    }

    public static void applyEdgeToEdge(Activity activity, View root) {
        if (activity == null || root == null) return;
        boolean on = edgeToEdgeOn(activity);
        Window w = activity.getWindow();
        WindowCompat.setDecorFitsSystemWindows(w, !on);
        if (!on) return;
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            w.setStatusBarContrastEnforced(false);
            w.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                WindowManager.LayoutParams lp = w.getAttributes();
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                w.setAttributes(lp);
            } catch (Throwable ignored) { }
        }
        final int l = root.getPaddingLeft(), t = root.getPaddingTop(), r = root.getPaddingRight(), b = root.getPaddingBottom();
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            v.setPadding(l + bars.left, t + bars.top, r + bars.right, b + bars.bottom);
            return insets;
        });
        ViewCompat.requestApplyInsets(root);
    }

    // ---- Haptics (respects the Appearance toggle) ----

    public static void haptic(View v) {
        if (v == null) return;
        try {
            if (app(v.getContext()).prefs().haptics()) {
                v.performHapticFeedback(android.view.HapticFeedbackConstants.CONTEXT_CLICK);
            }
        } catch (Throwable ignored) { }
    }

    public static void hapticTap(View v) {
        if (v == null) return;
        try {
            if (app(v.getContext()).prefs().haptics()) {
                v.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP);
            }
        } catch (Throwable ignored) { }
    }

    public static void hapticTick(View v) {
        if (v == null) return;
        try {
            if (app(v.getContext()).prefs().haptics()) {
                v.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK);
            }
        } catch (Throwable ignored) { }
    }

    /** Mixes two opaque colours; used for tonal surfaces (accent over background). */
    public static int blend(int base, int over, float amount) {
        float t = Math.max(0f, Math.min(1f, amount));
        int br = Color.red(base), bg = Color.green(base), bb = Color.blue(base);
        int or = Color.red(over), og = Color.green(over), ob = Color.blue(over);
        return Color.rgb(
                Math.round(br + (or - br) * t),
                Math.round(bg + (og - bg) * t),
                Math.round(bb + (ob - bb) * t));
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
        t.setOnClickListener(v -> {
            hapticTap(v);
            if (click != null) click.onClick(v);
        });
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

    /** Bottom tabs (Home, Jio TV when signed in, Free TV, HD, Guide, Favourites, Settings) in the user's chosen style. */
    public static View bottomBar(Activity a, Class<?> selected) {
        return com.luciferopensource.iptv.ui.BottomNav.create(a, selected);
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
