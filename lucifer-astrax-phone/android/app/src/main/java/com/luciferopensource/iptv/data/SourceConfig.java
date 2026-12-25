package com.luciferopensource.iptv.data;

/** One configured StreamBox source. Tokens are never shown in the UI or logs. */
public final class SourceConfig {
    public final String id;
    public final String name;
    public final String uri;

    public SourceConfig(String id, String name, String uri) {
        this.id = id;
        this.name = name;
        this.uri = uri;
    }

    public String token() {
        String s = uri == null ? "" : uri.trim();
        return s.replaceFirst("(?i)^streambox://open/", "");
    }

    public boolean isDirectPlaylist() {
        return Sources.isPlaylistUrl(uri);
    }

    public static String normalizeUri(String input) {
        return Sources.normalizeUri(input);
    }
}
