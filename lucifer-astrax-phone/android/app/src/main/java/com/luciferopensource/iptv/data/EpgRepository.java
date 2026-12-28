package com.luciferopensource.iptv.data;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.CopyOnWriteArrayList;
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
    private static final OkHttpClient EPG_HTTP = new OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build();
    private static final String FREE_EPG_URL =
            "https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/epg/epg-india.json";
    private static final String FREE_EPG_CACHE = "epg-india-v1.json";
    private static final long FREE_EPG_TTL = 6 * 3600 * 1000L;
    private static final Object FREE_LOCK = new Object();
    private static volatile Context appCtx;
    private static volatile boolean freeLoaded = false;
    private static volatile boolean freeLoading = false;
    private static volatile Map<String, Integer> freeKeys = Collections.emptyMap();
    private static volatile List<List<Program>> freeChannels = Collections.emptyList();
    private static final List<Runnable> FREE_LISTENERS = new CopyOnWriteArrayList<>();

    private EpgRepository() { }

    /** Called from Application.onCreate; lazily loads the compact all-platform EPG index. */
    public static void init(Context context) {
        if (context != null && appCtx == null) appCtx = context.getApplicationContext();
        startFreeLoad();
    }

    public static boolean isFreeEpgLoaded() { return freeLoaded; }

    public static void ensureFree(Context context, Runnable onReady) {
        if (context != null && appCtx == null) appCtx = context.getApplicationContext();
        if (freeLoaded) {
            if (onReady != null) MAIN.post(onReady);
            return;
        }
        if (onReady != null) FREE_LISTENERS.add(onReady);
        startFreeLoad();
    }

    private static void startFreeLoad() {
        if (freeLoaded || freeLoading || appCtx == null) return;
        synchronized (FREE_LOCK) {
            if (freeLoaded || freeLoading) return;
            freeLoading = true;
        }
        POOL.execute(() -> {
            boolean ok = false;
            try {
                File cache = new File(appCtx.getFilesDir(), FREE_EPG_CACHE);
                boolean fresh = cache.isFile() && System.currentTimeMillis() - cache.lastModified() < FREE_EPG_TTL;
                String json = null;
                if (fresh) json = readText(cache);
                if (json != null && parseFreeJson(json)) {
                    ok = true;
                } else {
                    json = fetchFreeJson();
                    if (json != null && parseFreeJson(json)) {
                        ok = true;
                        try (FileOutputStream out = new FileOutputStream(cache)) {
                            out.write(json.getBytes(StandardCharsets.UTF_8));
                        } catch (Exception ignored) { }
                    } else if (cache.isFile()) {
                        String cached = readText(cache);
                        ok = cached != null && parseFreeJson(cached);
                    }
                }
            } catch (Exception ignored) { }
            final boolean loaded = ok;
            freeLoading = false;
            if (loaded) freeLoaded = true;
            List<Runnable> listeners = new ArrayList<>(FREE_LISTENERS);
            FREE_LISTENERS.clear();
            if (!listeners.isEmpty()) {
                MAIN.post(() -> { for (Runnable r : listeners) { try { r.run(); } catch (Exception ignored) { } } });
            }
        });
    }

    /**
     * Pull-to-refresh: drops the cached EPG index, downloads a fresh copy and
     * notifies onReady on the main thread (even if the download failed, so the
     * refresh indicator can stop).
     */
    public static void refreshFree(Context context, Runnable onReady) {
        if (context != null) appCtx = context.getApplicationContext();
        if (appCtx == null) {
            if (onReady != null) MAIN.post(onReady);
            return;
        }
        if (onReady != null) FREE_LISTENERS.add(onReady);
        if (freeLoading) return;
        try {
            File cache = new File(appCtx.getFilesDir(), FREE_EPG_CACHE);
            if (cache.isFile()) cache.delete();
        } catch (Exception ignored) { }
        freeLoaded = false;
        startFreeLoad();
    }

    private static String fetchFreeJson() {
        try {
            String url = FREE_EPG_URL + "?v=" + (System.currentTimeMillis() / FREE_EPG_TTL);
            Request req = new Request.Builder().url(url)
                    .header("User-Agent", "LuciferAstraX-EPG/1.0")
                    .header("Accept", "application/json")
                    .get().build();
            try (Response r = EPG_HTTP.newCall(req).execute()) {
                if (!r.isSuccessful() || r.body() == null) return null;
                return new String(r.body().bytes(), StandardCharsets.UTF_8);
            }
        } catch (Exception e) { return null; }
    }

    private static String readText(File file) {
        try (FileInputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }

    private static boolean parseFreeJson(String json) {
        try {
            JSONObject root = new JSONObject(json);
            JSONObject keysObj = root.optJSONObject("keys");
            JSONArray chArr = root.optJSONArray("channels");
            if (keysObj == null || chArr == null) return false;
            List<List<Program>> lists = new ArrayList<>();
            for (int i = 0; i < chArr.length(); i++) {
                JSONObject c = chArr.optJSONObject(i);
                JSONArray pArr = c == null ? null : c.optJSONArray("p");
                List<Program> list = new ArrayList<>();
                if (pArr != null) {
                    for (int j = 0; j < pArr.length(); j++) {
                        JSONArray p = pArr.optJSONArray(j);
                        if (p == null) continue;
                        long st = p.optLong(0, 0L) * 1000L;
                        long en = p.optLong(1, 0L) * 1000L;
                        String title = p.optString(2, "");
                        if (st <= 0 || en <= st || title.isEmpty()) continue;
                        list.add(new Program(title, "", String.valueOf(j + 1), "", "", "", st, en, false));
                    }
                }
                list.sort((a, b) -> Long.compare(a.start, b.start));
                lists.add(list);
            }
            Map<String, Integer> keyMap = new HashMap<>();
            Iterator<String> it = keysObj.keys();
            while (it.hasNext()) {
                String k = it.next();
                int idx = keysObj.optInt(k, -1);
                if (idx >= 0 && idx < lists.size()) keyMap.put(k, idx);
            }
            if (keyMap.isEmpty()) return false;
            freeChannels = Collections.unmodifiableList(lists);
            freeKeys = Collections.unmodifiableMap(keyMap);
            return true;
        } catch (Exception e) { return false; }
    }

    private static String normFreeId(String v) {
        if (v == null) return "";
        return v.trim().toLowerCase(Locale.ROOT).replaceFirst("@.*$", "").replaceAll("[^a-z0-9]+", "");
    }

    private static String normFreeName(String v) {
        if (v == null) return "";
        return v.toLowerCase(Locale.ROOT)
                .replaceFirst("^in\\s*-\\s*", "")
                .replaceFirst("\\.in$", "")
                .replaceAll("\\([^)]*\\)", " ")
                .replaceAll("\\b(uhd|fhd|hd|sd|4k|1080p|720p|576p|480p|360p)\\b", " ")
                .replaceAll("[^a-z0-9]+", "");
    }

    /** Free/JioTV EPG key for cards and guide (works for numeric JioTG ids too). */
    public static String freeKey(Channel c) {
        if (c == null) return "";
        Map<String, Integer> map = freeKeys;
        if (map.isEmpty()) return "";
        if (c.tvgId != null && !c.tvgId.trim().isEmpty()) {
            String k = "id:" + normFreeId(c.tvgId);
            if (map.containsKey(k)) return "fx:" + k;
        }
        String nk = "name:" + normFreeName(c.name);
        if (!nk.equals("name:") && map.containsKey(nk)) return "fx:" + nk;
        return "";
    }

    private static List<Program> freeList(String eid) {
        if (eid == null || !eid.startsWith("fx:")) return Collections.emptyList();
        Map<String, Integer> map = freeKeys;
        List<List<Program>> lists = freeChannels;
        Integer idx = map.get(eid.substring(3));
        if (idx == null || idx < 0 || idx >= lists.size()) return Collections.emptyList();
        return lists.get(idx);
    }

    /** Full free/JioTV schedule list for a channel (copilot, reminders, "on TV at 9 pm" queries). */
    public static List<Program> freePrograms(Channel c) {
        String key = freeKey(c);
        return key.isEmpty() ? Collections.emptyList() : freeList(key);
    }

    /** Current programme from the compact free/JioTV index (never triggers a per-card network call). */
    public static Program freeNow(Channel c) {
        String key = freeKey(c);
        if (key.isEmpty()) return null;
        return now(freeList(key));
    }

    /** Next programme from the compact free/JioTV index (used by cards and the two-pane layout). */
    public static Program freeNext(Channel c) {
        String key = freeKey(c);
        if (key.isEmpty()) return null;
        return next(freeList(key));
    }

    public static boolean epgIdValid(String eid) {
        return eid != null && (eid.matches("^\\d{1,4}$") || (eid.startsWith("fx:") && eid.length() > 4));
    }

    public static String epgId(Channel c) {
        if (c == null) return "";
        if (epgIdValid(c.tvgId)) return c.tvgId;
        if (epgIdValid(c.id)) return c.id;
        String fk = freeKey(c);
        if (!fk.isEmpty()) return fk;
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
        if (eid != null && eid.startsWith("fx:")) return freeList(eid);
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
        if (out.isEmpty()) {
            List<Program> fb = freeList("fx:id:" + eid);
            if (!fb.isEmpty()) { CACHE.put(eid + ":" + localDayOffset, new CacheEntry(System.currentTimeMillis(), fb)); return fb; }
        }
        if (!out.isEmpty()) {
            CACHE.put(eid + ":" + localDayOffset, new CacheEntry(System.currentTimeMillis(), out));
        }
        return out;
    }

    public static void fetchAsync(String eid, int dayOffset, Callback cb) {
        if (eid != null && eid.startsWith("fx:")) {
            final List<Program> list = freeList(eid);
            MAIN.post(() -> cb.done(list));
            return;
        }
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
