package com.luciferopensource.iptv.player;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/** Builds the ClearKey licence response from the feed's kid:key map. */
public final class ClearKey {
    private ClearKey() {
    }

    public static String licenseJson(Map<String, String> clearKeys) throws Exception {
        JSONArray keys = new JSONArray();
        for (Map.Entry<String, String> e : clearKeys.entrySet()) {
            byte[] kid = hex(e.getKey());
            byte[] key = hex(e.getValue());
            if (kid.length != 16 || key.length != 16) continue;
            JSONObject k = new JSONObject();
            k.put("kty", "oct");
            k.put("kid", Base64.encodeToString(kid, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING));
            k.put("k", Base64.encodeToString(key, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING));
            keys.put(k);
        }
        JSONObject o = new JSONObject();
        o.put("keys", keys);
        o.put("type", "temporary");
        return o.toString();
    }

    /**
     * Parses a ClearKey licence response (JWK "keys" array with base64url
     * kid/k, or a direct kid:key map) into 32-hex kid -> 32-hex key pairs.
     */
    public static Map<String, String> parseLicenseJson(String body) {
        Map<String, String> out = new LinkedHashMap<>();
        if (body == null) return out;
        try {
            String trimmed = body.trim();
            if (trimmed.startsWith("\uFEFF")) trimmed = trimmed.substring(1).trim();
            if (trimmed.startsWith("{")) {
                JSONObject root = new JSONObject(trimmed);
                JSONArray keys = root.optJSONArray("keys");
                if (keys != null) {
                    for (int i = 0; i < keys.length(); i++) {
                        JSONObject k = keys.optJSONObject(i);
                        if (k == null) continue;
                        String kid = b64Hex(k.optString("kid", ""));
                        String key = b64Hex(k.optString("k", ""));
                        if (isHex32(kid) && isHex32(key)) out.put(kid, key);
                    }
                }
            } else if (trimmed.startsWith("[")) {
                JSONArray keys = new JSONArray(trimmed);
                for (int i = 0; i < keys.length(); i++) {
                    JSONObject k = keys.optJSONObject(i);
                    if (k == null) continue;
                    String kid = b64Hex(k.optString("kid", ""));
                    String key = b64Hex(k.optString("k", ""));
                    if (isHex32(kid) && isHex32(key)) out.put(kid, key);
                }
            }
        } catch (Exception ignored) { }
        return out;
    }

    /** Converts base64url (with or without padding) to lower-case hex. */
    public static String b64Hex(String value) {
        try {
            String s = value == null ? "" : value.trim().replace('-', '+').replace('_', '/');
            while (s.length() % 4 != 0) s += "=";
            byte[] raw = Base64.decode(s, Base64.DEFAULT);
            if (raw == null || raw.length == 0) return "";
            StringBuilder b = new StringBuilder(raw.length * 2);
            for (byte x : raw) b.append(String.format("%02x", x & 0xff));
            return b.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static boolean isHex32(String s) {
        return s != null && s.matches("^[0-9a-f]{32}$");
    }

    private static byte[] hex(String s) {
        if (s == null) return new byte[0];
        s = s.trim();
        if ((s.length() & 1) == 1) return new byte[0];
        byte[] out = new byte[s.length() / 2];
        for (int i = 0; i < out.length; i++) {
            int hi = Character.digit(s.charAt(i * 2), 16);
            int lo = Character.digit(s.charAt(i * 2 + 1), 16);
            if (hi < 0 || lo < 0) return new byte[0];
            out[i] = (byte) ((hi << 4) | lo);
        }
        return out;
    }
}
