package com.luciferopensource.iptv;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.DiagLog;
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.data.NetworkPolicy;
import com.luciferopensource.iptv.data.Sources;
import com.luciferopensource.iptv.data.StreamRef;
import com.luciferopensource.iptv.data.SourceConfig;
import com.luciferopensource.iptv.ui.Ui;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.net.URLConnection;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import javax.net.ssl.HttpsURLConnection;

/** "Why isn't this channel playing?" — HTTP, DNS/TLS, DRM key status and copyable logs. */
public class DiagnosticsActivity extends BaseActivity {
    public static final String EXTRA_CHANNEL_ID = "channel_id";
    private LinearLayout results;
    private TextView logsView;
    private Channel channel;
    private volatile String reportText = "";
    private ScrollView scrollView;
    private boolean running;

    private static final class Check {
        final String status; // OK, FAIL, WARN, INFO
        final String label;
        final String detail;
        Check(String status, String label, String detail) { this.status = status; this.label = label; this.detail = detail; }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String id = getIntent().getStringExtra(EXTRA_CHANNEL_ID);
        if (id != null && !id.isEmpty()) channel = repo().find(id);
        if (channel == null && !prefs.recents().isEmpty()) channel = repo().find(prefs.recents().get(0));
        if (channel == null && !repo().channels().isEmpty()) channel = repo().channels().get(0);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 8));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 6), 0, 0, 0);
        TextView title = Ui.text(this, "Playback diagnostics", 21, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Why isn't this channel playing? HTTP, DNS/TLS, DRM keys and logs", 11, ui.muted);
        titles.addView(title);
        titles.addView(sub);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(header);

        // Channel summary + action buttons.
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 14), Ui.dp(this, 4), Ui.dp(this, 14), Ui.dp(this, 8));
        TextView chName = Ui.text(this, channel == null ? "No channel selected" : channel.name, 15, ui.text);
        chName.setTypeface(chName.getTypeface(), Typeface.BOLD);
        bar.addView(chName, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView copy = smallBtn("Copy logs", v -> copyReport());
        bar.addView(copy);
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 38));
        rlp.leftMargin = Ui.dp(this, 8);
        TextView rerun = smallBtn("Run again", v -> runChecks());
        bar.addView(rerun, rlp);
        root.addView(bar);

        scrollView = new ScrollView(this);
        ScrollView scroll = scrollView;
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 80));
        results = new LinearLayout(this);
        results.setOrientation(LinearLayout.VERTICAL);
        content.addView(results);
        TextView logsTitle = Ui.text(this, "RECENT PLAYBACK LOGS", 10, ui.muted);
        logsTitle.setLetterSpacing(0.1f);
        logsTitle.setPadding(Ui.dp(this, 4), Ui.dp(this, 16), 0, Ui.dp(this, 6));
        content.addView(logsTitle);
        logsView = Ui.text(this, "", 10, ui.text2);
        logsView.setTypeface(Typeface.MONOSPACE);
        logsView.setLineSpacing(0, 1.15f);
        logsView.setPadding(Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 12));
        logsView.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        // Keep the log block non-focusable; a focusable child makes ScrollView jump to it on open.
        logsView.setFocusable(false);
        logsView.setFocusableInTouchMode(false);
        content.addView(logsView);
        scroll.addView(content, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        Ui.applySystemBars(this);
        scrollView.post(() -> scrollView.scrollTo(0, 0));
        runChecks();
    }

    private TextView smallBtn(String label, View.OnClickListener click) {
        TextView b = Ui.text(this, label, 12, ui.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        b.setBackground(Ui.surface(this, Ui.dp(this, 12)));
        b.setOnClickListener(click);
        return b;
    }

    private void copyReport() {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Lucifer AstraX diagnostics", reportText));
            Ui.toast(this, "Logs copied");
        } catch (Exception e) { Ui.toast(this, "Could not copy logs"); }
    }

    private void runChecks() {
        if (running || channel == null) {
            if (channel == null) {
                results.removeAllViews();
                results.addView(note("No channel is loaded yet. Open a channel, then try Diagnose from the player error panel."));
            }
            return;
        }
        running = true;
        results.removeAllViews();
        results.addView(note("Running diagnostics…"));
        logsView.setText(DiagLog.dump());
        final Channel ch = channel;
        final StreamRef ref = ch.streamFor(prefs.activeSource()) != null ? ch.streamFor(prefs.activeSource()) : ch.primaryStream();
        if (ref == null && ch.isJio()) {
            // Jio channels have no fixed link: the stream URL is issued on demand for the signed-in plan.
            running = false;
            com.luciferopensource.iptv.data.JioRepository jr = com.luciferopensource.iptv.data.JioRepository.get(this);
            List<Check> out = new ArrayList<>();
            out.add(new Check("INFO", "Jio TV channel", "Jio issues this channel's stream URL on demand for your signed-in plan, so there is no fixed source link to probe here."));
            out.add(new Check("INFO", "Channel", ch.name + "  (Jio id " + ch.jioId() + ")"));
            out.add(new Check(jr.loggedIn() ? "PASS" : "WARN", "Jio session", jr.loggedIn()
                    ? "Signed in \u00b7 " + jr.playableCount() + " of " + jr.allCount() + " channels on your plan"
                    : "Signed out \u2014 sign in from Settings, Account"));
            renderChecks(out);
            return;
        }
        final String sourceName;
        SourceConfig sc = Sources.byId(ref == null ? "" : ref.sourceId);
        sourceName = sc == null ? (ref == null ? "Unknown" : ref.sourceId) : sc.name;
        final String channelName = ch.name;
        new Thread(() -> {
            final List<Check> checks = new ArrayList<>();
            final String[] logExtra = {""};
            try {
                runDiagnostics(ch, ref, sourceName, checks);
            } catch (Exception e) {
                checks.add(new Check("FAIL", "Diagnostics error", String.valueOf(e.getMessage())));
            }
            StringBuilder sb = new StringBuilder();
            sb.append("Lucifer AstraX diagnostics\n");
            sb.append("Channel: ").append(channelName).append('\n');
            sb.append("Source: ").append(sourceName).append('\n');
            sb.append("Transport: ").append(NetworkPolicy.transportLabel(this)).append(" | Wi-Fi only=").append(prefs.wifiOnly())
                    .append(" | Data saver=").append(prefs.dataSaver()).append(" | Mobile cap=").append(prefs.mobileQualityCap()).append("p\n\n");
            for (Check c : checks) sb.append('[').append(c.status).append("] ").append(c.label).append(": ").append(c.detail).append('\n');
            sb.append("\n--- Playback logs ---\n").append(DiagLog.dump());
            reportText = sb.toString();
            final List<Check> out = new ArrayList<>(checks);
            runOnUiThread(() -> {
                running = false;
                if (isFinishing() || isDestroyed()) return;
                renderChecks(out);
            });
        }, "Diagnostics").start();
    }

    private void renderChecks(List<Check> checks) {
        results.removeAllViews();
        if (scrollView != null) scrollView.post(() -> scrollView.scrollTo(0, 0));
        for (Check c : checks) {
            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.TOP);
            card.setPadding(Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 10));
            card.setBackground(Ui.surface(this, Ui.dp(this, 14)));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(0, 0, 0, Ui.dp(this, 6));
            card.setLayoutParams(lp);
            int color = "OK".equals(c.status) ? 0xFF35D07F : ("FAIL".equals(c.status) ? 0xFFFF5C7A : ("WARN".equals(c.status) ? 0xFFFFB84D : ui.accent2));
            TextView badge = Ui.text(this, c.status, 10, color);
            badge.setTypeface(badge.getTypeface(), Typeface.BOLD);
            badge.setGravity(Gravity.CENTER);
            badge.setMinWidth(Ui.dp(this, 44));
            badge.setPadding(Ui.dp(this, 6), Ui.dp(this, 3), Ui.dp(this, 6), Ui.dp(this, 3));
            badge.setBackground(Ui.rounded(0x22FFFFFF, Ui.dp(this, 8)));
            card.addView(badge);
            LinearLayout texts = new LinearLayout(this);
            texts.setOrientation(LinearLayout.VERTICAL);
            texts.setPadding(Ui.dp(this, 10), 0, 0, 0);
            TextView label = Ui.text(this, c.label, 13, ui.text);
            label.setTypeface(label.getTypeface(), Typeface.BOLD);
            TextView detail = Ui.text(this, c.detail, 12, ui.text2);
            detail.setLineSpacing(0, 1.1f);
            texts.addView(label);
            texts.addView(detail);
            card.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            results.addView(card);
        }
        logsView.setText(DiagLog.dump());
        Ui.applyTypography(results);
    }

    private void runDiagnostics(Channel ch, StreamRef ref, String sourceName, List<Check> out) {
        out.add(new Check("INFO", "Channel", ch.name + " · " + ch.meta()));
        if (ref == null || ref.url == null || ref.url.isEmpty()) {
            out.add(new Check("FAIL", "Stream", "No stream URL resolved for the active source. Check Sources / StreamBox ID."));
            return;
        }
        String url = ref.url.trim();
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        String safeUrl = scheme + "://" + (host == null ? "" : host) + (uri.getPort() > 0 ? ":" + uri.getPort() : "") + (uri.getPath() == null ? "" : uri.getPath());
        out.add(new Check("INFO", "Stream", "Source: " + sourceName + "\nType: " + (ref.isDash() ? "DASH" : (url.toLowerCase(Locale.ROOT).contains(".m3u8") ? "HLS" : "Progressive/Other"))
                + " · headers=" + ref.headers.size() + " · URL: " + (safeUrl.length() > 110 ? safeUrl.substring(0, 110) + "…" : safeUrl)));
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            out.add(new Check("FAIL", "Protocol", "Unsupported URL scheme: " + scheme));
            return;
        }
        // ---- DNS ----
        if (host == null || host.isEmpty()) {
            out.add(new Check("FAIL", "DNS", "URL has no host."));
            return;
        }
        long t0 = System.currentTimeMillis();
        String[] addrs = new String[0];
        try {
            InetAddress[] all = InetAddress.getAllByName(host);
            List<String> list = new ArrayList<>();
            for (InetAddress a : all) if (a != null) list.add(a.getHostAddress());
            addrs = list.toArray(new String[0]);
            out.add(new Check(addrs.length > 0 ? "OK" : "FAIL", "DNS", host + " → " + (addrs.length == 0 ? "no addresses" : join(addrs, ", ")) + " (" + (System.currentTimeMillis() - t0) + " ms)"));
        } catch (Exception e) {
            out.add(new Check("FAIL", "DNS", "Lookup failed for " + host + ": " + e.getClass().getSimpleName() + " " + String.valueOf(e.getMessage())));
        }

        // ---- DRM / keys ----
        int keys = ref.clearKeys == null ? 0 : ref.clearKeys.size();
        boolean drmDone = false;
        String hlsKeyInfo = "";
        if (keys > 0) {
            out.add(new Check("OK", "DRM / keys", "ClearKey keys embedded: " + keys + " key(s). Playback can decrypt, but recording/download of DRM-protected streams is blocked."));
            drmDone = true;
        } else if (ref.needsLicenseFetch()) {
            out.add(new Check("WARN", "DRM / keys", "ClearKey license fetch required: " + safeHost(ref.licenseUrl) + " (tokens/ClearKey exchange must succeed). Recording/download allowed only on clear streams."));
            drmDone = true;
        } else if (ref.isDash()) {
            out.add(new Check("FAIL", "DRM / keys", "DASH stream with no ClearKey keys or license URL — playback cannot decrypt it."));
            drmDone = true;
        }

        // ---- HTTP + TLS ----
        String current = url;
        String contentType = "";
        String bodyText = "";
        boolean hls = false;
        String lastError = "";
        for (int hop = 0; hop < 6; hop++) {
            HttpURLConnection conn = null;
            try {
                long start = System.currentTimeMillis();
                URL u = new URL(current);
                URLConnection raw = u.openConnection();
                if (!(raw instanceof HttpURLConnection)) throw new Exception("Not an HTTP connection");
                conn = (HttpURLConnection) raw;
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(9000);
                conn.setRequestMethod("GET");
                boolean isHlsGuess = current.toLowerCase(Locale.ROOT).split("\\?")[0].endsWith(".m3u8");
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) LuciferAstraX-Diagnostics");
                if (!isHlsGuess) conn.setRequestProperty("Range", "bytes=0-2047");
                if (ref.headers != null) {
                    for (Map.Entry<String, String> en : ref.headers.entrySet()) {
                        String k = en.getKey(), v = en.getValue();
                        if (k == null || v == null) continue;
                        if (k.equalsIgnoreCase("Host") || k.equalsIgnoreCase("Content-Length") || k.equalsIgnoreCase("Connection") || k.equalsIgnoreCase("Accept-Encoding") || k.equalsIgnoreCase("Range")) continue;
                        try { conn.setRequestProperty(k, v); } catch (Exception ignored) { }
                    }
                }
                conn.connect();
                long connectMs = System.currentTimeMillis() - start;
                int code = conn.getResponseCode();
                String msg = conn.getResponseMessage();
                contentType = conn.getContentType() == null ? "" : conn.getContentType();
                if (conn instanceof HttpsURLConnection) {
                    HttpsURLConnection hs = (HttpsURLConnection) conn;
                    String cipher = hs.getCipherSuite();
                    String certInfo = "";
                    try {
                        java.security.cert.Certificate[] certs = hs.getServerCertificates();
                        if (certs != null && certs.length > 0 && certs[0] instanceof X509Certificate) {
                            X509Certificate x = (X509Certificate) certs[0];
                            String issuer = x.getIssuerDN() == null ? "" : x.getIssuerDN().getName();
                            if (issuer.length() > 80) issuer = issuer.substring(0, 80) + "…";
                            certInfo = "\nCertificate: " + x.getSubjectDN().getName() + "\nIssuer: " + issuer + " · expires " + x.getNotAfter();
                        }
                    } catch (Exception ignored) { }
                    out.add(new Check("OK", "TLS", "Handshake OK in " + connectMs + " ms · cipher " + cipher + certInfo));
                } else {
                    out.add(new Check("OK", "TLS", "Plain HTTP (no TLS) · connected in " + connectMs + " ms"));
                }
                String ctypeLower = contentType.toLowerCase(Locale.ROOT);
                hls = isHlsGuess || ctypeLower.contains("mpegurl") || ctypeLower.contains("m3u8");
                InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                if (is != null) {
                    byte[] data = readLimited(is, hls ? 256 * 1024 : 4096);
                    if (hls) bodyText = new String(data, "UTF-8");
                }
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    if (loc == null || loc.isEmpty()) { out.add(new Check("FAIL", "HTTP", "HTTP " + code + " redirect with no Location header")); break; }
                    URL next = new URL(u, loc);
                    out.add(new Check("INFO", "HTTP redirect", "HTTP " + code + " → " + next.getHost() + next.getPath() + (next.getQuery() == null ? "" : "?…")));
                    current = next.toString();
                    if (hop >= 5) out.add(new Check("FAIL", "HTTP", "Too many redirects"));
                    continue;
                }
                String cstat = code >= 200 && code < 300 ? "OK" : "FAIL";
                String hint = "";
                if (code == 401 || code == 403) hint = " — request rejected (token, cookie, Referer or geo/DRM restriction)";
                else if (code == 404) hint = " — stream URL not found / expired";
                else if (code == 458) hint = " — JioTV session/token rejected";
                else if (code >= 500) hint = " — source server error";
                String extra = "";
                long len = conn.getContentLengthLong();
                if (len >= 0) extra += " · length=" + len + (len == 2048 ? "+" : "");
                if (conn.getHeaderField("Accept-Ranges") != null) extra += " · ranges=" + conn.getHeaderField("Accept-Ranges");
                out.add(new Check(cstat, "HTTP", "Status " + code + (msg == null || msg.isEmpty() ? "" : " " + msg) + " · Content-Type: " + (contentType.isEmpty() ? "unknown" : contentType) + extra + hint));
                break;
            } catch (javax.net.ssl.SSLException se) {
                out.add(new Check("FAIL", "TLS / HTTP", "SSL/TLS error: " + se.getClass().getSimpleName() + " " + String.valueOf(se.getMessage())));
                lastError = String.valueOf(se.getMessage());
                break;
            } catch (Exception e) {
                out.add(new Check("FAIL", "HTTP", "Connection failed: " + e.getClass().getSimpleName() + " " + String.valueOf(e.getMessage())));
                lastError = String.valueOf(e.getMessage());
                break;
            } finally {
                if (conn != null) try { conn.disconnect(); } catch (Exception ignored) { }
            }
        }

        // ---- HLS playlist / encryption ----
        if (hls && !bodyText.isEmpty()) {
            int segments = 0, variants = 0, keysFound = 0, maps = 0;
            boolean endlist = false;
            String keyMethod = "";
            for (String raw : bodyText.split("\\r?\\n")) {
                String l = raw.trim();
                if (l.startsWith("#EXT-X-STREAM-INF")) variants++;
                else if (l.startsWith("#EXT-X-KEY")) {
                    keysFound++;
                    int mi = l.indexOf("METHOD=");
                    if (mi >= 0) { int e = l.indexOf(',', mi); keyMethod = (e > 0 ? l.substring(mi + 7, e) : l.substring(mi + 7)).trim(); }
                } else if (l.startsWith("#EXT-X-MAP")) maps++;
                else if (l.startsWith("#EXT-X-ENDLIST")) endlist = true;
                else if (!l.isEmpty() && !l.startsWith("#")) segments++;
            }
            String desc = (variants > 0 ? "Master playlist with " + variants + " variant(s)" : "Media playlist with " + segments + " segment(s)")
                    + (endlist ? " · VOD/ENDLIST" : " · live/sliding window") + (maps > 0 ? " · fMP4 map" : "");
            out.add(new Check("OK", "HLS playlist", desc));
            if (!drmDone) {
                if (keysFound > 0 && keyMethod != null && !keyMethod.isEmpty() && !"NONE".equalsIgnoreCase(keyMethod)) {
                    out.add(new Check("WARN", "DRM / keys", "Playlist uses #EXT-X-KEY METHOD=" + keyMethod + " — encrypted HLS. Recording/download blocked; playback may need a key server/DRM support."));
                } else {
                    out.add(new Check("OK", "DRM / keys", "Clear HLS playlist (no #EXT-X-KEY / license) — free stream; DVR recording/download should work."));
                }
            }
        }
        if (lastError.isEmpty()) DiagLog.log("diagnostics", "Checked " + host + " for " + ch.name);
    }

    private static String safeHost(String url) {
        try { Uri u = Uri.parse(url); return u.getHost() == null ? "configured license URL" : u.getHost(); } catch (Exception e) { return "configured license URL"; }
    }

    private static String join(String[] arr, String sep) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < arr.length; i++) { if (i > 0) sb.append(sep); sb.append(arr[i]); }
        return sb.toString();
    }

    private static byte[] readLimited(InputStream in, int max) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int total = 0;
            while (total < max) {
                int n = in.read(buf, 0, Math.min(buf.length, max - total));
                if (n < 0) break;
                out.write(buf, 0, n); total += n;
            }
            return out.toByteArray();
        } catch (Exception e) { return new byte[0]; }
    }

    private TextView note(String text) {
        TextView t = Ui.text(this, text, 13, ui.muted);
        t.setLineSpacing(0, 1.15f);
        t.setPadding(Ui.dp(this, 12), Ui.dp(this, 18), Ui.dp(this, 12), Ui.dp(this, 18));
        return t;
    }
}
