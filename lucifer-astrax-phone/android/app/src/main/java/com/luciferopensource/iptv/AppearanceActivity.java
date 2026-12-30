package com.luciferopensource.iptv;

import android.app.Activity;
import android.graphics.Typeface;
import android.content.res.ColorStateList;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.core.widget.NestedScrollView;

import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.GlassPreviewView;
import com.luciferopensource.iptv.ui.IosSwitch;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

public class AppearanceActivity extends BaseActivity {
    private LinearLayout content;
    private TextView intensityValue;
    private TextView liquidValue;
    private TextView blurValue;
    private SeekBar intensitySeek;
    private SeekBar liquidSeek;
    private SeekBar blurSeek;
    private GlassPreviewView glassPreview;
    private final List<View> glassSurfaces = new ArrayList<>();

    private static final String[] FAMILY_KEYS = {"sf-pro", "sf-mono", "sf-compact", "mono"};
    private static final String[] FAMILY_LABELS = {
            "SF Pro  (system fallback)", "SF Mono  (system fallback)",
            "SF Compact  (system fallback)", "Mono"
    };
    private static final String[] FAMILY_SHORT = {"SF Pro", "SF Mono", "SF Compact", "Mono"};
    private static final String[] STYLE_KEYS = {"normal", "semibold", "bold", "italic"};
    private static final String[] STYLE_LABELS = {"Normal", "SemiBold", "Bold", "Italic"};
    private static final int[] SIZES = {85, 90, 95, 100, 105, 110, 115, 125, 150};
    private static final String[] PACK_KEYS = {"chameleon", "classic", "auto", "winter", "spring", "monsoon", "festive", "summer", "kids"};
    private static final String[] PACK_LABELS = {"Chameleon Live", "Classic", "Auto seasonal", "Winter Frost", "Spring Bloom", "Monsoon Mist", "Festive Diya", "Summer Sunset", "Kids Sunny"};
    private static final String[] PACK_OPTIONS = {"Chameleon Live - player follows the channel logo", "Classic - original brand palette", "Auto seasonal - picks the current season", "Winter Frost", "Spring Bloom", "Monsoon Mist", "Festive Diya", "Summer Sunset", "Kids Sunny - playful sunshine theme"};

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
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        back.setOnClickListener(v -> finish());
        bar.addView(back);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView title = Ui.text(this, "Appearance", 22, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Typography, theme packs, Chameleon and liquid glass", 11, ui.muted);
        texts.addView(title);
        texts.addView(sub);
        texts.setPadding(Ui.dp(this, 6), 0, 0, 0);
        bar.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(bar);

        NestedScrollView scroll = new NestedScrollView(this);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 84));
        scroll.addView(content, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, SettingsActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        rebuild();
    }

    private void rebuild() {
        content.removeAllViews();
        glassSurfaces.clear();
        addSection("Typography");
        addRow("Font Family", "SF Pro, SF Mono, SF Compact, Mono", familyLabel(),
                v -> Dialogs.options(this, "Font Family", FAMILY_LABELS, familyIndex(),
                        i -> { prefs.setFontFamily(FAMILY_KEYS[i]); recreate(); }));
        addRow("Font Style", "Normal, SemiBold, Bold or Italic", styleLabel(),
                v -> Dialogs.options(this, "Font Style", STYLE_LABELS, styleIndex(),
                        i -> { prefs.setFontStyle(STYLE_KEYS[i]); recreate(); }));
        addRow("Font Size", "85% to 150% (125% / 150% accessibility presets); the video canvas is never scaled", prefs.fontSize() + "%",
                v -> {
                    String[] items = new String[SIZES.length];
                    int sel = 3;
                    for (int i = 0; i < SIZES.length; i++) {
                        items[i] = SIZES[i] + "%" + (SIZES[i] == 100 ? "  (default)" : "");
                        if (SIZES[i] == prefs.fontSize()) sel = i;
                    }
                    int selected = sel;
                    Dialogs.options(this, "Font Size", items, selected,
                            i -> { prefs.setFontSize(SIZES[i]); recreate(); });
                });

        addSection("Theme");
        addSwitchRow("Colour-blind palette", "Blue / orange / yellow status colours (Okabe-Ito inspired) instead of red-green",
                prefs.colourBlindSafe(), on -> {
                    prefs.setColourBlindSafe(on);
                    recreate();
                });
        addRow("Theme", "Channel logos and media artwork are never filtered",
                prefs.isLight() ? "Light Mode" : "Dark Mode",
                v -> Dialogs.options(this, "Theme", new String[]{"Dark Mode", "Light Mode"},
                        prefs.isLight() ? 1 : 0, i -> {
                            prefs.setTheme(i == 1 ? "light" : "dark");
                            recreate();
                        }));

        addSection("Theme packs");
        addRow("Theme pack", "Chameleon Live follows the playing channel logo; seasonal packs recolour every screen", packLabel(prefs.themePack()),
                v -> Dialogs.options(this, "Theme pack", PACK_OPTIONS, packIndex(prefs.themePack()), i -> {
                    prefs.setThemePack(PACK_KEYS[i]);
                    recreate();
                }));

        addSection("Touch & motion");
        addSwitchRow("Dynamic colour", "Wallpaper-based accent palette (Android 8.1+)", prefs.dynamicColor(), on -> {
            prefs.setDynamicColor(on);
            Ui.invalidateDynamicColors();
            recreate();
        });
        addSwitchRow("Haptic feedback", "Gentle vibration on cards, chips, tabs and player gestures", prefs.haptics(), on -> {
            prefs.setHaptics(on);
            recreate();
        });
        addSwitchRow("Edge-to-edge", "Content draws behind the status and navigation bars", prefs.edgeToEdge(), on -> {
            prefs.setEdgeToEdge(on);
            recreate();
        });
        addSwitchRow("Hero motion", "Ken Burns zoom and parallax on the Home hero artwork", prefs.heroMotion(), on -> {
            prefs.setHeroMotion(on);
            recreate();
        });

        addSection("Liquid Glass");
        addGlassPanel();

        addSection("Navigation");
        addRow("Bottom tabs", "Auto-hide + handle, hide on scroll, floating pill menu, or always visible",
                com.luciferopensource.iptv.ui.BottomNav.modeLabel(prefs.bottomNavMode()),
                v -> com.luciferopensource.iptv.ui.BottomNav.pick(this, prefs, this::recreate));

        addSection("Preview");
        TextView preview = Ui.text(this, "The quick brown fox jumps over the lazy dog.\n"
                + "বাংলা · हिन्दी · English · தமிழ் · తెలుగు", 17, ui.text);
        preview.setPadding(Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 14));
        registerSurface(preview, 16);
        content.addView(preview);

        TextView reset = Ui.text(this, "Reset Appearance", 14, ui.accent);
        reset.setGravity(Gravity.CENTER);
        reset.setPadding(Ui.dp(this, 16), Ui.dp(this, 16), Ui.dp(this, 16), Ui.dp(this, 16));
        reset.setOnClickListener(v -> Dialogs.confirm(this, "Reset Appearance",
                "Restore SF Pro, Normal, 100%, Dark Mode and Liquid Glass off?", "Reset", () -> {
                    prefs.resetAppearance();
                    recreate();
                }));
        content.addView(reset);
        applySurfaces();
        Ui.applyTypography(content);
    }

    private void addGlassPanel() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 14));
        registerSurface(card, 18);
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.setMargins(0, 0, 0, Ui.dp(this, 6));
        card.setLayoutParams(clp);

        LinearLayout toggleRow = new LinearLayout(this);
        toggleRow.setOrientation(LinearLayout.HORIZONTAL);
        toggleRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout toggleTexts = new LinearLayout(this);
        toggleTexts.setOrientation(LinearLayout.VERTICAL);
        TextView title = Ui.text(this, "Liquid Glass", 15, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView desc = Ui.text(this, "Clear-to-tinted material with independent Glass, Liquid and Blur",
                12, ui.muted);
        desc.setPadding(0, Ui.dp(this, 2), Ui.dp(this, 8), 0);
        toggleTexts.addView(title);
        toggleTexts.addView(desc);
        toggleRow.addView(toggleTexts, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        IosSwitch sw = new IosSwitch(this);
        sw.setChecked(prefs.glass());
        sw.setContentDescription("Liquid Glass");
        sw.setOnCheckedChangeListener((buttonView, checked) -> {
            Ui.haptic(buttonView);
            if (prefs.glass() != checked) {
                prefs.setGlass(checked);
                recreate();
            }
        });
        LinearLayout.LayoutParams glp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        glp.setMarginStart(Ui.dp(this, 10));
        toggleRow.addView(sw, glp);
        toggleRow.setOnClickListener(v -> sw.toggle());
        card.addView(toggleRow);

        View divider = new View(this);
        divider.setBackgroundColor(ui.hair);
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, Ui.dp(this, 1)));
        dlp.setMargins(0, Ui.dp(this, 14), 0, Ui.dp(this, 12));
        card.addView(divider, dlp);

        addGlassControl(card, 0, "Glass",
                "Controls the glass body: tint, surface opacity and edge definition.",
                prefs.glassIntensity());
        addGlassControl(card, 1, "Liquid",
                "Controls the liquid finish: sheen, specular highlights and colour richness.",
                prefs.glassLiquid());
        addGlassControl(card, 2, "Blur",
                "Controls how softly the content behind the glass is blurred.",
                prefs.glassBlur());

        TextView previewLabel = Ui.text(this, "MATERIAL PREVIEW", 10, ui.muted);
        previewLabel.setLetterSpacing(0.1f);
        previewLabel.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 8));
        card.addView(previewLabel);
        glassPreview = new GlassPreviewView(this);
        glassPreview.setStyle(prefs.glassIntensity(), prefs.glassLiquid(), prefs.glassBlur());
        card.addView(glassPreview, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 150)));

        TextView note = Ui.text(this, "Glass, Liquid and Blur are independent. Real bounded snapshot blur "
                + "is applied on every Android version; text, icons, channel logos and video stay sharp.",
                10, ui.muted);
        note.setPadding(0, Ui.dp(this, 10), 0, 0);
        note.setLineSpacing(0, 1.08f);
        card.addView(note);
        content.addView(card);
    }

    private void addGlassControl(LinearLayout card, int kind,
                                 String titleText, String hintText, int progress) {
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = Ui.text(this, titleText, 14, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        head.addView(title, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView value = Ui.text(this, progress + "%", 12, ui.accent);
        value.setTypeface(value.getTypeface(), Typeface.BOLD);
        head.addView(value);
        card.addView(head);

        TextView hint = Ui.text(this, hintText, 11, ui.muted);
        hint.setPadding(0, Ui.dp(this, 2), 0, Ui.dp(this, 4));
        card.addView(hint);

        SeekBar seek = new SeekBar(this);
        seek.setMax(100);
        seek.setProgress(progress);
        seek.setProgressTintList(Ui.tint(ui.accent));
        seek.setThumbTintList(Ui.tint(ui.accent));
        seek.setProgressBackgroundTintList(Ui.tint(prefs.isLight() ? 0x4411151D : 0x44FFFFFF));
        seek.setPadding(Ui.dp(this, 4), 0, Ui.dp(this, 4), 0);
        seek.setEnabled(prefs.glass());
        seek.setAlpha(prefs.glass() ? 1f : 0.55f);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar bar, int valuePct, boolean fromUser) {
                if (!fromUser) return;
                if (kind == 0) {
                    prefs.setGlassIntensity(valuePct);
                } else if (kind == 1) {
                    prefs.setGlassLiquid(valuePct);
                } else {
                    prefs.setGlassBlur(valuePct);
                }
                value.setText(valuePct + "%");
                if (glassPreview != null) glassPreview.setStyle(
                        prefs.glassIntensity(), prefs.glassLiquid(), prefs.glassBlur());
                getWindow().getDecorView().invalidate();
            }
            @Override public void onStartTrackingTouch(SeekBar bar) {}
            @Override public void onStopTrackingTouch(SeekBar bar) {
                Ui.refreshGlass(AppearanceActivity.this);
                getWindow().getDecorView().invalidate();
            }
        });
        card.addView(seek, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 42)));

        LinearLayout marks = new LinearLayout(this);
        marks.setOrientation(LinearLayout.HORIZONTAL);
        String[] labels = {"0%", "20%", "40%", "60%", "80%", "100%"};
        for (int i = 0; i < labels.length; i++) {
            TextView mark = Ui.text(this, labels[i], 9, ui.muted);
            mark.setGravity(i == 0 ? Gravity.START : i == labels.length - 1 ? Gravity.END : Gravity.CENTER);
            marks.addView(mark, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        card.addView(marks);

        if (kind == 0) {
            intensityValue = value;
            intensitySeek = seek;
        } else if (kind == 1) {
            liquidValue = value;
            liquidSeek = seek;
        } else {
            blurValue = value;
            blurSeek = seek;
        }
        View gap = new View(this);
        card.addView(gap, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 10)));
    }

    private void registerSurface(View v, int radiusDp) {
        v.setTag(radiusDp);
        glassSurfaces.add(v);
    }

    private void applySurfaces() {
        for (View v : glassSurfaces) {
            Object tag = v.getTag();
            int radius = tag instanceof Integer ? (Integer) tag : 14;
            v.setBackground(Ui.surface(this, Ui.dp(this, radius)));
        }
        boolean on = prefs.glass();
        if (intensitySeek != null) {
            intensitySeek.setEnabled(on);
            intensitySeek.setAlpha(on ? 1f : 0.55f);
        }
        if (liquidSeek != null) {
            liquidSeek.setEnabled(on);
            liquidSeek.setAlpha(on ? 1f : 0.55f);
        }
        if (blurSeek != null) {
            blurSeek.setEnabled(on);
            blurSeek.setAlpha(on ? 1f : 0.55f);
        }
        if (intensityValue != null) intensityValue.setAlpha(on ? 1f : 0.5f);
        if (liquidValue != null) liquidValue.setAlpha(on ? 1f : 0.5f);
        if (blurValue != null) blurValue.setAlpha(on ? 1f : 0.5f);
        if (glassPreview != null) {
            glassPreview.setStyle(prefs.glassIntensity(), prefs.glassLiquid(), prefs.glassBlur());
            glassPreview.setAlpha(on ? 1f : 0.45f);
        }
    }

    private String familyLabel() {
        return FAMILY_SHORT[familyIndex()];
    }

    private int familyIndex() {
        for (int i = 0; i < FAMILY_KEYS.length; i++) if (FAMILY_KEYS[i].equals(prefs.fontFamily())) return i;
        return 0;
    }

    // ---- shared with Settings > Appearance (same pickers and wording as this screen) ----

    public static int familyIndex(Prefs prefs) {
        for (int i = 0; i < FAMILY_KEYS.length; i++) if (FAMILY_KEYS[i].equals(prefs.fontFamily())) return i;
        return 0;
    }

    public static int styleIndex(Prefs prefs) {
        for (int i = 0; i < STYLE_KEYS.length; i++) if (STYLE_KEYS[i].equals(prefs.fontStyle())) return i;
        return 0;
    }

    public static String familyShortLabel(Prefs prefs) { return FAMILY_SHORT[familyIndex(prefs)]; }
    public static String styleLabel(Prefs prefs) { return STYLE_LABELS[styleIndex(prefs)]; }

    public static void pickFamily(Activity a, Prefs prefs, Runnable after) {
        Dialogs.options(a, "Font Family", FAMILY_LABELS, familyIndex(prefs), i -> {
            prefs.setFontFamily(FAMILY_KEYS[i]);
            if (after != null) after.run();
        });
    }

    public static void pickStyle(Activity a, Prefs prefs, Runnable after) {
        Dialogs.options(a, "Font Style", STYLE_LABELS, styleIndex(prefs), i -> {
            prefs.setFontStyle(STYLE_KEYS[i]);
            if (after != null) after.run();
        });
    }

    public static void pickSize(Activity a, Prefs prefs, Runnable after) {
        String[] items = new String[SIZES.length];
        int selected = 3;
        for (int i = 0; i < SIZES.length; i++) {
            items[i] = SIZES[i] + "%" + (SIZES[i] == 100 ? "  (default)" : "");
            if (SIZES[i] == prefs.fontSize()) selected = i;
        }
        final int sel = selected;
        Dialogs.options(a, "Font Size", items, sel, i -> {
            prefs.setFontSize(SIZES[i]);
            if (after != null) after.run();
        });
    }

    public static void pickTheme(Activity a, Prefs prefs, Runnable after) {
        Dialogs.options(a, "Theme", new String[]{"Dark Mode", "Light Mode"}, prefs.isLight() ? 1 : 0, i -> {
            prefs.setTheme(i == 1 ? "light" : "dark");
            if (after != null) after.run();
        });
    }

    private String styleLabel() {
        return STYLE_LABELS[styleIndex()];
    }

    private int styleIndex() {
        for (int i = 0; i < STYLE_KEYS.length; i++) if (STYLE_KEYS[i].equals(prefs.fontStyle())) return i;
        return 0;
    }

    private int packIndex(String key) {
        for (int i = 0; i < PACK_KEYS.length; i++) if (PACK_KEYS[i].equals(key)) return i;
        return 0;
    }

    private String packLabel(String key) {
        return PACK_LABELS[packIndex(key)];
    }

    private void addSection(String label) {
        TextView t = Ui.text(this, label.toUpperCase(), 10, ui.muted);
        t.setLetterSpacing(0.1f);
        t.setPadding(Ui.dp(this, 8), Ui.dp(this, 18), Ui.dp(this, 8), Ui.dp(this, 6));
        content.addView(t);
    }

    private interface ToggleAction { void onToggle(boolean on); }

    /** iOS-style slide switch row (replaces On/Off text rows). */
    private void addSwitchRow(String label, String desc, boolean checked, ToggleAction onChange) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 16), Ui.dp(this, 13), Ui.dp(this, 14), Ui.dp(this, 13));
        registerSurface(row, 14);
        row.setClickable(true);
        row.setFocusable(true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        row.setLayoutParams(lp);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.text(this, label, 15, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        TextView d = Ui.text(this, desc, 12, ui.muted);
        texts.addView(t);
        texts.addView(d);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        IosSwitch sw = new IosSwitch(this);
        sw.setChecked(checked);
        sw.setContentDescription(label);
        sw.setOnCheckedChangeListener((v, isChecked) -> {
            Ui.haptic(v);
            if (onChange != null) onChange.onToggle(isChecked);
        });
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.setMarginStart(Ui.dp(this, 10));
        row.addView(sw, slp);
        row.setOnClickListener(v -> sw.toggle());
        row.setContentDescription(label + (checked ? ", On" : ", Off"));
        content.addView(row);
    }

    private void addRow(String label, String desc, String value, View.OnClickListener click) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 16), Ui.dp(this, 13), Ui.dp(this, 12), Ui.dp(this, 13));
        registerSurface(row, 14);
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(v -> {
            Ui.haptic(v);
            click.onClick(v);
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        row.setLayoutParams(lp);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.text(this, label, 15, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        TextView d = Ui.text(this, desc, 12, ui.muted);
        texts.addView(t);
        texts.addView(d);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        if (value != null && !value.isEmpty()) {
            TextView v = Ui.text(this, value, 12, ui.accent);
            v.setPadding(Ui.dp(this, 8), 0, Ui.dp(this, 2), 0);
            row.addView(v);
        }
        ImageView chev = Ui.icon(this, R.drawable.ic_chevron, ui.muted, 18);
        chev.setBackground(null);
        row.addView(chev);
        content.addView(row);
    }
}
