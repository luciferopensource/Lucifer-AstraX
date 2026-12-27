package com.luciferopensource.iptv.data;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Derived metadata used by Powerful Search, filters, folders, groups and ordering. */
public final class ChannelMeta {
    private ChannelMeta() {}

    private static final Map<String, String> COUNTRIES = new HashMap<>();
    static {
        COUNTRIES.put("in", "India"); COUNTRIES.put("ind", "India"); COUNTRIES.put("india", "India");
        COUNTRIES.put("us", "United States"); COUNTRIES.put("usa", "United States"); COUNTRIES.put("united states", "United States");
        COUNTRIES.put("gb", "United Kingdom"); COUNTRIES.put("uk", "United Kingdom"); COUNTRIES.put("united kingdom", "United Kingdom");
        COUNTRIES.put("pk", "Pakistan"); COUNTRIES.put("pakistan", "Pakistan");
        COUNTRIES.put("bd", "Bangladesh"); COUNTRIES.put("bangladesh", "Bangladesh");
        COUNTRIES.put("np", "Nepal"); COUNTRIES.put("nepal", "Nepal");
        COUNTRIES.put("lk", "Sri Lanka"); COUNTRIES.put("sri lanka", "Sri Lanka");
        COUNTRIES.put("ae", "United Arab Emirates"); COUNTRIES.put("uae", "United Arab Emirates");
        COUNTRIES.put("sg", "Singapore"); COUNTRIES.put("singapore", "Singapore");
        COUNTRIES.put("my", "Malaysia"); COUNTRIES.put("malaysia", "Malaysia");
        COUNTRIES.put("ca", "Canada"); COUNTRIES.put("canada", "Canada");
        COUNTRIES.put("au", "Australia"); COUNTRIES.put("australia", "Australia");
        COUNTRIES.put("sa", "Saudi Arabia"); COUNTRIES.put("saudi arabia", "Saudi Arabia");
    }

    public static String countryOf(Channel c) {
        if (c == null) return "Other";
        String raw = c.country == null ? "" : c.country.trim();
        if (!raw.isEmpty()) {
            String key = raw.toLowerCase(Locale.ROOT);
            String mapped = COUNTRIES.get(key);
            if (mapped != null) return mapped;
            if (raw.length() <= 3) return raw.toUpperCase(Locale.ROOT);
            return raw;
        }
        String lang = c.language == null ? "" : c.language.trim().toLowerCase(Locale.ROOT);
        if (lang.equals("hindi") || lang.equals("bengali") || lang.equals("tamil") || lang.equals("telugu")
                || lang.equals("malayalam") || lang.equals("kannada") || lang.equals("marathi")
                || lang.equals("gujarati") || lang.equals("punjabi") || lang.equals("urdu")
                || lang.equals("odia") || lang.equals("oriya") || lang.equals("assamese")
                || lang.equals("nepali") || lang.equals("bhojpuri")) return "India";
        return "Other";
    }

    public static boolean isVod(Channel c) {
        if (c == null) return false;
        if (c.vod || c.isVodLike()) return true;
        String cat = c.category == null ? "" : c.category.toLowerCase(Locale.ROOT);
        return cat.contains("vod") || cat.contains("video on demand");
    }

    /** Phase 4: heuristic for a VOD show/series (episode codes, seasons, series/serial/show categories). */
    private static final java.util.regex.Pattern SERIES_RE = java.util.regex.Pattern.compile(
            "(?i)(\\bs\\d{1,2}\\s*e\\d{1,2}\\b|\\bseason\\s*\\d+|\\bepisode\\s*\\d+|\\bseries\\b|\\bserial\\b|\\bweb\\s*series\\b|\\btv\\s*show\\b|\\bshow\\b|\\bep\\s*\\d+)");

    public static boolean isSeries(Channel c) {
        if (!isVod(c)) return false;
        String cat = c.category == null ? "" : c.category;
        if (SERIES_RE.matcher(c.name + " " + cat).find()) return true;
        String lc = cat.toLowerCase(java.util.Locale.ROOT);
        return lc.contains("series") || lc.contains("show") || lc.contains("drama")
                || lc.contains("kids") || lc.contains("entertainment");
    }

    public static boolean isMovie(Channel c) {
        return isVod(c) && !isSeries(c);
    }

    public static boolean is4k(Channel c) {
        if (c == null) return false;
        if (c.fourK || Channel.looks4k(c.name)) return true;
        for (StreamRef r : c.streams.values()) {
            String u = r.url == null ? "" : r.url.toLowerCase(Locale.ROOT);
            if (u.contains("4k") || u.contains("uhd") || u.contains("2160")) return true;
        }
        return false;
    }

    public static String qualityOf(Channel c) {
        if (is4k(c)) return "4K";
        if (c.hd) return "HD";
        return "SD";
    }

    public static String sourcesLabel(Channel c) {
        if (c == null) return "";
        StringBuilder sb = new StringBuilder();
        for (String sid : c.sourceIds) {
            SourceConfig cfg = Sources.byId(sid);
            if (sb.length() > 0) sb.append(", ");
            sb.append(cfg == null ? sid : cfg.name);
        }
        return sb.toString();
    }

    /** Hidden filter + custom channel order (unranked channels stay alphabetical after ranked ones). */
    public static List<Channel> visibleOrdered(List<Channel> list, Prefs prefs) {
        if (list == null) return new ArrayList<>();
        final List<String> order = prefs.channelOrder();
        final Map<String, Integer> rank = new HashMap<>();
        for (int i = 0; i < order.size(); i++) rank.put(order.get(i), i);
        List<Channel> out = new ArrayList<>();
        for (Channel c : list) if (c != null && !prefs.isHidden(c.id) && !prefs.isChannelBlocked(c)) out.add(c);
        if (!rank.isEmpty()) {
            Collections.sort(out, (a, b) -> {
                int ra = rank.containsKey(a.id) ? rank.get(a.id) : Integer.MAX_VALUE;
                int rb = rank.containsKey(b.id) ? rank.get(b.id) : Integer.MAX_VALUE;
                if (ra != rb) return Integer.compare(ra, rb);
                return a.name.compareToIgnoreCase(b.name);
            });
        }
        return out;
    }

    public static List<String> countries(List<Channel> list) {
        Set<String> set = new LinkedHashSet<>();
        if (list != null) for (Channel c : list) set.add(countryOf(c));
        List<String> out = new ArrayList<>(set);
        Collections.sort(out, String.CASE_INSENSITIVE_ORDER);
        return out;
    }

    public static List<String> categories(List<Channel> list) {
        Set<String> set = new LinkedHashSet<>();
        if (list != null) for (Channel c : list) set.add(c.category == null ? "General" : c.category);
        List<String> out = new ArrayList<>(set);
        Collections.sort(out, String.CASE_INSENSITIVE_ORDER);
        return out;
    }

    public static List<String> languages(List<Channel> list) {
        Set<String> set = new LinkedHashSet<>();
        if (list != null) for (Channel c : list) set.add(c.language == null ? "Unknown" : c.language);
        List<String> out = new ArrayList<>(set);
        Collections.sort(out, String.CASE_INSENSITIVE_ORDER);
        return out;
    }
}
