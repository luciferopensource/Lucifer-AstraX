package com.luciferopensource.iptv.remote;

import android.os.Build;

import com.luciferopensource.iptv.BuildConfig;
import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.SourceConfig;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Converts between the phone app's Prefs and the shared portable sync schema
 * (lucifer.sync.v1) used by Android TV, LG webOS and Windows desktop.
 * Favourites travel by channel name because phone and TV catalogue ids differ.
 */
public final class SyncMapper {
    public static final String SCHEMA = "lucifer.sync.v1";
    private static final List<String> FONT_FAMILIES = Arrays.asList("sf-pro", "sf-mono", "sf-compact", "mono");
    private static final List<String> FONT_STYLES = Arrays.asList("normal", "semibold", "bold", "italic");

    public static final class ApplyResult {
        public final String summary;
        public final boolean appearanceChanged;
        public ApplyResult(String summary, boolean appearanceChanged) {
            this.summary = summary;
            this.appearanceChanged = appearanceChanged;
        }
    }

    private static String normName(String s) {
        return s == null ? "" : s.replaceAll("\\s+", " ").trim().toLowerCase(Locale.ROOT);
    }

    private static String cleanName(String s, String fallback) {
        String v = s == null ? "" : s.replaceAll("\\s+", " ").trim();
        if (v.length() > 48) v = v.substring(0, 48).trim();
        return v.isEmpty() ? fallback : v;
    }

    private static String appearanceKey(Prefs p) {
        return p.theme() + "|" + p.fontFamily() + "|" + p.fontStyle() + "|" + p.fontSize() + "|"
                + p.glass() + "|" + p.glassIntensity() + "|" + p.glassLiquid() + "|" + p.glassBlur();
    }

    public static JSONObject exportPhone(Prefs prefs, CatalogRepository repo, RemoteStore store) {
        JSONObject out = new JSONObject();
        try {
            out.put("schema", SCHEMA);
            java.text.SimpleDateFormat iso = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
            iso.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
            out.put("exportedAt", iso.format(new java.util.Date()));
            JSONObject device = new JSONObject();
            String model = (Build.MANUFACTURER == null ? "" : Build.MANUFACTURER) + " " + (Build.MODEL == null ? "" : Build.MODEL);
            model = model.replaceAll("\\s+", " ").trim();
            device.put("name", "Lucifer AstraX phone" + (model.isEmpty() ? "" : " (" + model + ")"));
            device.put("platform", "android");
            device.put("version", BuildConfig.VERSION_NAME);
            out.put("device", device);

            JSONArray sources = new JSONArray();
            for (SourceConfig s : prefs.sources()) {
                sources.put(new JSONObject().put("id", s.id).put("name", s.name).put("uri", s.uri));
            }
            out.put("sources", sources);
            List<String> active = prefs.activeSources();
            out.put("activeSources", active.isEmpty() ? "all" : join(active, ","));

            JSONArray favs = new JSONArray();
            Map<String, Channel> byId = new LinkedHashMap<>();
            for (Channel c : repo.channels()) if (c != null && c.id != null) byId.put(c.id, c);
            for (String id : prefs.favourites()) {
                Channel c = byId.get(id);
                if (c == null) c = repo.find(id);
                if (c != null && c.name != null && !c.name.trim().isEmpty()) {
                    favs.put(new JSONObject().put("name", c.name).put("id", c.id));
                }
            }
            out.put("favourites", favs);

            JSONObject ap = new JSONObject();
            ap.put("family", prefs.fontFamily()).put("style", prefs.fontStyle()).put("size", prefs.fontSize())
                    .put("theme", prefs.theme()).put("glass", prefs.glass())
                    .put("glassIntensity", prefs.glassIntensity()).put("glassLiquid", prefs.glassLiquid())
                    .put("glassBlur", prefs.glassBlur());
            out.put("appearance", ap);

            // Carry TV-only settings (languages, home categories, startup tab)
            // from the last TV snapshot so phone -> TV2 -> TV1 keeps them.
            JSONObject last = RemoteStore.parseJson(store != null ? store.getLastSync() : "");
            if (last != null && last.optJSONObject("tvSettings") != null) {
                out.put("tvSettings", last.optJSONObject("tvSettings"));
            }
        } catch (Exception ignored) { }
        return out;
    }

    public static ApplyResult applyToPhone(Prefs prefs, CatalogRepository repo, RemoteStore store, JSONObject sync) {
        if (sync == null || !SCHEMA.equals(sync.optString("schema", ""))) {
            return new ApplyResult("Unsupported sync data", false);
        }
        if (store != null) {
            try { store.setLastSync(sync.toString()); } catch (Exception ignored) { }
        }
        List<String> parts = new ArrayList<>();
        boolean appearanceChanged = false;

        // Sources + active selection.
        try {
            JSONArray sa = sync.optJSONArray("sources");
            if (sa != null && sa.length() > 0) {
                List<SourceConfig> list = new ArrayList<>();
                Set<String> seenIds = new HashSet<>();
                Set<String> seenUris = new HashSet<>();
                for (int i = 0; i < sa.length(); i++) {
                    JSONObject o = sa.optJSONObject(i);
                    if (o == null) continue;
                    String uri = SourceConfig.normalizeUri(o.optString("uri", ""));
                    if (uri.isEmpty() || !seenUris.add(uri)) continue;
                    String id = o.optString("id", "").trim();
                    if (!id.matches("^[a-z0-9][a-z0-9-]{0,47}$") || !seenIds.add(id)) {
                        id = "src-remote-" + (list.size() + 1) + "-" + Long.toString(System.currentTimeMillis(), 36);
                        while (!seenIds.add(id)) id += "x";
                    }
                    String name = cleanName(o.optString("name", ""), "StreamBox");
                    list.add(new SourceConfig(id, name, uri));
                }
                if (!list.isEmpty()) {
                    prefs.saveSources(list);
                    Set<String> valid = new HashSet<>();
                    for (SourceConfig s : list) valid.add(s.id);
                    String raw = sync.optString("activeSources", "all").trim();
                    List<String> chosen = new ArrayList<>();
                    if (!raw.isEmpty() && !"all".equals(raw)) {
                        for (String id : raw.split(",")) {
                            String t = id.trim();
                            if (valid.contains(t) && !chosen.contains(t)) chosen.add(t);
                        }
                    }
                    if (chosen.size() == list.size()) chosen.clear();
                    prefs.setActiveSources(chosen);
                    parts.add("sources (" + list.size() + ")");
                }
            }
        } catch (Exception ignored) { }

        // Favourites resolved by channel name against the merged phone catalogue.
        try {
            JSONArray fa = sync.optJSONArray("favourites");
            if (fa != null) {
                if (fa.length() == 0) {
                    prefs.saveFavourites(new ArrayList<>());
                    parts.add("favourites");
                } else {
                    Map<String, String> byName = new LinkedHashMap<>();
                    for (Channel c : repo.channels()) {
                        if (c == null || c.id == null || c.name == null) continue;
                        String key = normName(c.name);
                        if (!key.isEmpty() && !byName.containsKey(key)) byName.put(key, c.id);
                    }
                    List<String> ids = new ArrayList<>();
                    for (int i = 0; i < fa.length(); i++) {
                        Object item = fa.opt(i);
                        String nm = "";
                        if (item instanceof JSONObject) nm = ((JSONObject) item).optString("name", "");
                        else if (item instanceof String) nm = (String) item;
                        String id = byName.get(normName(nm));
                        if (id != null && !ids.contains(id)) ids.add(id);
                    }
                    if (!ids.isEmpty()) {
                        prefs.saveFavourites(ids);
                        parts.add("favourites (" + ids.size() + ")");
                    }
                }
            }
        } catch (Exception ignored) { }

        // Appearance.
        try {
            JSONObject ap = sync.optJSONObject("appearance");
            if (ap != null) {
                String oldKey = appearanceKey(prefs);
                String theme = ap.optString("theme", prefs.theme());
                if ("light".equals(theme) || "dark".equals(theme)) prefs.setTheme(theme);
                String fam = ap.optString("family", prefs.fontFamily());
                if (FONT_FAMILIES.contains(fam)) prefs.setFontFamily(fam);
                String style = ap.optString("style", prefs.fontStyle());
                if (FONT_STYLES.contains(style)) prefs.setFontStyle(style);
                int size = ap.optInt("size", prefs.fontSize());
                if (size >= 85 && size <= 115) prefs.setFontSize(size);
                if (ap.has("glass")) prefs.setGlass(ap.optBoolean("glass", prefs.glass()));
                if (ap.has("glassIntensity")) prefs.setGlassIntensity(ap.optInt("glassIntensity", prefs.glassIntensity()));
                if (ap.has("glassLiquid")) prefs.setGlassLiquid(ap.optInt("glassLiquid", prefs.glassLiquid()));
                if (ap.has("glassBlur")) prefs.setGlassBlur(ap.optInt("glassBlur", prefs.glassBlur()));
                appearanceChanged = !oldKey.equals(appearanceKey(prefs));
                if (appearanceChanged) parts.add("appearance");
            }
        } catch (Exception ignored) { }

        String summary = parts.isEmpty() ? "No matching data to apply" : "Synced: " + join(parts, ", ");
        return new ApplyResult(summary, appearanceChanged);
    }

    private static String join(List<String> list, String sep) {
        StringBuilder b = new StringBuilder();
        for (String s : list) {
            if (b.length() > 0) b.append(sep);
            b.append(s);
        }
        return b.toString();
    }
}
