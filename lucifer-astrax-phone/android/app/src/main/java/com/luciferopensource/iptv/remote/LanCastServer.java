package com.luciferopensource.iptv.remote;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLEncoder;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Locale;

/**
 * Tiny LAN HTTP server for "Cast phone audio/video to TV": streams one picked content://
 * media file from this phone to the paired TV over home Wi-Fi with HTTP Range support
 * (seeking) and CORS headers. Read-only, random path token, no directory access.
 */
public final class LanCastServer {
    private final Context app;
    private final Uri uri;
    private final String mime;
    private final String title;
    private final String fileName;
    private final String token;
    private final long size;
    private ServerSocket server;
    private Thread acceptThread;
    private volatile boolean running;
    private int port;
    private String localIp = "";
    private String url = "";

    public LanCastServer(Context ctx, Uri uri, String mime, String title) {
        this.app = ctx.getApplicationContext();
        this.uri = uri;
        String n = displayName(this.app, uri);
        this.fileName = n == null || n.isEmpty() ? "media" : n;
        this.mime = mime == null ? "" : mime;
        this.title = title == null || title.isEmpty() ? this.fileName : title;
        StringBuilder sb = new StringBuilder();
        SecureRandom rnd = new SecureRandom();
        for (int i = 0; i < 12; i++) sb.append(Integer.toHexString(rnd.nextInt(16)));
        this.token = sb.toString();
        this.size = querySize(this.app, uri);
    }

    public String title() { return title; }
    public String url() { return url; }
    public String localIp() { return localIp; }
    public int port() { return port; }
    public boolean isRunning() { return running && server != null && !server.isClosed(); }

    /** Starts the server on a free port and returns the LAN URL the TV should open. */
    public synchronized String start() throws IOException {
        if (isRunning()) return url;
        localIp = findLocalIp();
        server = new ServerSocket(0);
        port = server.getLocalPort();
        running = true;
        String encoded = URLEncoder.encode(fileName, "UTF-8").replace("+", "%20");
        url = "http://" + localIp + ":" + port + "/cast/" + token + "/" + encoded;
        acceptThread = new Thread(() -> {
            while (running) {
                try {
                    final Socket s = server.accept();
                    Thread t = new Thread(() -> handle(s), "lucifer-cast-http");
                    t.setDaemon(true);
                    t.start();
                } catch (IOException e) {
                    if (!running) break;
                }
            }
        }, "lucifer-cast-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
        return url;
    }

    public synchronized void stop() {
        running = false;
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        server = null;
    }

    private void handle(Socket sock) {
        try {
            sock.setSoTimeout(9000);
            BufferedInputStream in = new BufferedInputStream(sock.getInputStream());
            OutputStream out = new BufferedOutputStream(sock.getOutputStream());
            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;
            String rangeHeader = null;
            for (int i = 0; i < 64; i++) {
                String h = readLine(in);
                if (h == null || h.isEmpty()) break;
                int c = h.indexOf(':');
                if (c <= 0) continue;
                String k = h.substring(0, c).trim().toLowerCase(Locale.ROOT);
                String v = h.substring(c + 1).trim();
                if ("range".equals(k)) rangeHeader = v;
            }
            String[] parts = requestLine.split(" ");
            String method = parts.length > 0 ? parts[0].toUpperCase(Locale.ROOT) : "GET";
            String path = parts.length > 1 ? parts[1] : "/";
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            String base = "/cast/" + token;
            if (!(path.equals(base) || path.startsWith(base + "/"))) { simple(out, 404, "Not found"); return; }
            if ("OPTIONS".equals(method)) { simple(out, 204, null); return; }
            if (!"GET".equals(method) && !"HEAD".equals(method)) { simple(out, 405, "Method not allowed"); return; }

            long total = size;
            long start = 0, end = total > 0 ? total - 1 : -1;
            int status = 200;
            if (rangeHeader != null && rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=") && total > 0) {
                String spec = rangeHeader.substring(6).trim();
                int comma = spec.indexOf(',');
                if (comma > 0) spec = spec.substring(0, comma);
                int dash = spec.indexOf('-');
                if (dash >= 0) {
                    String a = spec.substring(0, dash).trim(), b = spec.substring(dash + 1).trim();
                    try {
                        if (a.isEmpty()) {
                            long n = Long.parseLong(b);
                            start = Math.max(0, total - n);
                            end = total - 1;
                        } else {
                            start = Long.parseLong(a);
                            end = b.isEmpty() ? total - 1 : Math.min(total - 1, Long.parseLong(b));
                        }
                    } catch (Exception ignored) { start = 0; end = total - 1; }
                }
                if (start < 0) start = 0;
                if (end >= total) end = total - 1;
                if (start > end || start >= total) {
                    StringBuilder sb = new StringBuilder();
                    sb.append("HTTP/1.1 416 Range Not Satisfiable\r\n");
                    sb.append("Content-Range: bytes */").append(total).append("\r\n");
                    sb.append("Access-Control-Allow-Origin: *\r\n");
                    sb.append("Connection: close\r\n\r\n");
                    out.write(sb.toString().getBytes("UTF-8")); out.flush();
                    return;
                }
                status = 206;
            }
            String type = mime.isEmpty() || mime.contains("*") ? guessMime(fileName, mime) : mime;
            long len = total > 0 ? (end - start + 1) : -1;
            StringBuilder h = new StringBuilder();
            h.append("HTTP/1.1 ").append(status == 206 ? "206 Partial Content" : "200 OK").append("\r\n");
            h.append("Content-Type: ").append(type).append("\r\n");
            if (len >= 0) h.append("Content-Length: ").append(len).append("\r\n");
            if (total > 0) {
                h.append("Accept-Ranges: bytes\r\n");
                if (status == 206) h.append("Content-Range: bytes ").append(start).append("-").append(end).append("/").append(total).append("\r\n");
            }
            h.append("Access-Control-Allow-Origin: *\r\n");
            h.append("Access-Control-Allow-Headers: Range, Content-Type\r\n");
            h.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
            h.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\r\n");
            h.append("Cache-Control: no-store\r\n");
            h.append("Connection: close\r\n\r\n");
            out.write(h.toString().getBytes("UTF-8"));
            if ("HEAD".equals(method)) { out.flush(); return; }
            InputStream content = app.getContentResolver().openInputStream(uri);
            if (content == null) { return; }
            try {
                if (start > 0) skipFully(content, start);
                byte[] buf = new byte[64 * 1024];
                long remaining = len >= 0 ? len : Long.MAX_VALUE;
                while (remaining > 0) {
                    int want = (int) Math.min(buf.length, remaining);
                    int n = content.read(buf, 0, want);
                    if (n <= 0) break;
                    out.write(buf, 0, n);
                    remaining -= n;
                }
                out.flush();
            } finally {
                try { content.close(); } catch (Exception ignored) { }
            }
        } catch (Exception ignored) {
        } finally {
            try { sock.close(); } catch (Exception ignored) { }
        }
    }

    private static void skipFully(InputStream in, long n) throws IOException {
        long left = n;
        byte[] tmp = new byte[16 * 1024];
        while (left > 0) {
            long s = in.skip(left);
            if (s > 0) { left -= s; continue; }
            int r = in.read(tmp, 0, (int) Math.min(tmp.length, left));
            if (r <= 0) break;
            left -= r;
        }
    }

    private static void simple(OutputStream out, int code, String text) throws IOException {
        String reason = code == 204 ? "No Content" : code == 404 ? "Not Found" : code == 405 ? "Method Not Allowed" : "OK";
        byte[] body = text == null ? new byte[0] : text.getBytes("UTF-8");
        StringBuilder sb = new StringBuilder();
        sb.append("HTTP/1.1 ").append(code).append(" ").append(reason).append("\r\n");
        if (text != null) sb.append("Content-Type: text/plain; charset=utf-8\r\n");
        sb.append("Content-Length: ").append(body.length).append("\r\n");
        sb.append("Access-Control-Allow-Origin: *\r\n");
        sb.append("Access-Control-Allow-Headers: Range, Content-Type\r\n");
        sb.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
        sb.append("Connection: close\r\n\r\n");
        out.write(sb.toString().getBytes("UTF-8"));
        if (body.length > 0) out.write(body);
        out.flush();
    }

    private static String readLine(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        int c;
        while ((c = in.read()) >= 0) {
            if (c == '\n') break;
            if (c != '\r') sb.append((char) c);
            if (sb.length() > 8192) break;
        }
        if (c < 0 && sb.length() == 0) return null;
        return sb.toString();
    }

    private static long querySize(Context ctx, Uri uri) {
        Cursor c = null;
        try {
            c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.SIZE}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.SIZE);
                if (idx >= 0 && !c.isNull(idx)) return Math.max(0, c.getLong(idx));
            }
        } catch (Exception ignored) { } finally { try { if (c != null) c.close(); } catch (Exception ignored) { } }
        return -1;
    }

    public static String displayName(Context ctx, Uri uri) {
        Cursor c = null;
        try {
            c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                String n = c.getString(0);
                if (n != null && !n.trim().isEmpty()) return n.trim();
            }
        } catch (Exception ignored) { } finally { try { if (c != null) c.close(); } catch (Exception ignored) { } }
        String last = uri == null ? "" : uri.getLastPathSegment();
        return last == null ? "" : last;
    }

    public static String guessMime(String name, String hint) {
        String h = hint == null ? "" : hint.toLowerCase(Locale.ROOT);
        String n = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".mp4") || n.endsWith(".m4v")) return "video/mp4";
        if (n.endsWith(".webm")) return "video/webm";
        if (n.endsWith(".mkv")) return "video/x-matroska";
        if (n.endsWith(".mov")) return "video/quicktime";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".m4a") || n.endsWith(".aac")) return "audio/mp4";
        if (n.endsWith(".ogg") || n.endsWith(".opus")) return "audio/ogg";
        if (n.endsWith(".wav")) return "audio/wav";
        if (n.endsWith(".flac")) return "audio/flac";
        if (n.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
        if (n.endsWith(".ts")) return "video/mp2t";
        if (h.startsWith("audio/") || h.startsWith("video/")) return h;
        return "application/octet-stream";
    }

    /** Best LAN IPv4 of this phone (Wi-Fi), falling back to any non-loopback IPv4. */
    public static String findLocalIp() {
        String best = "";
        try {
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            for (NetworkInterface nif : Collections.list(ifs)) {
                if (nif == null || !nif.isUp() || nif.isLoopback()) continue;
                String nm = nif.getName() == null ? "" : nif.getName().toLowerCase(Locale.ROOT);
                if (nm.startsWith("rmnet") || nm.startsWith("tun") || nm.startsWith("ppp") || nm.startsWith("dummy")) continue;
                for (InetAddress a : Collections.list(nif.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress()) continue;
                    String ip = a.getHostAddress();
                    if (ip == null || ip.isEmpty() || !a.isSiteLocalAddress()) continue;
                    if (nm.startsWith("wlan") || nm.startsWith("wifi") || nm.startsWith("ap") || nm.startsWith("eth")) return ip;
                    if (best.isEmpty()) best = ip;
                }
            }
        } catch (Exception ignored) { }
        return best.isEmpty() ? "127.0.0.1" : best;
    }
}
