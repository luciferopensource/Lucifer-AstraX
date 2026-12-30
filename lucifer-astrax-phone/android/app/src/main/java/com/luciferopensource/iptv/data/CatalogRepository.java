package com.luciferopensource.iptv.data;

import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Owns all configured StreamBox sources, their merged catalogue and cache.
 * There is intentionally only one source manager for the whole app.
 */
public final class CatalogRepository {
    public interface Callback {
        void done(boolean ok, String message);
    }

    public static final class SourceState {
        public final String id;
        public volatile String name;
        public volatile int count;
        public volatile String error = "";
        public volatile long updated;
        /** Last successful refresh/source check time (ms). */
        public volatile long lastSuccess;
        /** Resolver/feed latency of the last check (ms), -1 if unknown. */
        public volatile long latencyMs = -1;
        /** True when the StreamBox ID / feed link looks expired or rejected. */
        public volatile boolean expired;
        /** Last failed check or playback failure time (ms). */
        public volatile long lastFailure;
        /** Playlist token-expiry summary from the last successful feed load. */
        public volatile LinkExpiry.Summary expiry;
        public volatile long expiryAt;
        SourceState(String id, String name) {
            this.id = id;
            this.name = name;
        }
        public boolean ok() { return error.isEmpty() && !expired; }
        public boolean healthy() { return ok() && count > 0; }
    }

    /** Result of resolving and parsing a candidate source link before saving. */
    public static final class Validation {
        public final boolean ok;
        public final String error;
        public final int channels;
        Validation(boolean ok, String error, int channels) {
            this.ok = ok;
            this.error = error == null ? "" : error;
            this.channels = channels;
        }
    }

    private static final String RESOLVER = "https://anime.omgcreation.in/api/resolve-link.php";
    private static final String APP_KEY = "anitv-mobile-tv-2026";
    private static final String USER_AGENT = "AniTV";
    private static final long CACHE_MAX_AGE = 6L * 60L * 60L * 1000L;
    private static final int MAX_FEED = 30 * 1024 * 1024;

    private final Context context;
    private final Prefs prefs;
    private final LangMap langMap;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final OkHttpClient http = new OkHttpClient.Builder()
            .connectTimeout(18, TimeUnit.SECONDS)
            .readTimeout(35, TimeUnit.SECONDS)
            .build();
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final AtomicBoolean loading = new AtomicBoolean(false);
    private final AtomicBoolean reloadQueued = new AtomicBoolean(false);
    private final List<Callback> waiters = new ArrayList<>();
    private final CopyOnWriteArrayList<Runnable> changeListeners = new CopyOnWriteArrayList<>();
    private final Map<String, SourceState> states = new LinkedHashMap<>();
    private volatile List<Channel> merged = Collections.emptyList();
    private volatile Map<String, Channel> byId = Collections.emptyMap();
    private volatile long lastUpdated;
    private final JioRepository jio;

    public CatalogRepository(Context context, Prefs prefs) {
        this.context = context.getApplicationContext();
        this.prefs = prefs;
        this.langMap = LangMap.load(this.context);
        this.jio = JioRepository.get(this.context);
        // Signed-in Jio channels join the catalogue, so Home, Search, Favourites and Guide repaint when they arrive or sign out.
        this.jio.addListener(this::notifyChanged);
        syncStates();
        loadCache();
    }

    /** StreamBox channels plus the playable, language-filtered Jio TV channels while signed in. */
    public List<Channel> channels() {
        List<Channel> base = merged;
        List<Channel> jc = jio.visibleChannels(prefs);
        if (jc.isEmpty()) return visibleCopy(base);
        List<Channel> all = new ArrayList<>(base.size() + jc.size());
        all.addAll(base);
        all.addAll(jc);
        return visibleCopy(all);
    }

    /** Full merged catalogue without Kids Mode filtering (used by parent-only dialogs). */
    public List<Channel> allChannels() {
        List<Channel> jc = jio.visibleChannels(prefs);
        if (jc.isEmpty()) return merged;
        List<Channel> all = new ArrayList<>(merged.size() + jc.size());
        all.addAll(merged);
        all.addAll(jc);
        return all;
    }

    private List<Channel> visibleCopy(List<Channel> src) {
        if (prefs == null || !prefs.restrictionsActive() || src == null) return src;
        List<Channel> out = new ArrayList<>();
        for (Channel c : src) if (!prefs.isChannelBlocked(c)) out.add(c);
        return out;
    }

    public Channel find(String id) {
        if (id == null) return null;
        Channel c = byId.get(id);
        if (c != null) return c;
        return jio.find(id);
    }

    /** Keeps one state record per configured source while preserving counts. */
    private void syncStates() {
        List<SourceConfig> list = Sources.ALL;
        synchronized (states) {
            Map<String, SourceState> next = new LinkedHashMap<>();
            for (SourceConfig s : list) {
                SourceState old = states.get(s.id);
                if (old != null) {
                    old.name = s.name;
                    next.put(s.id, old);
                } else {
                    next.put(s.id, new SourceState(s.id, s.name));
                }
            }
            states.clear();
            states.putAll(next);
        }
    }

    private void syncStates(List<SourceConfig> list) {
        synchronized (states) {
            Map<String, SourceState> next = new LinkedHashMap<>();
            for (SourceConfig s : list) {
                SourceState old = states.get(s.id);
                if (old != null) {
                    old.name = s.name;
                    next.put(s.id, old);
                } else {
                    next.put(s.id, new SourceState(s.id, s.name));
                }
            }
            states.clear();
            states.putAll(next);
        }
    }

    private Map<String, SourceState> snapshotStates(List<SourceConfig> list) {
        Map<String, SourceState> out = new LinkedHashMap<>();
        synchronized (states) {
            for (SourceConfig s : list) {
                SourceState st = states.get(s.id);
                if (st == null) continue;
                SourceState copy = new SourceState(st.id, st.name);
                copy.count = st.count;
                copy.error = st.error;
                copy.updated = st.updated;
                copy.lastSuccess = st.lastSuccess;
                copy.latencyMs = st.latencyMs;
                copy.expired = st.expired;
                copy.lastFailure = st.lastFailure;
                copy.expiry = st.expiry;
                copy.expiryAt = st.expiryAt;
                out.put(s.id, copy);
            }
        }
        return out;
    }

    public List<SourceState> sources() {
        syncStates();
        List<SourceState> out = new ArrayList<>();
        synchronized (states) {
            for (SourceConfig s : Sources.ALL) {
                SourceState st = states.get(s.id);
                if (st != null) out.add(st);
            }
        }
        return out;
    }

    public boolean isLoading() { return loading.get(); }

    /** Visible screens subscribe while resumed so launch/foreground refreshes repaint automatically. */
    public void addChangeListener(Runnable listener) {
        if (listener != null && !changeListeners.contains(listener)) changeListeners.add(listener);
    }

    public void removeChangeListener(Runnable listener) {
        if (listener != null) changeListeners.remove(listener);
    }

    private void notifyChanged() {
        if (changeListeners.isEmpty()) return;
        main.post(() -> {
            for (Runnable listener : changeListeners) {
                try { listener.run(); } catch (Throwable ignored) { }
            }
        });
    }

    public SourceState sourceState(String sourceId) {
        if (sourceId == null) return null;
        synchronized (states) { return states.get(sourceId); }
    }

    /**
     * Records runtime playback success/failure against a source so the health
     * dashboard reflects expired links or dead mirrors even between refreshes.
     */
    public void reportPlayback(String sourceId, boolean ok, String error, boolean expired) {
        if (sourceId == null || sourceId.isEmpty()) return;
        synchronized (states) {
            SourceState st = states.get(sourceId);
            if (st == null) return;
            long now = System.currentTimeMillis();
            if (ok) {
                st.error = "";
                st.expired = false;
                st.lastSuccess = now;
                st.updated = now;
            } else {
                String msg = error == null ? "" : error.trim();
                if (msg.length() > 140) msg = msg.substring(0, 140);
                if (msg.isEmpty()) msg = expired ? "StreamBox ID expired" : "Playback failed";
                st.error = msg;
                st.lastFailure = now;
                if (expired) st.expired = true;
            }
        }
    }

    public long lastUpdated() { return lastUpdated; }

    public int sourceCount(String sourceId) {
        if (sourceId == null || sourceId.equals("all")) return merged.size();
        SourceState st = states.get(sourceId);
        return st == null ? 0 : st.count;
    }

    public List<Channel> channelsFor(String sourceFilter) {
        Set<String> ids = sourceFilterSet(sourceFilter);
        if (ids == null) return channels();
        List<Channel> out = new ArrayList<>();
        for (Channel c : merged) {
            if (prefs != null && prefs.isChannelBlocked(c)) continue;
            for (String id : c.sourceIds) {
                if (ids.contains(id)) { out.add(c); break; }
            }
        }
        if (ids.contains(JioRepository.SOURCE_ID)) {
            for (Channel c : jio.visibleChannels(prefs)) {
                if (prefs == null || !prefs.isChannelBlocked(c)) out.add(c);
            }
        }
        return out;
    }

    private static Set<String> sourceFilterSet(String sourceFilter) {
        if (sourceFilter == null || sourceFilter.isEmpty() || sourceFilter.equals("all")) return null;
        Set<String> ids = new LinkedHashSet<>();
        for (String raw : sourceFilter.split(",")) {
            String id = raw.trim();
            if (!id.isEmpty() && !id.equals("all")) ids.add(id);
        }
        return ids.isEmpty() ? null : ids;
    }

    public List<Channel> filtered(String sourceId, List<String> languages, String category, String query) {
        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        Set<String> langs = languages == null ? Collections.emptySet() : new LinkedHashSet<>(languages);
        List<Channel> out = new ArrayList<>();
        for (Channel c : channelsFor(sourceId)) {
            if (!langs.isEmpty() && !langs.contains(c.language)) continue;
            if (category != null && !category.equals("*") && !category.equals(c.category)) continue;
            if (!q.isEmpty() && !c.name.toLowerCase(Locale.ROOT).contains(q)) continue;
            out.add(c);
        }
        return out;
    }

    public List<String> categories(String sourceId, List<String> languages) {
        Set<String> set = new LinkedHashSet<>();
        for (Channel c : filtered(sourceId, languages, "*", "")) set.add(c.category);
        List<String> out = new ArrayList<>(set);
        out.sort((a, b) -> {
            int ca = 0, cb = 0;
            for (Channel c : merged) {
                if (c.category.equals(a)) ca++;
                if (c.category.equals(b)) cb++;
            }
            int cmp = Integer.compare(cb, ca);
            return cmp != 0 ? cmp : a.compareToIgnoreCase(b);
        });
        return out;
    }

    public List<String> languages(String sourceId) {
        Set<String> set = new LinkedHashSet<>();
        for (Channel c : channelsFor(sourceId)) set.add(c.language);
        List<String> out = new ArrayList<>(set);
        out.sort((a, b) -> {
            if (a.equals("Unknown")) return 1;
            if (b.equals("Unknown")) return -1;
            return a.compareToIgnoreCase(b);
        });
        return out;
    }

    /**
     * Refreshes every configured source. If the source list changes while a
     * refresh is running, another round is queued automatically before
     * callbacks fire, so adding/editing/removing a source takes effect at once.
     */
    public void refreshAll(Callback cb) {
        synchronized (waiters) {
            if (loading.get()) {
                reloadQueued.set(true);
                if (cb != null) waiters.add(cb);
                return;
            }
            loading.set(true);
            reloadQueued.set(false);
            if (cb != null) waiters.add(cb);
        }
        final List<Channel> old = merged;
        final List<SourceConfig> initialList = Sources.ALL;
        final Map<String, SourceState> initialStates = snapshotStates(initialList);
        new Thread(() -> {
            List<Channel> previous = old;
            Map<String, SourceState> previousStates = initialStates;
            List<SourceConfig> list = initialList;
            boolean anyOk = false;
            List<Callback> targets = Collections.emptyList();
            while (true) {
                syncStates(list);
                List<Future<SourceResult>> futures = new ArrayList<>();
                for (SourceConfig source : list) {
                    futures.add(pool.submit((Callable<SourceResult>) () -> load(source)));
                }
                Map<String, SourceResult> results = new LinkedHashMap<>();
                boolean roundOk = false;
                for (int i = 0; i < list.size(); i++) {
                    SourceConfig source = list.get(i);
                    SourceResult r;
                    try {
                        r = futures.get(i).get(75, TimeUnit.SECONDS);
                    } catch (Exception e) {
                        r = SourceResult.fail(source, friendly(e));
                    }
                    if (r.ok) roundOk = true;
                    results.put(source.id, r);
                }
                if (roundOk) anyOk = true;
                List<Channel> next = merge(results, previous, previousStates, list);
                if (roundOk) {
                    merged = Collections.unmodifiableList(next);
                    Map<String, Channel> map = new HashMap<>();
                    for (Channel c : next) map.put(c.id, c);
                    byId = Collections.unmodifiableMap(map);
                    lastUpdated = System.currentTimeMillis();
                    prefs.setLastRefresh(lastUpdated);
                    writeCache(results, list);
                } else if (!merged.isEmpty()) {
                    // Keep the last working catalogue when every provider is offline.
                    lastUpdated = prefs.lastRefresh();
                }

                boolean again;
                synchronized (waiters) {
                    if (reloadQueued.compareAndSet(true, false)) {
                        again = true;
                    } else {
                        loading.set(false);
                        again = false;
                        targets = new ArrayList<>(waiters);
                        waiters.clear();
                    }
                }
                if (!again) break;
                list = Sources.ALL;
                previous = merged;
                previousStates = snapshotStates(list);
            }
            final boolean ok = anyOk;
            final List<Callback> finalTargets = targets;
            main.post(() -> {
                notifyChanged();
                for (Callback callback : finalTargets) {
                    if (callback != null) callback.done(ok, ok ? "" : "No source could be refreshed");
                }
            });
        }, "lucifer-catalog-refresh").start();
    }

    /**
     * Resolves and parses a candidate source link without touching the live
     * catalogue. Used to validate a Free TV / StreamBox link before saving it
     * as the Main source.
     */
    public Validation validate(SourceConfig source) {
        try {
            String feedUrl = resolve(source);
            String body = fetch(feedUrl);
            List<ParsedChannel> parsed = parseFeed(body, source);
            if (parsed.isEmpty()) return new Validation(false, "No playable channels found", 0);
            return new Validation(true, "", parsed.size());
        } catch (Exception e) {
            return new Validation(false, friendly(e), 0);
        }
    }

    private SourceResult load(SourceConfig source) {
        long t0 = System.nanoTime();
        try {
            String feedUrl = resolve(source);
            String body = fetch(feedUrl);
            List<ParsedChannel> parsed = parseFeed(body, source);
            long ms = Math.max(0, (System.nanoTime() - t0) / 1000000L);
            if (parsed.isEmpty()) return SourceResult.fail(source, "No playable channels", ms, false);
            LinkExpiry.Summary expiry = null;
            try { expiry = LinkExpiry.summarizeFeed(body); } catch (Exception ignored) { }
            return SourceResult.ok(source, parsed, ms, expiry);
        } catch (Exception e) {
            long ms = Math.max(0, (System.nanoTime() - t0) / 1000000L);
            String raw = e == null ? "" : String.valueOf(e.getMessage());
            DiagLog.log("source", source.name + " failed: " + raw);
            Log.w("LuciferCatalog", source.name + " failed: " + raw);
            boolean expired = looksExpired(raw);
            return SourceResult.fail(source, friendly(e), ms, expired);
        }
    }

    private static boolean looksExpired(String raw) {
        if (raw == null) return false;
        String m = raw.toLowerCase(Locale.ROOT);
        return m.contains("expired") || m.contains("invalid") || m.contains("revoked")
                || m.contains("http 401") || m.contains("http 403") || m.contains("rejected")
                || m.contains("unauthor");
    }

    private String resolve(SourceConfig source) throws Exception {
        if (source != null && source.isDirectPlaylist()) return source.uri.trim();
        String url = RESOLVER + "?token=" + Uri.encode(source.token());
        Request req = new Request.Builder()
                .url(url)
                .header("X-AniTV-App-Key", APP_KEY)
                .header("User-Agent", USER_AGENT)
                .header("Accept", "application/json")
                .build();
        try (Response r = http.newCall(req).execute()) {
            if (r.code() == 401 || r.code() == 403) throw new IOException("StreamBox ID expired or rejected (HTTP " + r.code() + ")");
            if (!r.isSuccessful() || r.body() == null) throw new IOException("Resolver HTTP " + r.code());
            String body = r.body().string();
            JSONObject o = new JSONObject(body);
            if (!o.optBoolean("ok")) {
                String why = o.optString("message", o.optString("error", "")).trim();
                if (why.length() > 80) why = why.substring(0, 80);
                throw new IOException(looksExpired(why) || why.isEmpty() ? "StreamBox ID expired or rejected" : "Resolver rejected: " + why);
            }
            String feed = o.optString("url", "").trim();
            if (!isHttp(feed)) throw new IOException("Resolver returned no feed");
            return feed;
        }
    }

    private String fetch(String url) throws Exception {
        Request req = new Request.Builder()
                .url(url)
                .header("User-Agent", USER_AGENT)
                .header("Accept", "application/json,text/plain,*/*")
                .build();
        try (Response r = http.newCall(req).execute()) {
            if (r.code() == 401 || r.code() == 403) throw new IOException("StreamBox ID expired or feed rejected (HTTP " + r.code() + ")");
            if (!r.isSuccessful() || r.body() == null) throw new IOException("Feed HTTP " + r.code());
            long len = r.body().contentLength();
            if (len > MAX_FEED) throw new IOException("Feed too large");
            String body = r.body().string();
            if (body.length() > MAX_FEED) throw new IOException("Feed too large");
            return body;
        }
    }

    private List<Channel> merge(Map<String, SourceResult> results,
                                List<Channel> old, Map<String, SourceState> oldStates,
                                List<SourceConfig> list) {
        Set<String> failed = new LinkedHashSet<>();
        for (SourceConfig s : list) {
            SourceResult r = results.get(s.id);
            if (r == null || !r.ok) failed.add(s.id);
        }

        Map<String, Mutable> map = new LinkedHashMap<>();

        // Preserve working channels from a source that failed during this refresh.
        for (Channel prev : old) {
            for (String sid : prev.sourceIds) {
                if (!failed.contains(sid)) continue;
                Mutable m = map.get(prev.id);
                if (m == null) {
                    m = new Mutable(prev.id, prev.name, prev.logo, prev.category, prev.language, prev.hd,
                            prev.tvgId, prev.catchup, prev.catchupDays, prev.catchupSource);
                    m.country = prev.country == null ? "" : prev.country;
                    m.vod = prev.vod;
                    m.fourK = prev.fourK;
                    map.put(prev.id, m);
                }
                StreamRef ref = prev.streams.get(sid);
                if (ref != null) m.streams.put(sid, ref);
            }
        }

        for (SourceConfig source : list) {
            SourceResult r = results.get(source.id);
            SourceState st;
            synchronized (states) {
                st = states.get(source.id);
                if (st == null) {
                    st = new SourceState(source.id, source.name);
                    states.put(source.id, st);
                }
                st.name = source.name;
            }
            if (r == null || !r.ok) {
                SourceState before = oldStates.get(source.id);
                st.count = before == null ? 0 : before.count;
                st.error = r == null ? "Unavailable" : r.error;
                st.latencyMs = r == null ? -1 : r.latencyMs;
                st.expired = r != null && r.expired;
                st.lastFailure = System.currentTimeMillis();
                if (before != null) {
                    st.lastSuccess = before.lastSuccess;
                    if (st.expiry == null) { st.expiry = before.expiry; st.expiryAt = before.expiryAt; }
                }
                continue;
            }
            int added = 0;
            for (ParsedChannel p : r.channels) {
                String id = channelId(p.name);
                Mutable m = map.get(id);
                if (m == null) {
                    m = new Mutable(id, p.name, p.logo, p.category, p.language, p.hd,
                            p.tvgId, p.catchup, p.catchupDays, p.catchupSource);
                    m.country = p.country == null ? "" : p.country;
                    m.vod = p.vod;
                    m.fourK = p.fourK || Channel.looks4k(p.name);
                    map.put(id, m);
                }
                if (m.country.isEmpty() && p.country != null && !p.country.isEmpty()) m.country = p.country.trim();
                m.vod = m.vod || p.vod || isVodUrl(p.url);
                m.fourK = m.fourK || p.fourK || Channel.looks4k(p.name);
                if (m.tvgId.isEmpty() && !p.tvgId.isEmpty()) m.tvgId = p.tvgId;
                if (m.catchupSource.isEmpty() && !p.catchupSource.isEmpty()) {
                    m.catchupSource = p.catchupSource;
                    m.catchupDays = Math.max(m.catchupDays, p.catchupDays);
                    if (m.catchup.isEmpty()) m.catchup = p.catchup;
                }
                if (m.logo.isEmpty()) m.logo = p.logo;
                if (m.category.equals("General") && !p.category.equals("General")) m.category = p.category;
                if (m.language.equals("Unknown") && !p.language.equals("Unknown")) m.language = p.language;
                m.streams.put(source.id, new StreamRef(source.id, p.url, p.format, p.headers,
                        p.keys, p.licenseUrl));
                added++;
            }
            st.count = added;
            st.error = "";
            st.updated = System.currentTimeMillis();
            st.lastSuccess = st.updated;
            st.latencyMs = r.latencyMs;
            st.expired = false;
            st.lastFailure = 0;
            st.expiry = r.expiry;
            st.expiryAt = r.expiry == null ? 0L : r.expiry.checkedAt;
        }

        List<Channel> out = new ArrayList<>();
        for (Mutable m : map.values()) {
            if (m.streams.isEmpty()) continue;
            out.add(new Channel(m.id, m.name, m.logo, m.category, m.language, m.hd,
                    new LinkedHashSet<>(m.streams.keySet()), m.streams,
                    m.tvgId, m.catchup, m.catchupDays, m.catchupSource,
                    m.country, m.vod, m.fourK));
        }
        out.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
        return out;
    }

    private static final class Mutable {
        final String id, name;
        String logo, category, language;
        final boolean hd;
        String tvgId, catchup, catchupSource, country = "";
        int catchupDays;
        boolean vod, fourK;
        final Map<String, StreamRef> streams = new LinkedHashMap<>();
        Mutable(String id, String name, String logo, String category, String language, boolean hd) {
            this(id, name, logo, category, language, hd, "", "", 0, "");
        }
        Mutable(String id, String name, String logo, String category, String language, boolean hd,
                String tvgId, String catchup, int catchupDays, String catchupSource) {
            this.id = id;
            this.name = name;
            this.logo = logo == null ? "" : logo;
            this.category = category == null ? "General" : category;
            this.language = language == null ? "Unknown" : language;
            this.hd = hd;
            this.tvgId = tvgId == null ? "" : tvgId;
            this.catchup = catchup == null ? "" : catchup;
            this.catchupDays = Math.max(0, catchupDays);
            this.catchupSource = catchupSource == null ? "" : catchupSource;
            this.fourK = Channel.looks4k(name);
        }
    }

    private static final class ParsedChannel {
        final String name, url, logo, category, language, format;
        final boolean hd;
        final Map<String, String> headers;
        final Map<String, String> keys;
        final String licenseUrl;
        final String tvgId, catchup, catchupSource, country;
        final int catchupDays;
        final boolean vod, fourK;
        ParsedChannel(String name, String url, String logo, String category, String language,
                      String format, boolean hd, Map<String, String> headers, Map<String, String> keys) {
            this(name, url, logo, category, language, format, hd, headers, keys, "", "", "", 0, "", "", false, false);
        }
        ParsedChannel(String name, String url, String logo, String category, String language,
                      String format, boolean hd, Map<String, String> headers, Map<String, String> keys,
                      String licenseUrl) {
            this(name, url, logo, category, language, format, hd, headers, keys, licenseUrl, "", "", 0, "", "", false, false);
        }
        ParsedChannel(String name, String url, String logo, String category, String language,
                      String format, boolean hd, Map<String, String> headers, Map<String, String> keys,
                      String licenseUrl, String tvgId, String catchup, int catchupDays, String catchupSource) {
            this(name, url, logo, category, language, format, hd, headers, keys, licenseUrl, tvgId, catchup,
                    catchupDays, catchupSource, "", false, false);
        }
        ParsedChannel(String name, String url, String logo, String category, String language,
                      String format, boolean hd, Map<String, String> headers, Map<String, String> keys,
                      String licenseUrl, String tvgId, String catchup, int catchupDays, String catchupSource,
                      String country, boolean vod, boolean fourK) {
            this.name = name;
            this.url = url;
            this.logo = logo == null ? "" : logo;
            this.category = category == null || category.isEmpty() ? "General" : category;
            this.language = language == null || language.isEmpty() ? "Unknown" : language;
            this.format = format == null ? "" : format;
            this.hd = hd;
            this.headers = headers == null ? Collections.emptyMap() : headers;
            this.keys = keys == null ? Collections.emptyMap() : keys;
            this.licenseUrl = licenseUrl == null ? "" : licenseUrl;
            this.tvgId = tvgId == null ? "" : tvgId.trim();
            this.catchup = catchup == null ? "" : catchup.trim();
            this.catchupDays = Math.max(0, catchupDays);
            this.catchupSource = catchupSource == null ? "" : catchupSource.trim();
            this.country = country == null ? "" : country.trim();
            this.vod = vod || isVodUrl(url);
            this.fourK = fourK || Channel.looks4k(name);
        }
    }

    private static final class SourceResult {
        final SourceConfig source;
        final List<ParsedChannel> channels;
        final boolean ok;
        final String error;
        final long latencyMs;
        final boolean expired;
        final LinkExpiry.Summary expiry;
        SourceResult(SourceConfig source, List<ParsedChannel> channels, boolean ok, String error, long latencyMs, boolean expired, LinkExpiry.Summary expiry) {
            this.source = source;
            this.channels = channels;
            this.ok = ok;
            this.error = error == null ? "" : error;
            this.latencyMs = latencyMs;
            this.expired = expired;
            this.expiry = expiry;
        }
        static SourceResult ok(SourceConfig s, List<ParsedChannel> list, long latencyMs) {
            return new SourceResult(s, list, true, "", latencyMs, false, null);
        }
        static SourceResult ok(SourceConfig s, List<ParsedChannel> list, long latencyMs, LinkExpiry.Summary expiry) {
            return new SourceResult(s, list, true, "", latencyMs, false, expiry);
        }
        static SourceResult fail(SourceConfig s, String error) {
            return new SourceResult(s, Collections.emptyList(), false, error, -1, false, null);
        }
        static SourceResult fail(SourceConfig s, String error, long latencyMs, boolean expired) {
            return new SourceResult(s, Collections.emptyList(), false, error, latencyMs, expired, null);
        }
    }

    private List<ParsedChannel> parseFeed(String text, SourceConfig source) {
        String t = text == null ? "" : text.trim();
        if (t.startsWith("\uFEFF")) t = t.substring(1).trim();
        if (t.startsWith("#EXTM3U")) return parseM3u(t, source);
        if (t.startsWith("[")) return parseArray(t);
        if (t.startsWith("{")) return parseJson(t, source);
        return Collections.emptyList();
    }

    /** Some sources are a top-level JSON array of VOD objects. */
    private List<ParsedChannel> parseArray(String text) {
        List<ParsedChannel> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(text);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String name = first(o, "title", "name");
                PipeUrl pipe = splitPipeUrl(first(o, "stream_url", "url"));
                String url = pipe.url;
                if (name.isEmpty() || !isHttp(url)) continue;
                String logo = first(o, "thumbnail", "logo");
                String category = first(o, "category", "group");
                Map<String, String> headers = mergeHeaders(headersOf(o.optJSONObject("headers")), pipe);
                Map<String, String> keys = keysOf(o.optJSONObject("clear_keys"));
                if (keys.isEmpty()) keys = keysOf(o.optJSONObject("clearKeys"));
                String licenseUrl = first(o, "licenseUrl", "license_url", "clearKeyUrl",
                        "clearkey_url", "clearkeyUrl");
                String country = first(o, "country", "country_name", "tvg-country");
                out.add(new ParsedChannel(name, url, logo, category, languageOf(name),
                        formatOf(url, ""), isHd(name), headers, keys, licenseUrl, "", "", 0, "",
                        country, true, Channel.looks4k(name)));
            }
        } catch (Exception ignored) {}
        return out;
    }

    private List<ParsedChannel> parseM3u(String text, SourceConfig source) {
        List<ParsedChannel> out = new ArrayList<>();
        String info = null, ua = "", ref = "";
        Map<String, String> clearKeys = new LinkedHashMap<>();
        String licenseUrl = "";
        String manifestType = "";
        Map<String, String> extraHeaders = new LinkedHashMap<>();
        for (String raw : text.split("\\r?\\n")) {
            String line = raw.trim();
            if (line.startsWith("#EXTINF")) {
                info = line;
                ua = "";
                ref = "";
                clearKeys = new LinkedHashMap<>();
                licenseUrl = "";
                manifestType = "";
                extraHeaders = new LinkedHashMap<>();
                continue;
            }
            if (line.startsWith("#EXTVLCOPT:")) {
                String kv = line.substring("#EXTVLCOPT:".length());
                int i = kv.indexOf('=');
                if (i > 0) {
                    String k = kv.substring(0, i).trim().toLowerCase(Locale.ROOT);
                    String v = kv.substring(i + 1).trim();
                    if (k.equals("http-user-agent")) ua = v;
                    else if (k.equals("http-referrer") || k.equals("http-referer")) ref = v;
                }
                continue;
            }
            // Kodi/IPTV per-entry HTTP headers: #EXTHTTP:{"cookie":"__hdnea__=..."}
            // The live JioTv Plus feed puts its CDN authorization cookie here;
            // without it the CDN answers HTTP 403 to manifests and segments.
            if (line.startsWith("#EXTHTTP:")) {
                try {
                    JSONObject h = new JSONObject(line.substring("#EXTHTTP:".length()).trim());
                    Iterator<String> keys = h.keys();
                    while (keys.hasNext()) {
                        String k = keys.next();
                        String v = h.optString(k, "");
                        if (k == null || k.trim().isEmpty() || v == null || v.isEmpty()) continue;
                        k = k.trim();
                        if (k.length() > 80 || v.length() > 4096
                                || v.indexOf('\r') >= 0 || v.indexOf('\n') >= 0) continue;
                        String low = k.toLowerCase(Locale.ROOT);
                        if (low.equals("origin") || low.equals("host")
                                || low.equals("content-length") || low.equals("connection")) continue;
                        extraHeaders.put(k, v);
                    }
                } catch (Exception ignored) { }
                continue;
            }
            // Kodi/InputStream Adaptive DRM properties used by the current
            // StreamBox feeds:
            //   Zee Network:  license_key=<32hex kid>:<32hex key>[,<kid>:<key>...]
            //   JioTv Plus:   license_key=<kid>:<key>,<kid>:<key> (audio + video)
            //   older feeds:  license_key=https://sflex.fun/keylicense/<id>
            if (line.startsWith("#KODIPROP:")) {
                String kv = line.substring("#KODIPROP:".length()).trim();
                int eq = kv.indexOf('=');
                if (eq > 0) {
                    String key = kv.substring(0, eq).trim().toLowerCase(Locale.ROOT);
                    String value = kv.substring(eq + 1).trim();
                    if (key.equals("inputstream.adaptive.manifest_type")) {
                        manifestType = value.toLowerCase(Locale.ROOT);
                    }
                    if (key.equals("inputstream.adaptive.license_key")) {
                        if (value.regionMatches(true, 0, "http://", 0, 7)
                                || value.regionMatches(true, 0, "https://", 0, 8)) {
                            licenseUrl = value.split("\\|")[0].trim();
                        } else {
                            for (String part : value.split(",")) {
                                Matcher m = Pattern.compile("^([0-9a-fA-F]{32})\\s*:\\s*([0-9a-fA-F]{32})")
                                        .matcher(part.trim());
                                if (m.find()) {
                                    clearKeys.put(m.group(1).toLowerCase(Locale.ROOT),
                                            m.group(2).toLowerCase(Locale.ROOT));
                                }
                            }
                        }
                    }
                }
                continue;
            }
            if (line.isEmpty() || line.startsWith("#") || info == null) continue;
            String inf = info;
            Map<String, String> channelKeys = clearKeys;
            String channelLicense = licenseUrl;
            String channelManifest = manifestType;
            Map<String, String> channelExtra = extraHeaders;
            info = null;
            clearKeys = new LinkedHashMap<>();
            licenseUrl = "";
            manifestType = "";
            extraHeaders = new LinkedHashMap<>();
            PipeUrl pipe = splitPipeUrl(line);
            String url = pipe.url;
            if (!isHttp(url) || url.matches("(?i).*youtu\\.?be.*")) continue;
            int comma = inf.indexOf(',', inf.lastIndexOf('"') + 1);
            String name = comma >= 0 ? inf.substring(comma + 1).replaceAll("\\s*\\[[^]]*]", "").trim() : "";
            if (name.isEmpty()) continue;
            Map<String, String> headers = new LinkedHashMap<>(channelExtra);
            if (!ua.isEmpty()) headers.put("User-Agent", ua);
            if (!ref.isEmpty()) headers.put("Referer", ref);
            if (!pipe.userAgent.isEmpty()) headers.put("User-Agent", pipe.userAgent);
            if (!pipe.referer.isEmpty()) headers.put("Referer", pipe.referer);
            for (Map.Entry<String, String> e : pipe.headers.entrySet()) headers.put(e.getKey(), e.getValue());
            String lang = attr(inf, "tvg-language");
            if (lang.isEmpty()) lang = languageOf(name);
            int capDays = 0;
            try { capDays = Integer.parseInt(attr(inf, "catchup-days")); } catch (Exception ignored) { }
            String format = "mpd".equals(channelManifest) ? "dash" : formatOf(url, "");
            out.add(new ParsedChannel(name, url, attr(inf, "tvg-logo"), attr(inf, "group-title"),
                    lang, format, isHd(name), headers, channelKeys, channelLicense,
                    attr(inf, "tvg-id"), attr(inf, "catchup"), capDays, attr(inf, "catchup-source"),
                    attr(inf, "tvg-country"), isVodUrl(url), Channel.looks4k(name)));
        }
        return out;
    }

    private List<ParsedChannel> parseJson(String text, SourceConfig source) {
        List<ParsedChannel> out = new ArrayList<>();
        JSONObject root;
        try { root = new JSONObject(text); } catch (Exception e) { return out; }
        JSONArray arr = root.optJSONArray("channels");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String name = first(o, "name", "title");
                PipeUrl pipe = splitPipeUrl(first(o, "url", "stream_url", "streamUrl"));
                String url = pipe.url;
                if (name.isEmpty() || !isHttp(url)) continue;
                String category = first(o, "category", "group", "language");
                String logo = first(o, "logo", "thumbnail");
                String format = formatOf(url, o.optString("format", ""));
                Map<String, String> headers = mergeHeaders(headersOf(o.optJSONObject("headers")), pipe);
                Map<String, String> keys = keysOf(o.optJSONObject("clear_keys"));
                String licenseUrl = first(o, "licenseUrl", "license_url", "clearKeyUrl",
                        "clearkey_url", "clearkeyUrl");
                String country = first(o, "country", "country_name", "tvg-country");
                String kind = first(o, "type", "kind", "media_type").toLowerCase(Locale.ROOT);
                out.add(new ParsedChannel(name, url, logo, category, languageOf(name, o),
                        format, isHd(name), headers, keys, licenseUrl, "", "", 0, "",
                        country, kind.contains("vod") || kind.contains("movie") || isVodUrl(url),
                        Channel.looks4k(name)));
            }
            return out;
        }
        JSONArray matches = root.optJSONArray("Matches");
        if (matches != null) {
            for (int i = 0; i < matches.length(); i++) {
                JSONObject m = matches.optJSONObject(i);
                if (m == null) continue;
                String name = first(m, "title", "name");
                String url = firstHttp(m.opt("stream_url_alpha"));
                if (url.isEmpty()) url = firstHttp(m.opt("stream_url_bravo"));
                if (name.isEmpty() || !isHttp(url)) continue;
                out.add(new ParsedChannel(name, url, first(m, "cover_image", "image"), "Sports",
                        languageOf(name), formatOf(url, ""), isHd(name),
                        Collections.emptyMap(), clearKeyOf(m.optString("drm_key", ""))));
            }
            return out;
        }
        matches = root.optJSONArray("matches");
        if (matches != null) {
            for (int i = 0; i < matches.length(); i++) {
                JSONObject m = matches.optJSONObject(i);
                if (m == null) continue;
                String name = first(m, "title", "name");
                String url = firstHttp(m.opt("streams"));
                if (url.isEmpty()) url = firstHttp(m.opt("auto_streams"));
                if (name.isEmpty() || !isHttp(url)) continue;
                out.add(new ParsedChannel(name, url, first(m, "image", "cover_image"),
                        first(m, "category", "cate", "group"), languageOf(name),
                        formatOf(url, ""), isHd(name), Collections.emptyMap(), Collections.emptyMap()));
            }
        }
        return out;
    }

    private static final class PipeUrl {
        String url = "";
        String userAgent = "";
        String referer = "";
        final Map<String, String> headers = new LinkedHashMap<>();
    }

    /** Parses Kodi/IPTV "url|User-Agent=...&Referer=..." pipe headers. */
    private static PipeUrl splitPipeUrl(String raw) {
        PipeUrl out = new PipeUrl();
        String s = raw == null ? "" : raw.trim();
        out.url = s;
        int pipe = s.indexOf('|');
        if (pipe <= 0) return out;
        out.url = s.substring(0, pipe).trim();
        String query = s.substring(pipe + 1);
        for (String kv : query.split("&")) {
            int eq = kv.indexOf('=');
            if (eq <= 0) continue;
            String k = urlDecode(kv.substring(0, eq).trim());
            String v = urlDecode(kv.substring(eq + 1).trim());
            if (k.isEmpty() || v.isEmpty()) continue;
            if (k.equalsIgnoreCase("user-agent")) out.userAgent = v;
            else if (k.equalsIgnoreCase("referer") || k.equalsIgnoreCase("referrer")) out.referer = v;
            else out.headers.put(k, v);
        }
        return out;
    }

    private static Map<String, String> pipeHeaders(PipeUrl pipe) {
        Map<String, String> headers = new LinkedHashMap<>();
        if (pipe == null) return headers;
        if (!pipe.userAgent.isEmpty()) headers.put("User-Agent", pipe.userAgent);
        if (!pipe.referer.isEmpty()) headers.put("Referer", pipe.referer);
        headers.putAll(pipe.headers);
        return headers;
    }

    private static Map<String, String> mergeHeaders(Map<String, String> base, PipeUrl pipe) {
        Map<String, String> out = new LinkedHashMap<>();
        if (base != null) out.putAll(base);
        if (pipe == null) return out;
        if (!pipe.userAgent.isEmpty() || !pipe.referer.isEmpty() || !pipe.headers.isEmpty()) {
            if (!pipe.userAgent.isEmpty()) out.put("User-Agent", pipe.userAgent);
            if (!pipe.referer.isEmpty()) out.put("Referer", pipe.referer);
            for (Map.Entry<String, String> e : pipe.headers.entrySet()) out.put(e.getKey(), e.getValue());
        }
        return out;
    }

    private static String urlDecode(String s) {
        try {
            return URLDecoder.decode(s, "UTF-8");
        } catch (Exception e) {
            return s;
        }
    }

    private String languageOf(String name) {
        return langMap.of(name);
    }

    private String languageOf(String name, JSONObject o) {
        String lang = first(o, "language", "tvg-language", "lang");
        if (!lang.isEmpty() && !lang.equalsIgnoreCase("Unknown")) return lang;
        return langMap.of(name);
    }

    private static String attr(String line, String key) {
        Matcher m = Pattern.compile(key + "=\"([^\"]*)\"").matcher(line);
        return m.find() ? m.group(1).trim() : "";
    }

    private static String first(JSONObject o, String... keys) {
        for (String k : keys) {
            String v = o.optString(k, "").trim();
            if (!v.isEmpty() && !v.equalsIgnoreCase("null")) return v;
        }
        return "";
    }

    private static String firstHttp(Object value) {
        if (value == null) return "";
        if (value instanceof String) {
            String s = ((String) value).trim();
            return isHttp(s) ? s : "";
        }
        if (value instanceof JSONArray) {
            JSONArray a = (JSONArray) value;
            for (int i = 0; i < a.length(); i++) {
                String s = firstHttp(a.opt(i));
                if (!s.isEmpty()) return s;
            }
            return "";
        }
        if (value instanceof JSONObject) {
            JSONObject o = (JSONObject) value;
            Iterator<String> it = o.keys();
            while (it.hasNext()) {
                String s = firstHttp(o.opt(it.next()));
                if (!s.isEmpty()) return s;
            }
        }
        return "";
    }

    private static Map<String, String> headersOf(JSONObject o) {
        Map<String, String> out = new LinkedHashMap<>();
        if (o == null) return out;
        Iterator<String> it = o.keys();
        while (it.hasNext()) {
            String k = it.next();
            if (k.matches("(?i)origin|host|content-length")) continue;
            String v = o.optString(k, "").trim();
            if (!v.isEmpty()) out.put(k, v);
        }
        return out;
    }

    private static Map<String, String> keysOf(JSONObject o) {
        Map<String, String> out = new LinkedHashMap<>();
        if (o == null) return out;
        Iterator<String> it = o.keys();
        while (it.hasNext()) {
            String raw = it.next();
            String k = raw.replace("-", "").toLowerCase(Locale.ROOT);
            String v = o.optString(raw, "").toLowerCase(Locale.ROOT);
            if (k.matches("[0-9a-f]{32}") && v.matches("[0-9a-f]{32}")) out.put(k, v);
        }
        return out;
    }

    private static Map<String, String> clearKeyOf(String value) {
        Map<String, String> out = new LinkedHashMap<>();
        if (value == null) return out;
        Matcher m = Pattern.compile("^([0-9a-fA-F]{32})[:\\s]([0-9a-fA-F]{32})$").matcher(value.trim());
        if (m.find()) out.put(m.group(1).toLowerCase(Locale.ROOT), m.group(2).toLowerCase(Locale.ROOT));
        return out;
    }

    private static String formatOf(String url, String reported) {
        String u = url.toLowerCase(Locale.ROOT);
        if (u.contains(".mpd")) return "dash";
        if (u.contains(".mp4")) return "mp4";
        if (u.contains(".m3u8")) return "hls";
        String r = reported == null ? "" : reported.trim().toLowerCase(Locale.ROOT);
        return r.isEmpty() ? "hls" : r;
    }

    private static boolean isHd(String name) {
        return name != null && name.matches("(?i).*(\\bHD\\b|HD\\+|4K|UHD).*");
    }

    static boolean isVodUrl(String url) {
        if (url == null) return false;
        String u = url.toLowerCase(Locale.ROOT).split("\\?")[0];
        return u.endsWith(".mp4") || u.endsWith(".m4v") || u.endsWith(".webm") || u.endsWith(".mov") || u.endsWith(".mkv");
    }

    private static boolean isHttp(String s) {
        if (s == null) return false;
        String v = s.trim();
        return v.startsWith("http://") || v.startsWith("https://");
    }

    private static String channelId(String name) {
        String key = name == null ? "" : name.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
        try {
            byte[] d = MessageDigest.getInstance("SHA-1").digest(key.getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder("c_");
            for (int i = 0; i < 12; i++) b.append(String.format("%02x", d[i]));
            return b.toString();
        } catch (Exception e) {
            return "c_" + Integer.toHexString(key.hashCode());
        }
    }

    private static String friendly(Exception e) {
        String m = e == null ? "" : String.valueOf(e.getMessage());
        String ml = m.toLowerCase(Locale.ROOT);
        if (ml.contains("expired")) return "StreamBox ID expired";
        if (m.contains("HTTP 401") || m.contains("HTTP 403")) return "ID expired (401/403)";
        if (m.contains("HTTP 404")) return "Not found (404)";
        if (ml.contains("timeout")) return "Timeout";
        if (m.contains("No playable") || m.contains("No channels")) return "No channels";
        if (m.contains("Resolver rejected")) return "Link rejected by resolver";
        if (m.contains("Resolver")) return "Resolver unavailable";
        return "Unavailable";
    }

    private File cacheFile() {
        return new File(context.getFilesDir(), "lucifer-catalog.json");
    }

    private void writeCache(Map<String, SourceResult> results, List<SourceConfig> list) {
        try {
            JSONObject root = new JSONObject();
            root.put("v", 3);
            root.put("at", lastUpdated);
            root.put("sources", sourcesKey(list));
            JSONArray statesJson = new JSONArray();
            List<SourceState> currentStates = new ArrayList<>();
            synchronized (states) {
                for (SourceConfig cfg : list) {
                    SourceState st = states.get(cfg.id);
                    if (st != null) currentStates.add(st);
                }
                for (SourceState s : currentStates) {
                    JSONObject o = new JSONObject();
                    o.put("id", s.id); o.put("name", s.name); o.put("count", s.count);
                    o.put("error", s.error); o.put("updated", s.updated);
                    o.put("lastSuccess", s.lastSuccess); o.put("latencyMs", s.latencyMs);
                    o.put("expired", s.expired); o.put("lastFailure", s.lastFailure);
                    if (s.expiry != null) {
                        JSONObject ex = new JSONObject();
                        ex.put("total", s.expiry.total); ex.put("withExpiry", s.expiry.withExpiry);
                        ex.put("valid", s.expiry.valid); ex.put("expired", s.expiry.expired); ex.put("soon", s.expiry.soon);
                        ex.put("minAt", s.expiry.minAt); ex.put("maxAt", s.expiry.maxAt);
                        ex.put("dominantAt", s.expiry.dominantAt); ex.put("checkedAt", s.expiry.checkedAt);
                        o.put("expiry", ex);
                    }
                    statesJson.put(o);
                }
            }
            root.put("states", statesJson);
            JSONArray arr = new JSONArray();
            for (Channel c : merged) {
                JSONObject o = new JSONObject();
                o.put("id", c.id); o.put("name", c.name); o.put("logo", c.logo);
                o.put("category", c.category); o.put("language", c.language); o.put("hd", c.hd);
                o.put("tvgId", c.tvgId); o.put("catchup", c.catchup);
                o.put("catchupDays", c.catchupDays); o.put("catchupSource", c.catchupSource);
                o.put("country", c.country); o.put("vod", c.vod); o.put("fourK", c.fourK);
                JSONArray ids = new JSONArray();
                for (String sid : c.sourceIds) ids.put(sid);
                o.put("sourceIds", ids);
                JSONObject streams = new JSONObject();
                for (Map.Entry<String, StreamRef> e : c.streams.entrySet()) {
                    JSONObject s = new JSONObject();
                    s.put("url", e.getValue().url); s.put("format", e.getValue().format);
                    s.put("headers", new JSONObject(e.getValue().headers));
                    s.put("keys", new JSONObject(e.getValue().clearKeys));
                    s.put("licenseUrl", e.getValue().licenseUrl);
                    streams.put(e.getKey(), s);
                }
                o.put("streams", streams);
                arr.put(o);
            }
            root.put("channels", arr);
            try (FileOutputStream out = new FileOutputStream(cacheFile())) {
                out.write(root.toString().getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {}
    }

    private static String sourcesKey(List<SourceConfig> list) {
        StringBuilder b = new StringBuilder();
        if (list != null) {
            for (SourceConfig s : list) b.append(s.id).append('|').append(s.uri).append(';');
        }
        return b.toString();
    }

    private void loadCache() {
        File f = cacheFile();
        if (!f.isFile()) return;
        try {
            byte[] buf = new byte[(int) Math.min(f.length(), MAX_FEED)];
            try (InputStream in = new java.io.FileInputStream(f)) {
                int off = 0, r;
                while (off < buf.length && (r = in.read(buf, off, buf.length - off)) > 0) off += r;
                if (off <= 0) return;
                JSONObject root = new JSONObject(new String(buf, 0, off, StandardCharsets.UTF_8));
                // v2 caches channel tvg-id / catch-up metadata for the TV guide.
                if (root.optInt("v", 1) < 2) return;
                final List<SourceConfig> currentList = Sources.ALL;
                if (!sourcesKey(currentList).equals(root.optString("sources", ""))) {
                    // Cache was created for a different source list/token set;
                    // discard it so the new built-in sources refresh cleanly.
                    return;
                }
                Set<String> validSources = new LinkedHashSet<>();
                for (SourceConfig s : currentList) validSources.add(s.id);
                lastUpdated = root.optLong("at", 0L);
                JSONArray st = root.optJSONArray("states");
                if (st != null) {
                    for (int i = 0; i < st.length(); i++) {
                        JSONObject o = st.optJSONObject(i);
                        SourceState s = o == null ? null : states.get(o.optString("id"));
                        if (s != null) {
                            s.count = o.optInt("count");
                            s.error = o.optString("error", "");
                            s.updated = o.optLong("updated");
                            s.lastSuccess = o.optLong("lastSuccess", 0L);
                            s.latencyMs = o.optLong("latencyMs", -1L);
                            s.expired = o.optBoolean("expired", false);
                            s.lastFailure = o.optLong("lastFailure", 0L);
                            JSONObject ex = o.optJSONObject("expiry");
                            if (ex != null) {
                                s.expiry = new LinkExpiry.Summary(ex.optInt("total"), ex.optInt("withExpiry"),
                                        ex.optInt("valid"), ex.optInt("expired"), ex.optInt("soon"),
                                        ex.optLong("minAt"), ex.optLong("maxAt"), ex.optLong("dominantAt"), ex.optLong("checkedAt"));
                                s.expiryAt = ex.optLong("checkedAt");
                            }
                        }
                    }
                }
                JSONArray arr = root.optJSONArray("channels");
                if (arr == null) return;
                List<Channel> list = new ArrayList<>();
                Map<String, Channel> map = new HashMap<>();
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.optJSONObject(i);
                    if (o == null) continue;
                    Map<String, StreamRef> streams = new LinkedHashMap<>();
                    JSONObject so = o.optJSONObject("streams");
                    if (so != null) {
                        Iterator<String> sit = so.keys();
                        while (sit.hasNext()) {
                            String sid = sit.next();
                            if (!validSources.contains(sid)) continue;
                            JSONObject x = so.optJSONObject(sid);
                            if (x == null || !isHttp(x.optString("url"))) continue;
                            streams.put(sid, new StreamRef(sid, x.optString("url"),
                                    x.optString("format"), jsonMap(x.optJSONObject("headers")),
                                    jsonMap(x.optJSONObject("keys")),
                                    x.optString("licenseUrl", "")));
                        }
                    }
                    Set<String> ids = new LinkedHashSet<>();
                    JSONArray ia = o.optJSONArray("sourceIds");
                    if (ia != null) for (int j = 0; j < ia.length(); j++) {
                        String sid = ia.optString(j);
                        if (streams.containsKey(sid)) ids.add(sid);
                    }
                    for (String sid : streams.keySet()) ids.add(sid);
                    if (streams.isEmpty()) continue;
                    Channel c = new Channel(o.optString("id"), o.optString("name"), o.optString("logo"),
                            o.optString("category"), o.optString("language"), o.optBoolean("hd"), ids, streams,
                            o.optString("tvgId", ""), o.optString("catchup", ""),
                            o.optInt("catchupDays", 0), o.optString("catchupSource", ""),
                            o.optString("country", ""), o.optBoolean("vod", false), o.optBoolean("fourK", false));
                    list.add(c); map.put(c.id, c);
                }
                list.sort((a, b) -> a.name.compareToIgnoreCase(b.name));
                merged = Collections.unmodifiableList(list);
                byId = Collections.unmodifiableMap(map);
            }
        } catch (Exception ignored) {}
    }

    private static Map<String, String> jsonMap(JSONObject o) {
        Map<String, String> out = new LinkedHashMap<>();
        if (o == null) return out;
        Iterator<String> it = o.keys();
        while (it.hasNext()) {
            String k = it.next();
            out.put(k, o.optString(k, ""));
        }
        return out;
    }
}
