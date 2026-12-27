package com.luciferopensource.iptv.data;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/** A logical channel. The same channel can belong to several configured sources. */
public final class Channel {
    public final String id;
    public final String name;
    public final String logo;
    public final String category;
    public final String language;
    public final boolean hd;
    public final Set<String> sourceIds;
    public final Map<String, StreamRef> streams;
    /** tvg-id from the M3U/JSON feed (numeric Jio ids get EPG). */
    public final String tvgId;
    public final String catchup;
    public final int catchupDays;
    public final String catchupSource;
    /** Optional metadata (M3U tvg-country / JSON country, VOD flag, 4K/UHD flag). */
    public final String country;
    public final boolean vod;
    public final boolean fourK;

    public Channel(String id, String name, String logo, String category, String language,
                   boolean hd, Set<String> sourceIds, Map<String, StreamRef> streams) {
        this(id, name, logo, category, language, hd, sourceIds, streams, "", "", 0, "");
    }

    public Channel(String id, String name, String logo, String category, String language,
                   boolean hd, Set<String> sourceIds, Map<String, StreamRef> streams,
                   String tvgId, String catchup, int catchupDays, String catchupSource) {
        this(id, name, logo, category, language, hd, sourceIds, streams, tvgId, catchup, catchupDays, catchupSource, "", false, false);
    }

    public Channel(String id, String name, String logo, String category, String language,
                   boolean hd, Set<String> sourceIds, Map<String, StreamRef> streams,
                   String tvgId, String catchup, int catchupDays, String catchupSource,
                   String country, boolean vod, boolean fourK) {
        this.id = id;
        this.name = name == null ? "" : name;
        this.logo = logo == null ? "" : logo;
        this.category = category == null || category.isEmpty() ? "General" : category;
        this.language = language == null || language.isEmpty() ? "Unknown" : language;
        this.hd = hd;
        this.sourceIds = Collections.unmodifiableSet(new LinkedHashSet<>(sourceIds));
        this.streams = Collections.unmodifiableMap(new LinkedHashMap<>(streams));
        this.tvgId = tvgId == null ? "" : tvgId.trim();
        this.catchup = catchup == null ? "" : catchup.trim();
        this.catchupDays = Math.max(0, catchupDays);
        this.catchupSource = catchupSource == null ? "" : catchupSource.trim();
        this.country = country == null ? "" : country.trim();
        this.vod = vod;
        this.fourK = fourK || looks4k(name);
    }

    /** True for a channel that comes from the viewer's own Jio TV sign-in (stream resolved on demand). */
    public boolean isJio() {
        return id != null && id.startsWith(JioRepository.PREFIX);
    }

    /** The numeric Jio channel id for a Jio channel, otherwise "". */
    public String jioId() {
        return isJio() ? id.substring(JioRepository.PREFIX.length()) : "";
    }

    public static boolean looks4k(String name) {
        if (name == null) return false;
        String s = name.toLowerCase(java.util.Locale.ROOT);
        return s.contains("4k") || s.contains("uhd") || s.contains("2160") || s.contains("ultra hd");
    }

    public boolean isVodLike() {
        if (vod) return true;
        for (StreamRef r : streams.values()) {
            String u = r.url == null ? "" : r.url.toLowerCase(java.util.Locale.ROOT).split("\\?")[0];
            if (u.endsWith(".mp4") || u.endsWith(".m4v") || u.endsWith(".webm")
                    || u.endsWith(".mov") || u.endsWith(".mkv")) return true;
        }
        return false;
    }

    public StreamRef streamFor(String sourceFilter) {
        if (sourceFilter != null && !sourceFilter.isEmpty() && !sourceFilter.equals("all")) {
            for (String raw : sourceFilter.split(",")) {
                String id = raw.trim();
                if (!id.isEmpty() && streams.containsKey(id)) return streams.get(id);
            }
        }
        for (SourceConfig s : Sources.ALL) {
            StreamRef r = streams.get(s.id);
            if (r != null) return r;
        }
        return streams.isEmpty() ? null : streams.values().iterator().next();
    }

    public StreamRef primaryStream() {
        return streamFor("all");
    }

    public String memberLabel() {
        if (sourceIds.size() <= 1) return "";
        return sourceIds.size() + " sources";
    }

    public String meta() {
        StringBuilder b = new StringBuilder(category);
        if (hd) b.append("  ·  HD");
        if (language != null && !language.isEmpty() && !"Unknown".equals(language)
                && !language.equalsIgnoreCase(category == null ? "" : category)) {
            b.append("  ·  ").append(language);
        }
        return b.toString();
    }
}
