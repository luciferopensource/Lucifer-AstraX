package com.luciferopensource.iptv.data;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKeys;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/** All user state. Only non-sensitive UI state is kept in this class. */
public final class Prefs {
    private static final String PLAIN = "lucifer_prefs";
    private static final String SECURE = "lucifer_secure";
    private static final String SOURCES_KEY = "sources.v1";
    private final SharedPreferences plain;
    private SharedPreferences secure;

    public Prefs(Context context) {
        plain = context.getSharedPreferences(PLAIN, Context.MODE_PRIVATE);
        try {
            String alias = MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC);
            secure = EncryptedSharedPreferences.create(SECURE, alias, context,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM);
        } catch (Exception ignored) {
            secure = null;
        }
        if (plain.getString("installId", "").isEmpty()) {
            plain.edit().putString("installId", UUID.randomUUID().toString()).apply();
        }
        // Install the persisted editable source list before any screen loads
        // the catalogue. Existing installs without a saved list get the new
        // built-in defaults; older saved lists get the PlugX playlist defaults
        // once, without duplicating entries or discarding custom sources.
        List<SourceConfig> initialSources = sources();
        if (!plain.getBoolean("sourcesPlugxV1", false)) {
            List<SourceConfig> merged = Sources.withPlugxDefaults(initialSources);
            if (merged.size() != initialSources.size()) saveSources(merged);
            plain.edit().putBoolean("sourcesPlugxV1", true).apply();
        }
        // 2.3.5 playlist refresh: rename unedited built-in PlugX playlists and add SonyLiv once.
        if (!plain.getBoolean("sourcesPlugxV2", false)) {
            List<SourceConfig> before = sources();
            List<SourceConfig> updated = Sources.withPlugxUpdate(before);
            if (!sameSources(before, updated)) saveSources(updated);
            plain.edit().putBoolean("sourcesPlugxV2", true).apply();
        }
        // 2.8.2 playlist update: add the built-in Hotstar Digital Playlist once.
        if (!plain.getBoolean("sourcesPlugxV3", false)) {
            List<SourceConfig> before = sources();
            List<SourceConfig> updated = Sources.withPlugxHotstar(before);
            if (!sameSources(before, updated)) saveSources(updated);
            plain.edit().putBoolean("sourcesPlugxV3", true).apply();
        }
        Sources.setAll(sources());
        ensureProfiles();
    }

    public String installId() {
        return plain.getString("installId", "");
    }

    private SharedPreferences state() {
        return plain;
    }

    // ---- StreamBox source list (built-in defaults + editable custom list) ----

    /** Persisted source list, or the built-in defaults when nothing is saved. */
    public List<SourceConfig> sources() {
        String raw = plain.getString(SOURCES_KEY, "");
        if (raw != null && !raw.isEmpty()) {
            try {
                JSONArray a = new JSONArray(raw);
                List<SourceConfig> out = new ArrayList<>();
                Set<String> ids = new LinkedHashSet<>();
                for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.optJSONObject(i);
                    if (o == null) continue;
                    String id = o.optString("id", "").trim();
                    String name = o.optString("name", "").trim();
                    String uri = SourceConfig.normalizeUri(o.optString("uri", ""));
                    if (uri.isEmpty()) uri = o.optString("uri", "").trim();
                    if (id.isEmpty() || name.isEmpty() || uri.isEmpty() || ids.contains(id)) continue;
                    ids.add(id);
                    out.add(new SourceConfig(id, name, uri));
                }
                if (!out.isEmpty()) return out;
            } catch (Exception ignored) { }
        }
        return new ArrayList<>(Sources.defaults());
    }

    private static boolean sameSources(List<SourceConfig> a, List<SourceConfig> b) {
        if (a == null || b == null || a.size() != b.size()) return false;
        for (int i = 0; i < a.size(); i++) {
            SourceConfig x = a.get(i), y = b.get(i);
            if (x == null || y == null) return false;
            if (!x.id.equals(y.id) || !x.name.equals(y.name) || !x.uri.equals(y.uri)) return false;
        }
        return true;
    }

    /** Saves the editable source list and installs it for playback immediately. */
    public List<SourceConfig> saveSources(List<SourceConfig> list) {
        List<SourceConfig> out = new ArrayList<>();
        Set<String> ids = new LinkedHashSet<>();
        if (list != null) {
            for (SourceConfig s : list) {
                if (s == null) continue;
                String id = s.id == null ? "" : s.id.trim();
                String name = s.name == null ? "" : s.name.trim();
                String uri = SourceConfig.normalizeUri(s.uri);
                if (id.isEmpty() || name.isEmpty() || uri.isEmpty() || !ids.add(id)) continue;
                out.add(new SourceConfig(id, name, uri));
            }
        }
        if (out.isEmpty()) out = new ArrayList<>(Sources.defaults());
        JSONArray arr = new JSONArray();
        for (SourceConfig s : out) {
            JSONObject o = new JSONObject();
            try {
                o.put("id", s.id);
                o.put("name", s.name);
                o.put("uri", s.uri);
            } catch (Exception ignored) { }
            arr.put(o);
        }
        plain.edit().putString(SOURCES_KEY, arr.toString())
                .putInt("sourcesVersion", plain.getInt("sourcesVersion", 0) + 1)
                .apply();
        Sources.setAll(out);
        sanitizeActiveSources(out);
        return new ArrayList<>(Sources.ALL);
    }

    public int sourcesVersion() {
        return plain.getInt("sourcesVersion", 0);
    }

    private Set<String> currentSourceIds() {
        Set<String> ids = new LinkedHashSet<>();
        for (SourceConfig s : sources()) ids.add(s.id);
        return ids;
    }

    private void sanitizeActiveSources(List<SourceConfig> list) {
        Set<String> valid = new LinkedHashSet<>();
        for (SourceConfig s : list) valid.add(s.id);
        SharedPreferences.Editor ed = plain.edit();
        boolean changed = false;
        if (plain.contains("activeSources")) {
            List<String> keep = new ArrayList<>();
            try {
                JSONArray a = new JSONArray(plain.getString("activeSources", "[]"));
                for (int i = 0; i < a.length(); i++) {
                    String id = a.optString(i, "");
                    if (valid.contains(id) && !keep.contains(id)) keep.add(id);
                }
            } catch (Exception ignored) { }
            JSONArray next = new JSONArray();
            for (String id : keep) next.put(id);
            String old = plain.getString("activeSources", "[]");
            if (!next.toString().equals(old)) {
                ed.putString("activeSources", next.toString());
                changed = true;
            }
        }
        String legacy = plain.getString("activeSource", "all");
        if (legacy != null && !legacy.isEmpty() && !legacy.equals("all")) {
            List<String> keep = new ArrayList<>();
            for (String raw : legacy.split(",")) {
                String id = raw.trim();
                if (valid.contains(id) && !keep.contains(id)) keep.add(id);
            }
            String next = keep.isEmpty() ? "all" : joinList(keep);
            if (!next.equals(legacy)) {
                ed.putString("activeSource", next);
                changed = true;
            }
        }
        if (changed) ed.apply();
    }

    private static String joinList(List<String> list) {
        StringBuilder sb = new StringBuilder();
        for (String s : list) {
            if (sb.length() > 0) sb.append(',');
            sb.append(s);
        }
        return sb.toString();
    }

    public List<String> activeSources() {
        Set<String> valid = currentSourceIds();
        List<String> out = new ArrayList<>();
        if (plain.contains("activeSources")) {
            try {
                JSONArray a = new JSONArray(plain.getString("activeSources", "[]"));
                for (int i = 0; i < a.length(); i++) {
                    String id = a.optString(i, "");
                    if (!id.isEmpty() && valid.contains(id) && !out.contains(id)) out.add(id);
                }
            } catch (Exception ignored) { }
            return out;
        }
        String legacy = plain.getString("activeSource", "all");
        if (legacy != null && !legacy.isEmpty() && !legacy.equals("all")) {
            for (String id : legacy.split(",")) {
                String value = id.trim();
                if (!value.isEmpty() && valid.contains(value) && !out.contains(value)) out.add(value);
            }
        }
        return out;
    }

    public void setActiveSources(List<String> sources) {
        Set<String> valid = currentSourceIds();
        JSONArray a = new JSONArray();
        if (sources != null) {
            for (String id : sources) {
                if (id == null || id.isEmpty() || !valid.contains(id)) continue;
                boolean exists = false;
                for (int i = 0; i < a.length(); i++) {
                    if (id.equals(a.optString(i))) { exists = true; break; }
                }
                if (!exists) a.put(id);
            }
        }
        plain.edit()
                .putString("activeSources", a.toString())
                .putString("activeSource", a.length() == 0 ? "all" : a.length() == 1
                        ? a.optString(0) : joinSources(a))
                .apply();
    }

    private static String joinSources(JSONArray a) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < a.length(); i++) {
            if (i > 0) sb.append(',');
            sb.append(a.optString(i));
        }
        return sb.toString();
    }

    public String activeSource() {
        List<String> ids = activeSources();
        if (ids.isEmpty()) return "all";
        return joinList(ids);
    }

    public void setActiveSource(String source) {
        List<String> ids = new ArrayList<>();
        if (source != null && !source.isEmpty() && !source.equals("all")) {
            for (String id : source.split(",")) {
                String value = id.trim();
                if (!value.isEmpty() && !ids.contains(value)) ids.add(value);
            }
        }
        setActiveSources(ids);
    }

    public List<String> languages() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(plain.getString("languages", "[]"));
            for (int i = 0; i < a.length(); i++) {
                String s = a.optString(i, "").trim();
                if (!s.isEmpty()) out.add(s);
            }
        } catch (Exception ignored) {}
        return out;
    }

    public void setLanguages(List<String> languages) {
        JSONArray a = new JSONArray();
        if (languages != null) for (String s : languages) if (s != null && !s.trim().isEmpty()) a.put(s.trim());
        plain.edit().putString("languages", a.toString()).apply();
    }

    public boolean allLanguages() {
        return languages().isEmpty();
    }

    public List<String> favourites() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(plain.getString("favourites", "[]"));
            for (int i = 0; i < a.length(); i++) {
                String s = a.optString(i, "");
                if (!s.isEmpty() && !out.contains(s)) out.add(s);
            }
        } catch (Exception ignored) {}
        return out;
    }

    public boolean isFavourite(String id) {
        return id != null && favourites().contains(id);
    }

    public boolean toggleFavourite(String id) {
        if (id == null) return false;
        List<String> list = favourites();
        boolean add = !list.remove(id);
        if (add) list.add(id);
        saveFavourites(list);
        if (!add) removeChannelFromFolders(id);
        return add;
    }

    public void removeFavourite(String id) {
        List<String> list = favourites();
        if (list.remove(id)) saveFavourites(list);
    }

    public void saveFavourites(List<String> list) {
        JSONArray a = new JSONArray();
        for (String s : list) if (s != null && !s.isEmpty()) a.put(s);
        plain.edit().putString("favourites", a.toString()).apply();
    }

    public void moveFavourite(int from, int to) {
        List<String> list = favourites();
        if (from < 0 || to < 0 || from >= list.size() || to >= list.size()) return;
        String item = list.remove(from);
        list.add(to, item);
        saveFavourites(list);
    }

    public void clearFavourites() {
        plain.edit().remove("favourites").apply();
    }

    // ---- Favourites folders, custom groups, hidden channels and manual order ----

    private static final String FOLDERS_KEY = "favFolders.v1";
    private static final String GROUPS_KEY = "customGroups.v1";
    private static final String HIDDEN_KEY = "hiddenChannels.v1";
    private static final String ORDER_KEY = "channelOrder.v1";

    private JSONObject readCollections(String key) {
        try {
            JSONObject o = new JSONObject(plain.getString(key, "{}"));
            return o == null ? new JSONObject() : o;
        } catch (Exception ignored) { return new JSONObject(); }
    }

    private void writeCollections(String key, JSONObject map) {
        plain.edit().putString(key, map.toString()).apply();
    }

    private JSONArray idsArray(List<String> ids) {
        JSONArray a = new JSONArray();
        if (ids != null) {
            Set<String> seen = new LinkedHashSet<>();
            for (String id : ids) if (id != null && !id.isEmpty() && seen.add(id)) a.put(id);
        }
        return a;
    }

    private List<String> stringList(JSONArray a) {
        List<String> out = new ArrayList<>();
        if (a == null) return out;
        Set<String> seen = new LinkedHashSet<>();
        for (int i = 0; i < a.length(); i++) {
            String s = a.optString(i, "");
            if (!s.isEmpty() && seen.add(s)) out.add(s);
        }
        return out;
    }

    public JSONObject favFolders() { return readCollections(FOLDERS_KEY); }
    public JSONObject customGroups() { return readCollections(GROUPS_KEY); }

    private String addCollection(String key, String prefix, String name) {
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty()) clean = "New list";
        if (clean.length() > 36) clean = clean.substring(0, 36);
        String id = prefix + Long.toString(System.currentTimeMillis(), 36) + Integer.toHexString(clean.hashCode() & 0xffff);
        try {
            JSONObject map = readCollections(key);
            while (map.has(id)) id = prefix + Long.toString(System.nanoTime(), 36);
            JSONObject o = new JSONObject();
            o.put("name", clean);
            o.put("ids", new JSONArray());
            map.put(id, o);
            writeCollections(key, map);
            return id;
        } catch (Exception ignored) { return id; }
    }

    public String addFavFolder(String name) { return addCollection(FOLDERS_KEY, "f", name); }
    public String addCustomGroup(String name) { return addCollection(GROUPS_KEY, "g", name); }

    private void renameCollection(String key, String id, String name) {
        if (id == null || id.isEmpty()) return;
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty()) return;
        if (clean.length() > 36) clean = clean.substring(0, 36);
        try {
            JSONObject map = readCollections(key);
            JSONObject o = map.optJSONObject(id);
            if (o == null) return;
            o.put("name", clean);
            map.put(id, o);
            writeCollections(key, map);
        } catch (Exception ignored) { }
    }

    private void deleteCollection(String key, String id) {
        if (id == null || id.isEmpty()) return;
        try {
            JSONObject map = readCollections(key);
            if (map.has(id)) { map.remove(id); writeCollections(key, map); }
        } catch (Exception ignored) { }
    }

    private List<String> collectionIds(String key, String id) {
        if (id == null || id.isEmpty()) return new ArrayList<>();
        JSONObject o = readCollections(key).optJSONObject(id);
        return o == null ? new ArrayList<>() : stringList(o.optJSONArray("ids"));
    }

    private void setCollectionIds(String key, String id, List<String> ids) {
        if (id == null || id.isEmpty()) return;
        try {
            JSONObject map = readCollections(key);
            JSONObject o = map.optJSONObject(id);
            if (o == null) return;
            o.put("ids", idsArray(ids));
            map.put(id, o);
            writeCollections(key, map);
        } catch (Exception ignored) { }
    }

    private boolean toggleCollectionChannel(String key, String id, String channelId) {
        if (id == null || id.isEmpty() || channelId == null || channelId.isEmpty()) return false;
        List<String> ids = collectionIds(key, id);
        boolean add;
        if (ids.contains(channelId)) { ids.remove(channelId); add = false; }
        else { ids.add(channelId); add = true; }
        setCollectionIds(key, id, ids);
        return add;
    }

    private boolean collectionHas(String key, String id, String channelId) {
        return channelId != null && collectionIds(key, id).contains(channelId);
    }

    public void renameFavFolder(String id, String name) { renameCollection(FOLDERS_KEY, id, name); }
    public void deleteFavFolder(String id) { deleteCollection(FOLDERS_KEY, id); }
    public List<String> favFolderIds(String id) { return collectionIds(FOLDERS_KEY, id); }
    public List<String> favFolderIdsFor(String channelId) {
        List<String> out = new ArrayList<>();
        JSONObject map = readCollections(FOLDERS_KEY);
        java.util.Iterator<String> it = map.keys();
        while (it.hasNext()) {
            String id = it.next();
            if (collectionHas(FOLDERS_KEY, id, channelId)) out.add(id);
        }
        return out;
    }
    public boolean toggleFavFolderChannel(String id, String channelId) { return toggleCollectionChannel(FOLDERS_KEY, id, channelId); }
    public void setFavFolderIds(String id, List<String> ids) { setCollectionIds(FOLDERS_KEY, id, ids); }
    public void removeChannelFromFolders(String channelId) {
        if (channelId == null || channelId.isEmpty()) return;
        JSONObject map = readCollections(FOLDERS_KEY);
        boolean changed = false;
        java.util.Iterator<String> it = map.keys();
        while (it.hasNext()) {
            JSONObject o = map.optJSONObject(it.next());
            if (o == null) continue;
            List<String> ids = stringList(o.optJSONArray("ids"));
            if (ids.remove(channelId)) { try { o.put("ids", idsArray(ids)); changed = true; } catch (Exception ignored) { } }
        }
        if (changed) writeCollections(FOLDERS_KEY, map);
    }

    public void renameCustomGroup(String id, String name) { renameCollection(GROUPS_KEY, id, name); }
    public void deleteCustomGroup(String id) { deleteCollection(GROUPS_KEY, id); }
    public List<String> customGroupIds(String id) { return collectionIds(GROUPS_KEY, id); }
    public List<String> customGroupIdsFor(String channelId) {
        List<String> out = new ArrayList<>();
        JSONObject map = readCollections(GROUPS_KEY);
        java.util.Iterator<String> it = map.keys();
        while (it.hasNext()) {
            String id = it.next();
            if (collectionHas(GROUPS_KEY, id, channelId)) out.add(id);
        }
        return out;
    }
    public boolean toggleCustomGroupChannel(String id, String channelId) { return toggleCollectionChannel(GROUPS_KEY, id, channelId); }
    public void setCustomGroupIds(String id, List<String> ids) { setCollectionIds(GROUPS_KEY, id, ids); }

    // Hidden channels
    public List<String> hiddenIds() {
        try { return stringList(new JSONArray(plain.getString(HIDDEN_KEY, "[]"))); }
        catch (Exception ignored) { return new ArrayList<>(); }
    }
    public boolean isHidden(String channelId) {
        return channelId != null && hiddenIds().contains(channelId);
    }
    public void setHidden(String channelId, boolean hidden) {
        if (channelId == null || channelId.isEmpty()) return;
        List<String> ids = hiddenIds();
        if (hidden) { if (!ids.contains(channelId)) ids.add(channelId); }
        else ids.remove(channelId);
        plain.edit().putString(HIDDEN_KEY, idsArray(ids).toString()).apply();
    }
    public void unhideAll() { plain.edit().remove(HIDDEN_KEY).apply(); }

    // Manual channel order
    public List<String> channelOrder() {
        try { return stringList(new JSONArray(plain.getString(ORDER_KEY, "[]"))); }
        catch (Exception ignored) { return new ArrayList<>(); }
    }
    public void saveChannelOrder(List<String> ids) {
        plain.edit().putString(ORDER_KEY, idsArray(ids).toString()).apply();
    }
    public void resetChannelOrder() { plain.edit().remove(ORDER_KEY).apply(); }

    public List<String> recents() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(plain.getString("recents", "[]"));
            for (int i = 0; i < a.length(); i++) {
                String s = a.optString(i, "");
                if (!s.isEmpty()) out.add(s);
            }
        } catch (Exception ignored) {}
        return out;
    }

    public void addRecent(String id) {
        if (id == null) return;
        List<String> list = recents();
        list.remove(id);
        list.add(0, id);
        while (list.size() > 30) list.remove(list.size() - 1);
        JSONArray a = new JSONArray();
        for (String s : list) a.put(s);
        plain.edit().putString("recents", a.toString()).apply();
    }

    public void clearRecents() {
        plain.edit().remove("recents").apply();
    }

    // ---- Powerful Search recent searches ----
    public List<String> recentSearches() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(plain.getString("searchRecent", "[]"));
            for (int i = 0; i < a.length() && out.size() < 8; i++) {
                String s = a.optString(i, "").trim();
                if (s.length() < 2 || s.length() > 80) continue;
                boolean dup = false;
                for (String x : out) if (x.equalsIgnoreCase(s)) { dup = true; break; }
                if (!dup) out.add(s);
            }
        } catch (Exception ignored) { }
        return out;
    }

    public void pushRecentSearch(String q) {
        String v = q == null ? "" : q.trim();
        if (v.length() < 2) return;
        if (v.length() > 80) v = v.substring(0, 80);
        List<String> list = recentSearches();
        for (int i = list.size() - 1; i >= 0; i--) if (list.get(i).equalsIgnoreCase(v)) list.remove(i);
        list.add(0, v);
        while (list.size() > 8) list.remove(list.size() - 1);
        JSONArray a = new JSONArray();
        for (String s : list) a.put(s);
        plain.edit().putString("searchRecent", a.toString()).apply();
    }

    public void clearRecentSearches() {
        plain.edit().remove("searchRecent").apply();
    }

    // ---- Watch later (watchlist) ----
    private static final String WATCH_LATER_KEY = "watchLater.v1";

    public List<String> watchLater() {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(plain.getString(WATCH_LATER_KEY, "[]"));
            for (int i = 0; i < a.length(); i++) {
                String s = a.optString(i, "");
                if (!s.isEmpty() && !out.contains(s)) out.add(s);
            }
        } catch (Exception ignored) { }
        return out;
    }

    public boolean isWatchLater(String id) {
        return id != null && !id.isEmpty() && watchLater().contains(id);
    }

    /** Adds or removes a title from Watch later. Returns true when it was added. */
    public boolean toggleWatchLater(String id) {
        if (id == null || id.isEmpty()) return false;
        List<String> ids = watchLater();
        boolean added;
        if (ids.contains(id)) { ids.remove(id); added = false; }
        else {
            ids.add(0, id);
            while (ids.size() > 40) ids.remove(ids.size() - 1);
            added = true;
        }
        JSONArray a = new JSONArray();
        for (String s : ids) a.put(s);
        plain.edit().putString(WATCH_LATER_KEY, a.toString())
                .putInt("watchLaterVersion", plain.getInt("watchLaterVersion", 0) + 1).apply();
        return added;
    }

    public void clearWatchLater() {
        plain.edit().remove(WATCH_LATER_KEY)
                .putInt("watchLaterVersion", plain.getInt("watchLaterVersion", 0) + 1).apply();
    }

    // ---- Download / recording save location ----
    public static final String DL_LOC_APP = "app";
    public static final String DL_LOC_PUBLIC = "public";

    public String downloadLocation() {
        String v = plain.getString("downloadLocation", DL_LOC_APP);
        return v == null || v.isEmpty() ? DL_LOC_APP : v;
    }

    public void setDownloadLocation(String value) {
        String v = value == null ? "" : value.trim();
        if (v.isEmpty()) v = DL_LOC_APP;
        plain.edit().putString("downloadLocation", v).apply();
    }

    /** SAF tree URI for the user-picked custom folder ("custom" location). */
    public String downloadTreeUri() {
        return plain.getString("downloadTreeUri", "");
    }

    public void setDownloadTreeUri(String uri) {
        plain.edit().putString("downloadTreeUri", uri == null ? "" : uri).apply();
    }

    public String browseCategory() {
        return plain.getString("browseCategory", "*");
    }

    public void setBrowseCategory(String category) {
        plain.edit().putString("browseCategory", category == null ? "*" : category).apply();
    }

    public String startup() {
        return plain.getString("startup", "home");
    }

    public void setStartup(String startup) {
        plain.edit().putString("startup", startup == null ? "home" : startup).apply();
    }

    public boolean disclaimerAccepted() {
        return plain.getBoolean("disclaimerAccepted", false);
    }

    public void acceptDisclaimer() {
        plain.edit().putBoolean("disclaimerAccepted", true).apply();
    }

    public String theme() {
        return plain.getString("theme", "dark");
    }

    public boolean isLight() {
        return "light".equals(theme());
    }

    public void setTheme(String theme) {
        plain.edit().putString("theme", "light".equals(theme) ? "light" : "dark").apply();
    }

    /** Last channel/video played on this phone, used by the "Continue on TV" handoff card. */
    public String lastPlayed() {
        return plain.getString("lastPlayed", "");
    }

    public String doctorLast() { return plain.getString("doctorLast", ""); }
    public void setDoctorLast(String msg) { plain.edit().putString("doctorLast", msg == null ? "" : msg).apply(); }

    /** Version whose "What's New" sheet has already been shown on this phone. */
    public String whatsNewSeen() { return plain.getString("whatsNewSeen", ""); }
    public void setWhatsNewSeen(String version) { plain.edit().putString("whatsNewSeen", version == null ? "" : version).apply(); }

    public void setLastPlayed(String json) {
        plain.edit().putString("lastPlayed", json == null ? "" : json).apply();
    }

    // ---- Chameleon Glass theme packs (per-profile: stored in PROFILE_STATE_KEYS) ----
    private static final String[] THEME_PACKS = {"classic", "chameleon", "auto", "winter", "spring", "monsoon", "festive", "summer", "kids"};

    /** Raw theme pack choice for the active profile (default Chameleon Live: the player follows the channel logo). */
    public String themePack() {
        String v = plain.getString("themePack", "chameleon");
        for (String k : THEME_PACKS) if (k.equals(v)) return v;
        return "chameleon";
    }

    public void setThemePack(String pack) {
        String v = "chameleon";
        if (pack != null) for (String k : THEME_PACKS) if (k.equals(pack)) v = k;
        plain.edit().putString("themePack", v).apply();
    }

    /** Resolves Auto seasonal to the current month's pack (winter / spring / monsoon / festive). */
    public String effectiveThemePack() {
        String v = themePack();
        if (!"auto".equals(v)) return v;
        int m = java.util.Calendar.getInstance().get(java.util.Calendar.MONTH);
        if (m >= 2 && m <= 4) return "spring";
        if (m >= 5 && m <= 8) return "monsoon";
        if (m == 9 || m == 10) return "festive";
        return "winter";
    }

    // ---- Phase 3: Material 3 Expressive touch & feel ----

    /** Wallpaper-based accent colours on Android 8.1+ (default ON, falls back to the brand accent). */
    public boolean dynamicColor() {
        return plain.getBoolean("dynamicColor", true);
    }

    public void setDynamicColor(boolean enabled) {
        plain.edit().putBoolean("dynamicColor", enabled).apply();
    }

    /** Subtle vibration feedback on cards, chips, tabs and player gestures (default ON). */
    public boolean haptics() {
        return plain.getBoolean("haptics", true);
    }

    public void setHaptics(boolean enabled) {
        plain.edit().putBoolean("haptics", enabled).apply();
    }

    /** Draw behind the status and navigation bars and pad content with window insets (default ON). */
    public boolean edgeToEdge() {
        return plain.getBoolean("edgeToEdge", true);
    }

    public void setEdgeToEdge(boolean enabled) {
        plain.edit().putBoolean("edgeToEdge", enabled).apply();
    }

    /** Ken Burns / parallax motion on the Home hero (default ON). */
    public boolean heroMotion() {
        return plain.getBoolean("heroMotion", true);
    }

    public void setHeroMotion(boolean enabled) {
        plain.edit().putBoolean("heroMotion", enabled).apply();
    }

    public String fontFamily() {
        return plain.getString("fontFamily", "sf-pro");
    }

    public void setFontFamily(String family) {
        plain.edit().putString("fontFamily", family == null ? "sf-pro" : family).apply();
    }

    public String fontStyle() {
        return plain.getString("fontStyle", "normal");
    }

    public void setFontStyle(String style) {
        plain.edit().putString("fontStyle", style == null ? "normal" : style).apply();
    }

    public int fontSize() {
        int s = plain.getInt("fontSize", 100);
        return s < 85 || s > 150 ? 100 : s;
    }

    public void setFontSize(int size) {
        if (size < 85) size = 85;
        if (size > 150) size = 150;
        plain.edit().putInt("fontSize", size).apply();
    }

    /** Liquid Glass is an independent material effect on top of Light/Dark. */
    public boolean glass() {
        return plain.getBoolean("liquidGlass", false);
    }

    public void setGlass(boolean enabled) {
        plain.edit().putBoolean("liquidGlass", enabled).apply();
    }

    /** Backdrop blur only; default 50%. */
    public int glassBlur() {
        int value = plain.getInt("glassBlur", 50);
        return value < 0 || value > 100 ? 50 : value;
    }

    public void setGlassBlur(int percent) {
        if (percent < 0) percent = 0;
        if (percent > 100) percent = 100;
        plain.edit().putInt("glassBlur", percent).apply();
    }

    /** Glass body strength (tint, opacity, edge definition); default 60%. */
    public int glassIntensity() {
        int value = plain.getInt("glassIntensity", 60);
        return value < 0 || value > 100 ? 60 : value;
    }

    public void setGlassIntensity(int percent) {
        if (percent < 0) percent = 0;
        if (percent > 100) percent = 100;
        plain.edit().putInt("glassIntensity", percent).apply();
    }

    /** Liquid finish (sheen, specular highlights, colour richness); default 60%. */
    public int glassLiquid() {
        int value = plain.getInt("glassLiquid", 60);
        return value < 0 || value > 100 ? 60 : value;
    }

    public void setGlassLiquid(int percent) {
        if (percent < 0) percent = 0;
        if (percent > 100) percent = 100;
        plain.edit().putInt("glassLiquid", percent).apply();
    }

    // ---- bottom tab style: autohide (default), scroll, pill, classic. Reset Appearance leaves it alone. ----

    public String bottomNavMode() {
        String m = plain.getString("bottomNavMode", "autohide");
        if ("autohide".equals(m) || "scroll".equals(m) || "pill".equals(m) || "classic".equals(m)) return m;
        return "autohide";
    }

    public void setBottomNavMode(String mode) {
        String m = mode == null ? "" : mode;
        if (!"autohide".equals(m) && !"scroll".equals(m) && !"pill".equals(m) && !"classic".equals(m)) m = "autohide";
        plain.edit().putString("bottomNavMode", m).apply();
    }

    public void resetAppearance() {
        plain.edit().putString("theme", "dark").putString("fontFamily", "sf-pro")
                .putString("fontStyle", "normal").putInt("fontSize", 100)
                .putBoolean("liquidGlass", false).putInt("glassBlur", 50)
                .putInt("glassIntensity", 60).putInt("glassLiquid", 60)
                .putBoolean("dynamicColor", true).putBoolean("haptics", true)
                .putBoolean("edgeToEdge", true).putBoolean("heroMotion", true).apply();
    }

    // ---- Player audio (mute / volume bar / keyboard shortcuts) ----

    public int playerVolume() {
        int value = plain.getInt("playerVolume", 100);
        return value < 0 || value > 100 ? 100 : value;
    }

    public boolean playerMuted() {
        return plain.getBoolean("playerMuted", false);
    }

    public int playerLastVolume() {
        int value = plain.getInt("playerLastVolume", 100);
        return value <= 0 || value > 100 ? 100 : value;
    }

    public void setPlayerAudio(int volume, boolean muted, int lastVolume) {
        if (volume < 0) volume = 0;
        if (volume > 100) volume = 100;
        if (lastVolume <= 0) lastVolume = 1;
        if (lastVolume > 100) lastVolume = 100;
        plain.edit().putInt("playerVolume", volume)
                .putBoolean("playerMuted", muted)
                .putInt("playerLastVolume", lastVolume).apply();
    }

    // ---- Playback Polish (quality / audio / subtitles / aspect / buffer / PiP) ----

    /** 0 = Auto, otherwise target video height (1080 / 720 / 480). */
    public int playerQuality() {
        int v = plain.getInt("playerQuality", 0);
        return v == 1080 || v == 720 || v == 480 ? v : 0;
    }

    public void setPlayerQuality(int height) {
        if (height != 1080 && height != 720 && height != 480) height = 0;
        plain.edit().putInt("playerQuality", height).apply();
    }

    /** 0 Stretch, 1 Fit, 2 Zoom, 3 Wide (21:9). Migrates v1 safely. */
    public int playerAspect() {
        if (plain.contains("playerAspectV2")) { int v = plain.getInt("playerAspectV2", 1); return v < 0 || v > 3 ? 1 : v; }
        int old = plain.getInt("playerAspect", 0), migrated;
        switch (old) { case 0: migrated = 1; break; case 1: migrated = 2; break; case 2: migrated = 2; break; case 3: migrated = 3; break; case 4: migrated = 1; break; default: migrated = 1; }
        return migrated;
    }

    public void setPlayerAspect(int mode) {
        if (mode < 0 || mode > 3) mode = 1;
        plain.edit().putInt("playerAspectV2", mode).apply();
    }

    public float playerSpeed() {
        float v = plain.getFloat("playerSpeedV2", 1f);
        float[] ok = {0.25f, 0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f};
        for (float x : ok) if (Math.abs(x - v) < 0.005f) return v;
        return 1f;
    }

    public void setPlayerSpeed(float speed) {
        float[] ok = {0.25f, 0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f};
        boolean valid = false; for (float x : ok) if (Math.abs(x - speed) < 0.005f) valid = true;
        plain.edit().putFloat("playerSpeedV2", valid ? speed : 1f).apply();
    }

    public com.luciferopensource.iptv.player.SubtitleStyle subtitleStyle() {
        com.luciferopensource.iptv.player.SubtitleStyle s = new com.luciferopensource.iptv.player.SubtitleStyle();
        try {
            JSONObject j = new JSONObject(plain.getString("playerSubtitleStyle.v1", "{}"));
            String font = j.optString("font", "Default");
            if (font.equals("Default") || font.equals("Sans Serif") || font.equals("Serif") || font.equals("Monospace") || font.equals("Rounded")) s.font = font;
            int size = j.optInt("size", 28); if (size >= 14 && size <= 96) s.size = size;
            s.bold = j.optBoolean("bold", false);
            if (j.has("color")) s.color = j.optString("color", "#ffffff");
            int to = j.optInt("textOpacity", 100); if (to >= 0 && to <= 100) s.textOpacity = to;
            if (j.has("bgColor")) s.bgColor = j.optString("bgColor", "#000000");
            int bo = j.optInt("bgOpacity", 65); if (bo >= 0 && bo <= 100) s.bgOpacity = bo;
            s.outline = j.optBoolean("outline", true);
            if (j.has("outlineColor")) s.outlineColor = j.optString("outlineColor", "#000000");
            int oo = j.optInt("outlineOpacity", 100); if (oo >= 0 && oo <= 100) s.outlineOpacity = oo;
            s.shadow = j.optBoolean("shadow", false);
            int off = j.optInt("bottomOffset", 36); if (off >= 0 && off <= 200) s.bottomOffset = off;
            int delay = j.optInt("delayMs", 0); if (delay >= -10000 && delay <= 10000) s.delayMs = Math.round(delay / 10f) * 10;
        } catch (Exception ignored) { }
        return s;
    }

    public void setSubtitleStyle(com.luciferopensource.iptv.player.SubtitleStyle s) {
        if (s == null) return;
        try {
            JSONObject j = new JSONObject();
            j.put("font", s.font); j.put("size", s.size); j.put("bold", s.bold);
            j.put("color", s.color); j.put("textOpacity", s.textOpacity);
            j.put("bgColor", s.bgColor); j.put("bgOpacity", s.bgOpacity);
            j.put("outline", s.outline); j.put("outlineColor", s.outlineColor); j.put("outlineOpacity", s.outlineOpacity);
            j.put("shadow", s.shadow); j.put("bottomOffset", s.bottomOffset); j.put("delayMs", s.delayMs);
            plain.edit().putString("playerSubtitleStyle.v1", j.toString()).apply();
        } catch (Exception ignored) { }
    }

    /** ExoPlayer max buffer in seconds (15 / 30 / 45 / 60). */
    public int bufferSeconds() {
        int v = plain.getInt("playerBufferSeconds", 30);
        return v == 15 || v == 30 || v == 45 || v == 60 ? v : 30;
    }

    public void setBufferSeconds(int seconds) {
        if (seconds != 15 && seconds != 30 && seconds != 45 && seconds != 60) seconds = 30;
        plain.edit().putInt("playerBufferSeconds", seconds).apply();
    }

    public boolean autoReconnect() {
        return plain.getBoolean("playerAutoReconnect", true);
    }

    public void setAutoReconnect(boolean enabled) {
        plain.edit().putBoolean("playerAutoReconnect", enabled).apply();
    }

    public boolean pipEnabled() {
        return plain.getBoolean("playerPipEnabled", true);
    }

    public void setPipEnabled(boolean enabled) {
        plain.edit().putBoolean("playerPipEnabled", enabled).apply();
    }

    // ---- Player engine, fallback and gestures ----

    /** "auto" (Media3 preferred, mpv fallback), "media3" or "mpv". */
    public String playerEngine() {
        String v = plain.getString("playerEngine", "auto");
        return "media3".equals(v) || "mpv".equals(v) ? v : "auto";
    }

    public void setPlayerEngine(String engine) {
        String v = "media3".equals(engine) || "mpv".equals(engine) ? engine : "auto";
        plain.edit().putString("playerEngine", v).apply();
    }

    public boolean playerAutoFallback() {
        return plain.getBoolean("playerAutoFallback", true);
    }

    public void setPlayerAutoFallback(boolean enabled) {
        plain.edit().putBoolean("playerAutoFallback", enabled).apply();
    }

    /** Last engine that actually played ("media3" or "mpv"). */
    public String playerLastEngine() {
        return plain.getString("playerLastEngine", "");
    }

    public void setPlayerLastEngine(String engineId) {
        if (engineId == null) engineId = "";
        plain.edit().putString("playerLastEngine", engineId).apply();
    }

    public boolean gestureDoubleTap() {
        return plain.getBoolean("playerGestureDoubleTap", true);
    }

    public void setGestureDoubleTap(boolean enabled) {
        plain.edit().putBoolean("playerGestureDoubleTap", enabled).apply();
    }

    public boolean gestureVertical() {
        return plain.getBoolean("playerGestureVertical", true);
    }

    public void setGestureVertical(boolean enabled) {
        plain.edit().putBoolean("playerGestureVertical", enabled).apply();
    }

    public boolean gestureSeekHorizontal() {
        return plain.getBoolean("playerGestureSeekHorizontal", true);
    }

    public void setGestureSeekHorizontal(boolean enabled) {
        plain.edit().putBoolean("playerGestureSeekHorizontal", enabled).apply();
    }

    /** Auto-rotate the player between portrait and landscape with the phone sensor (default ON). */
    public boolean playerAutoRotate() {
        return plain.getBoolean("playerAutoRotate", true);
    }

    public void setPlayerAutoRotate(boolean enabled) {
        plain.edit().putBoolean("playerAutoRotate", enabled).apply();
    }

    /** Per-channel saved audio track key "language|label". */
    public String audioPref(String channelId) {
        if (channelId == null || channelId.isEmpty()) return "";
        try {
            JSONObject map = new JSONObject(plain.getString("playerAudioPrefs.v1", "{}"));
            return map.optString(channelId, "");
        } catch (Exception ignored) { return ""; }
    }

    public void setAudioPref(String channelId, String key) {
        if (channelId == null || channelId.isEmpty()) return;
        try {
            JSONObject map = new JSONObject(plain.getString("playerAudioPrefs.v1", "{}"));
            if (key == null || key.isEmpty()) map.remove(channelId);
            else map.put(channelId, key);
            plain.edit().putString("playerAudioPrefs.v1", map.toString()).apply();
        } catch (Exception ignored) { }
    }

    /** Per-channel subtitle preference: "off", "auto" or "language|label". */
    public String subtitlePref(String channelId) {
        if (channelId == null || channelId.isEmpty()) return "off";
        try {
            JSONObject map = new JSONObject(plain.getString("playerSubtitlePrefs.v1", "{}"));
            String value = map.optString(channelId, "off");
            return value.isEmpty() ? "off" : value;
        } catch (Exception ignored) { return "off"; }
    }

    public void setSubtitlePref(String channelId, String key) {
        if (channelId == null || channelId.isEmpty()) return;
        try {
            JSONObject map = new JSONObject(plain.getString("playerSubtitlePrefs.v1", "{}"));
            map.put(channelId, key == null || key.isEmpty() ? "off" : key);
            plain.edit().putString("playerSubtitlePrefs.v1", map.toString()).apply();
        } catch (Exception ignored) { }
    }

    // ---- VOD resume / Continue watching ----

    private static final String VOD_KEY = "vodProgress.v1";
    private static final String CATCHUP_VOD_PREFIX = "__catchup__:";

    private JSONObject vodMap() {
        try {
            JSONObject o = new JSONObject(plain.getString(VOD_KEY, "{}"));
            return o == null ? new JSONObject() : o;
        } catch (Exception ignored) { return new JSONObject(); }
    }

    public JSONObject vodProgressFor(String key) {
        if (key == null || key.isEmpty()) return null;
        JSONObject o = vodMap().optJSONObject(key);
        if (o == null) return null;
        long p = o.optLong("p", 0L), d = o.optLong("d", 0L);
        if (p < 5000L || d <= 0L || p >= d) return null;
        return o;
    }

    public void saveVodProgress(String key, String title, long position, long duration) {
        if (key == null || key.isEmpty() || duration <= 0L) return;
        if (position < 5000L || position >= duration - 15000L || position >= (long) (duration * 0.985)) {
            clearVodProgress(key);
            return;
        }
        try {
            JSONObject map = vodMap();
            JSONObject o = new JSONObject();
            o.put("p", position);
            o.put("d", duration);
            o.put("t", System.currentTimeMillis());
            o.put("n", title == null ? "" : title);
            map.put(key, o);
            // Keep the 30 most recently watched videos.
            List<String> keys = new ArrayList<>();
            java.util.Iterator<String> it = map.keys();
            while (it.hasNext()) keys.add(it.next());
            if (keys.size() > 30) {
                Collections.sort(keys, (a, b) -> Long.compare(
                        map.optJSONObject(b) == null ? 0L : map.optJSONObject(b).optLong("t", 0L),
                        map.optJSONObject(a) == null ? 0L : map.optJSONObject(a).optLong("t", 0L)));
                for (int i = 30; i < keys.size(); i++) map.remove(keys.get(i));
            }
            plain.edit().putString(VOD_KEY, map.toString())
                    .putInt("vodVersion", plain.getInt("vodVersion", 0) + 1).apply();
        } catch (Exception ignored) { }
    }

    public void clearVodProgress(String key) {
        if (key == null || key.isEmpty()) return;
        try {
            JSONObject map = vodMap();
            if (map.has(key)) {
                map.remove(key);
                plain.edit().putString(VOD_KEY, map.toString())
                        .putInt("vodVersion", plain.getInt("vodVersion", 0) + 1).apply();
            }
        } catch (Exception ignored) { }
    }

    public void clearAllVodProgress() {
        plain.edit().remove(VOD_KEY)
                .putInt("vodVersion", plain.getInt("vodVersion", 0) + 1).apply();
    }

    public boolean hasVodProgress(String key) {
        return vodProgressFor(key) != null;
    }

    /** Channel ids ordered by last watched time; catch-up pseudo keys are excluded. */
    public List<String> continueWatchingIds() {
        final JSONObject map = vodMap();
        List<String> keys = new ArrayList<>();
        java.util.Iterator<String> it = map.keys();
        while (it.hasNext()) {
            String k = it.next();
            if (k == null || k.isEmpty() || k.startsWith(CATCHUP_VOD_PREFIX)) continue;
            JSONObject o = map.optJSONObject(k);
            if (o == null) continue;
            long p = o.optLong("p", 0L), d = o.optLong("d", 0L);
            if (p < 5000L || d <= 0L || p >= d) continue;
            keys.add(k);
        }
        Collections.sort(keys, (a, b) -> Long.compare(
                map.optJSONObject(b) == null ? 0L : map.optJSONObject(b).optLong("t", 0L),
                map.optJSONObject(a) == null ? 0L : map.optJSONObject(a).optLong("t", 0L)));
        return keys;
    }

    public int vodVersion() {
        return plain.getInt("vodVersion", 0);
    }

    public long lastRefresh() {
        return plain.getLong("lastRefresh", 0L);
    }

    public void setLastRefresh(long at) {
        plain.edit().putLong("lastRefresh", at).apply();
    }

    // ---- In-app auto-update state (native APK updater) ----

    /** Manifest URL: a test/runtime override in prefs, else the compiled GitHub release manifest. */
    public String updateManifestUrl() {
        String override = plain.getString("updateManifestUrl", "");
        if (override != null && !override.trim().isEmpty()) return override.trim();
        if ("beta".equals(updateChannel())) {
            return "https://raw.githubusercontent.com/luciferopensource/Lucifer-AstraX/main/updates/beta.json";
        }
        return com.luciferopensource.iptv.BuildConfig.UPDATE_MANIFEST_URL;
    }

    /** Update channel: stable (default) or beta pre-release manifest. */
    public String updateChannel() {
        return "beta".equals(plain.getString("updateChannel", "stable")) ? "beta" : "stable";
    }

    public void setUpdateChannel(String channel) {
        plain.edit().putString("updateChannel", "beta".equals(channel) ? "beta" : "stable").apply();
    }

    public void setUpdateManifestUrl(String url) {
        if (url == null || url.trim().isEmpty()) plain.edit().remove("updateManifestUrl").apply();
        else plain.edit().putString("updateManifestUrl", url.trim()).apply();
    }

    public long updateLastCheck() {
        return plain.getLong("updateLastCheck", 0L);
    }

    public void setUpdateLastCheck(long at) {
        plain.edit().putLong("updateLastCheck", at).apply();
    }

    public String pendingUpdateApk() {
        return plain.getString("pendingUpdateApk", "");
    }

    public void setPendingUpdateApk(String path) {
        if (path == null || path.isEmpty()) plain.edit().remove("pendingUpdateApk").apply();
        else plain.edit().putString("pendingUpdateApk", path).apply();
    }

    // ================= Multi-profile, Kids Mode & Parental Lock =================

    private static final String PROFILES_KEY = "profiles.v1";
    private static final String ACTIVE_PROFILE_KEY = "activeProfile";
    private static final String[] PROFILE_STATE_KEYS = {
            "favourites", FOLDERS_KEY, GROUPS_KEY, HIDDEN_KEY, ORDER_KEY, "recents", VOD_KEY,
            "languages", "activeSources", "activeSource", "browseCategory", "startup", "themePack"
    };
    private static final String[] UI_LANGS = {"en", "hi", "mr", "ta", "te", "bn"};
    private static final Pattern ADULT_RE = Pattern.compile(
            "(^|[^a-z])(adult|xxx|18\\+|18plus|porn|erotic|playboy|brazzers|hentai|nude|sex|sensual|bold|hot)([^a-z]|$)",
            Pattern.CASE_INSENSITIVE);

    /** Creates the default Personal profile on first run without touching existing state. */
    private void ensureProfiles() {
        try {
            JSONArray list = new JSONArray(plain.getString(PROFILES_KEY, "[]"));
            if (list.length() == 0) {
                JSONObject p = new JSONObject();
                p.put("id", "p_default");
                p.put("name", "Personal");
                p.put("kind", "personal");
                p.put("avatar", "\uD83D\uDE42");
                list.put(p);
                plain.edit().putString(PROFILES_KEY, list.toString())
                        .putString(ACTIVE_PROFILE_KEY, "p_default").apply();
                return;
            }
            String active = plain.getString(ACTIVE_PROFILE_KEY, "");
            boolean found = false;
            for (int i = 0; i < list.length(); i++) {
                JSONObject p = list.optJSONObject(i);
                if (p != null && p.optString("id", "").equals(active)) { found = true; break; }
            }
            if (!found) {
                JSONObject first = list.optJSONObject(0);
                if (first != null) plain.edit().putString(ACTIVE_PROFILE_KEY, first.optString("id", "p_default")).apply();
            }
        } catch (Exception ignored) { }
    }

    /** Profile metadata (id, name, kind, avatar) without per-profile state. */
    public JSONArray profiles() {
        try {
            JSONArray list = new JSONArray(plain.getString(PROFILES_KEY, "[]"));
            if (list.length() > 0) return list;
        } catch (Exception ignored) { }
        ensureProfiles();
        try { return new JSONArray(plain.getString(PROFILES_KEY, "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    public String activeProfileId() {
        String id = plain.getString(ACTIVE_PROFILE_KEY, "");
        if (!id.isEmpty()) return id;
        ensureProfiles();
        return plain.getString(ACTIVE_PROFILE_KEY, "p_default");
    }

    public JSONObject activeProfile() {
        String id = activeProfileId();
        JSONArray list = profiles();
        for (int i = 0; i < list.length(); i++) {
            JSONObject p = list.optJSONObject(i);
            if (p != null && p.optString("id", "").equals(id)) return p;
        }
        return list.optJSONObject(0);
    }

    public String activeProfileName() {
        JSONObject p = activeProfile();
        return p == null ? "Personal" : p.optString("name", "Personal");
    }

    public String activeProfileKind() {
        JSONObject p = activeProfile();
        return p == null ? "personal" : p.optString("kind", "personal");
    }

    public boolean isKidsProfile() {
        return "kids".equals(activeProfileKind());
    }

    public int profileVersion() {
        return plain.getInt("profileVersion", 0);
    }

    private static String avatarForKind(String kind) {
        if ("kids".equals(kind)) return "\uD83E\uDDD2";
        if ("family".equals(kind)) return "\uD83D\uDC68\u200D\uD83D\uDC69\u200D\uD83D\uDC67";
        return "\uD83D\uDE42";
    }

    /** Snapshot all per-profile keys currently stored in normal prefs. */
    private JSONObject snapshotProfileState() {
        JSONObject out = new JSONObject();
        for (String k : PROFILE_STATE_KEYS) {
            try {
                if (!plain.contains(k)) continue;
                Map<String, ?> all = plain.getAll();
                Object v = all.get(k);
                if (v instanceof String || v instanceof Integer || v instanceof Boolean || v instanceof Long || v instanceof Float) {
                    out.put(k, v);
                }
            } catch (Exception ignored) { }
        }
        return out;
    }

    private void applyProfileState(JSONObject state) {
        SharedPreferences.Editor ed = plain.edit();
        for (String k : PROFILE_STATE_KEYS) ed.remove(k);
        if (state != null) {
            for (String k : PROFILE_STATE_KEYS) {
                if (!state.has(k)) continue;
                Object v = state.opt(k);
                if (v instanceof String) ed.putString(k, (String) v);
                else if (v instanceof Integer) ed.putInt(k, (Integer) v);
                else if (v instanceof Boolean) ed.putBoolean(k, (Boolean) v);
                else if (v instanceof Long) ed.putLong(k, (Long) v);
                else if (v instanceof Number) ed.putInt(k, ((Number) v).intValue());
            }
        }
        ed.apply();
    }

    private String uniqueProfileId() {
        String id = "p" + Long.toString(System.currentTimeMillis(), 36) + Integer.toString((int) (Math.random() * 1296), 36);
        JSONArray list = profiles();
        for (int tries = 0; tries < 20; tries++) {
            boolean exists = false;
            for (int i = 0; i < list.length(); i++) {
                JSONObject p = list.optJSONObject(i);
                if (p != null && id.equals(p.optString("id", ""))) { exists = true; break; }
            }
            if (!exists) return id;
            id = id + "x";
        }
        return id;
    }

    /** Creates a profile. Non-kids profiles start as a copy of the current profile (or empty). */
    public String addProfile(String name, String kind) {
        String k = "family".equals(kind) || "kids".equals(kind) ? kind : "personal";
        String clean = name == null ? "" : name.trim();
        if (clean.isEmpty()) clean = "kids".equals(k) ? "Kids" : ("family".equals(k) ? "Family" : "Personal");
        if (clean.length() > 28) clean = clean.substring(0, 28);
        try {
            JSONArray list = profiles();
            String active = activeProfileId();
            plain.edit().putString("profileState." + active, snapshotProfileState().toString()).apply();
            String id = uniqueProfileId();
            JSONObject p = new JSONObject();
            p.put("id", id); p.put("name", clean); p.put("kind", k); p.put("avatar", avatarForKind(k));
            list.put(p);
            JSONObject state = "kids".equals(k) ? new JSONObject() : snapshotProfileState();
            plain.edit().putString(PROFILES_KEY, list.toString())
                    .putString("profileState." + id, state.toString())
                    .putInt("profileVersion", profileVersion() + 1).apply();
            return id;
        } catch (Exception e) { return ""; }
    }

    public boolean renameProfile(String id, String name) {
        String clean = name == null ? "" : name.trim();
        if (id == null || clean.isEmpty()) return false;
        if (clean.length() > 28) clean = clean.substring(0, 28);
        try {
            JSONArray list = profiles();
            boolean ok = false;
            for (int i = 0; i < list.length(); i++) {
                JSONObject p = list.optJSONObject(i);
                if (p != null && id.equals(p.optString("id", ""))) { p.put("name", clean); ok = true; break; }
            }
            if (ok) plain.edit().putString(PROFILES_KEY, list.toString())
                    .putInt("profileVersion", profileVersion() + 1).apply();
            return ok;
        } catch (Exception e) { return false; }
    }

    public boolean deleteProfile(String id) {
        if (id == null || id.equals(activeProfileId())) return false;
        try {
            JSONArray list = profiles();
            if (list.length() <= 1) return false;
            JSONArray out = new JSONArray();
            for (int i = 0; i < list.length(); i++) {
                JSONObject p = list.optJSONObject(i);
                if (p != null && !id.equals(p.optString("id", ""))) out.put(p);
            }
            if (out.length() == list.length()) return false;
            plain.edit().putString(PROFILES_KEY, out.toString())
                    .remove("profileState." + id)
                    .putInt("profileVersion", profileVersion() + 1).apply();
            return true;
        } catch (Exception e) { return false; }
    }

    /** Saves current per-profile state and switches to another profile. */
    public boolean switchProfile(String id) {
        String active = activeProfileId();
        if (id == null || id.isEmpty() || id.equals(active)) return false;
        JSONArray list = profiles();
        boolean exists = false;
        for (int i = 0; i < list.length(); i++) {
            JSONObject p = list.optJSONObject(i);
            if (p != null && id.equals(p.optString("id", ""))) { exists = true; break; }
        }
        if (!exists) return false;
        try {
            plain.edit().putString("profileState." + active, snapshotProfileState().toString()).commit();
            JSONObject target = new JSONObject();
            String raw = plain.getString("profileState." + id, "");
            if (!raw.isEmpty()) { try { target = new JSONObject(raw); } catch (Exception ignored) { } }
            applyProfileState(target);
            plain.edit().putString(ACTIVE_PROFILE_KEY, id)
                    .putInt("profileVersion", profileVersion() + 1).apply();
            return true;
        } catch (Exception e) { return false; }
    }

    // ---- UI language ----

    public String uiLang() {
        String v = plain.getString("uiLang", "en");
        for (String l : UI_LANGS) if (l.equals(v)) return v;
        return "en";
    }

    public void setUiLang(String lang) {
        boolean ok = false;
        for (String l : UI_LANGS) if (l.equals(lang)) { ok = true; break; }
        plain.edit().putString("uiLang", ok ? lang : "en").apply();
    }

    // ---- Parental lock (PIN + Kids Mode restrictions) ----

    private static String hashPin(String salt, String pin) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] d = md.digest((salt + "|" + pin).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format(Locale.US, "%02x", b));
            return sb.toString();
        } catch (Exception e) { return ""; }
    }

    public boolean hasParentPin() {
        return !plain.getString("parentPinHash", "").isEmpty();
    }

    public void setParentPin(String pin) {
        String salt = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        plain.edit().putString("parentPinSalt", salt)
                .putString("parentPinHash", hashPin(salt, pin == null ? "" : pin.trim()))
                .putBoolean("parentalEnabled", true)
                .putInt("parentalVersion", parentalVersion() + 1).apply();
    }

    public boolean verifyParentPin(String pin) {
        String hash = plain.getString("parentPinHash", "");
        if (hash.isEmpty()) return true;
        String salt = plain.getString("parentPinSalt", "");
        return hash.equals(hashPin(salt, pin == null ? "" : pin.trim()));
    }

    public void clearParentPin() {
        plain.edit().remove("parentPinHash").remove("parentPinSalt")
                .putBoolean("parentalEnabled", false)
                .putInt("parentalVersion", parentalVersion() + 1).apply();
    }

    public boolean parentalEnabled() {
        return plain.getBoolean("parentalEnabled", false);
    }

    public void setParentalEnabled(boolean enabled) {
        plain.edit().putBoolean("parentalEnabled", enabled)
                .putInt("parentalVersion", parentalVersion() + 1).apply();
    }

    public boolean lockAdult() {
        return plain.getBoolean("lockAdult", true);
    }

    public void setLockAdult(boolean enabled) {
        plain.edit().putBoolean("lockAdult", enabled)
                .putInt("parentalVersion", parentalVersion() + 1).apply();
    }

    private List<String> readStringList(String key) {
        List<String> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(plain.getString(key, "[]"));
            for (int i = 0; i < a.length(); i++) {
                String s = a.optString(i, "").trim();
                if (!s.isEmpty() && !out.contains(s)) out.add(s);
            }
        } catch (Exception ignored) { }
        return out;
    }

    public List<String> lockedCategories() { return readStringList("lockedCategories"); }

    public void setLockedCategories(List<String> categories) {
        JSONArray a = new JSONArray();
        if (categories != null) for (String s : categories) if (s != null && !s.trim().isEmpty()) a.put(s.trim());
        plain.edit().putString("lockedCategories", a.toString())
                .putInt("parentalVersion", parentalVersion() + 1).apply();
    }

    public List<String> lockedSources() { return readStringList("lockedSources"); }

    public void setLockedSources(List<String> sources) {
        JSONArray a = new JSONArray();
        if (sources != null) for (String s : sources) if (s != null && !s.trim().isEmpty()) a.put(s.trim());
        plain.edit().putString("lockedSources", a.toString())
                .putInt("parentalVersion", parentalVersion() + 1).apply();
    }

    public int parentalVersion() {
        return plain.getInt("parentalVersion", 0);
    }

    /** True while the active profile is the restricted Kids profile. */
    public boolean restrictionsActive() {
        return isKidsProfile();
    }

    public boolean isAdultContent(String name, String category) {
        String s = (name == null ? "" : name) + " " + (category == null ? "" : category);
        return ADULT_RE.matcher(s).find();
    }

    /** Blocked in Kids Mode by adult detection, locked categories or locked sources. */
    public boolean isChannelBlocked(Channel c) {
        if (c == null || !restrictionsActive()) return false;
        if (lockAdult() && isAdultContent(c.name, c.category)) return true;
        if (c.category != null) {
            for (String cat : lockedCategories()) if (cat.equalsIgnoreCase(c.category.trim())) return true;
        }
        Set<String> locked = new LinkedHashSet<>(lockedSources());
        if (!locked.isEmpty()) {
            for (String sid : c.sourceIds) if (locked.contains(sid)) return true;
        }
        return false;
    }

    // ================= Data saver / mobile network / accessibility =================

    public boolean dataSaver() {
        return plain.getBoolean("dataSaver", false);
    }

    public void setDataSaver(boolean enabled) {
        plain.edit().putBoolean("dataSaver", enabled).apply();
    }

    public boolean wifiOnly() {
        return plain.getBoolean("wifiOnly", false);
    }

    public void setWifiOnly(boolean enabled) {
        plain.edit().putBoolean("wifiOnly", enabled).apply();
    }

    /** Mobile data video quality cap: 0 off, 480, 720 or 1080. */
    public int mobileQualityCap() {
        int v = plain.getInt("mobileQualityCap", 0);
        return v == 480 || v == 720 || v == 1080 ? v : 0;
    }

    public void setMobileQualityCap(int height) {
        if (height != 480 && height != 720 && height != 1080) height = 0;
        plain.edit().putInt("mobileQualityCap", height).apply();
    }

    /** Effective cap on metered (non-Wi-Fi) connections; 0 means uncapped. */
    public int effectiveMobileCap() {
        int cap = mobileQualityCap();
        if (dataSaver()) {
            // Data saver always caps mobile playback to 480p (or the lower manual cap).
            if (cap == 0 || cap > 480) cap = 480;
        }
        return cap;
    }

    public boolean highContrast() {
        return plain.getBoolean("highContrast", false);
    }

    public void setHighContrast(boolean enabled) {
        plain.edit().putBoolean("highContrast", enabled).apply();
    }

    public boolean captionsAlways() {
        return plain.getBoolean("captionsAlways", false);
    }

    public void setCaptionsAlways(boolean enabled) {
        plain.edit().putBoolean("captionsAlways", enabled).apply();
    }

    /** 100 normal, 120 large, 135 extra large (uses font size scale for accessibility). */
    public boolean largeText() {
        return fontSize() >= 120;
    }

    public void setLargeText(boolean enabled) {
        setFontSize(enabled ? 125 : 100);
    }

    // ---- Next-Gen phone parity: colour-blind-safe palette, local watch stats, per-channel memory ----
    public boolean colourBlindSafe() {
        return plain.getBoolean("cbSafe", false);
    }

    public void setColourBlindSafe(boolean enabled) {
        plain.edit().putBoolean("cbSafe", enabled).apply();
    }

    /** Adds watched seconds / estimated bytes to the device-only watch stats. */
    public void addWatchStat(String id, String name, int addSec, long addBytes) {
        if (id == null || id.isEmpty() || addSec <= 0) return;
        try {
            JSONObject root = new JSONObject(plain.getString("watchStats", "{}"));
            JSONObject channels = root.optJSONObject("channels");
            if (channels == null) channels = new JSONObject();
            JSONObject e = channels.optJSONObject(id);
            if (e == null) e = new JSONObject();
            if (name != null && !name.isEmpty()) e.put("name", name);
            e.put("sec", e.optInt("sec", 0) + addSec);
            e.put("bytes", e.optLong("bytes", 0L) + Math.max(0L, addBytes));
            channels.put(id, e);
            // keep at most 60 channels (drop the smallest watch time)
            if (channels.length() > 60) {
                String drop = null;
                int min = Integer.MAX_VALUE;
                java.util.Iterator<String> it = channels.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    int sec = channels.optJSONObject(k) == null ? 0 : channels.optJSONObject(k).optInt("sec", 0);
                    if (sec < min) { min = sec; drop = k; }
                }
                if (drop != null) channels.remove(drop);
            }
            root.put("totalSec", root.optInt("totalSec", 0) + addSec);
            root.put("totalBytes", root.optLong("totalBytes", 0L) + Math.max(0L, addBytes));
            root.put("channels", channels);
            plain.edit().putString("watchStats", root.toString()).apply();
        } catch (Exception ignored) { }
    }

    public JSONObject watchStats() {
        try { return new JSONObject(plain.getString("watchStats", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    public void resetWatchStats() {
        plain.edit().remove("watchStats").apply();
    }

    /** Human-readable summary lines for the Watch stats dialog. */
    public String[] watchStatsSummary() {
        JSONObject root = watchStats();
        int totalSec = root.optInt("totalSec", 0);
        long totalBytes = root.optLong("totalBytes", 0L);
        JSONObject ch = root.optJSONObject("channels");
        int tracked = ch == null ? 0 : ch.length();
        List<String> lines = new ArrayList<>();
        lines.add("Total watch time: " + watchDur(totalSec));
        lines.add("Data usage (\u2248 estimated): " + watchBytes(totalBytes));
        lines.add("Channels tracked: " + tracked);
        if (ch != null) {
            List<String> names = new ArrayList<>();
            List<Integer> secs = new ArrayList<>();
            java.util.Iterator<String> it = ch.keys();
            while (it.hasNext()) {
                String k = it.next();
                JSONObject e = ch.optJSONObject(k);
                if (e == null) continue;
                names.add(e.optString("name", k));
                secs.add(e.optInt("sec", 0));
            }
            for (int i = 0; i < secs.size(); i++) for (int j = i + 1; j < secs.size(); j++) {
                if (secs.get(j) > secs.get(i)) { int ts = secs.get(i); secs.set(i, secs.get(j)); secs.set(j, ts); String tn = names.get(i); names.set(i, names.get(j)); names.set(j, tn); }
            }
            int max = Math.min(5, names.size());
            for (int i = 0; i < max; i++) lines.add("  " + (i + 1) + ". " + names.get(i) + " \u2014 " + watchDur(secs.get(i)));
        }
        return lines.toArray(new String[0]);
    }

    private static String watchDur(int sec) {
        int h = sec / 3600, m = (sec % 3600) / 60;
        if (h > 0) return h + "h " + m + "m";
        if (m > 0) return m + "m";
        return sec + "s";
    }

    private static String watchBytes(long b) {
        if (b >= 1073741824L) return String.format(Locale.US, "%.2f GB", b / 1073741824.0);
        if (b >= 1048576L) return String.format(Locale.US, "%.1f MB", b / 1048576.0);
        if (b >= 1024L) return Math.round(b / 1024.0) + " KB";
        return b + " B";
    }

    /** Per-channel memory string "volume;muted;aspect;speed" or null when not saved. */
    public float[] channelMem(String id) {
        if (id == null || id.isEmpty()) return null;
        String s = plain.getString("chmem." + id, "");
        if (s == null || s.isEmpty()) return null;
        String[] p = s.split(";");
        if (p.length < 4) return null;
        try { return new float[] { Float.parseFloat(p[0]), Float.parseFloat(p[1]), Float.parseFloat(p[2]), Float.parseFloat(p[3]) }; } catch (Exception e) { return null; }
    }

    public void saveChannelMem(String id, int volume, boolean muted, int aspect, float speed) {
        if (id == null || id.isEmpty()) return;
        try { plain.edit().putString("chmem." + id, volume + ";" + (muted ? 1 : 0) + ";" + aspect + ";" + speed).apply(); } catch (Exception ignored) { }
    }

    public void clearChannelMem() {
        try {
            SharedPreferences.Editor ed = plain.edit();
            for (String k : plain.getAll().keySet()) if (k.startsWith("chmem.")) ed.remove(k);
            ed.apply();
        } catch (Exception ignored) { }
    }
}
