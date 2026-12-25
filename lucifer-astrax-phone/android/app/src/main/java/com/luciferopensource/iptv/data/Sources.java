package com.luciferopensource.iptv.data;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * The configured source list. Defaults are the current built-in StreamBox
 * sources; user edits (rename / replace link / add / remove) are persisted by
 * {@link Prefs#saveSources(List)} and installed here so every screen resolves
 * streams against the same list.
 */
public final class Sources {
    private Sources() {}

    public static final String MAIN_ID = "main-streambox";
    public static final String PLUGX_JIO_OTT_ID = "plugx-jiotv-ott";
    public static final String PLUGX_JIO_TIVIMATE_ID = "plugx-jiotv-tivimate";
    public static final String PLUGX_STB_OTT_ID = "plugx-stb-ott";
    public static final String PLUGX_STB_TIVIMATE_ID = "plugx-stb-tivimate";
    public static final String AIRTEL_ID = "airtel-digital";
    public static final String ZEE_ID = "zee-network";

    public static final String DEFAULT_MAIN_URI = "streambox://open/7580fe07fe7e827a9e5f71ae4c6d59e0";
    public static final String DEFAULT_PLUGX_JIO_OTT_URI = "https://premiumplugx.live/jiotv/playlist.php";
    public static final String DEFAULT_PLUGX_JIO_TIVIMATE_URI = "https://premiumplugx.net";
    public static final String DEFAULT_PLUGX_STB_OTT_URI = "https://premiumplugx.live/stb/playlist.php";
    public static final String DEFAULT_PLUGX_STB_TIVIMATE_URI = "https://stb.premiumplugx.net/";
    public static final String DEFAULT_AIRTEL_URI = "streambox://open/545a22f02c227ace98af6ea7c5ca8ad9";
    public static final String DEFAULT_ZEE_URI = "streambox://open/ce1698e8ddbe13ce6bb31899df3110a7";

    /** Replaced atomically when the user saves source edits. */
    public static volatile List<SourceConfig> ALL = defaults();

    public static List<SourceConfig> defaults() {
        List<SourceConfig> list = new ArrayList<>();
        list.add(new SourceConfig(MAIN_ID, "JioTv Plus", DEFAULT_MAIN_URI));
        list.add(new SourceConfig(PLUGX_JIO_OTT_ID, "PlugX JIO TV (OTT/NS)", DEFAULT_PLUGX_JIO_OTT_URI));
        list.add(new SourceConfig(PLUGX_JIO_TIVIMATE_ID, "PlugX JIO TV (TiviMate)", DEFAULT_PLUGX_JIO_TIVIMATE_URI));
        list.add(new SourceConfig(PLUGX_STB_OTT_ID, "PlugX JIO STB (OTT/NS)", DEFAULT_PLUGX_STB_OTT_URI));
        list.add(new SourceConfig(PLUGX_STB_TIVIMATE_ID, "PlugX JIO TV+ STB (TiviMate)", DEFAULT_PLUGX_STB_TIVIMATE_URI));
        list.add(new SourceConfig(AIRTEL_ID, "Airtel Digital", DEFAULT_AIRTEL_URI));
        list.add(new SourceConfig(ZEE_ID, "Zee Network", DEFAULT_ZEE_URI));
        return Collections.unmodifiableList(list);
    }

    /** Adds the Premium PlugX defaults once without duplicating or removing custom sources. */
    public static List<SourceConfig> withPlugxDefaults(List<SourceConfig> current) {
        List<SourceConfig> out = new ArrayList<>();
        java.util.Set<String> ids = new java.util.HashSet<>();
        java.util.Set<String> uris = new java.util.HashSet<>();
        if (current != null) {
            for (SourceConfig s : current) {
                if (s == null) continue;
                out.add(s);
                if (s.id != null) ids.add(s.id);
                if (s.uri != null) uris.add(s.uri);
            }
        }
        for (SourceConfig d : defaults()) {
            if (!d.id.startsWith("plugx-") || ids.contains(d.id) || uris.contains(d.uri)) continue;
            out.add(d);
            ids.add(d.id);
            uris.add(d.uri);
        }
        return out;
    }

    public static void setAll(List<SourceConfig> list) {
        List<SourceConfig> copy = new ArrayList<>();
        if (list != null) {
            for (SourceConfig s : list) {
                if (s == null) continue;
                if (s.id == null || s.id.trim().isEmpty()) continue;
                if (normalizeUri(s.uri).isEmpty()) continue;
                copy.add(new SourceConfig(s.id.trim(), s.name == null || s.name.trim().isEmpty()
                        ? "Source" : s.name.trim(), normalizeUri(s.uri)));
            }
        }
        ALL = copy.isEmpty() ? defaults() : Collections.unmodifiableList(copy);
    }

    public static SourceConfig byId(String id) {
        if (id == null) return null;
        for (SourceConfig s : ALL) if (s.id.equals(id)) return s;
        return null;
    }

    public static SourceConfig main() {
        return byId(MAIN_ID);
    }

    /**
     * Returns streambox://open/<32 hex> for a share link or bare token, or a
     * direct http(s) playlist URL (M3U/M3U8/PHP/JSON/STB). Empty if invalid.
     */
    public static String normalizeUri(String input) {
        String s = input == null ? "" : input.trim();
        if (s.isEmpty()) return "";
        if (s.matches("(?i)^[0-9a-f]{32}$")) {
            return "streambox://open/" + s.toLowerCase(Locale.ROOT);
        }
        if (s.matches("(?i)^streambox://open/[0-9a-f]{32}/?$")) {
            String token = s.substring(s.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT);
            return "streambox://open/" + token;
        }
        if (s.length() <= 2048 && s.matches("(?i)^https?://\\S+$")) return s;
        return "";
    }

    public static boolean isPlaylistUrl(String input) {
        String s = input == null ? "" : input.trim();
        return s.length() <= 2048 && s.matches("(?i)^https?://\\S+$");
    }

    public static boolean isValidToken(String token) {
        return token != null && token.trim().matches("(?i)^[0-9a-f]{32}$");
    }
}
