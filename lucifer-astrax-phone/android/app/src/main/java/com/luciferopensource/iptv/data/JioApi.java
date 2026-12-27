package com.luciferopensource.iptv.data;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Base64;

import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKeys;

import com.luciferopensource.iptv.BuildConfig;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Jio TV account + API client, ported from the desktop/web client (api.ts).
 * Endpoints and headers mirror the JioTV 7.1.8 app. Tokens are kept in
 * EncryptedSharedPreferences; only the signed-in device uses them.
 */
public final class JioApi {
    private JioApi() { }

    public static final String DEVICE_LIMIT = "device_limit";

    private static final String SESSION_PREFS = "jio_session";
    private static final String APP_KEY = "NzNiMDhlYzQyNjJm";
    private static final String APP_NAME = "RJIL_JioTV";
    private static final String USER_GROUP = "tvYR7NSNn7rymo3F";
    private static final String OS_VERSION = "11";

    private static final String LOGIN_BASE = "https://jiotvapi.media.jio.com/userservice/apis/";
    private static final String LISTS_BASE = "https://jiotvapi.cdn.jio.com/apis/";
    private static final String PLAYBACK_BASE = "https://jiotvapi.media.jio.com/playback/apis/";
    private static final String TOKENS_BASE = "https://auth.media.jio.com/tokenservice/apis/";
    private static final String SESSION_BASE = "https://tv.media.jio.com/apis/";

    private static final MediaType JSON_TYPE = MediaType.parse("application/json; charset=utf-8");
    private static final MediaType FORM_TYPE = MediaType.parse("application/x-www-form-urlencoded");

    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .build();
    private static final OkHttpClient LOGOUT_HTTP = new OkHttpClient.Builder()
            .connectTimeout(6, TimeUnit.SECONDS)
            .readTimeout(6, TimeUnit.SECONDS)
            .build();

    private static volatile SharedPreferences prefs;

    public static final class JioException extends Exception {
        public JioException(String message) { super(message); }
    }

    public static final class Play {
        public final String url;
        public final boolean dash;
        public final String license;
        public Play(String url, boolean dash, String license) {
            this.url = url == null ? "" : url;
            this.dash = dash;
            this.license = license == null ? "" : license;
        }
    }

    /** One entry of Jio's mobile channel list. */
    public static final class JioChannel {
        public final String id, name, logo;
        public final int langId, catId, order;
        public final boolean hd, premium;
        JioChannel(String id, String name, String logo, int langId, int catId, int order, boolean hd, boolean premium) {
            this.id = id;
            this.name = name;
            this.logo = logo;
            this.langId = langId;
            this.catId = catId;
            this.order = order;
            this.hd = hd;
            this.premium = premium;
        }
    }

    private static final class Resp {
        final int code;
        final String text;
        Resp(int code, String text) { this.code = code; this.text = text == null ? "" : text; }
        boolean ok() { return code >= 200 && code <= 299; }
    }

    // ------------------------------------------------------------------ session storage

    private static SharedPreferences prefs(Context ctx) {
        SharedPreferences p = prefs;
        if (p != null) return p;
        synchronized (JioApi.class) {
            if (prefs != null) return prefs;
            Context app = ctx.getApplicationContext();
            SharedPreferences opened = null;
            try {
                String alias = MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC);
                opened = EncryptedSharedPreferences.create(SESSION_PREFS, alias, app,
                        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM);
            } catch (Exception ignored) {
                opened = null;
            }
            // If the keystore is unavailable, keep the session usable for this install
            // instead of crashing; the values still live in app-private storage.
            if (opened == null) opened = app.getSharedPreferences(SESSION_PREFS + "_fallback", Context.MODE_PRIVATE);
            prefs = opened;
            return prefs;
        }
    }

    public static void init(Context ctx) { prefs(ctx); }

    private static String get(Context c, String key) {
        try { return prefs(c).getString(key, ""); } catch (Exception e) { return ""; }
    }

    private static SharedPreferences.Editor edit(Context c) { return prefs(c).edit(); }

    public static boolean loggedIn(Context c) { return !get(c, "sso").isEmpty(); }

    /** Read one session value (used by the repository before clearing the session). */
    public static String sessionValue(Context c, String key) { return get(c, key); }

    public static String deviceId(Context c) {
        String d = get(c, "deviceId");
        if (!d.isEmpty()) return d;
        StringBuilder b = new StringBuilder();
        java.util.Random rnd = new java.util.Random();
        for (int i = 0; i < 16; i++) b.append(Integer.toHexString(rnd.nextInt(16)));
        d = b.toString();
        edit(c).putString("deviceId", d).apply();
        return d;
    }

    public static void setAuth(Context c, String auth) { edit(c).putString("auth", auth == null ? "" : auth).apply(); }

    /** Local sign-out: drops the tokens but keeps the device id so Jio still recognises this phone. */
    public static void clearSession(Context c) {
        SharedPreferences.Editor ed = edit(c);
        ed.remove("sso").remove("auth").remove("refresh");
        clearPending(ed);
        ed.apply();
    }

    public static boolean hasPendingLimit(Context c) { return !get(c, "temp").isEmpty(); }

    private static void clearPending(SharedPreferences.Editor ed) {
        ed.remove("temp").remove("tempLb").remove("tempUnique").remove("tempSub").remove("tempUid");
    }

    // ------------------------------------------------------------------ endpoints

    /** Debug builds may point the client at a local test server via jio_endpoints.properties. */
    private static String base(Context c, String key, String real) {
        if (BuildConfig.DEBUG) {
            try {
                File dir = c.getExternalFilesDir(null);
                File f = dir == null ? null : new File(dir, "jio_endpoints.properties");
                if (f != null && f.isFile()) {
                    Properties p = new Properties();
                    try (FileInputStream in = new FileInputStream(f)) { p.load(in); }
                    String v = p.getProperty(key, "").trim();
                    if (v.startsWith("http://") || v.startsWith("https://")) return v.endsWith("/") ? v : v + "/";
                }
            } catch (Exception ignored) { }
        }
        return real;
    }

    private static Map<String, String> headers(String... kv) {
        Map<String, String> h = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) h.put(kv[i], kv[i + 1]);
        return h;
    }

    private static Resp call(String url, String method, Map<String, String> headers, String body, OkHttpClient client) throws IOException {
        Request.Builder rb = new Request.Builder().url(url);
        boolean hasUa = false;
        if (headers != null) {
            for (Map.Entry<String, String> e : headers.entrySet()) {
                if (e.getKey() == null || e.getValue() == null) continue;
                if (e.getKey().equalsIgnoreCase("User-Agent")) hasUa = true;
                try { rb.header(e.getKey(), e.getValue()); } catch (Exception ignored) { }
            }
        }
        if (!hasUa) rb.header("User-Agent", "okhttp/4.12.0");
        if ("POST".equals(method)) {
            String ct = null;
            if (headers != null) for (Map.Entry<String, String> e : headers.entrySet()) if ("Content-Type".equalsIgnoreCase(e.getKey())) ct = e.getValue();
            MediaType type = ct != null && ct.toLowerCase(Locale.ROOT).contains("form") ? FORM_TYPE : JSON_TYPE;
            rb.post(RequestBody.create(body == null ? "" : body, type));
        } else {
            rb.get();
        }
        try (Response r = client.newCall(rb.build()).execute()) {
            String text = r.body() == null ? "" : r.body().string();
            return new Resp(r.code(), text);
        }
    }

    private static String b64(String value) {
        return Base64.encodeToString(value.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
    }

    private static String clip(String s, int max) {
        String t = s == null ? "" : s.replaceAll("\\s+", " ").trim();
        return t.length() <= max ? t : t.substring(0, max);
    }

    private static String friendly(Exception e) {
        if (e == null) return "Something went wrong";
        String m = e.getMessage();
        if (m == null || m.trim().isEmpty()) m = e.getClass().getSimpleName();
        if (e instanceof JioException) return m;
        return "Network error: " + m;
    }

    private static Map<String, String> loginHeaders(Context c) {
        return headers(
                "Content-Type", "application/json", "os", "android", "devicetype", "phone",
                "appName", APP_NAME, "appkey", APP_KEY, "deviceId", deviceId(c),
                "versionCode", "424", "x-platform", "androidmobile", "osVersion", OS_VERSION);
    }

    private static final Map<String, String> LIST_HEADERS = headers(
            "usergroup", USER_GROUP, "usertype", "jio", "appkey", APP_KEY, "devicetype", "phone",
            "os", "android", "deviceId", "55a8a2b6299fb995", "appversioncode", "404",
            "appversion", "7.1.7.P.20260225.1", "lbcookie", "1");

    // ------------------------------------------------------------------ login

    /** "What failed (HTTP code): message" using Jio's own message field when the body is JSON. */
    private static String httpFailure(String what, Resp r) {
        String msg = "";
        try {
            JSONObject o = new JSONObject(r.text);
            msg = o.optString("message", o.optString("error", ""));
        } catch (Exception ignored) { }
        if (msg.trim().isEmpty()) msg = clip(r.text, 160);
        return what + " (" + r.code + "): " + clip(msg, 160);
    }

    /** Returns null on success, otherwise a message for the user. Blocking: call off the main thread. */
    public static String sendOtpSync(Context c, String phone) {
        try {
            String body = new JSONObject().put("number", b64("+91" + phone)).toString();
            Resp r = call(base(c, "login", LOGIN_BASE) + "v1/loginotp/send", "POST", loginHeaders(c), body, HTTP);
            return r.ok() ? null : httpFailure("Send OTP failed", r);
        } catch (Exception e) {
            return friendly(e);
        }
    }

    /** Returns null on success, {@link #DEVICE_LIMIT} when the account is on too many devices, or a message. */
    public static String verifyOtpSync(Context c, String phone, String otp) {
        try {
            JSONObject platform = new JSONObject().put("name", "android");
            JSONObject info = new JSONObject().put("type", "android").put("platform", platform).put("androidId", deviceId(c));
            String model = (Build.MANUFACTURER + " " + Build.MODEL).trim();
            JSONObject deviceInfo = new JSONObject()
                    .put("consumptionDeviceName", model.isEmpty() ? "Android Phone" : model)
                    .put("info", info);
            String body = new JSONObject()
                    .put("number", b64("+91" + phone))
                    .put("otp", otp)
                    .put("deviceInfo", deviceInfo)
                    .toString();
            Resp r = call(base(c, "login", LOGIN_BASE) + "v2/loginotp/verify", "POST", loginHeaders(c), body, HTTP);
            if (!r.ok()) return httpFailure("Verify failed", r);
            JSONObject root = new JSONObject(r.text);
            JSONObject d = root.optJSONObject("data");
            if (d == null) d = root;
            JSONObject sa = d.optJSONObject("sessionAttributes");
            JSONObject user = sa == null ? null : sa.optJSONObject("user");
            String temp = d.optString("tempToken", "");
            if (!temp.isEmpty()) {
                // Device limit: keep what the app keeps so "log out other devices" can finish this sign-in.
                edit(c).putString("temp", temp)
                        .putString("tempLb", d.optString("lbCookie", ""))
                        .putString("tempUnique", user == null ? "" : user.optString("unique", ""))
                        .putString("tempSub", user == null ? "" : user.optString("subscriberId", ""))
                        .putString("tempUid", user == null ? "" : user.optString("uid", ""))
                        .apply();
                return DEVICE_LIMIT;
            }
            String sso = d.optString("ssoToken", "");
            if (sso.isEmpty() || user == null) return "Unexpected login response: " + clip(r.text, 160);
            SharedPreferences.Editor ed = edit(c);
            clearPending(ed);
            ed.putString("sso", sso)
                    .putString("auth", d.optString("authToken", ""))
                    .putString("refresh", d.optString("refreshToken", ""))
                    .putString("lb", d.optString("lbCookie", ""))
                    .putString("uniqueId", user.optString("unique", ""))
                    .putString("subscriberId", user.optString("subscriberId", ""))
                    .putString("uid", user.optString("uid", ""))
                    .apply();
            return null;
        } catch (Exception e) {
            return friendly(e);
        }
    }

    /** Device limit: logs the account out of every device (the JioTV app's own step). null = signed in. */
    public static String expireAllUsersSync(Context c) {
        String temp = get(c, "temp");
        if (temp.isEmpty()) return "That sign-in expired. Go back and request a new code.";
        try {
            String body = new JSONObject().put("appName", APP_NAME).put("deviceId", deviceId(c)).toString();
            Resp r = call(base(c, "tokens", TOKENS_BASE) + "v2/expireallusers", "POST",
                    headers("Content-Type", "application/json", "x-platform", "androidmobile", "temptoken", temp), body, HTTP);
            JSONObject root;
            try {
                root = new JSONObject(r.text);
            } catch (Exception e) {
                return "Unexpected reply from Jio (" + r.code + ").";
            }
            JSONObject d = root.optJSONObject("data");
            if (d == null) d = root;
            String sso = d.optString("ssoToken", "");
            String auth = d.optString("authToken", "");
            if (!r.ok() || sso.isEmpty() || auth.isEmpty()) {
                String m = root.optString("message", "");
                return clip(m.isEmpty() ? "Could not log out the other devices (" + r.code + ")." : m, 120);
            }
            String unique = get(c, "tempUnique"), sub = get(c, "tempSub"), uid = get(c, "tempUid"), lb = get(c, "tempLb");
            SharedPreferences.Editor ed = edit(c);
            clearPending(ed);
            if (unique.isEmpty() || sub.isEmpty()) {
                ed.apply();
                return "Other devices were logged out. Send a new code to sign in.";
            }
            ed.putString("sso", sso).putString("auth", auth)
                    .putString("refresh", d.optString("refreshToken", ""))
                    .putString("lb", lb).putString("uniqueId", unique)
                    .putString("subscriberId", sub).putString("uid", uid).apply();
            return null;
        } catch (Exception e) {
            return friendly(e);
        }
    }

    /** Tells Jio this phone is signed out so it stops counting against the device limit. Best effort. */
    public static void logoutRemoteSync(Context c) {
        logoutRemoteSync(c, get(c, "sso"), get(c, "auth"), get(c, "refresh"), get(c, "uniqueId"));
    }

    /** Same as {@link #logoutRemoteSync(Context)} using explicit tokens captured before the local sign-out. */
    public static void logoutRemoteSync(Context c, String sso, String auth, String refresh, String uniqueId) {
        if (refresh == null || refresh.isEmpty()) return;
        try {
            String body = new JSONObject().put("appName", APP_NAME).put("deviceId", deviceId(c)).put("refreshToken", refresh).toString();
            call(base(c, "tokens", TOKENS_BASE) + "v1/logout", "POST",
                    headers("Content-Type", "application/json", "accesstoken", auth == null ? "" : auth,
                            "ssotoken", sso == null ? "" : sso, "devicetype", "phone", "versionCode", "424",
                            "os", "android", "uniqueId", uniqueId == null ? "" : uniqueId),
                    body, LOGOUT_HTTP);
        } catch (Exception ignored) { }
    }

    private static synchronized boolean refreshAuth(Context c, String stale) {
        String current = get(c, "auth");
        if (!current.equals(stale)) return true;
        String refresh = get(c, "refresh");
        if (refresh.isEmpty()) return false;
        try {
            String body = new JSONObject().put("appName", APP_NAME).put("deviceId", deviceId(c)).put("refreshToken", refresh).toString();
            Resp r = call(base(c, "tokens", TOKENS_BASE) + "v2/refreshtoken", "POST",
                    headers("Content-Type", "application/json", "accesstoken", current, "devicetype", "phone",
                            "versionCode", "424", "os", "android", "uniqueId", get(c, "uniqueId")), body, HTTP);
            if (!r.ok()) return false;
            JSONObject root = new JSONObject(r.text);
            JSONObject d = root.optJSONObject("data");
            if (d == null) d = root;
            String auth = d.optString("authToken", "");
            if (auth.isEmpty()) return false;
            setAuth(c, auth);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    // ------------------------------------------------------------------ API

    /** Headers the JioTV app sends on playback calls and on every HLS segment request. */
    public static Map<String, String> authHeaders(Context c, String channelId, int srno) {
        String lb = get(c, "lb");
        Map<String, String> h = new LinkedHashMap<>();
        h.put("uniqueId", get(c, "uniqueId"));
        h.put("ssotoken", get(c, "sso"));
        h.put("accesstoken", get(c, "auth"));
        h.put("subscriberId", get(c, "subscriberId"));
        h.put("deviceId", deviceId(c));
        h.put("userId", get(c, "uid"));
        h.put("os", "android");
        h.put("devicetype", "phone");
        h.put("appkey", APP_KEY);
        h.put("appName", APP_NAME);
        h.put("versioncode", "424");
        h.put("versionCode", "424");
        h.put("osVersion", OS_VERSION);
        h.put("x-platform", "android");
        h.put("usergroup", USER_GROUP);
        h.put("lbcookie", lb.isEmpty() ? "1" : lb);
        h.put("channelid", channelId == null ? "0" : channelId);
        h.put("srno", String.valueOf(srno));
        h.put("crmid", get(c, "subscriberId"));
        return h;
    }

    private static Map<String, String> sdkHeaders(Context c, String channelId, String sid) {
        String lb = get(c, "lb");
        String sub = get(c, "subscriberId");
        Map<String, String> h = new LinkedHashMap<>();
        h.put("appkey", APP_KEY);
        h.put("devicetype", "phone");
        h.put("os", "android");
        h.put("deviceId", deviceId(c));
        h.put("versionCode", "424");
        h.put("osVersion", OS_VERSION);
        h.put("isott", "false");
        h.put("dm", (Build.MANUFACTURER + " " + Build.MODEL).trim());
        h.put("x-platform", "android_mobile");
        h.put("uniqueId", get(c, "uniqueId"));
        h.put("usergroup", USER_GROUP);
        h.put("languageId", "6");
        h.put("userId", sub);
        h.put("sid", sid);
        h.put("crmid", sub);
        h.put("channel_id", channelId);
        h.put("langid", "");
        h.put("camid", "");
        h.put("accesstoken", get(c, "auth"));
        h.put("ssotoken", get(c, "sso"));
        h.put("subscriberId", sub);
        h.put("lbcookie", lb.isEmpty() ? "1" : lb);
        return h;
    }

    /** The real app calls this after sign-in/launch; it registers the session server-side before any playback. */
    public static void beginSession(Context c) {
        String[] allowed = {"uniqueId", "ssotoken", "accesstoken", "deviceId", "os", "devicetype", "appkey",
                "appName", "versioncode", "x-platform", "usergroup", "lbcookie", "channelid", "srno"};
        try {
            String url = base(c, "session", SESSION_BASE) + "v3.0/beginsession/begin?langId=6";
            String stale = get(c, "auth");
            Resp r = call(url, "GET", subset(authHeaders(c, "0", 0), allowed), null, HTTP);
            if (r.code == 419 && refreshAuth(c, stale)) call(url, "GET", subset(authHeaders(c, "0", 0), allowed), null, HTTP);
        } catch (Exception ignored) { }
    }

    private static Map<String, String> subset(Map<String, String> src, String[] keys) {
        Map<String, String> out = new LinkedHashMap<>();
        for (String k : keys) { String v = src.get(k); if (v != null) out.put(k, v); }
        return out;
    }

    private static String uuid() {
        java.util.UUID u = java.util.UUID.randomUUID();
        return u.toString();
    }

    private static boolean truthy(Object v) {
        if (v == null || v == JSONObject.NULL) return false;
        if (v instanceof Boolean) return (Boolean) v;
        if (v instanceof Number) return ((Number) v).doubleValue() != 0;
        String s = String.valueOf(v).trim().toLowerCase(Locale.ROOT);
        return s.equals("1") || s.equals("true") || s.equals("yes");
    }

    /** Jio's mobile channel list (every channel, before checking which ones the plan includes). */
    public static List<JioChannel> channels(Context c) throws JioException {
        try {
            String url = base(c, "lists", LISTS_BASE)
                    + "v3.1/getMobileChannelList/get/?langId=6&os=android&devicetype=phone&usertype=jio&version=404";
            Resp r = call(url, "GET", LIST_HEADERS, null, HTTP);
            if (!r.ok()) throw new JioException("HTTP " + r.code + ": " + clip(r.text, 120));
            JSONObject root = new JSONObject(r.text);
            JSONArray arr = root.optJSONArray("result");
            if (arr == null) throw new JioException("No channel list in response");
            List<JioChannel> out = new ArrayList<>();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject x = arr.optJSONObject(i);
                if (x == null) continue;
                Object cid = x.opt("channel_id");
                if (cid == null || cid == JSONObject.NULL || String.valueOf(cid).trim().isEmpty()) continue;
                if (truthy(x.opt("isHidden"))) continue;
                String id = String.valueOf(cid).trim();
                if (id.endsWith(".0")) id = id.substring(0, id.length() - 2);
                String logo = x.optString("logoUrl", "");
                if (!logo.isEmpty() && !logo.startsWith("http")) logo = "https://jiotv.catchup.cdn.jio.com/dare_images/images/" + logo;
                int order = 1000000000;
                if (x.has("channel_order") && !x.isNull("channel_order")) {
                    Object o = x.opt("channel_order");
                    if (o instanceof Number) order = ((Number) o).intValue();
                    else { try { order = (int) Double.parseDouble(String.valueOf(o)); } catch (Exception ignored) { } }
                }
                out.add(new JioChannel(id, x.optString("channel_name", ""), logo,
                        x.optInt("channelLanguageId", 0), x.optInt("channelCategoryId", 0), order,
                        truthy(x.opt("isHD")), truthy(x.opt("is_premium"))));
            }
            Collections.sort(out, (a, b) -> Integer.compare(a.order, b.order));
            return out;
        } catch (JioException e) {
            throw e;
        } catch (Exception e) {
            throw new JioException(friendly(e));
        }
    }

    /**
     * Stream URL for a channel. [programSrno] may be empty when no programme guide entry is known.
     * Refreshes the access token once on HTTP 419 (expired access token).
     */
    public static Play streamUrl(Context c, String channelId, String programSrno, String showtime) throws JioException {
        if (!loggedIn(c)) throw new JioException("Sign in to Jio from Settings, Account.");
        String srno = programSrno == null ? "" : programSrno.trim();
        if (srno.isEmpty()) srno = "0";
        String show = showtime == null ? "" : showtime.replace(":", "").trim();
        if (show.isEmpty()) show = "000000";
        StringBuilder form = new StringBuilder();
        form.append("stream_type=Seek");
        form.append("&channel_id=").append(enc(channelId));
        form.append("&programId=").append(enc(srno));
        form.append("&showtime=").append(enc(show));
        String streamSrno = srno.length() > 6 ? "20" + srno.substring(0, srno.length() - 6) : "20";
        form.append("&srno=").append(enc(streamSrno));
        form.append("&begin=&end=");
        String url = base(c, "playback", PLAYBACK_BASE) + "v1.1/geturl?langId=6";
        try {
            String stale = get(c, "auth");
            Resp r = go(url, c, channelId, form.toString());
            if (r.code == 419 && refreshAuth(c, stale)) r = go(url, c, channelId, form.toString());
            if (!r.ok()) throw new JioException("Playback HTTP " + r.code + ": " + clip(r.text, 120));
            JSONObject j = new JSONObject(r.text);
            JSONObject mpd = j.optJSONObject("mpd");
            String result = j.optString("result", "");
            if (result.isEmpty() && mpd != null) result = mpd.optString("result", "");
            if (result.isEmpty()) {
                throw new JioException("No stream URL (code " + j.optString("code", "?") + ": " + j.optString("message", "") + ")");
            }
            boolean dash = result.split("\\?")[0].toLowerCase(Locale.ROOT).endsWith(".mpd");
            String license = mpd == null ? "" : mpd.optString("key", "");
            if (dash && license.isEmpty()) throw new JioException("DASH stream without licence URL");
            return new Play(result, dash, license);
        } catch (JioException e) {
            throw e;
        } catch (Exception e) {
            throw new JioException(friendly(e));
        }
    }

    private static Resp go(String url, Context c, String channelId, String form) throws IOException {
        Map<String, String> h = sdkHeaders(c, channelId, uuid());
        h.put("Content-Type", "application/x-www-form-urlencoded");
        return call(url, "POST", h, form, HTTP);
    }

    private static String enc(String s) {
        try { return java.net.URLEncoder.encode(s == null ? "" : s, "UTF-8"); } catch (Exception e) { return ""; }
    }
}
