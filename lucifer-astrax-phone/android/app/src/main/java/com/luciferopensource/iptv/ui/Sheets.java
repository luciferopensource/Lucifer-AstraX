package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.google.android.material.bottomsheet.BottomSheetBehavior;
import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.luciferopensource.iptv.R;

/**
 * Shared Material 3 Expressive bottom sheet chrome: transparent system sheet, our own
 * rounded panel, a drag handle, consistent option rows with haptic ticks and
 * edge-to-edge navigation-bar padding.
 */
public final class Sheets {
    private static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT;
    private static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;

    private Sheets() {}

    public static BottomSheetDialog create(Context c) {
        BottomSheetDialog dialog = new BottomSheetDialog(c);
        style(dialog, c);
        return dialog;
    }

    public static void style(BottomSheetDialog dialog, Context c) {
        if (dialog == null) return;
        dialog.setOnShowListener(d -> {
            try {
                View sheet = dialog.findViewById(com.google.android.material.R.id.design_bottom_sheet);
                if (sheet != null) sheet.setBackgroundColor(Color.TRANSPARENT);
                BottomSheetBehavior<FrameLayout> behavior = dialog.getBehavior();
                behavior.setSkipCollapsed(true);
                behavior.setState(BottomSheetBehavior.STATE_EXPANDED);
                behavior.setDraggable(true);
            } catch (Throwable ignored) { }
        });
    }

    /** Panel container: rounded top, drag handle, title and optional subtitle. */
    public static LinearLayout container(Context c, Ui.Palette p, String title, String subtitle) {
        LinearLayout root = new LinearLayout(c);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackground(Ui.panelSurface(c, Ui.dp(c, 28)));
        root.setClickable(true);
        root.setPadding(Ui.dp(c, 18), Ui.dp(c, 10), Ui.dp(c, 18), Ui.dp(c, 16));
        root.addView(handle(c, p));
        if (title != null && !title.isEmpty()) {
            TextView t = Ui.text(c, title, 19, p.text);
            t.setTypeface(t.getTypeface(), Typeface.BOLD);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(MATCH, WRAP);
            lp.topMargin = Ui.dp(c, 10);
            root.addView(t, lp);
        }
        if (subtitle != null && !subtitle.isEmpty()) {
            TextView s = Ui.text(c, subtitle, 12, p.text2);
            s.setPadding(0, Ui.dp(c, 3), 0, Ui.dp(c, 8));
            root.addView(s);
        }
        applyBottomInset(root);
        return root;
    }

    public static View handle(Context c, Ui.Palette p) {
        View h = new View(c);
        GradientDrawable g = new GradientDrawable();
        g.setColor(p.isLight() ? 0x3311151D : 0x55FFFFFF);
        g.setCornerRadius(Ui.dp(c, 3));
        h.setBackground(g);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(Ui.dp(c, 38), Ui.dp(c, 5));
        lp.gravity = Gravity.CENTER_HORIZONTAL;
        lp.topMargin = Ui.dp(c, 2);
        h.setLayoutParams(lp);
        return h;
    }

    /** Standard option row with optional selected highlight + check mark + haptics. */
    public static LinearLayout row(Context c, Ui.Palette p, String label, String hint,
                                   boolean selected, boolean showCheck, View.OnClickListener click) {
        LinearLayout row = new LinearLayout(c);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(c, 14), Ui.dp(c, 12), Ui.dp(c, 12), Ui.dp(c, 12));
        int bgColor = selected ? Ui.blend(p.surface2, p.accent, p.isLight() ? 0.16f : 0.24f) : Color.TRANSPARENT;
        row.setBackground(Ui.tap(c, Ui.rounded(bgColor, Ui.dp(c, 14)), Ui.dp(c, 14)));
        row.setClickable(true);
        row.setFocusable(true);
        LinearLayout texts = new LinearLayout(c);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.text(c, label, 15, p.text);
        if (selected) t.setTypeface(t.getTypeface(), Typeface.BOLD);
        texts.addView(t);
        if (hint != null && !hint.isEmpty()) {
            TextView h = Ui.text(c, hint, 12, p.text2);
            h.setPadding(0, Ui.dp(c, 2), 0, 0);
            texts.addView(h);
        }
        row.addView(texts, new LinearLayout.LayoutParams(0, WRAP, 1f));
        if (showCheck) {
            ImageView ic = Ui.icon(c, R.drawable.ic_check, selected ? p.accent : Color.TRANSPARENT, 22);
            ic.setBackground(null);
            row.addView(ic);
        }
        if (click != null) {
            row.setOnClickListener(v -> {
                Ui.haptic(v);
                click.onClick(v);
            });
        }
        return row;
    }

    public static LinearLayout.LayoutParams rowLp(Context c) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(MATCH, WRAP);
        lp.setMargins(0, 0, 0, Ui.dp(c, 4));
        return lp;
    }

    /** Adds the navigation-bar inset to the bottom of the sheet content. */
    public static void applyBottomInset(View sheetContent) {
        if (sheetContent == null) return;
        final int baseBottom = sheetContent.getPaddingBottom();
        ViewCompat.setOnApplyWindowInsetsListener(sheetContent, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            v.setPadding(v.getPaddingLeft(), v.getPaddingTop(), v.getPaddingRight(), baseBottom + bars.bottom);
            return insets;
        });
        ViewCompat.requestApplyInsets(sheetContent);
    }

    /** Sheet action button (primary = filled accent pill, secondary = tonal). */
    public static TextView action(Context c, Ui.Palette p, String label, boolean primary, View.OnClickListener click) {
        TextView b = Ui.text(c, label, 14, primary ? Color.WHITE : p.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(Ui.dp(c, 16), Ui.dp(c, 12), Ui.dp(c, 16), Ui.dp(c, 12));
        float r = Ui.dp(c, 16);
        b.setBackground(Ui.tap(c, primary ? Ui.rounded(p.accent, r) : Ui.surface(c, r), r));
        b.setClickable(true);
        b.setFocusable(true);
        b.setOnClickListener(v -> {
            Ui.haptic(v);
            if (click != null) click.onClick(v);
        });
        return b;
    }
}
