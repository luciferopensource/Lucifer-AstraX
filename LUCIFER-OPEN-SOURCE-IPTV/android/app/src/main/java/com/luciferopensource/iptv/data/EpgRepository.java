package com.luciferopensource.iptv.data;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/** Jio EPG provider used by the phone guide, player NOW/NEXT strip and reminders. */
public final class EpgRepository {
    public static final class Program {
        public final String title, desc, srno, showId, showtime, catchupUrl;
        public final long start, end;
        public final boolean catchup;
        Program(String title, String desc, String srno, String showId, String showtime,
                String catchupUrl, long start, long end, boolean catchup) {
            this.title = title == null ? "" : title;
            this.desc = desc == null ? "" : desc;
            this.srno = srno == null ? "" : srno;
            this.showId = showId == null ? "" : showId;
            this.showtime = showtime == null ? "" : showtime;
            this.catchupUrl = catchupUrl == null ? "" : catchupUrl;
            this.start = start;
            this.end = end;
            this.catchup = catchup;
        }
        public boolean isLive() {
            long n = System.currentTimeMillis();
            return n >= start && n < end;
        }
    }

    public static final class SearchHit {
        public final Channel channel;
        public final Program program;
        SearchHit(Channel c, Program p) { channel = c; program = p; }
    }

    public interface Callback { void done(List<Program> list); }
    public interface SearchListener {
        void onProgress(int scanned, int total, int hits);
        void onDone(List<SearchHit> hits);
    }
    public static final class SearchHandle {
        volatile boolean cancelled;
        public void cancel() { cancelled = true; }
    }

    private static final class CacheEntry {
        final long at;
        final List<Program> list;
        CacheEntry(long a, List<Program> l) { at = a; list = l; }
    }
    private static final Map<String, CacheEntry> CACHE =
            Collections.synchronizedMap(new HashMap<String, CacheEntry>());
    private static final long CACHE_TTL = 10 * 60 * 1000L;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService POOL = Executors.newFixedThreadPool(4);
    private static final ExecutorService SEARCH_POOL = Executors.newFixedThreadPool(6);
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(4, TimeUnit.SECONDS)
            .readTimeout(7, TimeUnit.SECONDS)
            .build();

    private EpgRepository() { }

    public static boolean epgIdValid(String eid) {
        return eid != null && eid.matches("^\\d{1,4}$");
    }

    public static String epgId(Channel c) {
        if (c == null) return "";
        if (epgIdValid(c.tvgId)) return c.tvgId;
        if (epgIdValid(c.id)) return c.id;
        return "";
    }

    /** Local midnight for the selected guide day (0 = today, 1 = tomorrow ...). */
    public static long dayStart(int dayOffset) {
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (dayOffset != 0) cal.add(Calendar.DAY_OF_YEAR, dayOffset);
        return cal.getTimeInMillis();
    }

    public static String dayLabel(int dayOffset) {
        if (dayOffset == 0) return "Today";
        if (dayOffset == 1) return "Tomorrow";
        try {
            return new SimpleDateFormat("EEE d MMM", Locale.US).format(new Date(dayStart(dayOffset)));
        } catch (Exception e) { return "Day +" + dayOffset; }
    }

    private static int jioOffset(int localDayOffset) {
        long now = System.currentTimeMillis();
        TimeZone tz = TimeZone.getDefault();
        long localDay = Math.floorDiv(now + tz.getOffset(now), 86400000L);
        long utcDay = Math.floorDiv(now, 86400000L);
        return localDayOffset + (int) (localDay - utcDay);
    }

    public static List<Program> cached(String eid, int dayOffset) {
        CacheEntry e = CACHE.get(eid + ":" + dayOffset);
        if (e != null && System.currentTimeMillis() - e.at < CACHE_TTL) return e.list;
        return null;
    }

    public static List<Program> fetchSync(String eid, int localDayOffset) {
        if (!epgIdValid(eid)) return Collections.emptyList();
        List<Program> hit = cached(eid, localDayOffset);
        if (hit != null) return hit;
        List<Program> out = new ArrayList<>();
        try {
            String url = "https://jiotvapi.cdn.jio.com/apis/v1.3/getepg/get?offset=" + jioOffset(localDayOffset)
                    + "&channel_id=" + eid + "&langId=6";
            Request req = new Request.Builder().url(url)
                    .header("usergroup", "tvYR7NSNn7rymo3F").header("usertype", "jio")
                    .header("appkey", "NzNiMDhlYzQyNjJm").header("devicetype", "phone")
                    .header("os", "android").header("deviceId", "55a8a2b6299fb995")
                    .header("appversioncode", "404").header("appversion", "7.1.7.P.20260225.1")
                    .header("lbcookie", "1").header("Accept", "application/json")
                    .get().build();
            try (Response r = HTTP.newCall(req).execute()) {
                if (!r.isSuccessful() || r.body() == null) return out;
                JSONObject root = new JSONObject(r.body().string());
                JSONArray arr = root.optJSONArray("epg");
                if (arr == null) return out;
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject p = arr.optJSONObject(i);
                    if (p == null) continue;
                    long st = p.optLong("startEpoch", 0L);
                    long en = p.optLong("endEpoch", 0L);
                    if (st > 0 && st < 100000000000L) st *= 1000L;
                    if (en > 0 && en < 100000000000L) en *= 1000L;
                    if (st <= 0 || en <= st) continue;
                    out.add(new Program(p.optString("showname", ""), p.optString("description", ""),
                            p.optString("srno", ""), p.optString("showId", ""), p.optString("showtime", ""),
                            p.optString("catchupUrl", p.optString("catchup_url", "")), st, en,
                            p.optBoolean("isCatchupAvailable", false)));
                }
            }
        } catch (Exception ignored) { }
        out.sort((a, b) -> Long.compare(a.start, b.start));
        if (!out.isEmpty()) {
            CACHE.put(eid + ":" + localDayOffset, new CacheEntry(System.currentTimeMillis(), out));
        }
        return out;
    }

    public static void fetchAsync(String eid, int dayOffset, Callback cb) {
        if (!epgIdValid(eid)) { MAIN.post(() -> cb.done(Collections.emptyList())); return; }
        List<Program> hit = cached(eid, dayOffset);
        if (hit != null) { cb.done(hit); return; }
        POOL.execute(() -> {
            final List<Program> list = fetchSync(eid, dayOffset);
            MAIN.post(() -> cb.done(list));
        });
    }

    public static Program now(List<Program> list) {
        if (list == null) return null;
        long n = System.currentTimeMillis();
        for (Program p : list) if (n >= p.start && n < p.end) return p;
        return null;
    }

    public static Program next(List<Program> list) {
        if (list == null) return null;
        long n = System.currentTimeMillis();
        for (Program p : list) if (p.start > n) return p;
        return null;
    }

    public static Program at(List<Program> list, long timeMs) {
        if (list == null) return null;
        for (Program p : list) if (timeMs >= p.start && timeMs < p.end) return p;
        return null;
    }

    public static String fmtTime(long ms) {
        try { return new SimpleDateFormat("h:mm a", Locale.US).format(new Date(ms)); }
        catch (Exception e) { return ""; }
    }

    public static String fmtDay(long ms) {
        try {
            String day = new SimpleDateFormat("EEE d MMM", Locale.US).format(new Date(ms));
            Calendar a = Calendar.getInstance(), b = Calendar.getInstance();
            b.setTimeInMillis(ms);
            if (a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR)) return "Today";
            a.add(Calendar.DAY_OF_YEAR, 1);
            if (a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR)) return "Tomorrow";
            return day;
        } catch (Exception e) { return ""; }
    }

    /** Catch-up URL from the programme or from M3U catchup attributes. */
    public static String catchupUrl(Channel ch, Program p) {
        if (p == null || ch == null) return "";
        if (p.catchupUrl != null && p.catchupUrl.matches("(?i)^https?://.*")) return p.catchupUrl;
        String tpl = ch.catchupSource == null ? "" : ch.catchupSource.trim();
        if (tpl.isEmpty()) return "";
        long now = System.currentTimeMillis();
        if (p.start > now) return "";
        if (ch.catchupDays > 0 && now - p.start > ch.catchupDays * 86400000L) return "";
        long start = p.start / 1000L, end = p.end / 1000L, dur = Math.max(0, end - start), stamp = now / 1000L;
        String built = tpl.replace("${start}", String.valueOf(start)).replace("${end}", String.valueOf(end))
                .replace("${duration}", String.valueOf(dur)).replace("${timestamp}", String.valueOf(stamp))
                .replace("${lutc}", String.valueOf(stamp));
        String mode = ch.catchup == null ? "" : ch.catchup.toLowerCase(Locale.ROOT);
        if (mode.equals("append") || built.startsWith("?") || built.startsWith("&")) {
            String base = ch.primaryStream() == null ? "" : ch.primaryStream().url;
            if (!base.isEmpty()) {
                built = base + (base.contains("?") && built.startsWith("?") ? "&" + built.substring(1) : built);
            }
        } else if (!built.matches("(?i)^https?://.*")) {
            try {
                String base = ch.primaryStream() == null ? "" : ch.primaryStream().url;
                built = new java.net.URL(new java.net.URL(base), built).toString();
            } catch (Exception e) { built = ""; }
        }
        return built.matches("(?i)^https?://.*") ? built : "";
    }

    public static boolean catchupPossible(Channel ch, Program p) {
        return !catchupUrl(ch, p).isEmpty();
    }

    /** Scans every EPG-capable channel for title/description matches; progress on main thread. */
    public static SearchHandle searchAll(List<Channel> channels, String query, int dayOffset, SearchListener listener) {
        SearchHandle handle = new SearchHandle();
        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        final List<Channel> unique = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        if (channels != null) {
            for (Channel c : channels) {
                String eid = epgId(c);
                if (eid.isEmpty() || !seen.add(eid)) continue;
                unique.add(c);
            }
        }
        final int total = unique.size();
        if (q.isEmpty() || total == 0) {
            MAIN.post(() -> listener.onDone(Collections.emptyList()));
            return handle;
        }
        final String needle = q;
        final List<SearchHit> hits = Collections.synchronizedList(new ArrayList<SearchHit>());
        final AtomicInteger nextIdx = new AtomicInteger(0);
        final AtomicInteger scanned = new AtomicInteger(0);
        final int workerCount = Math.min(6, total);
        final AtomicInteger workersLeft = new AtomicInteger(workerCount);
        final AtomicBoolean finished = new AtomicBoolean(false);
        Runnable worker = new Runnable() {
            @Override public void run() {
                while (!handle.cancelled) {
                    int i = nextIdx.getAndIncrement();
                    if (i >= total) break;
                    Channel ch = unique.get(i);
                    try {
                        List<Program> list = fetchSync(epgId(ch), dayOffset);
                        for (Program p : list) {
                            if (handle.cancelled) break;
                            String hay = (p.title + " " + p.desc).toLowerCase(Locale.ROOT);
                            if (hay.contains(needle)) hits.add(new SearchHit(ch, p));
                        }
                    } catch (Exception ignored) { }
                    int d = scanned.incrementAndGet();
                    if (d % 8 == 0 || d >= total) {
                        final int fd = d, fh = hits.size();
                        MAIN.post(() -> { if (!handle.cancelled) listener.onProgress(fd, total, fh); });
                    }
                }
                if (workersLeft.decrementAndGet() == 0 && finished.compareAndSet(false, true)) {
                    final List<SearchHit> copy = new ArrayList<>(hits);
                    copy.sort((a, b) -> Long.compare(a.program.start, b.program.start));
                    MAIN.post(() -> listener.onDone(handle.cancelled ? Collections.emptyList() : copy));
                }
            }
        };
        for (int w = 0; w < workerCount; w++) SEARCH_POOL.execute(worker);
        return handle;
    }
}
