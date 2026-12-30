package com.luciferopensource.iptv.data;

import android.util.Base64;

import org.json.JSONObject;

import java.net.URLDecoder;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Link expiry detection for stream URLs, cookies/headers and M3U playlists.
 * Reads signed-token timestamps (for example Jio/Akamai `__hdnea__=st=..~exp=..`),
 * URL parameters (`exp`, `expires`, `expiry`, `valid_until`, ...) and JWT `exp`.
 * Mirrors updates/failover/link-expiry-lib.js.
 */
public final class LinkExpiry {
    private LinkExpiry() {}

    public static final long SOON_MS = 60L * 60L * 1000L;
    private static final Pattern RE_AKAMAI = Pattern.compile("~exp=(\\d{9,14})");
    private static final Pattern RE_NAMED = Pattern.compile("(?:^|[?&;,\\s\"'~])(?:expires?|expiry|expiration|valid_until|validuntil|token_exp|tokenexp|exp)=([^&;,\"'\\s~]+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern RE_JWT = Pattern.compile("eyJ[A-Za-z0-9_-]{6,}\\.(eyJ[A-Za-z0-9_-]{6,})\\.[A-Za-z0-9_-]{4,}");

    public static final class Info {
        public final long at;
        public final String status; // none | valid | soon | expired
        public final String text;
        public Info(long at, String status, String text) { this.at = at; this.status = status; this.text = text; }
        public boolean present() { return at > 0 && !"none".equals(status); }
    }

    /** Compact trust pill: text like "23h left", "<1h" or "Expired". */
    public static final class Pill {
        public final String text, status; // status: good | soon | bad | none
        public final long at;
        public Pill(String text, String status, long at) { this.text = text; this.status = status; this.at = at; }
    }
    public static String hoursLeft(long leftMs) {
        long h = Math.max(1L, (leftMs + 3599999L) / 3600000L);
        if (h < 48) return h + "h left";
        return (h / 24L) + "d left";
    }
    public static Pill pill(Info li) {
        if (li == null || !li.present()) return new Pill("No expiry", "none", 0L);
        long now = System.currentTimeMillis();
        if ("expired".equals(li.status) || li.at <= now) return new Pill("Expired", "bad", li.at);
        long left = li.at - now;
        if (left < 3600000L) return new Pill("<1h", "soon", li.at);
        return new Pill(hoursLeft(left), "soon".equals(li.status) || left <= SOON_MS ? "soon" : "good", li.at);
    }
    /** Trust pill for a source health card (playlist summary first, then direct URL expiry). */
    public static Pill pill(Summary s, Info direct, boolean tokenSource) {
        long now = System.currentTimeMillis();
        if (s != null && s.total > 0 && s.withExpiry > 0) {
            if (s.expired >= s.valid && s.expired > 0) return new Pill("Expired", "bad", s.maxAt > 0 ? s.maxAt : s.checkedAt);
            if (s.expired > 0 && s.valid > 0) return new Pill("Partial expired", "soon", s.maxAt > 0 ? s.maxAt : s.checkedAt);
            long base = s.dominantAt > 0 ? s.dominantAt : s.maxAt;
            long left = base - now;
            if (left <= 0) return new Pill("Expired", "bad", base);
            if (left < 3600000L) return new Pill("<1h", "soon", base);
            String txt = hoursLeft(left);
            return new Pill(txt, (s.soon > 0 || "soon".equals(s.status())) ? "soon" : "good", base);
        }
        if (direct != null && direct.present()) return pill(direct);
        return new Pill("No expiry", "none", 0L);
    }

    public static final class Summary {
        public final int total, withExpiry, valid, expired, soon;
        public final long minAt, maxAt, dominantAt, checkedAt;
        public Summary(int total, int withExpiry, int valid, int expired, int soon, long minAt, long maxAt, long dominantAt, long checkedAt) {
            this.total = total; this.withExpiry = withExpiry; this.valid = valid; this.expired = expired; this.soon = soon;
            this.minAt = minAt; this.maxAt = maxAt; this.dominantAt = dominantAt; this.checkedAt = checkedAt;
        }
        public String status() {
            if (total <= 0 || withExpiry <= 0) return "none";
            if (expired >= valid && expired > 0) return "expired";
            if (expired > 0 || soon > 0) return "soon";
            return "valid";
        }
    }

    public static long epochMs(long n) {
        if (n <= 0) return 0L;
        if (n >= 100000000000000L) return n / 1000L;
        if (n >= 1000000000000L) return n;
        if (n >= 1000000000L) return n * 1000L;
        return 0L;
    }
    public static long epochMs(String v) {
        if (v == null) return 0L;
        try { return epochMs(Long.parseLong(v.trim())); } catch (Exception e) { return 0L; }
    }
    public static long dateMs(String raw) {
        if (raw == null) return 0L;
        String s = raw.trim();
        if (s.isEmpty()) return 0L;
        if (s.matches("\\d{9,14}")) return epochMs(s);
        String[] patterns = { "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd' 'HH:mm:ss", "yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd" };
        for (String p : patterns) {
            try {
                SimpleDateFormat f = new SimpleDateFormat(p, Locale.US);
                f.setLenient(false);
                Date d = f.parse(s.length() > p.length() ? s.substring(0, p.length()) : s);
                if (d != null) return d.getTime();
            } catch (Exception ignored) { }
        }
        return 0L;
    }
    private static String decode(String s) {
        String out = s == null ? "" : s;
        for (int i = 0; i < 2; i++) {
            try { String d = URLDecoder.decode(out.replace("+", "%20"), "UTF-8"); if (d.equals(out)) break; out = d; } catch (Exception e) { break; }
        }
        return out;
    }
    private static String b64url(String part) {
        try {
            byte[] b = Base64.decode(part, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
            return new String(b, "UTF-8");
        } catch (Exception e) { return null; }
    }
    /** All expiry timestamps (ms) found in text, sorted ascending. */
    public static List<Long> findAll(String text) {
        List<Long> out = new ArrayList<>();
        String s = decode(text);
        if (s.isEmpty()) return out;
        Matcher m = RE_AKAMAI.matcher(s);
        while (m.find()) { long t = epochMs(m.group(1)); if (t > 0) out.add(t); }
        Matcher n = RE_NAMED.matcher(s);
        while (n.find()) {
            String raw = n.group(1);
            long t = raw.matches("\\d{9,14}") ? epochMs(raw) : dateMs(raw);
            if (t > 0) out.add(t);
        }
        Matcher j = RE_JWT.matcher(s);
        while (j.find()) {
            try {
                String json = b64url(j.group(1));
                if (json != null) {
                    JSONObject o = new JSONObject(json);
                    long t = epochMs(String.valueOf(o.optLong("exp", 0L)));
                    if (t > 0) out.add(t);
                }
            } catch (Exception ignored) { }
        }
        Collections.sort(out);
        return out;
    }
    public static Info info(String url, Map<String, String> headers) {
        StringBuilder sb = new StringBuilder(url == null ? "" : url);
        if (headers != null) for (Map.Entry<String, String> e : headers.entrySet()) if (e != null && e.getValue() != null) sb.append(' ').append(e.getKey()).append('=').append(e.getValue());
        return infoText(sb.toString());
    }
    public static Info infoText(String text) {
        List<Long> all = findAll(text);
        if (all.isEmpty()) return new Info(0L, "none", "Not in link");
        long at = all.get(all.size() - 1);
        long now = System.currentTimeMillis();
        long left = at - now;
        String status = left <= 0 ? "expired" : (left <= SOON_MS ? "soon" : "valid");
        String textOut;
        if (left <= 0) textOut = "Expired: " + fmt(at) + " \u00b7 " + leftText(left);
        else if (left <= SOON_MS) textOut = "Expires soon: " + fmt(at) + " \u00b7 " + leftText(left);
        else textOut = "Expires: " + fmt(at) + " \u00b7 " + leftText(left);
        return new Info(at, status, textOut);
    }
    public static String fmt(long ms) {
        if (ms <= 0) return "\u2014";
        try { return new SimpleDateFormat("dd MMM yyyy, hh:mm a", Locale.ENGLISH).format(new Date(ms)); }
        catch (Exception e) { return new Date(ms).toString(); }
    }
    public static String duration(long ms) {
        ms = Math.abs(ms);
        long mins = ms / 60000L;
        if (mins < 1) return "<1 min";
        if (mins < 60) return mins + " min";
        long h = mins / 60, m = mins % 60;
        if (h < 24) return h + "h" + (m > 0 ? " " + m + "m" : "");
        long d = h / 24, hh = h % 24;
        return d + "d" + (hh > 0 ? " " + hh + "h" : "");
    }
    public static String leftText(long left) { return left > 0 ? "in " + duration(left) : "expired " + duration(left) + " ago"; }

    public static Summary summarizeFeed(String text) {
        if (text == null || text.indexOf("#EXTINF") < 0) return null;
        List<String> blocks = new ArrayList<>();
        StringBuilder cur = null;
        for (String line : text.split("\\r?\\n")) {
            if (line.startsWith("#EXTINF")) {
                if (cur != null) blocks.add(cur.toString());
                cur = new StringBuilder();
            }
            if (cur != null) cur.append(line).append('\n');
        }
        if (cur != null) blocks.add(cur.toString());
        int total = blocks.size(), withExpiry = 0, valid = 0, expired = 0, soon = 0;
        long minAt = 0L, maxAt = 0L, now = System.currentTimeMillis();
        Map<Long, Integer> counts = new HashMap<>();
        for (String block : blocks) {
            List<Long> all = findAll(block);
            if (all.isEmpty()) continue;
            withExpiry++;
            long first = all.get(0), last = all.get(all.size() - 1);
            if (last > now) { valid++; if (last - now <= SOON_MS) soon++; } else expired++;
            if (minAt == 0L || first < minAt) minAt = first;
            if (last > maxAt) maxAt = last;
            Integer c = counts.get(last);
            counts.put(last, c == null ? 1 : c + 1);
        }
        long dominantAt = 0L; int best = 0;
        for (Map.Entry<Long, Integer> e : counts.entrySet()) if (e.getValue() > best) { best = e.getValue(); dominantAt = e.getKey(); }
        return new Summary(total, withExpiry, valid, expired, soon, minAt, maxAt, dominantAt, now);
    }

    private static String totalLab(Summary s) {
        return s.withExpiry >= s.total ? s.total + " channel tokens" : s.withExpiry + "/" + s.total + " channel tokens";
    }
    /** Human line for the Source health card. tokenSource=true for StreamBox 32-char IDs. */
    public static String summaryText(Summary s, boolean tokenSource) {
        if (s == null || s.total <= 0) {
            return tokenSource
                    ? "Expiry: not provided by StreamBox resolver \u2014 EXPIRED ID shown only when rejected."
                    : "Expiry: no playlist token info yet.";
        }
        if (s.withExpiry <= 0) return "Expiry: no expiry token found in this playlist (" + s.total + " channels).";
        long now = System.currentTimeMillis();
        if (s.expired > 0 && s.valid == 0) return "\u26a0 All " + totalLab(s) + " expired (latest " + fmt(s.maxAt) + ") \u2014 refresh source.";
        if (s.expired > 0) return "\u26a0 " + s.expired + " of " + totalLab(s) + " \u00b7 " + s.valid + " valid till " + fmt(s.maxAt) + " (" + leftText(s.maxAt - now) + ") \u2014 refresh source.";
        long dom = s.dominantAt > 0 ? s.dominantAt : s.maxAt;
        return "\u23f1 Token expiry: all " + totalLab(s) + " \u00b7 valid till " + fmt(dom) + " (" + leftText(dom - now) + ")" + (s.soon > 0 ? " \u00b7 expiring soon" : "");
    }
    public static boolean isTokenUri(String uri) {
        if (uri == null) return false;
        String s = uri.trim();
        if (s.toLowerCase(Locale.ROOT).startsWith("streambox://open/")) s = s.substring("streambox://open/".length());
        if (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        return s.matches("(?i)[0-9a-f]{32}");
    }
}
