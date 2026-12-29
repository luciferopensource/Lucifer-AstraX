package com.luciferopensource.iptv.player;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * LAN-only Watch Together host relay for the phone.
 * Mirrors the desktop / webOS helper relay contract (/api/party/join, /state, /leave):
 * the host is authoritative for media identity, position and pause state; guests only
 * poll their token's state. Stream URLs, headers and tokens never leave the device.
 */
public final class PartyHost {
    public static final int MAX_GUESTS = 15;
    private static final int MAX_BODY = 8192;
    private static final SecureRandom RNG = new SecureRandom();

    public static final class Room {
        public final String code, room, host, ip, addr;
        public final int port;
        Room(String code, String room, String host, String ip, int port) {
            this.code = code; this.room = room; this.host = host; this.ip = ip; this.port = port;
            this.addr = ip + ":" + port;
        }
    }

    private static final class Guest {
        final String token, name;
        final long joinedAt;
        volatile long lastSeen;
        Guest(String token, String name) { this.token = token; this.name = name; this.joinedAt = System.currentTimeMillis(); this.lastSeen = this.joinedAt; }
    }

    private ServerSocket server;
    private Thread acceptThread;
    private volatile boolean running;
    private volatile Room room;
    private final Map<String, Guest> guests = new ConcurrentHashMap<>();
    private final List<JSONObject> controls = new ArrayList<>();
    private final List<JSONObject> reactions = new ArrayList<>();
    private int seq = 1;
    private static final java.util.Set<String> EMOJIS = new HashSet<>(Arrays.asList("\u2764\uFE0F", "\uD83D\uDE02", "\uD83D\uDD25", "\uD83D\uDC4F", "\uD83D\uDE2E", "\uD83D\uDE0D", "\uD83C\uDF89", "\uD83D\uDC4D"));
    private volatile JSONObject state = new JSONObject();
    private volatile long updatedAt;

    public synchronized Room start(String hostName) throws Exception {
        stop();
        ServerSocket ss = new ServerSocket();
        ss.setReuseAddress(true);
        ss.bind(new InetSocketAddress(0));
        server = ss;
        running = true;
        String code = String.format(Locale.US, "%06d", RNG.nextInt(1000000));
        String rid = randomHex(8);
        String ip = lanIpv4();
        room = new Room(code, rid, hostName == null || hostName.trim().isEmpty() ? "Phone" : hostName.trim(), ip, ss.getLocalPort());
        guests.clear();
        synchronized (this) { controls.clear(); reactions.clear(); seq = 1; }
        updatedAt = System.currentTimeMillis();
        try {
            state = new JSONObject()
                    .put("name", "").put("id", "").put("tvgId", "")
                    .put("live", false).put("position", 0.0).put("paused", false)
                    .put("duration", 0.0).put("time", updatedAt);
        } catch (Exception ignored) { }
        acceptThread = new Thread(this::acceptLoop, "lucifer-party-host");
        acceptThread.setDaemon(true);
        acceptThread.start();
        return room;
    }

    public Room room() { return room; }
    public boolean isRunning() { return running; }

    public synchronized void stop() {
        running = false;
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        server = null;
        Thread t = acceptThread; acceptThread = null;
        if (t != null) { try { t.join(350); } catch (Exception ignored) { } }
        guests.clear();
        synchronized (this) { controls.clear(); reactions.clear(); }
        room = null;
    }

    /** Called by the host player as playback advances; guests poll this snapshot. */
    public void sync(String mediaName, String id, boolean live, double positionSec, boolean paused, double durationSec) {
        if (!running || room == null) return;
        long now = System.currentTimeMillis();
        try {
            state = new JSONObject()
                    .put("name", mediaName == null ? "" : mediaName)
                    .put("id", id == null ? "" : id)
                    .put("tvgId", "")
                    .put("live", live)
                    .put("position", Math.max(0.0, positionSec))
                    .put("paused", paused)
                    .put("duration", Math.max(0.0, durationSec))
                    .put("time", now);
            updatedAt = now;
        } catch (Exception ignored) { }
        pruneGuests(now);
    }

    public int participants() {
        pruneGuests(System.currentTimeMillis());
        return 1 + guests.size();
    }

    public List<String> guestNames() {
        pruneGuests(System.currentTimeMillis());
        List<String> out = new ArrayList<>();
        for (Guest g : guests.values()) out.add(g.name);
        return out;
    }

    /** Host drains queued guest remote actions (play / pause / toggle / seek / seekRel). */
    public synchronized List<JSONObject> takeControls() {
        List<JSONObject> out = new ArrayList<>(controls);
        controls.clear();
        return out;
    }

    /** Recent guest reactions (last 20s), oldest first. */
    public synchronized List<JSONObject> recentReactions() {
        pruneReactions(System.currentTimeMillis());
        return new ArrayList<>(reactions);
    }

    private void pruneReactions(long now) {
        for (int i = reactions.size() - 1; i >= 0; i--) {
            try {
                if (now - reactions.get(i).optLong("at", 0L) > 20000L) reactions.remove(i);
            } catch (Exception ignored) { reactions.remove(i); }
        }
    }

    private Guest identify(String tokenRaw, long now) {
        String token = cleanToken(tokenRaw);
        if (token.isEmpty()) return null;
        Guest g = guests.get(token);
        if (g != null) g.lastSeen = now;
        return g;
    }

    /** Adds a guest reaction (allow-listed emoji) and returns {ok, reaction} or an error. */
    public synchronized JSONObject react(String tokenRaw, String emojiRaw) {
        Room rm = room;
        if (!running || rm == null) return err("no_party");
        long now = System.currentTimeMillis();
        Guest g = identify(tokenRaw, now);
        if (g == null) return err("unauthorized");
        String emoji = emojiRaw == null ? "" : emojiRaw.trim();
        if (!EMOJIS.contains(emoji)) return err("bad_emoji");
        try {
            JSONObject r = new JSONObject().put("id", seq++).put("emoji", emoji).put("name", g.name).put("at", now);
            reactions.add(r);
            if (reactions.size() > 40) reactions.remove(0);
            return new JSONObject().put("ok", true).put("reaction", r);
        } catch (Exception e) { return err("bad_request"); }
    }

    /** Queues a guest remote action for the host player. Accepts play, pause, toggle, seek, seekRel. */
    public synchronized JSONObject control(String tokenRaw, JSONObject body) {
        Room rm = room;
        if (!running || rm == null) return err("no_party");
        long now = System.currentTimeMillis();
        Guest g = identify(tokenRaw, now);
        if (g == null) return err("unauthorized");
        String action = body == null ? "" : body.optString("action", "").trim();
        if (!("play".equals(action) || "pause".equals(action) || "toggle".equals(action) || "seek".equals(action) || "seekRel".equals(action))) return err("bad_action");
        double value = 0.0;
        if ("seek".equals(action) || "seekRel".equals(action)) {
            double raw = "seek".equals(action) ? body.optDouble("positionSec", Double.NaN) : body.optDouble("deltaSec", Double.NaN);
            if (Double.isNaN(raw) || Double.isInfinite(raw)) return err("bad_position");
            value = Math.max(-86400.0, Math.min(86400.0, raw));
        }
        try {
            JSONObject c = new JSONObject().put("id", seq++).put("action", action).put("value", value).put("from", g.name).put("at", now);
            controls.add(c);
            if (controls.size() > 40) controls.remove(0);
            return new JSONObject().put("ok", true).put("control", c);
        } catch (Exception e) { return err("bad_request"); }
    }

    private static JSONObject err(String code) {
        try { return new JSONObject().put("ok", false).put("error", code); } catch (Exception e) { return new JSONObject(); }
    }

    private void pruneGuests(long now) {
        for (Map.Entry<String, Guest> e : guests.entrySet()) {
            Guest g = e.getValue();
            if (now - g.lastSeen > 20000L) guests.remove(e.getKey(), g);
        }
    }

    private void acceptLoop() {
        ServerSocket ss = server;
        while (running && ss != null && !ss.isClosed()) {
            try {
                Socket s = ss.accept();
                Thread t = new Thread(() -> handle(s), "lucifer-party-http");
                t.setDaemon(true);
                t.start();
            } catch (Exception e) {
                if (!running) break;
            }
        }
    }

    private void handle(Socket sock) {
        try {
            sock.setSoTimeout(6000);
            InputStream in = sock.getInputStream();
            OutputStream out = sock.getOutputStream();
            String head = readHead(in);
            if (head == null) return;
            String[] lines = head.split("\r\n");
            if (lines.length == 0) return;
            String[] first = lines[0].split(" ");
            if (first.length < 2) return;
            String method = first[0].toUpperCase(Locale.ROOT);
            String target = first[1];
            int q = target.indexOf('?');
            String path = q >= 0 ? target.substring(0, q) : target;
            String query = q >= 0 ? target.substring(q + 1) : "";
            int contentLength = 0;
            for (int i = 1; i < lines.length; i++) {
                int c = lines[i].indexOf(':');
                if (c > 0 && lines[i].substring(0, c).trim().equalsIgnoreCase("content-length")) {
                    try { contentLength = Math.max(0, Math.min(MAX_BODY, Integer.parseInt(lines[i].substring(c + 1).trim()))); } catch (Exception ignored) { }
                }
            }
            String body = "";
            if (contentLength > 0) {
                byte[] buf = new byte[contentLength];
                int got = 0;
                while (got < contentLength) {
                    int n = in.read(buf, got, contentLength - got);
                    if (n < 0) break;
                    got += n;
                }
                body = new String(buf, 0, got, StandardCharsets.UTF_8);
            }
            if ("OPTIONS".equals(method)) {
                reply(out, 204, null, null);
                return;
            }
            if ("POST".equals(method) && "/api/party/join".equals(path)) {
                JSONObject b = safeJson(body);
                JSONObject r = join(b);
                reply(out, r.optBoolean("ok") ? 200 : ("no_party".equals(r.optString("error")) ? 404 : ("wrong_code".equals(r.optString("error")) ? 403 : 400)), r, null);
                return;
            }
            if ("GET".equals(method) && "/api/party/state".equals(path)) {
                String token = queryParam(query, "token");
                JSONObject r = guestState(token);
                reply(out, r.optBoolean("ok") ? 200 : ("no_party".equals(r.optString("error")) ? 404 : 401), r, null);
                return;
            }
            if ("POST".equals(method) && "/api/party/leave".equals(path)) {
                JSONObject b = safeJson(body);
                String token = b.optString("token", "");
                if (!token.isEmpty()) guests.remove(token);
                reply(out, 200, new JSONObject().put("ok", true), null);
                return;
            }
            if ("POST".equals(method) && "/api/party/react".equals(path)) {
                JSONObject b = safeJson(body);
                JSONObject r = react(b.optString("token", ""), b.optString("emoji", ""));
                int code = r.optBoolean("ok") ? 200 : ("unauthorized".equals(r.optString("error")) ? 401 : ("no_party".equals(r.optString("error")) ? 404 : 400));
                reply(out, code, r, null);
                return;
            }
            if ("POST".equals(method) && "/api/party/control".equals(path)) {
                JSONObject b = safeJson(body);
                JSONObject r = control(b.optString("token", ""), b);
                int code = r.optBoolean("ok") ? 200 : ("unauthorized".equals(r.optString("error")) ? 401 : ("no_party".equals(r.optString("error")) ? 404 : 400));
                reply(out, code, r, null);
                return;
            }
            if ("GET".equals(method) && "/api/hello".equals(path)) {
                Room rm = room;
                JSONObject tv = new JSONObject().put("name", rm == null ? "Phone" : rm.host).put("platform", "phone").put("version", "party");
                reply(out, 200, new JSONObject().put("ok", true).put("service", "lucifer-party").put("tv", tv), null);
                return;
            }
            reply(out, 404, new JSONObject().put("ok", false).put("error", "not_found"), null);
        } catch (Exception ignored) {
        } finally {
            try { sock.close(); } catch (Exception ignored) { }
        }
    }

    private synchronized JSONObject join(JSONObject b) throws Exception {
        Room rm = room;
        if (!running || rm == null) return new JSONObject().put("ok", false).put("error", "no_party");
        pruneGuests(System.currentTimeMillis());
        String given = b == null ? "" : b.optString("code", "").replaceAll("\\D", "");
        if (given.length() > 6) given = given.substring(0, 6);
        byte[] a = given.getBytes(StandardCharsets.UTF_8), c = rm.code.getBytes(StandardCharsets.UTF_8);
        if (a.length != c.length || !MessageDigest.isEqual(a, c)) return new JSONObject().put("ok", false).put("error", "wrong_code");
        if (guests.size() >= MAX_GUESTS) return new JSONObject().put("ok", false).put("error", "room_full");
        String name = cleanName(b == null ? "" : b.optString("name", ""), "Guest");
        String token = randomHex(16);
        guests.put(token, new Guest(token, name));
        return new JSONObject().put("ok", true).put("token", token).put("room", rm.room).put("host", rm.host).put("addr", rm.addr);
    }

    private JSONObject guestState(String tokenRaw) throws Exception {
        Room rm = room;
        if (!running || rm == null) return new JSONObject().put("ok", false).put("error", "no_party");
        String token = cleanToken(tokenRaw);
        if (token.isEmpty()) return new JSONObject().put("ok", false).put("error", "unauthorized");
        Guest g = guests.get(token);
        if (g == null) return new JSONObject().put("ok", false).put("error", "unauthorized");
        long now = System.currentTimeMillis();
        g.lastSeen = now;
        pruneGuests(now);
        return new JSONObject().put("ok", true)
                .put("state", state)
                .put("room", rm.room)
                .put("host", rm.host)
                .put("participants", 1 + guests.size())
                .put("reactions", new JSONArray(recentReactions()))
                .put("serverTime", now);
    }

    private static void reply(OutputStream out, int code, JSONObject body, String extraType) throws Exception {
        byte[] bytes = body == null ? new byte[0] : body.toString().getBytes(StandardCharsets.UTF_8);
        String reason = code == 200 ? "OK" : code == 204 ? "No Content" : code == 400 ? "Bad Request" : code == 401 ? "Unauthorized" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : "OK";
        StringBuilder h = new StringBuilder();
        h.append("HTTP/1.1 ").append(code).append(' ').append(reason).append("\r\n");
        h.append("Access-Control-Allow-Origin: *\r\n");
        h.append("Access-Control-Allow-Headers: Content-Type\r\n");
        h.append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
        h.append("Access-Control-Max-Age: 600\r\n");
        h.append("Cache-Control: no-store\r\n");
        h.append("Connection: close\r\n");
        if (code != 204) {
            h.append("Content-Type: ").append(extraType == null ? "application/json; charset=utf-8" : extraType).append("\r\n");
            h.append("Content-Length: ").append(bytes.length).append("\r\n");
        }
        h.append("\r\n");
        out.write(h.toString().getBytes(StandardCharsets.US_ASCII));
        if (code != 204 && bytes.length > 0) out.write(bytes);
        out.flush();
    }

    private static String readHead(InputStream in) throws Exception {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int state = 0, b;
        while ((b = in.read()) >= 0) {
            buf.write(b);
            if (buf.size() > 16384) return null;
            if ((state == 0 || state == 2) && b == '\r') state++;
            else if ((state == 1 || state == 3) && b == '\n') state++;
            else state = (b == '\r') ? 1 : 0;
            if (state == 4) break;
        }
        return state == 4 ? new String(buf.toByteArray(), StandardCharsets.ISO_8859_1) : null;
    }

    private static JSONObject safeJson(String s) {
        try { return new JSONObject(s == null || s.isEmpty() ? "{}" : s); } catch (Exception e) { return new JSONObject(); }
    }

    private static String queryParam(String query, String key) {
        if (query == null || query.isEmpty()) return "";
        for (String part : query.split("&")) {
            int e = part.indexOf('=');
            String k = e >= 0 ? part.substring(0, e) : part;
            if (!k.equals(key)) continue;
            String v = e >= 0 ? part.substring(e + 1) : "";
            try { return java.net.URLDecoder.decode(v, "UTF-8"); } catch (Exception ex) { return v; }
        }
        return "";
    }

    private static String cleanToken(String raw) {
        if (raw == null) return "";
        String t = raw.trim().toLowerCase(Locale.ROOT);
        return t.matches("[a-f0-9]{16,64}") ? t : "";
    }

    private static String cleanName(String raw, String fallback) {
        String n = raw == null ? "" : raw.replaceAll("[\\p{Cntrl}<>\\r\\n]", " ").trim();
        if (n.length() > 32) n = n.substring(0, 32).trim();
        return n.isEmpty() ? fallback : n;
    }

    private static String randomHex(int bytes) {
        byte[] b = new byte[bytes];
        RNG.nextBytes(b);
        StringBuilder sb = new StringBuilder(bytes * 2);
        for (byte x : b) sb.append(String.format(Locale.US, "%02x", x & 0xff));
        return sb.toString();
    }

    private static String lanIpv4() {
        try {
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            String fallback = null;
            while (ifs != null && ifs.hasMoreElements()) {
                NetworkInterface ni = ifs.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                Enumeration<InetAddress> addrs = ni.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress a = addrs.nextElement();
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress()) continue;
                    String ip = a.getHostAddress();
                    if (ip == null || ip.startsWith("169.254.")) continue;
                    if (a.isSiteLocalAddress()) return ip;
                    if (fallback == null) fallback = ip;
                }
            }
            if (fallback != null) return fallback;
        } catch (Exception ignored) { }
        return "127.0.0.1";
    }
}
