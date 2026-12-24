package com.luciferopensource.iptv.data;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Runtime UI translations (English + Hindi, Marathi, Tamil, Telugu, Bengali). */
public final class I18n {
    private I18n() {}

    private static JSONObject table;

    private static final Pattern COUNT_UNITS = Pattern.compile(
            "(\\d[\\d,]*)\\s+(favourite\\s+)?(channels?|programmes?|videos?|results?|sources?|languages?|folders?|groups?|reminders?|categor(?:y|ies))\\b",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern COUNT_SIMPLE = Pattern.compile("(\\d[\\d,]*)\\s+(hidden|ranked)\\b", Pattern.CASE_INSENSITIVE);

    private static synchronized JSONObject table() {
        if (table == null) {
            try { table = new JSONObject(I18nTable.JSON); }
            catch (Exception e) { table = new JSONObject(); }
        }
        return table;
    }

    public static String lang(Context c) {
        try { return com.luciferopensource.iptv.ui.Ui.app(c).prefs().uiLang(); }
        catch (Exception e) { return "en"; }
    }

    public static String nativeName(String code) {
        if ("hi".equals(code)) return "हिन्दी";
        if ("mr".equals(code)) return "मराठी";
        if ("ta".equals(code)) return "தமிழ்";
        if ("te".equals(code)) return "తెలుగు";
        if ("bn".equals(code)) return "বাংলা";
        return "English";
    }

    public static String englishName(String code) {
        if ("hi".equals(code)) return "Hindi";
        if ("mr".equals(code)) return "Marathi";
        if ("ta".equals(code)) return "Tamil";
        if ("te".equals(code)) return "Telugu";
        if ("bn".equals(code)) return "Bengali";
        return "English";
    }

    public static String[] codes() { return new String[]{"en", "hi", "mr", "ta", "te", "bn"}; }

    private static String exact(String lang, String key) {
        JSONObject row = table().optJSONObject(key);
        if (row == null) return null;
        String v = row.optString(lang, "");
        return v.isEmpty() ? null : v;
    }

    private static String word(String lang, String unit) {
        String key = unit.toLowerCase();
        if ("category".equals(key) || "categories".equals(key)) key = "categories";
        if ("hidden".equals(key) || "ranked".equals(key) || key.endsWith("s")) {
            // exact plural/adjective key
        } else {
            key = key + "s";
        }
        String v = exact(lang, key);
        return v == null ? unit : v;
    }

    private static String dynamic(String lang, String core) {
        try {
            Matcher m = COUNT_UNITS.matcher(core);
            StringBuffer sb = new StringBuffer();
            boolean any = false;
            while (m.find()) {
                any = true;
                String fav = m.group(2);
                String rep = m.group(1) + " " + (fav != null ? (exact(lang, "favourite") != null ? exact(lang, "favourite") : "favourite") + " " : "") + word(lang, m.group(3));
                m.appendReplacement(sb, Matcher.quoteReplacement(rep));
            }
            m.appendTail(sb);
            String out = sb.toString();
            Matcher m2 = COUNT_SIMPLE.matcher(out);
            StringBuffer sb2 = new StringBuffer();
            while (m2.find()) {
                any = true;
                String w = word(lang, m2.group(2));
                m2.appendReplacement(sb2, Matcher.quoteReplacement(m2.group(1) + " " + w));
            }
            m2.appendTail(sb2);
            return any ? sb2.toString() : core;
        } catch (Exception e) { return core; }
    }

    public static String translate(String lang, String raw) {
        if (raw == null || raw.isEmpty() || lang == null || "en".equals(lang)) return raw;
        String s = raw;
        int a = 0, b = s.length();
        while (a < b && Character.isWhitespace(s.charAt(a))) a++;
        while (b > a && Character.isWhitespace(s.charAt(b - 1))) b--;
        if (a >= b) return raw;
        String lead = s.substring(0, a), core = s.substring(a, b), trail = s.substring(b);
        String ex = exact(lang, core);
        String out = ex != null ? ex : dynamic(lang, core);
        if (out.equals(core)) {
            if (core.indexOf('\u00b7') >= 0) {
                String[] parts = core.split("\u00b7", -1);
                boolean changed = false;
                for (int i = 0; i < parts.length; i++) {
                    String seg = translate(lang, parts[i]);
                    if (!seg.equals(parts[i])) { parts[i] = seg; changed = true; }
                }
                if (changed) out = joinParts(parts, "\u00b7");
            } else if (core.contains(": ")) {
                int p = core.indexOf(": ");
                out = translate(lang, core.substring(0, p)) + ": " + translate(lang, core.substring(p + 2));
            }
        }
        return lead + out + trail;
    }

    private static String joinParts(String[] parts, String sep) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) sb.append(sep);
            sb.append(parts[i]);
        }
        return sb.toString();
    }

    public static String t(Context c, String raw) {
        try { return translate(lang(c), raw); }
        catch (Exception e) { return raw; }
    }

    /** Translates existing TextView/Button/EditText texts (dialog bodies, checkboxes, hints). */
    public static void localize(View root) {
        if (root == null) return;
        try {
            String lang = lang(root.getContext());
            if ("en".equals(lang)) return;
            walk(root, lang);
        } catch (Exception ignored) { }
    }

    private static void walk(View v, String lang) {
        if (v instanceof TextView) {
            TextView t = (TextView) v;
            CharSequence cur = t.getText();
            if (cur != null && cur.length() > 0 && cur.length() < 400) {
                String tr = translate(lang, cur.toString());
                if (!tr.equals(cur.toString())) t.setText(tr);
            }
            if (v instanceof EditText) {
                CharSequence hint = ((EditText) v).getHint();
                if (hint != null && hint.length() > 0) {
                    String tr = translate(lang, hint.toString());
                    if (!tr.contentEquals(hint)) ((EditText) v).setHint(tr);
                }
            }
            CharSequence cd = t.getContentDescription();
            if (cd != null && cd.length() > 0) {
                String tr = translate(lang, cd.toString());
                if (!tr.equals(cd.toString())) t.setContentDescription(tr);
            }
        }
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) walk(g.getChildAt(i), lang);
        }
    }
}
