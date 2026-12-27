package com.luciferopensource.iptv.data;

import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * Clear free-to-air DVR recorder / VOD downloader.
 *
 * - Direct MP4/WebM/MKV URLs are streamed to disk.
 * - Clear HLS (m3u8) playlists are followed: TS segments are appended to a .ts
 *   file; fMP4 init + segments are assembled into a fragmented .mp4.
 * - DRM/ClearKey, license-protected, encrypted HLS (AES-128/SAMPLE-AES) and
 *   DASH streams are refused with an explanation (platform restrictions).
 */
public final class DvrRecorder {
    public interface Listener {
        void onUpdate(String message);
        void onDone(boolean ok, String path, String message);
    }

    private static final String UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    private final Context ctx;
    private final StreamRef ref;
    private final String title;
    private final boolean download;
    private volatile Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean running;
    private volatile boolean doneSent;
    private volatile Call currentCall;
    private volatile long bytesWritten;
    private Thread thread;
    private File outFile;
    private File partFile;
    private boolean saf;
    private Uri safTree;
    private Uri safPartUri;
    private String safFinalName = "";
    private String finalPath = "";

    public DvrRecorder(Context ctx, StreamRef ref, String title, boolean download, Listener listener) {
        this.ctx = ctx.getApplicationContext();
        this.ref = ref;
        this.title = title == null ? "stream" : title;
        this.download = download;
        this.listener = listener;
    }

    public static String restriction(StreamRef ref) {
        if (ref == null || ref.url == null || ref.url.trim().isEmpty()) return "No stream URL is available for this channel.";
        String u = ref.url.trim().toLowerCase(Locale.ROOT);
        if (!u.startsWith("http://") && !u.startsWith("https://")) return "This source is not a direct HTTP stream (StreamBox resolved link required).";
        if (ref.clearKeys != null && !ref.clearKeys.isEmpty()) return "DRM / ClearKey protected stream: recording and download are not allowed on this platform.";
        if (ref.licenseUrl != null && !ref.licenseUrl.trim().isEmpty() || ref.isDash() || u.contains(".mpd")) return "DASH / license-protected stream: recording and download are not supported on this device.";
        return null;
    }

    public static boolean canSave(Context ctx, StreamRef ref) {
        return restriction(ref) == null;
    }

    public static File folder(Context ctx, boolean download) {
        return folder(ctx, download, downloadLocation(ctx));
    }

    /** Current save-location key: "app", "public" or "vol:<external index>". */
    public static String downloadLocation(Context ctx) {
        try {
            return ctx.getSharedPreferences("lucifer_prefs", Context.MODE_PRIVATE)
                    .getString("downloadLocation", "app");
        } catch (Exception e) { return "app"; }
    }

    public static File folder(Context ctx, boolean download, String mode) {
        File dir = null;
        if ("public".equals(mode) && android.os.Build.VERSION.SDK_INT <= 28) {
            try {
                File pub = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Lucifer AstraX");
                File sub = new File(pub, download ? "Downloads" : "Recordings");
                if (sub.exists() || sub.mkdirs()) dir = sub;
            } catch (Exception ignored) { }
        }
        if (dir == null) {
            File base = null;
            if (mode != null && mode.startsWith("vol:")) {
                try {
                    int idx = Integer.parseInt(mode.substring(4));
                    File[] dirs = ctx.getExternalFilesDirs(null);
                    if (dirs != null && idx > 0 && idx < dirs.length && dirs[idx] != null) {
                        base = new File(dirs[idx], Environment.DIRECTORY_MOVIES);
                    }
                } catch (Exception ignored) { }
            }
            if (base == null) base = ctx.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
            if (base == null) base = ctx.getFilesDir();
            dir = new File(base, "Lucifer AstraX/" + (download ? "Downloads" : "Recordings"));
        }
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    // ---- Active transfer registry (shown in the Downloads & recordings screen) ----
    private static final java.util.Map<String, DvrRecorder> ACTIVE = new java.util.LinkedHashMap<>();

    public static List<DvrRecorder> activeJobs() {
        synchronized (ACTIVE) { return new ArrayList<>(ACTIVE.values()); }
    }

    private final String jobId = "job" + System.nanoTime() + "-" + Integer.toHexString(System.identityHashCode(this));
    private final long startedAt = System.currentTimeMillis();
    private volatile long totalBytes = -1;
    private volatile int segmentsDone = 0;
    private volatile int segmentsTotal = 0;

    public void setListener(Listener l) { this.listener = l; }

    public String jobId() { return jobId; }
    public String title() { return title; }
    public boolean isDownload() { return download; }
    public long startedAt() { return startedAt; }
    public long total() { return totalBytes; }
    public int segmentsDone() { return segmentsDone; }
    public int segmentsTotal() { return segmentsTotal; }

    public static String sanitize(String s) {
        String v = (s == null ? "" : s).replaceAll("[^A-Za-z0-9._-]+", "_").replaceAll("^_+|_+$", "");
        if (v.isEmpty()) v = "stream";
        return v.length() > 42 ? v.substring(0, 42) : v;
    }

    public void start() {
        if (running) return;
        String why = restriction(ref);
        if (why != null) {
            postDone(false, null, why);
            return;
        }
        running = true;
        synchronized (ACTIVE) { ACTIVE.put(jobId, this); }
        thread = new Thread(this::runWorker, "DvrRecorder");
        thread.start();
    }

    public void stop() {
        running = false;
        Call c = currentCall;
        if (c != null) {
            try { c.cancel(); } catch (Exception ignored) { }
        }
    }

    public boolean isRunning() { return running; }
    public String path() { return finalPath; }
    public long bytes() { return bytesWritten; }

    private void runWorker() {
        OkHttpClient client = new OkHttpClient.Builder()
                .connectTimeout(15, TimeUnit.SECONDS)
                .readTimeout(25, TimeUnit.SECONDS)
                .followRedirects(true)
                .followSslRedirects(true)
                .build();
        String url = ref.url.trim();
        String lower = url.toLowerCase(Locale.ROOT);
        String cleanPath = lower.split("\\?")[0];
        boolean hls = cleanPath.endsWith(".m3u8") || lower.contains(".m3u8");
        if (!hls) {
            try { hls = looksLikeHls(client, url); } catch (Exception ignored) { }
            if (!running) return;
        }
        try {
            if ("custom".equals(downloadLocation(ctx))) {
                Uri tu = SafStore.treeUri(ctx);
                if (tu != null) { saf = true; safTree = tu; }
            }
            DiagLog.log("dvr", (download ? "Download start " : "Recording start ") + title + " (" + (hls ? "HLS" : "direct") + ")");
            if (hls) runHls(client, url);
            else runDirect(client, url);
        } catch (Exception e) {
            if (!running && bytesWritten > 0 && !download) {
                finish(true, "Recording stopped");
            } else {
                android.util.Log.w("LuciferDvr", "job failed: " + friendly(e), e);
                cleanupPart();
                postDone(false, null, friendly(e));
            }
        } finally {
            running = false;
        }
    }

    private String friendly(Exception e) {
        String m = e == null ? "" : String.valueOf(e.getMessage());
        if (m == null || m.isEmpty()) m = "Network error";
        if (m.toLowerCase(Locale.ROOT).contains("cancel")) return download ? "Download cancelled" : "Recording cancelled";
        return m;
    }

    /** StreamBox/uploaded links often omit .m3u8; inspect headers + first bytes instead. */
    private boolean looksLikeHls(OkHttpClient client, String url) {
        try {
            Request base = requestFor(url);
            Request.Builder rb = base.newBuilder();
            if (base.header("Range") == null) rb.header("Range", "bytes=0-2047");
            Call call = client.newCall(rb.build());
            currentCall = call;
            try (Response res = call.execute()) {
                if (!res.isSuccessful()) return false;
                String ct = res.header("Content-Type", "");
                ct = ct == null ? "" : ct.toLowerCase(Locale.ROOT);
                if (ct.contains("mpegurl") || ct.contains("m3u8")) return true;
                ResponseBody body = res.body();
                if (body != null) {
                    String head = res.peekBody(512).string();
                    String t = head == null ? "" : head.trim();
                    if (t.startsWith("#EXTM3U")) return true;
                }
            }
        } catch (Exception ignored) {
        } finally {
            currentCall = null;
        }
        return false;
    }

    private Request requestFor(String url) {
        Request.Builder rb = new Request.Builder().url(url);
        boolean ua = false;
        if (ref.headers != null) {
            for (String k : ref.headers.keySet()) {
                String v = ref.headers.get(k);
                if (k == null || v == null) continue;
                String low = k.toLowerCase(Locale.ROOT);
                if (low.equals("host") || low.equals("content-length") || low.equals("connection") || low.equals("accept-encoding")) continue;
                if (low.equals("user-agent")) ua = true;
                try { rb.header(k, v); } catch (Exception ignored) { }
            }
        }
        if (!ua) rb.header("User-Agent", UA);
        return rb.build();
    }

    private String fetchText(OkHttpClient client, String url) throws IOException {
        if (!running) throw new IOException("Cancelled");
        Call call = client.newCall(requestFor(url));
        currentCall = call;
        try (Response res = call.execute()) {
            if (!res.isSuccessful()) throw new IOException("HTTP " + res.code() + " for playlist");
            ResponseBody body = res.body();
            if (body == null) throw new IOException("Empty playlist");
            byte[] data = body.bytes();
            if (data.length > 1024 * 1024) throw new IOException("Playlist too large");
            return new String(data, "UTF-8");
        } finally {
            currentCall = null;
        }
    }

    private HttpUrl resolve(HttpUrl base, String raw) {
        if (base == null) return HttpUrl.parse(raw);
        return base.resolve(raw);
    }

    private String pickVariant(String playlist, String url) {
        String[] lines = playlist.split("\\r?\\n");
        String best = null;
        long bestBw = -1;
        for (int i = 0; i < lines.length; i++) {
            String l = lines[i].trim();
            if (!l.startsWith("#EXT-X-STREAM-INF")) continue;
            long bw = 0;
            int bi = l.indexOf("BANDWIDTH=");
            if (bi >= 0) {
                int end = bi + 10;
                int comma = l.indexOf(',', end);
                String num = comma > 0 ? l.substring(end, comma) : l.substring(end);
                try { bw = Long.parseLong(num.replaceAll("[^0-9]", "")); } catch (Exception ignored) { }
            }
            for (int j = i + 1; j < lines.length; j++) {
                String u = lines[j].trim();
                if (u.isEmpty() || u.startsWith("#")) continue;
                HttpUrl resolved = resolve(HttpUrl.parse(url), u);
                if (resolved != null && bw >= bestBw) { bestBw = bw; best = resolved.toString(); }
                break;
            }
        }
        return best;
    }

    private static final class MediaPlaylist {
        final List<String> segments = new ArrayList<>();
        final List<String> maps = new ArrayList<>();
        boolean endList;
        boolean encrypted;
        String encryption = "";
        long mediaSeq;
        long targetSec = 4;
    }

    private MediaPlaylist parseMedia(String text, String baseUrl, boolean[] encryptedSeen, String[] encryptionName) {
        MediaPlaylist pl = new MediaPlaylist();
        String[] lines = text.split("\\r?\\n");
        HttpUrl base = HttpUrl.parse(baseUrl);
        for (String raw : lines) {
            String l = raw.trim();
            if (l.isEmpty()) continue;
            if (l.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
                try { pl.mediaSeq = Long.parseLong(l.substring(l.indexOf(':') + 1).trim()); } catch (Exception ignored) { }
            } else if (l.startsWith("#EXT-X-TARGETDURATION:")) {
                try { pl.targetSec = Math.max(1, Long.parseLong(l.substring(l.indexOf(':') + 1).trim())); } catch (Exception ignored) { }
            } else if (l.startsWith("#EXT-X-ENDLIST")) {
                pl.endList = true;
            } else if (l.startsWith("#EXT-X-KEY:")) {
                String method = "";
                int mi = l.indexOf("METHOD=");
                if (mi >= 0) {
                    int end = l.indexOf(',', mi);
                    method = end > 0 ? l.substring(mi + 7, end) : l.substring(mi + 7);
                    method = method.trim();
                }
                if (!method.isEmpty() && !"NONE".equalsIgnoreCase(method)) {
                    pl.encrypted = true;
                    pl.encryption = method;
                    if (encryptedSeen != null) encryptedSeen[0] = true;
                    if (encryptionName != null) encryptionName[0] = method;
                }
            } else if (l.startsWith("#EXT-X-MAP:")) {
                String uri = attrUri(l);
                HttpUrl u = resolve(base, uri);
                if (u != null) pl.maps.add(u.toString());
            } else if (!l.startsWith("#")) {
                HttpUrl u = resolve(base, l);
                if (u != null) pl.segments.add(u.toString());
            }
        }
        return pl;
    }

    private String attrUri(String line) {
        int i = line.indexOf("URI=\"");
        if (i < 0) return "";
        int start = i + 5;
        int end = line.indexOf('"', start);
        return end > start ? line.substring(start, end) : "";
    }

    private void runHls(OkHttpClient client, String url) throws IOException {
        String text = fetchText(client, url);
        String playlistUrl = url;
        if (text.contains("#EXT-X-STREAM-INF")) {
            String variant = pickVariant(text, url);
            if (variant == null) throw new IOException("HLS master playlist has no playable variant");
            playlistUrl = variant;
            text = fetchText(client, playlistUrl);
        }
        boolean[] enc = {false};
        String[] encName = {""};
        MediaPlaylist first = parseMedia(text, playlistUrl, enc, encName);
        if (first.encrypted) throw new IOException("Encrypted HLS (" + first.encryption + ") can't be recorded; only clear free HLS channels are supported.");
        String firstSeg = first.segments.isEmpty() ? "" : first.segments.get(0).toLowerCase(Locale.ROOT).split("\\?")[0];
        boolean fmp4 = !first.maps.isEmpty() || firstSeg.endsWith(".m4s") || firstSeg.endsWith(".mp4");
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        String name = sanitize(title) + "_" + stamp + (fmp4 ? ".mp4" : ".ts");
        String mapWritten = "";
        long lastUpdate = 0;
        int segCount = 0;
        try (OutputStream fos = openOutput(name)) {
            boolean firstLoop = true;
            long nextSeq = -1;
            long maxBytes = 6L * 1024 * 1024 * 1024; // 6 GB safety cap
            if (first.endList) segmentsTotal = first.segments.size();
            while (running) {
                MediaPlaylist pl;
                if (firstLoop) {
                    pl = first;
                    nextSeq = pl.mediaSeq;
                    firstLoop = false;
                } else {
                    String t = fetchText(client, playlistUrl);
                    pl = parseMedia(t, playlistUrl, enc, encName);
                    if (pl.encrypted) throw new IOException("Encrypted HLS (" + pl.encryption + ") can't be recorded.");
                    if (nextSeq < 0) nextSeq = pl.mediaSeq;
                    // If the live window jumped past our next expected sequence, skip to the window start.
                    if (pl.segments.size() > 0 && nextSeq < pl.mediaSeq) nextSeq = pl.mediaSeq;
                }
                if (!pl.encrypted) {
                    // For fMP4 write init map once (or when map changes).
                    if (fmp4 && !pl.maps.isEmpty()) {
                        String map = pl.maps.get(0);
                        if (!map.equals(mapWritten)) {
                            byte[] init = fetchBytes(client, map);
                            fos.write(init); bytesWritten += init.length; mapWritten = map;
                        }
                    }
                    for (int i = 0; i < pl.segments.size() && running; i++) {
                        long seq = pl.mediaSeq + i;
                        if (seq < nextSeq) continue;
                        byte[] data = fetchBytes(client, pl.segments.get(i));
                        if (data == null || data.length == 0) continue;
                        fos.write(data); fos.flush();
                        bytesWritten += data.length;
                        nextSeq = seq + 1;
                        segCount++;
                        segmentsDone = segCount;
                        if (bytesWritten > maxBytes) throw new IOException("Recording size limit reached (6 GB)");
                        long now = System.currentTimeMillis();
                        if (now - lastUpdate > 900) {
                            lastUpdate = now;
                            postUpdate((download ? "Downloading " : "Recording ") + title + " · " + segCount + " segments · " + mb(bytesWritten));
                        }
                    }
                }
                if (pl.endList) break;
                // Wait before refreshing a live playlist.
                long waitMs = Math.max(1000, Math.min(3000, pl.targetSec * 500));
                long until = System.currentTimeMillis() + waitMs;
                while (running && System.currentTimeMillis() < until) {
                    try { Thread.sleep(150); } catch (InterruptedException ie) { running = false; }
                }
            }
        }
        if (bytesWritten <= 0) throw new IOException(download ? "No video segments were downloaded" : "No video segments were recorded");
        finish(true, dlShort(url) + " · " + (download ? "downloaded" : "recorded"));
    }

    private byte[] fetchBytes(OkHttpClient client, String url) throws IOException {
        if (!running) throw new IOException("Cancelled");
        IOException last = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            if (!running) throw new IOException("Cancelled");
            Call call = client.newCall(requestFor(url));
            currentCall = call;
            try (Response res = call.execute()) {
                if (!res.isSuccessful()) throw new IOException("HTTP " + res.code() + " for segment");
                ResponseBody body = res.body();
                if (body == null) throw new IOException("Empty segment");
                return body.bytes();
            } catch (IOException e) {
                last = e;
                if (!running) throw new IOException("Cancelled");
                try { Thread.sleep(350 * (attempt + 1)); } catch (InterruptedException ignored) { }
            } finally {
                currentCall = null;
            }
        }
        throw last == null ? new IOException("Segment failed") : last;
    }

    private void runDirect(OkHttpClient client, String url) throws IOException {
        String clean = url.toLowerCase(Locale.ROOT).split("\\?")[0];
        String ext = ".mp4";
        int dot = clean.lastIndexOf('.');
        if (dot > 0 && dot > clean.lastIndexOf('/')) {
            String e = clean.substring(dot);
            if (e.matches("\\.(mp4|m4v|webm|mkv|mov|ts|flv|avi)$")) ext = e;
        }
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        String name = sanitize(title) + "_" + stamp + ext;
        Call call = client.newCall(requestFor(url));
        currentCall = call;
        try (Response res = call.execute()) {
            if (!res.isSuccessful()) throw new IOException("HTTP " + res.code());
            ResponseBody body = res.body();
            if (body == null) throw new IOException("Empty response body");
            long total = body.contentLength();
            totalBytes = total > 0 ? total : -1;
            try (InputStream in = body.byteStream(); OutputStream fos = openOutput(name)) {
                byte[] buf = new byte[64 * 1024];
                long lastUpdate = 0;
                while (running) {
                    int n = in.read(buf);
                    if (n < 0) break;
                    if (n == 0) continue;
                    fos.write(buf, 0, n);
                    bytesWritten += n;
                    long now = System.currentTimeMillis();
                    if (now - lastUpdate > 600) {
                        lastUpdate = now;
                        if (download && total > 0) postUpdate("Downloading " + title + " · " + Math.min(100, (int) (bytesWritten * 100 / total)) + "% · " + mb(bytesWritten));
                        else postUpdate("Saving " + title + " · " + mb(bytesWritten));
                    }
                }
            }
        } finally {
            currentCall = null;
        }
        if (!running) throw new IOException("Cancelled");
        finish(true, dlShort(url) + " · " + mb(bytesWritten));
    }

    /** Opens the output stream for the given final filename (file storage or SAF tree). */
    private OutputStream openOutput(String finalName) throws IOException {
        if (saf) {
            safFinalName = finalName;
            safPartUri = SafStore.createFile(ctx, safTree, SafStore.mimeOf(finalName), finalName + ".part");
            if (safPartUri == null) throw new IOException("Custom folder is not writable. Change the save location.");
            OutputStream out = SafStore.openWrite(ctx, safPartUri);
            if (out == null) {
                SafStore.delete(ctx, safPartUri);
                safPartUri = null;
                throw new IOException("Custom folder is not writable. Change the save location.");
            }
            return out;
        }
        File dir = folder(ctx, download);
        outFile = new File(dir, finalName);
        partFile = new File(dir, finalName + ".part");
        return new FileOutputStream(partFile, false);
    }

    private void finish(boolean ok, String note) {
        android.util.Log.i("LuciferDvr", "finish ok=" + ok + " note=" + note + " bytes=" + bytesWritten + " path=" + finalPath);
        if (saf) { finishSaf(ok); return; }
        File finalFile = outFile;
        if (partFile != null && partFile.exists()) {
            if (bytesWritten <= 0) {
                cleanupPart();
                postDone(false, null, "No data was saved");
                return;
            }
            if (finalFile != null && finalFile.exists()) //noinspection ResultOfMethodCallIgnored
                finalFile.delete();
            if (finalFile == null || !partFile.renameTo(finalFile)) {
                cleanupPart();
                postDone(false, null, "Could not finalize output file");
                return;
            }
            finalPath = finalFile.getAbsolutePath();
        }
        DiagLog.log("dvr", (download ? "Download finished " : "Recording finished ") + finalPath + " (" + bytesWritten + " bytes)");
        postDone(true, finalPath, (download ? "Downloaded " : "Recording saved ") + (finalFile == null ? "" : finalFile.getName()) + " \u00b7 " + mb(bytesWritten));
    }

    /** Finalizes a SAF-tree recording/download: rename the .part document to its final name. */
    private void finishSaf(boolean ok) {
        if (!ok || safPartUri == null || bytesWritten <= 0) {
            cleanupPart();
            postDone(false, null, "No data was saved");
            return;
        }
        Uri finalUri = SafStore.rename(ctx, safPartUri, safFinalName);
        if (finalUri == null) {
            cleanupPart();
            postDone(false, null, "Could not finalize output file");
            return;
        }
        safPartUri = null;
        finalPath = finalUri.toString();
        DiagLog.log("dvr", (download ? "Download finished " : "Recording finished ") + safFinalName + " (" + bytesWritten + " bytes)");
        postDone(true, finalPath, (download ? "Downloaded " : "Recording saved ") + safFinalName + " \u00b7 " + mb(bytesWritten));
    }

    private void cleanupPart() {
        if (saf) {
            Uri u = safPartUri;
            safPartUri = null;
            if (u != null) SafStore.delete(ctx, u);
            return;
        }
        try { if (partFile != null && partFile.exists()) partFile.delete(); } catch (Exception ignored) { }
    }

    private String dlShort(String url) {
        try {
            HttpUrl u = HttpUrl.parse(url);
            return u == null ? "" : u.host();
        } catch (Exception e) { return ""; }
    }

    private static String mb(long bytes) {
        if (bytes >= 1024 * 1024) return String.format(Locale.US, "%.1f MB", bytes / 1048576.0);
        return String.format(Locale.US, "%d KB", Math.max(1, bytes / 1024));
    }

    private void postUpdate(String msg) {
        DiagLog.log("dvr", msg);
        final Listener l = listener;
        if (l == null) return;
        main.post(() -> { try { l.onUpdate(msg); } catch (Exception ignored) { } });
    }

    private void postDone(boolean ok, String path, String message) {
        runDone(ok, path, message);
    }

    private void runDone(boolean ok, String path, String message) {
        if (doneSent) return;
        doneSent = true;
        synchronized (ACTIVE) { ACTIVE.remove(jobId); }
        if (!ok) DiagLog.log("dvr", "Failed: " + message);
        final Listener l = listener;
        if (l == null) return;
        main.post(() -> { try { l.onDone(ok, path, message); } catch (Exception ignored) { } });
    }
}
