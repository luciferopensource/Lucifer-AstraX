package com.luciferopensource.iptv.ui;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.luciferopensource.iptv.MainActivity;
import com.luciferopensource.iptv.data.Prefs;

/**
 * Phase 4 Kids Zone: colourful banner + PIN-protected exit to the first non-Kids profile.
 * Channels themselves are already filtered by CatalogRepository (adult, locked categories and
 * locked sources are hidden while the Kids profile is active).
 */
public final class KidsMode {
    private KidsMode() { }

    public static View banner(final Activity a, final Prefs prefs) {
        LinearLayout box = new LinearLayout(a);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(a, 16), Ui.dp(a, 14), Ui.dp(a, 16), Ui.dp(a, 14));
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xFFE84A8A, 0xFF7B4DFF});
        bg.setCornerRadius(Ui.dp(a, 22));
        box.setBackground(bg);
        box.setContentDescription("Kids Mode is on. Only channels approved for kids are shown.");

        LinearLayout top = new LinearLayout(a);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView badge = Ui.text(a, "\uD83E\uDDD2  KIDS ZONE", 12, Color.WHITE);
        badge.setTypeface(badge.getTypeface(), Typeface.BOLD);
        badge.setLetterSpacing(0.08f);
        top.addView(badge, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView exit = Ui.text(a, "\uD83D\uDD12 Exit", 12, 0xFF3A1450);
        exit.setTypeface(exit.getTypeface(), Typeface.BOLD);
        exit.setGravity(Gravity.CENTER);
        exit.setPadding(Ui.dp(a, 12), Ui.dp(a, 6), Ui.dp(a, 12), Ui.dp(a, 6));
        exit.setBackground(Ui.tap(a, Ui.rounded(0xFFFFFFFF, Ui.dp(a, 16)), Ui.dp(a, 16)));
        exit.setContentDescription("Exit Kids Mode (asks for parent PIN)");
        exit.setOnClickListener(v -> {
            Ui.haptic(v);
            exit(a, prefs);
        });
        top.addView(exit);
        box.addView(top);

        TextView t = Ui.text(a, "Safe, colourful and simple \u2014 only channels approved for kids are shown.", 13, 0xFFFFF0F6);
        t.setPadding(0, Ui.dp(a, 8), 0, 0);
        t.setLineSpacing(0, 1.08f);
        box.addView(t);
        return box;
    }

    /** Switches back to the first non-Kids profile; asks for the parent PIN when one is set. */
    public static void exit(final Activity a, final Prefs prefs) {
        if (a == null || a.isFinishing()) return;
        final String target = firstNonKidsId(prefs);
        if (target == null) {
            Ui.toast(a, "Create a Personal or Family profile first to leave Kids Mode");
            return;
        }
        Runnable go = () -> {
            prefs.switchProfile(target);
            Ui.toast(a, "Kids Mode off \u00b7 " + prefs.activeProfileName());
            if (a instanceof MainActivity) {
                // Recreate Home in place with the regular palette (no task juggling, nothing finishes).
                a.recreate();
            } else {
                Intent i = new Intent(a, MainActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                a.startActivity(i);
                a.finish();
            }
        };
        if (prefs.hasParentPin()) {
            Dialogs.requireParentPin(a, prefs, "Exit Kids Mode", "Enter the parent PIN to leave Kids Zone", go);
        } else {
            go.run();
        }
    }

    public static String firstNonKidsId(Prefs prefs) {
        org.json.JSONArray list = prefs.profiles();
        for (int i = 0; i < list.length(); i++) {
            org.json.JSONObject o = list.optJSONObject(i);
            if (o == null) continue;
            String kind = o.optString("kind", "personal");
            String id = o.optString("id", "");
            if (!id.isEmpty() && !"kids".equals(kind)) return id;
        }
        return null;
    }
}
