package com.luciferopensource.iptv.data;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Phone M3U cleanup tools (Quick Wins parity): removes duplicate streams, non-http entries and
 * expired Akamai/expiry tokens, cleans HD/FHD/4K tags from names, and builds a cleaned playlist.
 * Pure Java so it can be unit-tested on the host JVM.
 */
public final class M3uTools {
    private M3uTools() { }

    public static final class Result {
        public final int total, kept, duplicates, dead, expired;
        public final String output;
        public Result(int total, int kept, int duplicates, int dead, int expired, String output) {
            this.total = total; this.kept = kept; this.duplicates = duplicates; this.dead = dead; this.expired = expired; this.output = output;
        }
    }

    private static final Pattern TOKEN_EXP = Pattern.compile("~exp=(\\d{9,14})");
    private static final Pattern QUERY_EXP = Pattern.compile("[?&](?:exp|expires|expiry)=([^&]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern NAME_TAG = Pattern.compile("\\s*[\\[(]?\\b(?:FHD|UHD|4K|HD|SD|1080p?|720p?|H\\.?265|HEVC)\\b[\\])]?\\s*$", Pattern.CASE_INSENSITIVE);

    public static String cleanName(String raw) {
        if (raw == null) return "Channel";
        String s = raw.replaceAll("\\s+", " ").trim();
        String prev;
        do { prev = s; s = NAME_TAG.matcher(s).replaceFirst("").trim(); } while (!s.equals(prev));
        s = s.replaceAll("^[\\s\\-_|•]+|[\\s\\-_|•]+$", "").trim();
        return s.isEmpty() ? (raw == null ? "Channel" : raw) : s;
    }

    public static String dupKey(String url) {
        if (url == null) return "";
        return url.replaceAll("(?i)([?&])__hdnea__=[^&]*", "$1")
                .replaceAll("(?i)([?&])(exp|expires|expiry|token|sig|signature)=[^&]*", "$1$2=[x]")
                .replaceAll("[?&]+$", "");
    }

    public static boolean looksExpired(String url) {
        if (url == null) return false;
        long nowSec = System.currentTimeMillis() / 1000L;
        Matcher m = TOKEN_EXP.matcher(url);
        while (m.find()) {
            try { long t = Long.parseLong(m.group(1)); if (t > 100000000L && t < nowSec) return true; } catch (Exception ignored) { }
        }
        Matcher q = QUERY_EXP.matcher(url);
        while (q.find()) {
            try {
                String v = q.group(1);
                long t = Long.parseLong(v);
                if (t > 100000000000L) t = t / 1000L;
                if (t > 100000000L && t < nowSec) return true;
            } catch (Exception ignored) { }
        }
        return false;
    }

    /** Cleans an M3U text. options: [dedupe, dead, cleanNames] default all true. */
    public static Result clean(String text, boolean dedupe, boolean dropDead, boolean cleanNames) {
        if (text == null) text = "";
        String[] lines = text.replace("\r\n", "\n").split("\n");
        List<String> extinf = new ArrayList<>();
        List<String> urls = new ArrayList<>();
        String curExt = "";
        for (String raw : lines) {
            String line = raw.trim();
            if (line.isEmpty()) continue;
            if (line.startsWith("#EXTINF")) { curExt = line; continue; }
            if (line.startsWith("#")) continue;
            extinf.add(curExt);
            urls.add(line);
            curExt = "";
        }
        int total = urls.size(), dead = 0, expired = 0, dup = 0, kept = 0;
        Set<String> seen = new HashSet<>();
        StringBuilder sb = new StringBuilder("#EXTM3U\n");
        for (int i = 0; i < urls.size(); i++) {
            String url = urls.get(i);
            if (dropDead && !url.toLowerCase(Locale.ROOT).matches("^https?://.+")) { dead++; continue; }
            if (dropDead && looksExpired(url)) { expired++; continue; }
            if (dedupe) {
                String key = dupKey(url);
                if (seen.contains(key)) { dup++; continue; }
                seen.add(key);
            }
            String ext = extinf.get(i);
            if (ext.isEmpty()) ext = "#EXTINF:-1,Channel " + (kept + 1);
            if (cleanNames) {
                int comma = ext.lastIndexOf(',');
                if (comma >= 0) ext = ext.substring(0, comma + 1) + cleanName(ext.substring(comma + 1));
            }
            sb.append(ext).append('\n').append(url).append('\n');
            kept++;
        }
        return new Result(total, kept, dup, dead, expired, sb.toString());
    }

    public static Result clean(String text) { return clean(text, true, true, true); }
}
