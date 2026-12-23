package com.luciferopensource.iptv.data;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/** One playable stream belonging to a configured source. */
public final class StreamRef {
    public final String sourceId;
    public final String url;
    public final String format;
    public final Map<String, String> headers;
    public final Map<String, String> clearKeys;
    /** KODIPROP inputstream.adaptive.license_key URL (for example Sflex ClearKey). */
    public final String licenseUrl;

    public StreamRef(String sourceId, String url, String format,
                     Map<String, String> headers, Map<String, String> clearKeys) {
        this(sourceId, url, format, headers, clearKeys, "");
    }

    public StreamRef(String sourceId, String url, String format,
                     Map<String, String> headers, Map<String, String> clearKeys,
                     String licenseUrl) {
        this.sourceId = sourceId;
        this.url = url;
        this.format = format == null ? "" : format;
        this.headers = headers == null ? Collections.emptyMap()
                : Collections.unmodifiableMap(new LinkedHashMap<>(headers));
        this.clearKeys = clearKeys == null ? Collections.emptyMap()
                : Collections.unmodifiableMap(new LinkedHashMap<>(clearKeys));
        this.licenseUrl = licenseUrl == null ? "" : licenseUrl.trim();
    }

    public boolean isDash() {
        return "dash".equalsIgnoreCase(format) || url.toLowerCase().contains(".mpd");
    }

    public boolean needsLicenseFetch() {
        return isDash() && clearKeys.isEmpty() && !licenseUrl.isEmpty();
    }
}
