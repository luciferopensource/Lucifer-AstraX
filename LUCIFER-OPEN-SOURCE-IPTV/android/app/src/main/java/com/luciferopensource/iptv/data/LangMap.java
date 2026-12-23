package com.luciferopensource.iptv.data;

import android.content.Context;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/**
 * Language corrections layer. tvg-language is captured per channel when a provider
 * supplies it; this map fills the gap for providers that do not. Anything unmapped
 * stays "Unknown" - the app never guesses a language from a channel name.
 */
public final class LangMap {
    private final Map<String, String> map;

    private LangMap(Map<String, String> map) {
        this.map = map;
    }

    public static LangMap load(Context context) {
        Map<String, String> out = new HashMap<>();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(
                context.getAssets().open("lang-map.json"), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
            JSONObject obj = new JSONObject(sb.toString());
            for (Iterator<String> it = obj.keys(); it.hasNext(); ) {
                String k = it.next();
                out.put(k, obj.optString(k, "Unknown"));
            }
        } catch (Exception ignored) {
        }
        return new LangMap(Collections.unmodifiableMap(out));
    }

    public String of(String name) {
        if (name == null) return "Unknown";
        String v = map.get(name);
        if (v == null) {
            String stripped = name.replaceAll("(?i)\\s+(HD\\+?|4K)$", "").trim();
            v = map.get(stripped);
        }
        return v == null || v.isEmpty() ? "Unknown" : v;
    }
}
