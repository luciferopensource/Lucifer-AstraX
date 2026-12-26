package com.luciferopensource.iptv.player;

import androidx.media3.common.Format;

import java.util.Locale;

/** Shared track naming / matching helpers for every playback engine. */
public final class TrackLabels {
    private TrackLabels() { }

    public static String langName(String code) {
        if (code == null) return "";
        String c = code.trim().toLowerCase(Locale.ROOT);
        if (c.isEmpty()) return "";
        int dash = c.indexOf('-'), under = c.indexOf('_');
        int cut = c.length();
        if (dash > 0) cut = Math.min(cut, dash);
        if (under > 0) cut = Math.min(cut, under);
        String base = c.substring(0, cut);
        switch (base) {
            case "hi": case "hin": return "Hindi";
            case "en": case "eng": return "English";
            case "ta": case "tam": return "Tamil";
            case "te": case "tel": return "Telugu";
            case "ml": case "mal": return "Malayalam";
            case "kn": case "kan": return "Kannada";
            case "mr": case "mar": return "Marathi";
            case "bn": case "ben": return "Bengali";
            case "gu": case "guj": return "Gujarati";
            case "pa": case "pan": case "pun": return "Punjabi";
            case "ur": case "urd": return "Urdu";
            case "or": case "ori": return "Odia";
            case "as": case "asm": return "Assamese";
            case "ne": case "nep": return "Nepali";
            case "fr": case "fra": case "fre": return "French";
            case "bho": return "Bhojpuri";
            default:
                if (base.length() >= 2 && base.length() <= 3) {
                    String d = Locale.forLanguageTag(base).getDisplayLanguage(Locale.ENGLISH);
                    if (d != null && !d.isEmpty() && !d.equalsIgnoreCase(base)) return d;
                }
                return base.toUpperCase(Locale.ROOT);
        }
    }

    public static String languageCode(String label) {
        if (label == null) return "";
        String l = label.trim().toLowerCase(Locale.ROOT);
        if (l.equals("hindi")) return "hi";
        if (l.equals("english")) return "en";
        if (l.equals("tamil")) return "ta";
        if (l.equals("telugu")) return "te";
        if (l.equals("malayalam")) return "ml";
        if (l.equals("kannada")) return "kn";
        if (l.equals("marathi")) return "mr";
        if (l.equals("bengali")) return "bn";
        if (l.equals("gujarati")) return "gu";
        if (l.equals("punjabi")) return "pa";
        if (l.equals("urdu")) return "ur";
        if (l.equals("odia") || l.equals("oriya")) return "or";
        if (l.equals("assamese")) return "as";
        if (l.equals("nepali")) return "ne";
        if (l.equals("french")) return "fr";
        if (l.equals("bhojpuri")) return "bho";
        if (l.length() == 2 || l.length() == 3) return l;
        return "";
    }

    /** Stable per-channel preference key: "language|title". */
    public static String audioKey(String language, String title) {
        String lang = language == null ? "" : language.trim().toLowerCase(Locale.ROOT);
        String lab = title == null ? "" : title.trim();
        return lang + "|" + lab;
    }

    public static String media3Key(Format f) {
        return f == null ? "|" : audioKey(f.language, f.label);
    }

    /** Human readable track label built from an optional title/label, language and fallback. */
    public static String label(String titleOrLabel, String language, String fallback) {
        String lab = titleOrLabel == null ? "" : titleOrLabel.trim();
        String nice = langName(language);
        String base = !lab.isEmpty() ? lab : (!nice.isEmpty() ? nice : fallback);
        if (!nice.isEmpty() && !base.toLowerCase(Locale.ROOT).contains(nice.toLowerCase(Locale.ROOT))) {
            base += "  \u00b7  " + nice;
        } else if (nice.isEmpty() && language != null && !language.trim().isEmpty()) {
            String code = language.trim();
            if (!base.toLowerCase(Locale.ROOT).contains(code.toLowerCase(Locale.ROOT))) base += "  \u00b7  " + code;
        }
        return base;
    }

    public static String media3Label(Format f, String fallback) {
        return f == null ? fallback : label(f.label, f.language, fallback);
    }
}
