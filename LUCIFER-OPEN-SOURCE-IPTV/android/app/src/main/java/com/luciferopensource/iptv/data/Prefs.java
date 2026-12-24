package com.luciferopensource.iptv.data;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKeys;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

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
        // built-in defaults; user data (favourites/languages/settings) is kept.
        Sources.setAll(sources());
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
        return s < 85 || s > 115 ? 100 : s;
    }

    public void setFontSize(int size) {
        if (size < 85) size = 85;
        if (size > 115) size = 115;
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

    public void resetAppearance() {
        plain.edit().putString("theme", "dark").putString("fontFamily", "sf-pro")
                .putString("fontStyle", "normal").putInt("fontSize", 100)
                .putBoolean("liquidGlass", false).putInt("glassBlur", 50)
                .putInt("glassIntensity", 60).putInt("glassLiquid", 60).apply();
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

    /** 0 Fit, 1 Fill, 2 Zoom, 3 16:9, 4 4:3. */
    public int playerAspect() {
        int v = plain.getInt("playerAspect", 0);
        return v < 0 || v > 4 ? 0 : v;
    }

    public void setPlayerAspect(int mode) {
        if (mode < 0 || mode > 4) mode = 0;
        plain.edit().putInt("playerAspect", mode).apply();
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
        return com.luciferopensource.iptv.BuildConfig.UPDATE_MANIFEST_URL;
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
}
