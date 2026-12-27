package com.luciferopensource.tv

import android.util.Log
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * LAN-only Watch Together host relay shared by the native TV player and the web shell bridge.
 * Contract matches the desktop/webOS/phone relay: /api/party/join, /api/party/state, /api/party/leave.
 * The host is authoritative; stream URLs/headers/tokens are never part of the room state.
 */
object PartyHostServer {
    private const val TAG = "LuciferParty"
    private const val MAX_GUESTS = 15
    private const val MAX_BODY = 8192
    private val rng = SecureRandom()

    data class Room(val code: String, val room: String, val host: String, val ip: String, val port: Int) {
        val addr: String get() = "$ip:$port"
    }
    private data class Guest(val token: String, val name: String, val joinedAt: Long, @Volatile var lastSeen: Long)

    private val lock = Any()
    private var server: ServerSocket? = null
    private var acceptThread: Thread? = null
    @Volatile private var running = false
    @Volatile private var room: Room? = null
    private val guests = ConcurrentHashMap<String, Guest>()
    @Volatile private var state = JSONObject()
    @Volatile private var updatedAt = 0L

    fun isRunning(): Boolean = running
    fun currentRoom(): Room? = room
    fun currentState(): JSONObject = state

    fun start(hostName: String?): Room? = synchronized(lock) {
        stopLocked()
        try {
            val ss = ServerSocket()
            ss.reuseAddress = true
            ss.bind(InetSocketAddress(0))
            server = ss
            running = true
            val code = String.format(Locale.US, "%06d", rng.nextInt(1000000))
            val rid = randomHex(8)
            val ip = lanIpv4()
            val name = hostName?.trim().takeUnless { it.isNullOrEmpty() } ?: "Android TV"
            val r = Room(code, rid, name, ip, ss.localPort)
            room = r
            guests.clear()
            updatedAt = System.currentTimeMillis()
            state = JSONObject().put("name", "").put("id", "").put("tvgId", "")
                .put("live", false).put("position", 0.0).put("paused", false)
                .put("duration", 0.0).put("time", updatedAt)
            val t = Thread({ acceptLoop(ss) }, "lucifer-party-tv-host")
            t.isDaemon = true
            acceptThread = t
            t.start()
            r
        } catch (e: Exception) {
            Log.w(TAG, "party start failed: ${e.message}")
            running = false; server = null; room = null
            null
        }
    }

    fun stop() = synchronized(lock) { stopLocked() }

    private fun stopLocked() {
        running = false
        try { server?.close() } catch (_: Exception) { }
        server = null
        val t = acceptThread; acceptThread = null
        if (t != null) { try { t.join(350) } catch (_: Exception) { } }
        guests.clear(); room = null
    }

    fun sync(mediaName: String?, id: String?, live: Boolean, positionSec: Double, paused: Boolean, durationSec: Double) {
        if (!running || room == null) return
        val now = System.currentTimeMillis()
        try {
            state = JSONObject()
                .put("name", mediaName ?: "").put("id", id ?: "").put("tvgId", "")
                .put("live", live).put("position", Math.max(0.0, positionSec))
                .put("paused", paused).put("duration", Math.max(0.0, durationSec)).put("time", now)
            updatedAt = now
        } catch (_: Exception) { }
        prune(now)
    }

    /** Apply the state carried inside a helper payload (used by the web shell bridge on create/sync). */
    fun syncFromPayload(payload: String?): Boolean {
        if (!running) return false
        return try {
            val p = JSONObject(payload ?: "{}")
            val reqRoom = p.optJSONObject("room")
            val st = p.optJSONObject("state") ?: reqRoom
            if (st != null) {
                sync(st.optString("name", ""), st.optString("id", ""), st.optBoolean("live", false),
                    st.optDouble("position", 0.0), st.optBoolean("paused", false), st.optDouble("duration", 0.0))
            }
            true
        } catch (_: Exception) { false }
    }

    fun participants(): Int {
        prune(System.currentTimeMillis())
        return 1 + guests.size
    }

    fun guestNames(): List<String> {
        prune(System.currentTimeMillis())
        return guests.values.map { it.name }
    }

    fun statusJson(withTokens: Boolean = false): JSONObject {
        val r = room ?: return JSONObject().put("ok", false).put("error", "no_room")
        prune(System.currentTimeMillis())
        val arr = org.json.JSONArray()
        for (g in guests.values) {
            val o = JSONObject().put("name", g.name).put("joinedAt", g.joinedAt)
            if (withTokens) o.put("token", g.token)
            arr.put(o)
        }
        return JSONObject().put("ok", true).put("participants", 1 + guests.size)
            .put("guests", arr).put("state", state).put("room", r.room).put("code", r.code)
    }

    private fun prune(now: Long) {
        for ((k, g) in guests) if (now - g.lastSeen > 20000L) guests.remove(k, g)
    }

    private fun acceptLoop(ss: ServerSocket) {
        while (running && !ss.isClosed) {
            try {
                val s = ss.accept()
                val t = Thread({ handle(s) }, "lucifer-party-tv-http")
                t.isDaemon = true
                t.start()
            } catch (_: Exception) {
                if (!running) break
            }
        }
    }

    private fun handle(sock: Socket) {
        try {
            sock.soTimeout = 6000
            val input = sock.getInputStream()
            val output = sock.getOutputStream()
            val head = readHead(input) ?: return
            val lines = head.split("\r\n")
            if (lines.isEmpty()) return
            val first = lines[0].split(" ")
            if (first.size < 2) return
            val method = first[0].uppercase(Locale.ROOT)
            val target = first[1]
            val q = target.indexOf('?')
            val path = if (q >= 0) target.substring(0, q) else target
            val query = if (q >= 0) target.substring(q + 1) else ""
            var contentLength = 0
            for (i in 1 until lines.size) {
                val c = lines[i].indexOf(':')
                if (c > 0 && lines[i].substring(0, c).trim().equals("content-length", true)) {
                    contentLength = lines[i].substring(c + 1).trim().toIntOrNull()?.coerceIn(0, MAX_BODY) ?: 0
                }
            }
            val body = if (contentLength > 0) {
                val buf = ByteArray(contentLength); var got = 0
                while (got < contentLength) { val n = input.read(buf, got, contentLength - got); if (n < 0) break; got += n }
                String(buf, 0, got, StandardCharsets.UTF_8)
            } else ""
            if (method == "OPTIONS") { reply(output, 204, null); return }
            when {
                method == "POST" && path == "/api/party/join" -> {
                    val r = join(safeJson(body))
                    val code = when { r.optBoolean("ok") -> 200; r.optString("error") == "no_party" -> 404; r.optString("error") == "wrong_code" -> 403; else -> 400 }
                    reply(output, code, r)
                }
                method == "GET" && path == "/api/party/state" -> {
                    val r = guestState(queryParam(query, "token"))
                    val code = when { r.optBoolean("ok") -> 200; r.optString("error") == "no_party" -> 404; else -> 401 }
                    reply(output, code, r)
                }
                method == "POST" && path == "/api/party/leave" -> {
                    val token = safeJson(body).optString("token", "")
                    if (token.isNotEmpty()) guests.remove(token)
                    reply(output, 200, JSONObject().put("ok", true))
                }
                method == "GET" && path == "/api/hello" -> {
                    val r = room
                    val tv = JSONObject().put("name", r?.host ?: "Android TV").put("platform", "androidtv").put("version", "party")
                    reply(output, 200, JSONObject().put("ok", true).put("service", "lucifer-party").put("tv", tv))
                }
                else -> reply(output, 404, JSONObject().put("ok", false).put("error", "not_found"))
            }
        } catch (_: Exception) {
        } finally {
            try { sock.close() } catch (_: Exception) { }
        }
    }

    private fun join(b: JSONObject): JSONObject {
        val r = room ?: return JSONObject().put("ok", false).put("error", "no_party")
        if (!running) return JSONObject().put("ok", false).put("error", "no_party")
        prune(System.currentTimeMillis())
        var given = b.optString("code", "").replace(Regex("\\D"), "")
        if (given.length > 6) given = given.substring(0, 6)
        val a = given.toByteArray(StandardCharsets.UTF_8)
        val c = r.code.toByteArray(StandardCharsets.UTF_8)
        if (a.size != c.size || !MessageDigest.isEqual(a, c)) return JSONObject().put("ok", false).put("error", "wrong_code")
        if (guests.size >= MAX_GUESTS) return JSONObject().put("ok", false).put("error", "room_full")
        val name = cleanName(b.optString("name", ""), "Guest")
        val token = randomHex(16)
        guests[token] = Guest(token, name, System.currentTimeMillis(), System.currentTimeMillis())
        return JSONObject().put("ok", true).put("token", token).put("room", r.room).put("host", r.host)
    }

    private fun guestState(tokenRaw: String): JSONObject {
        val r = room ?: return JSONObject().put("ok", false).put("error", "no_party")
        if (!running) return JSONObject().put("ok", false).put("error", "no_party")
        val token = cleanToken(tokenRaw)
        if (token.isEmpty()) return JSONObject().put("ok", false).put("error", "unauthorized")
        val g = guests[token] ?: return JSONObject().put("ok", false).put("error", "unauthorized")
        val now = System.currentTimeMillis()
        g.lastSeen = now
        prune(now)
        return JSONObject().put("ok", true).put("state", state).put("room", r.room)
            .put("host", r.host).put("participants", 1 + guests.size).put("serverTime", now)
    }

    private fun reply(out: OutputStream, code: Int, body: JSONObject?) {
        val bytes = body?.toString()?.toByteArray(StandardCharsets.UTF_8) ?: ByteArray(0)
        val reason = when (code) { 200 -> "OK"; 204 -> "No Content"; 400 -> "Bad Request"; 401 -> "Unauthorized"; 403 -> "Forbidden"; 404 -> "Not Found"; else -> "OK" }
        val sb = StringBuilder()
        sb.append("HTTP/1.1 ").append(code).append(' ').append(reason).append("\r\n")
        sb.append("Access-Control-Allow-Origin: *\r\n")
        sb.append("Access-Control-Allow-Headers: Content-Type\r\n")
        sb.append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n")
        sb.append("Access-Control-Max-Age: 600\r\n")
        sb.append("Cache-Control: no-store\r\nConnection: close\r\n")
        if (code != 204) {
            sb.append("Content-Type: application/json; charset=utf-8\r\n")
            sb.append("Content-Length: ").append(bytes.size).append("\r\n")
        }
        sb.append("\r\n")
        out.write(sb.toString().toByteArray(StandardCharsets.US_ASCII))
        if (code != 204 && bytes.isNotEmpty()) out.write(bytes)
        out.flush()
    }

    private fun readHead(input: InputStream): String? {
        val buf = ByteArrayOutputStream()
        var state = 0
        while (true) {
            val b = input.read()
            if (b < 0) return null
            buf.write(b)
            if (buf.size() > 16384) return null
            state = when {
                (state == 0 || state == 2) && b == '\r'.code -> state + 1
                (state == 1 || state == 3) && b == '\n'.code -> state + 1
                b == '\r'.code -> 1
                else -> 0
            }
            if (state == 4) break
        }
        return String(buf.toByteArray(), StandardCharsets.ISO_8859_1)
    }

    private fun safeJson(s: String?): JSONObject = try { JSONObject(if (s.isNullOrEmpty()) "{}" else s) } catch (_: Exception) { JSONObject() }
    private fun queryParam(query: String?, key: String): String {
        if (query.isNullOrEmpty()) return ""
        for (part in query.split("&")) {
            val e = part.indexOf('=')
            val k = if (e >= 0) part.substring(0, e) else part
            if (k != key) continue
            val v = if (e >= 0) part.substring(e + 1) else ""
            return try { URLDecoder.decode(v, "UTF-8") } catch (_: Exception) { v }
        }
        return ""
    }
    private fun cleanToken(raw: String?): String {
        val t = raw?.trim()?.lowercase(Locale.ROOT) ?: ""
        return if (Regex("[a-f0-9]{16,64}").matches(t)) t else ""
    }
    private fun cleanName(raw: String?, fallback: String): String {
        var n = (raw ?: "").replace(Regex("[\\p{Cntrl}<>\\r\\n]"), " ").trim()
        if (n.length > 32) n = n.substring(0, 32).trim()
        return if (n.isEmpty()) fallback else n
    }
    private fun randomHex(bytes: Int): String {
        val b = ByteArray(bytes); rng.nextBytes(b)
        val sb = StringBuilder(bytes * 2)
        for (x in b) sb.append(String.format(Locale.US, "%02x", x.toInt() and 0xff))
        return sb.toString()
    }
    private fun lanIpv4(): String {
        try {
            val ifs = NetworkInterface.getNetworkInterfaces()
            var fallback: String? = null
            while (ifs != null && ifs.hasMoreElements()) {
                val ni = ifs.nextElement()
                if (!ni.isUp || ni.isLoopback) continue
                val addrs = ni.inetAddresses
                while (addrs.hasMoreElements()) {
                    val a = addrs.nextElement()
                    if (a !is Inet4Address || a.isLoopbackAddress) continue
                    val ip = a.hostAddress ?: continue
                    if (ip.startsWith("169.254.")) continue
                    if (a.isSiteLocalAddress) return ip
                    if (fallback == null) fallback = ip
                }
            }
            if (fallback != null) return fallback!!
        } catch (_: Exception) { }
        return "127.0.0.1"
    }
}
