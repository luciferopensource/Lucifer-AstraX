package com.luciferopensource.tv

import android.content.Context
import android.util.Base64
import android.util.Log
import okhttp3.Headers.Companion.toHeaders
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.security.KeyStore
import java.security.SecureRandom
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Localhost media/source proxy for the Lucifer AstraX web TV frontend running inside
 * the Android TV WebView (the same role as the webOS helper service / desktop
 * sources.cjs proxy).
 *
 * URL format (compatible with the web app's Ao()/Mc()):
 *   /p/<token>/<base64url(JSON headers)>/<upstream http(s) URL>
 *
 *  - Adds CORS headers so file:// WebView pages can read responses.
 *  - Forwards feed headers (Cookie from #EXTHTTP, User-Agent, Referer, Range).
 *  - Streams manifests/segments; upstream redirects become proxy 302s so
 *    relative DASH/HLS URLs resolve against the final host.
 *  - Propagates Akamai __hdnea__ query tokens per host when redirects drop them.
 */
class LocalProxy(context: Context) {
    private val token = randomToken()
    private val server: ServerSocket
    private val workers: ExecutorService = Executors.newCachedThreadPool()
    private val running = AtomicBoolean(true)
    @Volatile private var port: Int = 0
    private val tokensByHost = ConcurrentHashMap<String, String>()
    private val client = buildClient(context)

    init {
        server = ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"))
        port = server.localPort
        workers.execute { acceptLoop() }
        Log.i(TAG, "proxy listening on 127.0.0.1:$port")
    }

    fun info(): Pair<Int, String> = Pair(port, token)

    fun stop() {
        running.set(false)
        try { server.close() } catch (e: Exception) { }
        try { workers.shutdownNow() } catch (e: Exception) { }
    }

    private fun randomToken(): String {
        val b = ByteArray(16)
        SecureRandom().nextBytes(b)
        return b.joinToString("") { "%02x".format(it.toInt() and 0xff) }
    }

    private fun acceptLoop() {
        while (running.get()) {
            try {
                val s = server.accept()
                if (!running.get()) { try { s.close() } catch (e: Exception) { }; break }
                workers.execute { handle(s) }
            } catch (e: Exception) {
                if (running.get()) Log.w(TAG, "accept: ${e.message}")
            }
        }
    }

    private fun readHead(input: InputStream): String? {
        val out = ByteArrayOutputStream()
        var matched = 0
        while (out.size() < 65536) {
            val b = input.read()
            if (b < 0) return null
            out.write(b)
            when {
                matched == 0 && b == '\r'.code -> matched = 1
                matched == 1 && b == '\n'.code -> matched = 2
                matched == 2 && b == '\r'.code -> matched = 3
                matched == 3 && b == '\n'.code -> return out.toString("ISO-8859-1")
                else -> matched = if (b == '\r'.code) 1 else 0
            }
        }
        return null
    }

    private fun corsPrefix(status: Int, reason: String): StringBuilder {
        val sb = StringBuilder()
        sb.append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
        sb.append("Access-Control-Allow-Origin: *\r\n")
        sb.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n")
        sb.append("Access-Control-Allow-Headers: *\r\n")
        sb.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Lucifer-Final-Url\r\n")
        sb.append("Cache-Control: no-store\r\n")
        return sb
    }

    private fun text(out: BufferedOutputStream, status: Int, reason: String, body: String) {
        try {
            val bytes = body.toByteArray(Charsets.UTF_8)
            val sb = corsPrefix(status, reason)
            sb.append("Content-Type: text/plain; charset=utf-8\r\n")
            sb.append("Content-Length: ").append(bytes.size).append("\r\n")
            sb.append("Connection: close\r\n\r\n")
            out.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
            out.write(bytes)
            out.flush()
        } catch (e: Exception) { }
    }

    private fun handle(sock: Socket) {
        try {
            sock.soTimeout = 30000
            val input = BufferedInputStream(sock.getInputStream())
            val out = BufferedOutputStream(sock.getOutputStream())
            val head = readHead(input) ?: return
            val lines = head.split("\r\n")
            if (lines.isEmpty()) return
            val parts = lines[0].split(" ")
            if (parts.size < 2) return
            val method = parts[0].uppercase(Locale.ROOT)
            val pathQuery = parts[1]
            val reqHeaders = HashMap<String, String>()
            for (i in 1 until lines.size) {
                val line = lines[i]
                val c = line.indexOf(':')
                if (c > 0) reqHeaders[line.substring(0, c).trim().lowercase(Locale.ROOT)] = line.substring(c + 1).trim()
            }
            if (method == "OPTIONS") {
                val sb = corsPrefix(204, "No Content")
                sb.append("Content-Length: 0\r\nConnection: close\r\n\r\n")
                out.write(sb.toString().toByteArray(Charsets.ISO_8859_1)); out.flush()
                return
            }
            if (method != "GET" && method != "HEAD") { text(out, 405, "Method Not Allowed", "method not allowed"); return }
            val prefix = "/p/$token/"
            if (!pathQuery.startsWith(prefix)) { text(out, 403, "Forbidden", "bad proxy token"); return }
            val rest = pathQuery.substring(prefix.length)
            val slash = rest.indexOf('/')
            if (slash <= 0) { text(out, 400, "Bad Request", "bad proxy path"); return }
            val headerPart = rest.substring(0, slash)
            var target = rest.substring(slash + 1)
            if (!target.startsWith("http://") && !target.startsWith("https://")) {
                try {
                    val dec = URLDecoder.decode(target, "UTF-8")
                    if (dec.startsWith("http://") || dec.startsWith("https://")) target = dec
                } catch (e: Exception) { }
            }
            if (!target.startsWith("http://") && !target.startsWith("https://")) { text(out, 400, "Bad Request", "bad target"); return }
            if (!hostAllowed(target)) { text(out, 403, "Forbidden", "host not allowed"); return }

            val headers = LinkedHashMap<String, String>()
            try {
                var raw = headerPart.replace('-', '+').replace('_', '/')
                while (raw.length % 4 != 0) raw += "="
                val json = JSONObject(String(Base64.decode(raw, Base64.NO_WRAP), Charsets.UTF_8))
                val it = json.keys()
                while (it.hasNext()) {
                    val k = it.next()
                    val v = json.optString(k, "")
                    if (k.isBlank() || v.isEmpty()) continue
                    val low = k.trim().lowercase(Locale.ROOT)
                    if (low in BLOCKED_HEADERS) continue
                    if (v.length > 8192 || v.contains('\n') || v.contains('\r')) continue
                    headers[canonicalHeader(k.trim())] = v
                }
            } catch (e: Exception) { }
            val range = reqHeaders["range"]
            if (!range.isNullOrEmpty()) headers["Range"] = range

            // Akamai __hdnea__ token: remember per host and replay when redirects drop it.
            val targetHost = hostOf(target)
            val ownToken = hdneaToken(target)
            if (ownToken.isNotEmpty()) tokensByHost[targetHost] = ownToken
            val authToken = if (ownToken.isNotEmpty()) ownToken else (tokensByHost[targetHost] ?: "")
            var fetchUrl = target
            if (ownToken.isEmpty() && authToken.isNotEmpty()) {
                fetchUrl += (if (fetchUrl.contains("?")) "&" else "?") + "__hdnea__=$authToken"
                val ckKey = headers.keys.firstOrNull { it.equals("Cookie", true) }
                if (ckKey != null) {
                    if (!headers[ckKey]!!.contains("__hdnea__")) {
                        headers[ckKey] = headers[ckKey]!!.trimEnd(';', ' ') + "; __hdnea__=$authToken"
                    }
                } else headers["Cookie"] = "__hdnea__=$authToken"
            }
            var hasUa = false
            for (k in headers.keys) if (k.equals("User-Agent", true)) { hasUa = true; break }
            if (!hasUa) headers["User-Agent"] = DEFAULT_UA
            headers["Accept-Encoding"] = "identity"

            val hb = okhttp3.Headers.Builder()
            for ((k, v) in headers) {
                try { hb.add(k, v) } catch (e: Exception) { }
            }
            val rb = Request.Builder().url(fetchUrl).headers(hb.build())
            val req = if (method == "HEAD") rb.head().build() else rb.get().build()
            Log.d(TAG, "-> ${hostOf(fetchUrl)}")
            client.newCall(req).execute().use { resp ->
                Log.d(TAG, "<- ${resp.code} ${hostOf(fetchUrl)} len=${resp.header("Content-Length") ?: "?"}")
                val loc = resp.header("Location")
                if (resp.code in 300..399 && !loc.isNullOrEmpty()) {
                    val next = try { target.toHttpUrlOrNull()?.resolve(loc)?.toString() ?: "" } catch (e: Exception) { "" }
                    if (next.isEmpty() || !hostAllowed(next)) { text(out, 403, "Forbidden", "redirect not allowed"); return }
                    Log.d(TAG, "-> redirect ${hostOf(next)}")
                    val nt = hdneaToken(next)
                    if (nt.isNotEmpty()) tokensByHost[hostOf(next)] = nt
                    val sb = corsPrefix(302, "Found")
                    sb.append("Location: /p/").append(token).append('/').append(headerPart).append('/').append(next).append("\r\n")
                    sb.append("X-Lucifer-Final-Url: ").append(next).append("\r\n")
                    sb.append("Content-Length: 0\r\nConnection: close\r\n\r\n")
                    out.write(sb.toString().toByteArray(Charsets.ISO_8859_1)); out.flush()
                    return
                }

                val sb = corsPrefix(resp.code, resp.message.ifEmpty { "OK" })
                sb.append("X-Lucifer-Final-Url: ").append(fetchUrl).append("\r\n")
                val encoding = resp.header("Content-Encoding")
                for (h in listOf("Content-Type", "Content-Range", "Accept-Ranges", "Last-Modified", "ETag", "Content-Length")) {
                    val v = resp.header(h) ?: continue
                    if (h == "Content-Length" && encoding != null) continue
                    sb.append(h).append(": ").append(v).append("\r\n")
                }
                sb.append("Connection: close\r\n\r\n")
                out.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
                if (method != "HEAD") {
                    resp.body?.byteStream()?.use { body ->
                        val buf = ByteArray(16 * 1024)
                        while (true) {
                            val n = body.read(buf)
                            if (n < 0) break
                            if (n > 0) out.write(buf, 0, n)
                        }
                    }
                }
                out.flush()
            }
        } catch (e: Exception) {
            Log.d(TAG, "handle: ${e.message}")
        } finally {
            try { sock.close() } catch (e: Exception) { }
        }
    }

    /** PalmServiceBridge "fetchBytes" equivalent (used for Jio .pkey AES keys). */
    fun fetchBytes(params: String): String {
        return try {
            val o = JSONObject(params)
            val url = o.optString("url", "")
            val u = URL(url)
            if (u.protocol != "https" || !(u.host.equals("jio.com", true) || u.host.lowercase(Locale.ROOT).endsWith(".jio.com"))) {
                return JSONObject().put("returnValue", false).put("errorText", "host not allowed").toString()
            }
            val hb = okhttp3.Headers.Builder()
            val src = o.optJSONObject("headers")
            hb.add("User-Agent", "plaYtv/7.1.8 (Linux;Android 11) ExoPlayerLib/1.3.1")
            if (src != null) {
                val it = src.keys()
                while (it.hasNext()) {
                    val k = it.next()
                    val v = src.optString(k, "")
                    if (k.equals("origin", true) || k.equals("host", true) || k.equals("cookie", true)) continue
                    if (v.isNotEmpty()) try { hb.set(k, v) } catch (e: Exception) { }
                }
                hb.set("User-Agent", "plaYtv/7.1.8 (Linux;Android 11) ExoPlayerLib/1.3.1")
            }
            val req = Request.Builder().url(url).headers(hb.build()).get().build()
            client.newCall(req).execute().use { resp ->
                val full = resp.body?.bytes() ?: ByteArray(0)
                val len = full.size
                val b64 = if (len in 1..65536) Base64.encodeToString(full, Base64.NO_WRAP) else ""
                JSONObject().put("returnValue", true).put("status", resp.code).put("length", len).put("base64", b64).toString()
            }
        } catch (e: Exception) {
            JSONObject().put("returnValue", false).put("errorText", e.message ?: "fetch failed").toString()
        }
    }

    /** Native JSON fetch for the GitHub manifest fallback (no WebView CORS). */
    fun httpGet(params: String): String {
        return try {
            val url = JSONObject(params).optString("url", "")
            val u = URL(url)
            val host = u.host.lowercase(Locale.ROOT)
            if (u.protocol != "https" || (host != "github.com" && host != "raw.githubusercontent.com")) {
                return JSONObject().put("returnValue", false).put("errorText", "host not allowed").toString()
            }
            val req = Request.Builder().url(url)
                .header("User-Agent", "lucifer-tv-updater")
                .header("Accept", "application/json")
                .get().build()
            client.newCall(req).execute().use { r ->
                val body = r.body?.string() ?: ""
                if (body.length > 2_000_000) return JSONObject().put("returnValue", false).put("errorText", "too large").toString()
                JSONObject().put("returnValue", true).put("ok", r.isSuccessful).put("status", r.code).put("body", body).toString()
            }
        } catch (e: Exception) {
            JSONObject().put("returnValue", false).put("errorText", e.message ?: "fetch failed").toString()
        }
    }

    private fun canonicalHeader(k: String): String = when (k.lowercase(Locale.ROOT)) {
        "cookie" -> "Cookie"
        "user-agent" -> "User-Agent"
        "referer", "referrer" -> "Referer"
        "accept" -> "Accept"
        "accept-language" -> "Accept-Language"
        else -> k
    }

    private fun hostOf(raw: String): String {
        return try { URL(raw).host?.lowercase(Locale.ROOT) ?: "" } catch (e: Exception) { "" }
    }

    private fun hdneaToken(raw: String): String {
        val m = Regex("(?:^|[?&])__hdnea__=([^&#]+)").find(raw) ?: return ""
        return m.groupValues[1]
    }

    private fun hostAllowed(raw: String): Boolean {
        return try {
            val u = URL(raw)
            val scheme = u.protocol.lowercase(Locale.ROOT)
            if (scheme != "http" && scheme != "https") return false
            val host = (u.host ?: "").lowercase(Locale.ROOT).trim('[', ']')
            if (host.isEmpty() || host == "localhost" || host.endsWith(".localhost")) return false
            if (host == "::1" || host == "0.0.0.0") return false
            // Loopback, "this network" and link-local (metadata) stay blocked; private home-LAN hosts are
            // allowed so phone link-play and "Cast phone audio/video" over Wi-Fi work on Android TV.
            if (Regex("^(127|0)\\.|^169\\.254\\.").containsMatchIn(host)) return false
            if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) return false
            true
        } catch (e: Exception) { false }
    }

    companion object {
        private const val TAG = "LuciferProxy"
        private const val DEFAULT_UA = "Mozilla/5.0 (Linux; Android 12; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        private val BLOCKED_HEADERS = setOf("host", "origin", "content-length", "connection", "accept-encoding", "transfer-encoding", "upgrade", "keep-alive", "te", "trailer")

        /**
         * OkHttp client with the system CA store plus the Let's Encrypt ISRG
         * roots. Android 7/8 TV firmware predates those roots, and modern
         * StreamBox resolvers / GitHub Pages feeds are issued from them.
         */
        fun downloadClient(context: Context): OkHttpClient = buildClient(context, followRedirects = true, readSec = 120)

        private fun buildClient(context: Context, followRedirects: Boolean = false, readSec: Long = 45): OkHttpClient {
            val builder = OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(readSec, TimeUnit.SECONDS)
                .writeTimeout(20, TimeUnit.SECONDS)
                .followRedirects(followRedirects)
                .followSslRedirects(followRedirects)
                .retryOnConnectionFailure(true)
            try {
                val cf = CertificateFactory.getInstance("X.509")
                val extra = KeyStore.getInstance(KeyStore.getDefaultType())
                extra.load(null, null)
                var i = 0
                for (id in intArrayOf(R.raw.isrgrootx1, R.raw.isrgrootx2)) {
                    context.resources.openRawResource(id).use { input ->
                        val cert = cf.generateCertificate(input)
                        extra.setCertificateEntry("lucifer-extra-${i++}", cert)
                    }
                }
                val extraTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(extra) }
                val extraTm = extraTmf.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
                val sysKs = KeyStore.getInstance("AndroidCAStore").apply { load(null, null) }
                val sysTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(sysKs) }
                val sysTm = sysTmf.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull()
                if (extraTm != null && sysTm != null) {
                    val combined = CombinedTrustManager(listOf(sysTm, extraTm))
                    val ssl = SSLContext.getInstance("TLS")
                    ssl.init(null, arrayOf(combined), null)
                    builder.sslSocketFactory(ssl.socketFactory, combined)
                }
            } catch (e: Exception) {
                Log.w(TAG, "extra trust roots not installed: ${e.message}")
            }
            return builder.build()
        }
    }
}

private class CombinedTrustManager(private val delegates: List<X509TrustManager>) : X509TrustManager {
    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
        if (chain == null) throw CertificateException("No certificate chain")
        var last: CertificateException? = null
        for (tm in delegates) {
            try {
                tm.checkServerTrusted(chain, authType)
                return
            } catch (e: CertificateException) {
                last = e
            }
        }
        throw last ?: CertificateException("No trust manager accepted the server certificate")
    }

    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) {
        if (chain == null) throw CertificateException("No certificate chain")
        for (tm in delegates) {
            try {
                tm.checkClientTrusted(chain, authType)
                return
            } catch (e: Exception) { }
        }
        throw CertificateException("Client certificate not accepted")
    }

    override fun getAcceptedIssuers(): Array<X509Certificate> {
        val all = ArrayList<X509Certificate>()
        for (tm in delegates) all.addAll(tm.acceptedIssuers)
        return all.toTypedArray()
    }
}
