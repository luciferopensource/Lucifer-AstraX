package com.luciferopensource.iptv.data;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The signed-in viewer's Jio TV channels: channel list from Jio, which of them the
 * plan allows (probed like the desktop client), and on-demand stream lookup for the
 * player. Nothing here runs or shows any channel unless the user signed in.
 */
public final class JioRepository {
    public static final String SOURCE_ID = "jio";
    public static final String PREFIX = "jio-";
    private static final String CACHE = "jio_cache";
    private static final long SIX_H = 6L * 60L * 60L * 1000L;
    private static final long RECHECK_MS = 10L * 60L * 1000L;

    private static volatile JioRepository instance;

    public static JioRepository get(Context ctx) {
        JioRepository r = instance;
        if (r != null) return r;
        synchronized (JioRepository.class) {
            if (instance == null) instance = new JioRepository(ctx.getApplicationContext());
            return instance;
        }
    }

    private static final Map<Integer, String> LANG_NAMES = new HashMap<>();
    private static final Map<Integer, String> GENRE_NAMES = new HashMap<>();
    static {
        String[] langs = {"Hindi", "Marathi", "Punjabi", "Urdu", "Bengali", "English", "Malayalam", "Tamil",
                "Gujarati", "Odia", "Telugu", "Bhojpuri", "Kannada", "Assamese", "Nepali", "French"};
        for (int i = 0; i < langs.length; i++) LANG_NAMES.put(i + 1, langs[i]);
        int[][] genres = {{5, 0}, {6, 1}, {12, 2}, {13, 3}, {7, 4}, {8, 5}, {15, 6}, {17, 7}, {10, 8}, {9, 9}, {16, 10}, {18, 11}};
        String[] genreNames = {"Entertainment", "Movies", "News", "Music", "Kids", "Sports", "Devotional",
                "Education", "Knowledge", "Lifestyle", "Business", "Shopping"};
        for (int[] g : genres) GENRE_NAMES.put(g[0], genreNames[g[1]]);
    }

    private final Context app;
    private final SharedPreferences cache;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService probePool = Executors.newFixedThreadPool(8);
    private final ExecutorService single = Executors.newSingleThreadExecutor();
    private final CopyOnWriteArrayList<Runnable> listeners = new CopyOnWriteArrayList<>();
    private final AtomicInteger gen = new AtomicInteger();

    private volatile List<Channel> all = Collections.emptyList();
    private volatile Map<String, Channel> byId = Collections.emptyMap();
    private volatile List<Channel> playable = Collections.emptyList();
    private volatile Set<String> playableRaw = ConcurrentHashMap.newKeySet();
    private volatile long okAt = 0L;
    private volatile boolean loading = false;
    private volatile boolean scanning = false;
    private volatile int scanned = 0;
    private volatile int total = 0;
    private volatile String error = "";
    private volatile boolean queuedForce = false;
    private volatile int lastNotified = -1;

    private JioRepository(Context app) {
        this.app = app;
        this.cache = app.getSharedPreferences(CACHE, Context.MODE_PRIVATE);
        if (JioApi.loggedIn(app)) loadCache();
    }

    public boolean loggedIn() { return JioApi.loggedIn(app); }
    public boolean isLoading() { return loading; }
    public boolean isScanning() { return scanning; }
    public int scanned() { return scanned; }
    public int total() { return total; }
    public String error() { return error; }
    public long lastChecked() { return okAt; }
    public int allCount() { return all.size(); }
    public int playableCount() { return playable.size(); }
    public boolean hasChannels() { return !playable.isEmpty(); }

    public List<Channel> playableChannels() { return loggedIn() ? playable : Collections.emptyList(); }
    public List<Channel> allChannels() { return loggedIn() ? all : Collections.emptyList(); }

    /** Playable channels limited to the viewer's chosen languages. */
    public List<Channel> visibleChannels(Prefs prefs) {
        if (!loggedIn()) return Collections.emptyList();
        List<Channel> src = playable;
        if (prefs == null) return src;
        List<String> langs = prefs.languages();
        if (langs == null || langs.isEmpty()) return src;
        List<Channel> out = new ArrayList<>();
        for (Channel c : src) if (langs.contains(c.language)) out.add(c);
        return out;
    }

    public Channel find(String id) {
        if (!loggedIn() || id == null || !id.startsWith(PREFIX)) return null;
        Channel c = byId.get(id);
        return c != null && playableRaw.contains(id) ? c : null;
    }

    public void addListener(Runnable l) { if (l != null && !listeners.contains(l)) listeners.add(l); }
    public void removeListener(Runnable l) { if (l != null) listeners.remove(l); }

    private void notifyChanged() {
        main.post(() -> {
            for (Runnable l : listeners) {
                try { l.run(); } catch (Throwable ignored) { }
            }
        });
    }

    public static boolean isJioId(String id) { return id != null && id.startsWith(PREFIX); }

    private static Channel toChannel(JioApi.JioChannel jc) {
        String lang = LANG_NAMES.containsKey(jc.langId) ? LANG_NAMES.get(jc.langId) : "Unknown";
        String cat = GENRE_NAMES.containsKey(jc.catId) ? GENRE_NAMES.get(jc.catId) : "General";
        Set<String> src = Collections.singleton(SOURCE_ID);
        Map<String, StreamRef> streams = Collections.emptyMap();
        return new Channel(PREFIX + jc.id, jc.name, jc.logo, cat, lang, jc.hd, src, streams, jc.id, "", 0, "");
    }

    // ------------------------------------------------------------------ cache

    private void loadCache() {
        try {
            String raw = cache.getString("chlist", "");
            if (raw == null || raw.isEmpty()) return;
            JSONArray arr = new JSONArray(raw);
            List<JioApi.JioChannel> list = new ArrayList<>();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                list.add(new JioApi.JioChannel(o.optString("id"), o.optString("name"), o.optString("logo", ""),
                        o.optInt("langId"), o.optInt("catId"), o.optInt("order", 1000000000),
                        o.optBoolean("hd"), o.optBoolean("premium")));
            }
            if (list.isEmpty()) return;
            List<Channel> allCh = new ArrayList<>();
            Map<String, Channel> map = new LinkedHashMap<>();
            for (JioApi.JioChannel jc : list) {
                Channel ch = toChannel(jc);
                allCh.add(ch);
                map.put(ch.id, ch);
            }
            Set<String> ok = new LinkedHashSet<>();
            String ids = cache.getString("okids", "");
            if (ids != null) {
                for (String id : ids.split(",")) {
                    String t = id.trim();
                    if (!t.isEmpty() && map.containsKey(t)) ok.add(t);
                }
            }
            okAt = cache.getLong("okAt", 0L);
            all = Collections.unmodifiableList(allCh);
            byId = Collections.unmodifiableMap(map);
            playableRaw = ConcurrentHashMap.newKeySet();
            playableRaw.addAll(ok);
            rebuildPlayable();
        } catch (Exception ignored) { }
    }

    private void saveList(List<JioApi.JioChannel> list) {
        try {
            JSONArray arr = new JSONArray();
            for (JioApi.JioChannel jc : list) {
                arr.put(new JSONObject().put("id", jc.id).put("name", jc.name).put("logo", jc.logo)
                        .put("langId", jc.langId).put("catId", jc.catId).put("order", jc.order)
                        .put("hd", jc.hd).put("premium", jc.premium));
            }
            cache.edit().putString("chlist", arr.toString()).apply();
        } catch (Exception ignored) { }
    }

    private void savePlayable() {
        cache.edit().putString("okids", joinIds(playableRaw)).putLong("okAt", okAt).apply();
    }

    private static String joinIds(Set<String> ids) {
        StringBuilder b = new StringBuilder();
        for (String id : ids) {
            if (b.length() > 0) b.append(',');
            b.append(id);
        }
        return b.toString();
    }

    private void rebuildPlayable() {
        List<Channel> p = new ArrayList<>();
        Set<String> ok = playableRaw;
        for (Channel c : all) if (ok.contains(c.id)) p.add(c);
        playable = Collections.unmodifiableList(p);
    }

    // ------------------------------------------------------------------ refresh / probe

    /** Reloads the Jio list and re-checks the plan; a fresh cached check (under 6 hours) skips the probe unless [force]. */
    public void refresh(boolean force) {
        if (!loggedIn()) {
            gen.incrementAndGet();
            clearMemory();
            notifyChanged();
            return;
        }
        synchronized (this) {
            if (loading) {
                if (force) queuedForce = true;
                return;
            }
            loading = true;
            queuedForce = false;
        }
        final boolean doForce = force;
        final int g = gen.incrementAndGet();
        error = "";
        single.execute(() -> {
            try {
                try { JioApi.beginSession(app); } catch (Exception ignored) { }
                List<JioApi.JioChannel> list = JioApi.channels(app);
                if (g != gen.get()) return;
                List<Channel> allCh = new ArrayList<>();
                Map<String, Channel> map = new LinkedHashMap<>();
                for (JioApi.JioChannel jc : list) {
                    Channel ch = toChannel(jc);
                    allCh.add(ch);
                    map.put(ch.id, ch);
                }
                all = Collections.unmodifiableList(allCh);
                byId = Collections.unmodifiableMap(map);
                saveList(list);
                // Drop cached ids that are no longer in the list.
                Set<String> cachedOk = new LinkedHashSet<>();
                for (String id : playableRaw) if (map.containsKey(id)) cachedOk.add(id);
                boolean fresh = !doForce && okAt > 0 && System.currentTimeMillis() - okAt < SIX_H && !cachedOk.isEmpty();
                if (fresh) {
                    playableRaw = ConcurrentHashMap.newKeySet();
                    playableRaw.addAll(cachedOk);
                    rebuildPlayable();
                    scanning = false;
                    loading = false;
                    scanned = 0;
                    total = 0;
                    notifyChanged();
                    // The plan may have changed since: quietly re-test only what the cached check refused.
                    if (cachedOk.size() < allCh.size() && System.currentTimeMillis() - okAt > RECHECK_MS) {
                        List<Channel> miss = new ArrayList<>();
                        for (Channel c : allCh) if (!cachedOk.contains(c.id)) miss.add(c);
                        quietScan(miss, g);
                    }
                    finishQueued();
                } else {
                    cache.edit().putString("okids", "").commit();
                    scan(allCh, g);
                    finishQueued();
                }
            } catch (Exception e) {
                if (g != gen.get()) return;
                scanning = false;
                loading = false;
                if (all.isEmpty()) error = e == null ? "Channel list failed" : String.valueOf(e.getMessage());
                notifyChanged();
                finishQueued();
            }
        });
    }

    private void finishQueued() {
        boolean again = false;
        synchronized (this) {
            if (queuedForce) { queuedForce = false; again = true; }
        }
        if (again) refresh(true);
    }

    private void clearMemory() {
        all = Collections.emptyList();
        byId = Collections.emptyMap();
        playableRaw = ConcurrentHashMap.newKeySet();
        playable = Collections.emptyList();
        okAt = 0;
        loading = false;
        scanning = false;
        scanned = 0;
        total = 0;
        error = "";
    }

    private void scan(List<Channel> allCh, int g) {
        scanning = true;
        scanned = 0;
        total = allCh.size();
        lastNotified = -1;
        Set<String> found = ConcurrentHashMap.newKeySet();
        runProbes(allCh, g, found, false);
        if (g != gen.get()) return;
        playableRaw = ConcurrentHashMap.newKeySet();
        playableRaw.addAll(found);
        okAt = System.currentTimeMillis();
        rebuildPlayable();
        savePlayable();
        scanning = false;
        loading = false;
        scanned = allCh.size();
        notifyChanged();
    }

    private void quietScan(List<Channel> miss, int g) {
        single.execute(() -> {
            try {
                Set<String> found = ConcurrentHashMap.newKeySet();
                runProbes(miss, g, found, true);
                if (g != gen.get() || found.isEmpty()) return;
                playableRaw.addAll(found);
                rebuildPlayable();
                savePlayable();
                notifyChanged();
            } catch (Exception ignored) { }
        });
    }

    private void runProbes(List<Channel> queue, int g, Set<String> found, boolean quiet) {
        if (queue.isEmpty()) return;
        final AtomicInteger cursor = new AtomicInteger(0);
        final AtomicInteger done = new AtomicInteger(0);
        int workers = Math.min(8, queue.size());
        List<Future<?>> futures = new ArrayList<>();
        for (int w = 0; w < workers; w++) {
            futures.add(probePool.submit(() -> {
                while (true) {
                    if (g != gen.get() || !loggedIn()) return;
                    int i = cursor.getAndIncrement();
                    if (i >= queue.size()) return;
                    Channel ch = queue.get(i);
                    boolean ok = probe(ch);
                    if (g != gen.get()) return;
                    if (ok) found.add(ch.id);
                    int d = done.incrementAndGet();
                    if (!quiet) {
                        scanned = d;
                        if (d == queue.size() || d - lastNotified >= 25) {
                            lastNotified = d;
                            notifyChanged();
                        }
                    }
                }
            }));
        }
        for (Future<?> f : futures) {
            try { f.get(); } catch (Exception ignored) { }
        }
    }

    /** A channel is playable when the stream-URL call returns a URL. Some channels need a programme id. */
    private boolean probe(Channel ch) {
        String jioId = jioIdOf(ch);
        if (jioId.isEmpty() || !loggedIn()) return false;
        try { JioApi.streamUrl(app, jioId, null, null); return true; }
        catch (JioApi.JioException e) {
            String m = String.valueOf(e.getMessage());
            if (m.contains("3012")) return false;
        }
        try {
            List<EpgRepository.Program> epg = EpgRepository.fetchSync(jioId, 0);
            EpgRepository.Program cur = EpgRepository.now(epg);
            if (cur != null) { JioApi.streamUrl(app, jioId, cur.srno, cur.showtime); return true; }
        } catch (Exception ignored) { }
        return false;
    }

    public static String jioIdOf(Channel c) {
        if (c == null) return "";
        if (c.tvgId != null && !c.tvgId.isEmpty()) return c.tvgId;
        return c.id != null && c.id.startsWith(PREFIX) ? c.id.substring(PREFIX.length()) : "";
    }

    /** Current stream URL for a Jio channel; throws with a user-readable reason. Blocking: call off the main thread. */
    public JioApi.Play resolvePlay(Channel ch) throws JioApi.JioException {
        String jioId = jioIdOf(ch);
        if (jioId.isEmpty()) throw new JioApi.JioException("Unknown Jio channel");
        String srno = "", show = "";
        try {
            List<EpgRepository.Program> epg = EpgRepository.fetchSync(jioId, 0);
            EpgRepository.Program cur = EpgRepository.now(epg);
            if (cur != null) { srno = cur.srno; show = cur.showtime; }
        } catch (Exception ignored) { }
        JioApi.JioException first = null;
        if (!srno.isEmpty()) {
            try { return JioApi.streamUrl(app, jioId, srno, show); }
            catch (JioApi.JioException e) { first = e; }
        }
        try { return JioApi.streamUrl(app, jioId, null, null); }
        catch (JioApi.JioException e) { throw first != null ? first : e; }
    }

    // ------------------------------------------------------------------ sign in / out

    /** Called after OTP sign-in succeeded. */
    public void onSignedIn() {
        okAt = 0;
        refresh(true);
    }

    /** Signs this phone out locally at once; tells Jio in the background so the device slot is freed. */
    public void logout() {
        final String sso = readSession("sso"), auth = readSession("auth"), refresh = readSession("refresh"), unique = readSession("uniqueId");
        gen.incrementAndGet();
        JioApi.clearSession(app);
        cache.edit().remove("okids").remove("okAt").remove("chlist").apply();
        clearMemory();
        notifyChanged();
        single.execute(() -> JioApi.logoutRemoteSync(app, sso, auth, refresh, unique));
    }

    private String readSession(String key) {
        // Tokens are read through JioApi's own store so encryption stays in one place.
        return JioApi.sessionValue(app, key);
    }

    /** Refreshes when signed in and no fresh list/check is cached. */
    public void refreshIfNeeded() {
        if (!loggedIn()) return;
        if (loading) return;
        if (all.isEmpty() || okAt <= 0 || System.currentTimeMillis() - okAt > SIX_H) refresh(false);
    }
}
