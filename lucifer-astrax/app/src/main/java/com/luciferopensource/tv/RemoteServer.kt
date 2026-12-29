package com.luciferopensource.tv

import android.app.Activity
import android.content.Context
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Lucifer AstraX Android TV phone remote & sync LAN server. Same HTTP JSON protocol
 * as updates/remote/remote-server.cjs (used by webOS and Windows): pairing with
 * the 6-digit code from the TV QR, then token-authenticated D-pad, volume,
 * search, StreamBox source push and sync export/import.
 */
object RemoteServer {
    private const val TAG = "LuciferRemote"
    private const val PREF = "lucifer_remote"
    private const val PREF_CLIENTS = "clients"
    private const val PREFERRED_PORT = 47831
    private const val PORT_TRIES = 6
    private const val MAX_BODY = 512 * 1024
    private const val LOCK_MS = 60_000L
    private const val LOCK_FAILS = 5
    private const val MAX_CLIENTS = 16
    private const val SERVICE_VERSION = "0.13.0"

    private val main = Handler(Looper.getMainLooper())
    private val rng = SecureRandom()
    private val pool = Executors.newCachedThreadPool()
    private val lock = Any()

    @Volatile private var mainActivity: MainActivity? = null
    @Volatile private var webView: WebView? = null
    @Volatile private var foreground: Activity? = null
    @Volatile private var server: ServerSocket? = null
    @Volatile private var running = false
    @Volatile private var port = 0
    @Volatile private var ip = ""
    @Volatile private var code = ""
    private var fails = 0
    private var lockedUntil = 0L
    private val clients = LinkedHashMap<String, Client>()

    private data class Client(val token: String, val name: String, val addedAt: Long)

    fun attach(activity: MainActivity, web: WebView) {
        mainActivity = activity
        webView = web
        foreground = activity
        synchronized(lock) { if (clients.isEmpty()) loadClients(activity) }
    }

    fun setForeground(activity: Activity) {
        foreground = activity
    }

    fun detach(activity: Activity) {
        if (mainActivity === activity) {
            if (activity.isFinishing) stopRemote()
            mainActivity = null
            webView = null
            if (foreground === activity) foreground = null
        }
    }

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREF, Context.MODE_PRIVATE)

    private fun loadClients(context: Context) {
        try {
            val raw = prefs(context).getString(PREF_CLIENTS, "") ?: ""
            if (raw.isBlank()) return
            val arr = JSONArray(raw)
            clients.clear()
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val token = normalizeToken(o.optString("token", ""))
                if (token.isEmpty() || clients.containsKey(token)) continue
                clients[token] = Client(token, cleanName(o.optString("name", ""), "Phone"), o.optLong("addedAt", System.currentTimeMillis()))
                if (clients.size >= MAX_CLIENTS) break
            }
        } catch (e: Exception) { Log.w(TAG, "load clients: ${e.message}") }
    }

    private fun saveClients() {
        val ctx = mainActivity?.applicationContext ?: return
        try {
            val arr = JSONArray()
            synchronized(lock) {
                for (c in clients.values) {
                    arr.put(JSONObject().put("token", c.token).put("name", c.name).put("addedAt", c.addedAt))
                }
            }
            prefs(ctx).edit().putString(PREF_CLIENTS, arr.toString()).apply()
        } catch (e: Exception) { Log.w(TAG, "save clients: ${e.message}") }
    }

    private fun normalizeToken(raw: String?): String {
        val s = (raw ?: "").trim().lowercase(Locale.ROOT)
        return if (Regex("^[0-9a-f]{32}$").matches(s)) s else ""
    }

    private fun cleanName(raw: String?, fallback: String): String {
        val s = (raw ?: "").replace(Regex("\\s+"), " ").trim().take(48)
        return if (s.isEmpty()) fallback else s
    }

    fun normalizeUri(raw: String?): String {
        val s = (raw ?: "").trim()
        if (Regex("^[0-9a-fA-F]{32}$").matches(s)) return "streambox://open/" + s.lowercase(Locale.ROOT)
        val m = Regex("^streambox://open/([0-9a-fA-F]{32})/?$").matchEntire(s)
        return if (m != null) "streambox://open/" + m.groupValues[1].lowercase(Locale.ROOT) else ""
    }

    private fun cleanHttpUrl(raw: String?): String {
        val s = (raw ?: "").trim()
        if (s.isEmpty() || s.length > 2048 || s.any { it.isWhitespace() || it.code < 0x20 || it.code == 0x7f }) return ""
        return try {
            val u = java.net.URI(s)
            val scheme = (u.scheme ?: "").lowercase(Locale.ROOT)
            if (scheme != "http" && scheme != "https") "" else if (u.host.isNullOrEmpty()) "" else u.toASCIIString()
        } catch (e: Exception) { "" }
    }

    private fun cleanTitle(raw: String?, fallback: String): String {
        var s = (raw ?: "").replace(Regex("[\\u0000-\\u001f\\u007f]+"), " ").replace(Regex("\\s+"), " ").trim()
        if (s.length > 80) s = s.substring(0, 80)
        return if (s.isNotEmpty()) s else fallback.take(80)
    }

    private fun clampSec(v: Double): Double {
        if (v.isNaN() || v <= 0.0) return 0.0
        return Math.round(Math.min(86400.0, v) * 10.0) / 10.0
    }

    private fun newToken(): String {
        val b = ByteArray(16); rng.nextBytes(b)
        return b.joinToString("") { "%02x".format(it.toInt() and 0xff) }
    }

    private fun newCode(): String = "%06d".format(rng.nextInt(1_000_000))

    private fun lanAddress(): String {
        val candidates = ArrayList<Pair<Int, String>>()
        try {
            val en = NetworkInterface.getNetworkInterfaces() ?: return ""
            while (en.hasMoreElements()) {
                val ni = en.nextElement()
                if (!ni.isUp || ni.isLoopback) continue
                val name = (ni.name ?: "").lowercase(Locale.ROOT)
                var penalty = 0
                if (Regex("docker|veth|br-|virbr|vmware|vmnet|vbox|virtualbox|hyper-v|vethernet|tailscale|zerotier|wireguard|tun\\d|tap\\d|utun|rmnet|ccmni|dummy").containsMatchIn(name)) penalty += 50
                val addrs = ni.inetAddresses
                while (addrs.hasMoreElements()) {
                    val a = addrs.nextElement()
                    if (a !is Inet4Address || a.isLoopbackAddress || a.isLinkLocalAddress) continue
                    if (!a.isSiteLocalAddress) continue
                    val h = a.hostAddress ?: continue
                    if (!isPrivateIPv4(h)) continue
                    val score = penalty + when {
                        h.startsWith("192.168.") -> 0
                        h.startsWith("10.") -> 1
                        else -> 2
                    }
                    candidates.add(score to h)
                }
            }
        } catch (e: Exception) { Log.w(TAG, "lanAddress: ${e.message}") }
        candidates.sortWith(compareBy<Pair<Int, String>> { it.first }.thenBy { it.second })
        return candidates.firstOrNull()?.second ?: ""
    }

    private fun isPrivateIPv4(ip: String): Boolean {
        val p = ip.split(".").mapNotNull { it.toIntOrNull() }
        if (p.size != 4 || p.any { it < 0 || it > 255 }) return false
        return p[0] == 10 || p[0] == 127 || (p[0] == 192 && p[1] == 168) || (p[0] == 172 && p[1] in 16..31) || (p[0] == 169 && p[1] == 254)
    }

    private fun privateRemote(addr: String?): Boolean {
        val a = (addr ?: "").lowercase(Locale.ROOT).substringBefore('%')
        if (a.startsWith("::ffff:")) return isPrivateIPv4(a.substring(7))
        if (a == "::1" || a == "127.0.0.1") return true
        if (isPrivateIPv4(a)) return true
        if (a.startsWith("fc") || a.startsWith("fd") || a.startsWith("fe80:")) return true
        return false
    }

    private fun infoJson(withTokens: Boolean = false): String {
        val o = JSONObject()
                .put("returnValue", true).put("ok", true).put("running", running)
                .put("ip", ip).put("port", port).put("code", code)
                .put("url", if (running && ip.isNotEmpty() && port > 0) "http://$ip:$port/pair?c=$code" else "")
                .put("tvName", "Lucifer AstraX on Android TV").put("platform", "androidtv").put("version", SERVICE_VERSION)
                .put("protocol", 1)
        val arr = JSONArray()
        synchronized(lock) {
            for (c in clients.values.sortedBy { it.addedAt }) {
                val j = JSONObject().put("name", c.name).put("addedAt", c.addedAt)
                if (withTokens) j.put("token", c.token)
                arr.put(j)
            }
        }
        o.put("clients", arr)
        return o.toString()
    }

    fun startRemote(): String = synchronized(lock) {
        if (running && server != null) return infoJson()
        val hostIp = lanAddress()
        if (hostIp.isEmpty()) {
            return JSONObject().put("returnValue", false).put("ok", false).put("running", false)
                    .put("error", "This TV is not on a private home network.").toString()
        }
        ip = hostIp
        code = newCode()
        fails = 0; lockedUntil = 0L
        var lastErr: Exception? = null
        for (i in 0 until PORT_TRIES) {
            try {
                val s = ServerSocket()
                s.reuseAddress = true
                s.bind(InetSocketAddress("0.0.0.0", PREFERRED_PORT + i), 32)
                server = s; port = s.localPort; running = true
                pool.execute { acceptLoop(s) }
                Log.i(TAG, "listening $ip:$port")
                return infoJson()
            } catch (e: Exception) { lastErr = e }
        }
        try {
            val s = ServerSocket()
            s.reuseAddress = true
            s.bind(InetSocketAddress("0.0.0.0", 0), 32)
            server = s; port = s.localPort; running = true
            pool.execute { acceptLoop(s) }
            Log.i(TAG, "listening $ip:$port")
            return infoJson()
        } catch (e: Exception) { lastErr = e }
        running = false; server = null; port = 0
        return JSONObject().put("returnValue", false).put("ok", false).put("running", false)
                .put("error", "Could not open the remote port" + (lastErr?.message?.let { " ($it)" } ?: "") + ".").toString()
    }

    fun stopRemote(): String = synchronized(lock) {
        try { server?.close() } catch (e: Exception) { }
        server = null; running = false; port = 0
        infoJson()
    }

    fun infoRemote(): String = infoJson()

    /** Called by native PlayerActivity when a reminder auto-switches channels. */
    fun openChannelInWeb(id: String?, name: String?) {
        val js = "window.__luciferEpg && window.__luciferEpg.openReminderChannel && window.__luciferEpg.openReminderChannel(" +
                JSONObject.quote(id ?: "") + "," + JSONObject.quote(name ?: "") + ")"
        Log.i(TAG, "openChannelInWeb scheduled id=${id ?: ""} name=${name ?: ""} web=${webView != null}")
        main.postDelayed({
            try {
                webView?.evaluateJavascript(js) { res -> Log.i(TAG, "openChannelInWeb result=$res") }
            } catch (e: Exception) { Log.w(TAG, "openChannelInWeb: ${e.message}") }
        }, 700)
    }

    /** Native player reports mirror success/failure back to the TV UI health store. */
    fun reportSourceHealth(sourceId: String?, ok: Boolean, error: String?) {
        val js = "window.__luciferSourceHealthReport && window.__luciferSourceHealthReport(" +
                JSONObject.quote(sourceId ?: "") + "," + (if (ok) "true" else "false") + "," + JSONObject.quote(error ?: "") + ")"
        main.post {
            try { webView?.evaluateJavascript(js, null) } catch (e: Exception) { Log.w(TAG, "reportSourceHealth: ${e.message}") }
        }
    }

    /** Native player persists playback polish prefs and VOD resume into the TV UI store. */
    fun reportPlaybackImport(rawJson: String?) {
        if (rawJson.isNullOrEmpty()) return
        val js = "window.__luciferPlaybackImport && window.__luciferPlaybackImport(" +
                JSONObject.quote(rawJson) + ")"
        main.post {
            try { webView?.evaluateJavascript(js, null) } catch (e: Exception) { Log.w(TAG, "reportPlaybackImport: ${e.message}") }
        }
    }

    fun forgetAllRemote(): String {
        synchronized(lock) { clients.clear() }
        saveClients()
        return infoJson()
    }

    fun removeClientRemote(params: String?): String {
        try {
            val tok = normalizeToken(JSONObject(params ?: "{}").optString("token", ""))
            if (tok.isNotEmpty()) {
                synchronized(lock) { clients.remove(tok) }
                saveClients()
            }
        } catch (e: Exception) { }
        return infoJson()
    }

    private fun acceptLoop(s: ServerSocket) {
        while (running && !s.isClosed) {
            try {
                val sock = s.accept()
                pool.execute { handle(sock) }
            } catch (e: Exception) {
                if (running) Log.w(TAG, "accept: ${e.message}")
                break
            }
        }
    }

    private class Req(val method: String, val path: String, val query: String, val headers: Map<String, String>, val body: String)

    private fun readHead(input: InputStream): String? {
        val out = ByteArrayOutputStream()
        var matched = 0
        while (out.size() < 16384) {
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

    private fun readReq(sock: Socket): Req? {
        val inp = BufferedInputStream(sock.getInputStream())
        val head = readHead(inp) ?: return null
        val lines = head.split("\r\n")
        if (lines.isEmpty()) return null
        val first = lines[0].split(" ")
        if (first.size < 2) return null
        val headers = HashMap<String, String>()
        for (i in 1 until lines.size) {
            val c = lines[i].indexOf(':')
            if (c > 0) headers[lines[i].substring(0, c).trim().lowercase(Locale.ROOT)] = lines[i].substring(c + 1).trim()
        }
        val len = (headers["content-length"]?.toIntOrNull() ?: 0).coerceIn(0, MAX_BODY)
        val body = ByteArray(len)
        var got = 0
        while (got < len) {
            val n = inp.read(body, got, len - got)
            if (n < 0) break
            got += n
        }
        val target = first[1]
        val qIdx = target.indexOf('?')
        val path = if (qIdx >= 0) target.substring(0, qIdx) else target
        val query = if (qIdx >= 0) target.substring(qIdx + 1) else ""
        return Req(first[0].uppercase(Locale.ROOT), path, query, headers, String(body, 0, got, Charsets.UTF_8))
    }

    private fun reply(sock: Socket, status: Int, type: String, body: String) {
        try {
            val bytes = body.toByteArray(Charsets.UTF_8)
            val reason = when (status) { 200 -> "OK"; 400 -> "Bad Request"; 401 -> "Unauthorized"; 403 -> "Forbidden"; 404 -> "Not Found"; 409 -> "Conflict"; 413 -> "Payload Too Large"; 429 -> "Too Many Requests"; 503 -> "Service Unavailable"; else -> "Error" }
            val head = "HTTP/1.1 $status $reason\r\nContent-Type: $type\r\nContent-Length: ${bytes.size}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"
            val out = sock.getOutputStream()
            out.write(head.toByteArray(Charsets.ISO_8859_1))
            out.write(bytes)
            out.flush()
        } catch (e: Exception) { }
    }

    private fun json(sock: Socket, status: Int, o: JSONObject) = reply(sock, status, "application/json; charset=utf-8", o.toString())

    private fun parseBody(req: Req): JSONObject? {
        val t = req.body.trim()
        if (t.isEmpty()) return JSONObject()
        return try { JSONObject(t) } catch (e: Exception) { null }
    }

    private fun authClient(req: Req): Client? {
        val token = normalizeToken(req.headers["x-lucifer-token"])
        if (token.isEmpty()) return null
        synchronized(lock) { return clients[token] }
    }

    private fun handle(sock: Socket) {
        try {
            sock.soTimeout = 8000
            val remote = sock.inetAddress?.hostAddress ?: ""
            if (!privateRemote(remote)) {
                json(sock, 403, JSONObject().put("ok", false).put("error", "lan_only"))
                return
            }
            val req = readReq(sock) ?: return
            when {
                req.method == "GET" && req.path == "/api/hello" -> {
                    json(sock, 200, JSONObject().put("ok", true).put("service", "lucifer-remote").put("protocol", 1)
                            .put("tv", JSONObject().put("name", "Lucifer AstraX on Android TV").put("platform", "androidtv").put("version", SERVICE_VERSION)))
                }
                req.method == "GET" && req.path == "/pair" -> reply(sock, 200, "text/html; charset=utf-8", pairPage())
                req.method == "POST" && req.path == "/api/pair" -> pair(sock, req)
                else -> {
                    val client = authClient(req)
                    if (client == null) {
                        json(sock, 401, JSONObject().put("ok", false).put("error", "unauthorized"))
                        return
                    }
                    when {
                        req.method == "GET" && req.path == "/api/state" -> {
                            val state = evalWebJson("(window.__luciferRemote && typeof window.__luciferRemote.getState === 'function') ? JSON.stringify(window.__luciferRemote.getState()) : '{}'", 1500)
                            val st = try { JSONObject(state) } catch (e: Exception) { JSONObject() }
                            val clientArr = JSONArray()
                            synchronized(lock) { for (c in clients.values.sortedBy { it.addedAt }) clientArr.put(JSONObject().put("name", c.name).put("addedAt", c.addedAt)) }
                            json(sock, 200, JSONObject().put("ok", true)
                                    .put("tv", JSONObject().put("name", "Lucifer AstraX on Android TV").put("platform", "androidtv").put("version", SERVICE_VERSION).put("host", ip).put("port", port))
                                    .put("client", JSONObject().put("name", client.name))
                                    .put("clients", clientArr)
                                    .put("state", st))
                        }
                        req.method == "GET" && req.path == "/api/sync/export" -> {
                            val raw = evalWebJson("(window.__luciferRemote && typeof window.__luciferRemote.exportSync === 'function') ? window.__luciferRemote.exportSync() : ''", 3500)
                            val sync = try { JSONObject(raw) } catch (e: Exception) { null }
                            if (sync == null || sync.optString("schema", "") != "lucifer.sync.v1") {
                                json(sock, 503, JSONObject().put("ok", false).put("error", "sync_not_ready"))
                            } else json(sock, 200, JSONObject().put("ok", true).put("sync", sync))
                        }
                        req.method == "POST" -> {
                            val body = parseBody(req)
                            if (body == null) { json(sock, 400, JSONObject().put("ok", false).put("error", "bad_json")); return }
                            when (req.path) {
                                "/api/key" -> {
                                    val key = body.optString("key", "").trim().lowercase(Locale.ROOT)
                                    val allowed = setOf("up", "down", "left", "right", "ok", "back", "home", "menu", "chup", "chdown", "play", "pause", "volup", "voldown", "mute")
                                    if (key !in allowed) { json(sock, 400, JSONObject().put("ok", false).put("error", "bad_key")); return }
                                    performKey(key)
                                    json(sock, 200, JSONObject().put("ok", true))
                                }
                                "/api/search" -> {
                                    val query = body.optString("query", "").replace(Regex("\\s+"), " ").trim().take(80)
                                    routeCommand(JSONObject().put("type", "search").put("text", query).put("from", client.name))
                                    json(sock, 200, JSONObject().put("ok", true))
                                }
                                "/api/streambox" -> {
                                    val uri = normalizeUri(body.optString("uri", ""))
                                    if (uri.isEmpty()) { json(sock, 400, JSONObject().put("ok", false).put("error", "invalid_link")); return }
                                    val name = cleanName(body.optString("name", ""), "")
                                    val mode = if (body.optString("mode", "") == "add") "add" else "replace-main"
                                    routeCommand(JSONObject().put("type", "streambox").put("uri", uri).put("name", name).put("mode", mode).put("from", client.name))
                                    json(sock, 200, JSONObject().put("ok", true).put("uri", uri))
                                }
                                "/api/play" -> {
                                    val url = cleanHttpUrl(body.optString("url", ""))
                                    if (url.isEmpty()) { json(sock, 400, JSONObject().put("ok", false).put("error", "invalid_url")); return }
                                    val title = cleanTitle(body.optString("title", ""), "Phone link")
                                    routeCommand(JSONObject().put("type", "play").put("url", url).put("title", title)
                                            .put("positionSec", clampSec(body.optDouble("positionSec", 0.0))).put("from", client.name))
                                    json(sock, 200, JSONObject().put("ok", true).put("kind", "play").put("title", title))
                                }
                                "/api/handoff" -> {
                                    val channelId = cleanTitle(body.optString("channelId", ""), "").take(80)
                                    val name = cleanTitle(body.optString("name", ""), "")
                                    val url = cleanHttpUrl(body.optString("url", ""))
                                    val logo = cleanHttpUrl(body.optString("logo", ""))
                                    if (name.isEmpty() && url.isEmpty() && channelId.isEmpty()) { json(sock, 400, JSONObject().put("ok", false).put("error", "bad_handoff")); return }
                                    routeCommand(JSONObject().put("type", "handoff").put("channelId", channelId).put("name", name).put("url", url).put("logo", logo)
                                            .put("positionSec", clampSec(body.optDouble("positionSec", 0.0))).put("durationSec", clampSec(body.optDouble("durationSec", 0.0)))
                                            .put("live", body.optBoolean("live", true)).put("from", client.name))
                                    json(sock, 200, JSONObject().put("ok", true).put("kind", "handoff"))
                                }
                                "/api/cast" -> {
                                    val url = cleanHttpUrl(body.optString("url", ""))
                                    if (url.isEmpty()) { json(sock, 400, JSONObject().put("ok", false).put("error", "invalid_url")); return }
                                    val title = cleanTitle(body.optString("title", ""), "Phone media")
                                    routeCommand(JSONObject().put("type", "cast").put("url", url).put("title", title)
                                            .put("mime", cleanTitle(body.optString("mime", ""), "").take(60)).put("from", client.name))
                                    json(sock, 200, JSONObject().put("ok", true).put("kind", "cast").put("title", title))
                                }
                                "/api/stopcast" -> {
                                    routeCommand(JSONObject().put("type", "stopcast").put("from", client.name))
                                    json(sock, 200, JSONObject().put("ok", true))
                                }
                                "/api/sync/import" -> {
                                    val sync = body.optJSONObject("sync")
                                    if (sync == null || sync.optString("schema", "") != "lucifer.sync.v1") {
                                        json(sock, 400, JSONObject().put("ok", false).put("error", "bad_sync")); return
                                    }
                                    routeCommand(JSONObject().put("type", "sync").put("sync", sync).put("from", client.name))
                                    json(sock, 200, JSONObject().put("ok", true))
                                }
                                else -> json(sock, 404, JSONObject().put("ok", false).put("error", "not_found"))
                            }
                        }
                        else -> json(sock, 404, JSONObject().put("ok", false).put("error", "not_found"))
                    }
                }
            }
        } catch (e: Exception) {
            Log.d(TAG, "handle: ${e.message}")
        } finally {
            try { sock.close() } catch (e: Exception) { }
        }
    }

    private fun pairPage(): String {
        val url = "http://$ip:$port/pair?c=$code"
        return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
                "<title>Lucifer AstraX Phone Remote</title><style>html,body{margin:0;height:100%;background:#07080a;color:#f4f4f5;font:16px/1.45 system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif}" +
                "main{max-width:520px;margin:0 auto;padding:40px 24px}h1{font-size:32px;margin:0 0 8px}.b{color:#8ad9ff;font-size:13px;letter-spacing:.16em;text-transform:uppercase;font-weight:700}" +
                "p{color:#a1a1aa}.card{margin-top:24px;background:#141821;border:1px solid #ffffff22;border-radius:24px;padding:24px}.code{font-size:44px;font-weight:800;letter-spacing:.22em;margin:10px 0 4px}.mono{font-family:Consolas,monospace;color:#f4f4f5;word-break:break-all}</style></head><body><main>" +
                "<div class=\"b\">Lucifer AstraX</div><h1>Phone Remote &amp; Sync</h1><p>Scan the QR on your TV with the Lucifer AstraX Android app to pair, or enter this TV address and code there.</p>" +
                "<div class=\"card\"><p>TV address</p><div class=\"mono\">$ip:$port</div><p style=\"margin-top:18px\">Pairing code</p><div class=\"code\">$code</div><p>Open the Lucifer AstraX app → Settings → Phone remote &amp; sync → Enter code.</p></div>" +
                "<p style=\"margin-top:18px\" class=\"mono\">$url</p></main></body></html>"
    }

    private fun pair(sock: Socket, req: Req) {
        val now = System.currentTimeMillis()
        if (now < lockedUntil) {
            json(sock, 429, JSONObject().put("ok", false).put("error", "locked").put("wait", ((lockedUntil - now) / 1000 + 1)))
            return
        }
        val body = parseBody(req)
        if (body == null) { json(sock, 400, JSONObject().put("ok", false).put("error", "bad_json")); return }
        val given = body.optString("code", "").replace(Regex("\\D"), "").take(6)
        val ok = MessageDigest.isEqual(given.toByteArray(Charsets.UTF_8), code.toByteArray(Charsets.UTF_8))
        if (!ok) {
            fails++
            if (fails >= LOCK_FAILS) { fails = 0; lockedUntil = now + LOCK_MS }
            json(sock, 401, JSONObject().put("ok", false).put("error", "wrong_code"))
            return
        }
        fails = 0
        val token = newToken()
        val name = cleanName(body.optString("name", ""), "Lucifer AstraX Phone")
        synchronized(lock) {
            if (clients.size >= MAX_CLIENTS) {
                json(sock, 409, JSONObject().put("ok", false).put("error", "too_many_clients"))
                return
            }
            clients[token] = Client(token, name, System.currentTimeMillis())
        }
        saveClients()
        Log.i(TAG, "paired $name")
        json(sock, 200, JSONObject().put("ok", true).put("token", token)
                .put("tv", JSONObject().put("name", "Lucifer AstraX on Android TV").put("platform", "androidtv").put("version", SERVICE_VERSION).put("host", ip).put("port", port)))
    }

    /** System media volume for remote volume buttons (works in WebView and PlayerActivity). */
    fun adjustSystemVolume(key: String) {
        val ctx = mainActivity?.applicationContext ?: return
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
        val dir = when (key) {
            "volup" -> AudioManager.ADJUST_RAISE
            "voldown" -> AudioManager.ADJUST_LOWER
            else -> AudioManager.ADJUST_TOGGLE_MUTE
        }
        main.post { try { am.adjustStreamVolume(AudioManager.STREAM_MUSIC, dir, AudioManager.FLAG_SHOW_UI) } catch (e: Exception) { } }
    }

    private fun performKey(key: String) {
        if (key == "volup" || key == "voldown" || key == "mute") {
            adjustSystemVolume(key)
            return
        }
        main.post {
            val fg = foreground
            if (fg is PlayerActivity) {
                try { if (fg.remoteKey(key)) return@post } catch (e: Exception) { Log.w(TAG, "player key: ${e.message}") }
            }
            dispatchToWeb(JSONObject().put("type", "key").put("key", key))
        }
    }

    private fun routeCommand(cmd: JSONObject) {
        main.post {
            val fg = foreground
            if (fg is PlayerActivity) {
                try { fg.finish() } catch (e: Exception) { }
                main.postDelayed({ dispatchToWeb(cmd) }, 350)
            } else {
                dispatchToWeb(cmd)
            }
        }
    }

    private fun dispatchToWeb(cmd: JSONObject) {
        val w = webView ?: return
        try { w.evaluateJavascript("window.__luciferRemote && window.__luciferRemote.receive($cmd)", null) }
        catch (e: Exception) { Log.w(TAG, "dispatch: ${e.message}") }
    }

    private fun decodeJsString(raw: String?): String {
        if (raw == null || raw == "null") return ""
        return try {
            val v = JSONTokener(raw).nextValue()
            if (v is String) v else raw
        } catch (e: Exception) { raw }
    }

    private fun evalWebJson(script: String, timeoutMs: Long): String {
        val w = webView ?: return ""
        if (Looper.myLooper() == Looper.getMainLooper()) return ""
        val latch = CountDownLatch(1)
        var result: String? = null
        main.post {
            try {
                w.evaluateJavascript(script) { value ->
                    result = value
                    latch.countDown()
                }
            } catch (e: Exception) { latch.countDown() }
        }
        val ok = try { latch.await(timeoutMs, TimeUnit.MILLISECONDS) } catch (e: InterruptedException) { false }
        if (!ok) return ""
        return decodeJsString(result)
    }
}
