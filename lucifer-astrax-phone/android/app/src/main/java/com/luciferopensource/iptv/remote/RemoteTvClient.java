package com.luciferopensource.iptv.remote;

import org.json.JSONObject;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/** HTTP client for the Lucifer AstraX TV phone remote & sync LAN protocol. */
public final class RemoteTvClient {
    private static final MediaType JSON = MediaType.parse("application/json; charset=utf-8");
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(4, TimeUnit.SECONDS)
            .readTimeout(7, TimeUnit.SECONDS)
            .writeTimeout(6, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build();

    public static final class AuthException extends IOException {
        public AuthException(String msg) { super(msg); }
    }

    public static final class PairResult {
        public final RemoteDevice device;
        public PairResult(RemoteDevice device) { this.device = device; }
    }

    /** Accepts "192.168.1.20", "192.168.1.20:47831" or "http://host:port/". Returns {host, port}. */
    public static String[] normalizeAddress(String raw, int defaultPort) {
        String s = raw == null ? "" : raw.trim();
        if (s.isEmpty()) return null;
        boolean hadScheme = false;
        if (s.startsWith("http://")) { s = s.substring(7); hadScheme = true; }
        else if (s.startsWith("https://")) { s = s.substring(8); hadScheme = true; }
        int slash = s.indexOf('/');
        if (slash >= 0) s = s.substring(0, slash);
        if (!hadScheme && s.contains("/")) s = s.substring(0, s.indexOf('/'));
        String host = s;
        int port = defaultPort;
        int colon = s.lastIndexOf(':');
        if (colon > 0 && s.indexOf(':') == colon) {
            String p = s.substring(colon + 1);
            if (p.matches("\\d{1,5}")) {
                int n = Integer.parseInt(p);
                if (n > 0 && n < 65536) { host = s.substring(0, colon); port = n; }
            }
        }
        host = host.trim();
        if (host.isEmpty() || host.contains(" ") || host.length() > 120) return null;
        return new String[]{host, String.valueOf(port)};
    }

    private static JSONObject callRaw(String base, String token, String method, String path, JSONObject body) throws IOException {
        Request.Builder rb = new Request.Builder().url(base + path).header("Accept", "application/json");
        if (token != null && !token.isEmpty()) rb.header("X-Lucifer-Token", token);
        if ("POST".equals(method)) {
            String json = body == null ? "{}" : body.toString();
            rb.post(RequestBody.create(JSON, json));
        } else {
            rb.get();
        }
        try (Response r = HTTP.newCall(rb.build()).execute()) {
            String text = r.body() == null ? "" : r.body().string();
            if (r.code() == 401) throw new AuthException("Pairing expired. Scan the TV QR again.");
            JSONObject j;
            try { j = new JSONObject(text); } catch (Exception e) {
                throw new IOException("TV sent an unexpected reply (HTTP " + r.code() + ")");
            }
            if (!r.isSuccessful() || !j.optBoolean("ok", true)) {
                String err = j.optString("error", j.optString("errorText", "HTTP " + r.code()));
                throw new IOException(friendlyError(err, r.code()));
            }
            return j;
        }
    }

    private static String friendlyError(String err, int code) {
        if ("wrong_code".equals(err)) return "Wrong pairing code. Check the 6-digit code on the TV.";
        if ("locked".equals(err)) return "Too many wrong attempts. Wait a minute and try again.";
        if ("too_many_clients".equals(err)) return "This TV already has the maximum number of paired phones.";
        if ("invalid_link".equals(err)) return "Enter a valid streambox://open/ link or 32-character token.";
        if ("invalid_url".equals(err)) return "Enter a valid http(s) video or stream link.";
        if ("bad_handoff".equals(err)) return "Nothing to continue on the TV.";
        if ("sync_not_ready".equals(err)) return "TV is not ready to share settings yet. Try again in a second.";
        if ("lan_only".equals(err)) return "The TV only accepts connections from the home network.";
        return "TV error: " + err + " (HTTP " + code + ")";
    }

    private static String base(RemoteDevice d) { return "http://" + d.host + ":" + d.port; }

    public static JSONObject hello(String host, int port) throws IOException {
        return callRaw("http://" + host + ":" + port, null, "GET", "/api/hello", null);
    }

    public static RemoteDevice pair(String host, int port, String code, String clientName) throws IOException {
        JSONObject body = new JSONObject();
        try {
            body.put("code", code == null ? "" : code.trim());
            body.put("name", clientName == null ? "Lucifer AstraX Phone" : clientName);
        } catch (Exception ignored) { }
        JSONObject j = callRaw("http://" + host + ":" + port, null, "POST", "/api/pair", body);
        String token = j.optString("token", "");
        if (!token.matches("^[0-9a-fA-F]{32}$")) throw new IOException("TV did not return a pairing token");
        JSONObject tv = j.optJSONObject("tv");
        return new RemoteDevice(host, port, token.toLowerCase(),
                tv != null ? tv.optString("name", "Lucifer AstraX TV") : "Lucifer AstraX TV",
                tv != null ? tv.optString("platform", "") : "",
                tv != null ? tv.optString("version", "") : "");
    }

    public static JSONObject state(RemoteDevice d) throws IOException {
        return callRaw(base(d), d.token, "GET", "/api/state", null);
    }

    public static JSONObject key(RemoteDevice d, String key) throws IOException {
        JSONObject b = new JSONObject();
        try { b.put("key", key); } catch (Exception ignored) { }
        return callRaw(base(d), d.token, "POST", "/api/key", b);
    }

    public static JSONObject search(RemoteDevice d, String query) throws IOException {
        JSONObject b = new JSONObject();
        try { b.put("query", query == null ? "" : query); } catch (Exception ignored) { }
        return callRaw(base(d), d.token, "POST", "/api/search", b);
    }

    public static JSONObject copilot(RemoteDevice d, String query) throws IOException {
        JSONObject b = new JSONObject();
        try { b.put("query", query == null ? "" : query); } catch (Exception ignored) { }
        return callRaw(base(d), d.token, "POST", "/api/copilot", b);
    }

    public static JSONObject sendStreamBox(RemoteDevice d, String uri, String name, String mode) throws IOException {
        JSONObject b = new JSONObject();
        try {
            b.put("uri", uri == null ? "" : uri.trim());
            b.put("name", name == null ? "" : name.trim());
            b.put("mode", "add".equals(mode) ? "add" : "replace-main");
        } catch (Exception ignored) { }
        return callRaw(base(d), d.token, "POST", "/api/streambox", b);
    }

    public static JSONObject playLink(RemoteDevice d, String url, String title, double positionSec) throws IOException {
        JSONObject b = new JSONObject();
        try {
            b.put("url", url == null ? "" : url.trim());
            b.put("title", title == null ? "" : title.trim());
            if (positionSec > 0) b.put("positionSec", positionSec);
        } catch (Exception ignored) { }
        return callRaw(base(d), d.token, "POST", "/api/play", b);
    }

    public static JSONObject handoff(RemoteDevice d, JSONObject payload) throws IOException {
        return callRaw(base(d), d.token, "POST", "/api/handoff", payload == null ? new JSONObject() : payload);
    }

    public static JSONObject cast(RemoteDevice d, String url, String title, String mime) throws IOException {
        JSONObject b = new JSONObject();
        try {
            b.put("url", url == null ? "" : url.trim());
            b.put("title", title == null ? "" : title.trim());
            b.put("mime", mime == null ? "" : mime.trim());
        } catch (Exception ignored) { }
        return callRaw(base(d), d.token, "POST", "/api/cast", b);
    }

    public static JSONObject stopCast(RemoteDevice d) throws IOException {
        return callRaw(base(d), d.token, "POST", "/api/stopcast", new JSONObject());
    }

    public static JSONObject exportSync(RemoteDevice d) throws IOException {
        return callRaw(base(d), d.token, "GET", "/api/sync/export", null);
    }

    public static JSONObject importSync(RemoteDevice d, JSONObject sync) throws IOException {
        JSONObject b = new JSONObject();
        try { b.put("sync", sync); } catch (Exception ignored) { }
        return callRaw(base(d), d.token, "POST", "/api/sync/import", b);
    }
}
