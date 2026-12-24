package com.luciferopensource.tv

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager
import androidx.media3.exoplayer.drm.FrameworkMediaDrm
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * Native Media3 playback for the Android TV app (ExoPlayer DASH ClearKey +
 * HLS + MP4). The web UI hands over the channel's stream reference (URL,
 * headers incl. #EXTHTTP Cookie, ClearKey pairs or license URL) through the
 * AndroidTV bridge; never invents a Referer that Jio CDNs reject.
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class PlayerActivity : Activity() {
    companion object {
        const val EXTRA_PAYLOAD = "payload"
        private const val TAG = "LuciferPlayer"
        private const val DEFAULT_UA = "Mozilla/5.0 (Linux; Android 12; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }

    private lateinit var root: FrameLayout
    private lateinit var playerView: PlayerView
    private lateinit var titleView: TextView
    private lateinit var hintView: TextView
    private lateinit var spinner: ProgressBar
    private lateinit var errorView: TextView
    private lateinit var epgView: TextView
    private var player: ExoPlayer? = null
    private val handler = Handler(Looper.getMainLooper())
    private val generation = AtomicInteger(0)
    private val epgGeneration = AtomicInteger(0)
    private val hideHud = Runnable { setHudVisible(false) }
    private val reminderTick = object : Runnable {
        override fun run() {
            try { checkNativeReminders() } catch (e: Exception) { Log.w(TAG, "reminder: ${e.message}") }
            handler.postDelayed(this, 5000)
        }
    }
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build()
    private val epgHttp = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(7, TimeUnit.SECONDS)
        .build()

    private var title = ""
    private var streamUrl = ""
    private var isDash = false
    private var requestHeaders: Map<String, String> = emptyMap()
    private var clearKeys: Map<String, String> = emptyMap()
    private var licenseUrl = ""
    private var lastError: String? = null
    private var hudVisible = true
    private var channelId = ""
    private var tvgId = ""
    private var epgText = ""
    private var lastEpgFetch = 0L
    private data class Mirror(val sourceId: String, val sourceName: String, val url: String, val dash: Boolean,
                              val licenseUrl: String, val headers: Map<String, String>, val clearKeys: Map<String, String>)
    private var mirrors: List<Mirror> = emptyList()
    private var mirrorIndex = 0
    private var readyReported = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        hideSystemUi()

        val payload = intent?.getStringExtra(EXTRA_PAYLOAD) ?: ""
        try {
            parsePayload(payload)
        } catch (e: Exception) {
            Log.e(TAG, "bad payload: ${e.message}")
        }

        root = FrameLayout(this)
        root.setBackgroundColor(Color.parseColor("#07080A"))
        playerView = PlayerView(this).apply {
            setUseController(false)
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShutterBackgroundColor(Color.BLACK)
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        }
        root.addView(playerView)

        titleView = TextView(this).apply {
            text = if (title.isNotEmpty()) "LUCIFER ASTRAX  ·  $title" else "LUCIFER ASTRAX"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            setPadding(dp(22), dp(12), dp(22), dp(12))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#CC121620"))
                cornerRadius = dp(18).toFloat()
            }
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.START).apply {
                topMargin = dp(28); leftMargin = dp(40)
            }
        }
        root.addView(titleView)

        epgView = TextView(this).apply {
            setTextColor(Color.parseColor("#E6EAF2"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            setPadding(dp(18), dp(9), dp(18), dp(9))
            maxWidth = dp(1500)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#CC121620"))
                cornerRadius = dp(16).toFloat()
                setStroke(dp(1), Color.parseColor("#22FFFFFF"))
            }
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.START).apply {
                topMargin = dp(92); leftMargin = dp(40)
            }
        }
        root.addView(epgView)

        hintView = TextView(this).apply {
            text = "OK: Play / Pause   ·   ← →: Seek 10s   ·   Back: Channels"
            setTextColor(Color.parseColor("#E6EAF2"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            gravity = Gravity.CENTER
            setPadding(dp(22), dp(12), dp(22), dp(12))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#CC121620"))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), Color.parseColor("#33FFFFFF"))
            }
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
                bottomMargin = dp(34)
            }
        }
        root.addView(hintView)

        spinner = ProgressBar(this).apply {
            isIndeterminate = true
            layoutParams = FrameLayout.LayoutParams(dp(56), dp(56), Gravity.CENTER)
        }
        root.addView(spinner)

        errorView = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            gravity = Gravity.CENTER
            setPadding(dp(28), dp(24), dp(28), dp(24))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E612161E"))
                cornerRadius = dp(22).toFloat()
                setStroke(dp(1), Color.parseColor("#33FFFFFF"))
            }
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(dp(680), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
        }
        root.addView(errorView)

        setContentView(root)
        buildPlayer()
        startEpgLoad()
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun hideSystemUi() {
        try {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
        } catch (e: Exception) { }
    }

    private fun parsePayload(payload: String) {
        val o = JSONObject(payload)
        title = o.optString("name", "")
        streamUrl = o.optString("url", "")
        channelId = o.optString("id", "")
        tvgId = o.optString("tvgId", "").trim()
        if (!Regex("^\\d{1,4}$").matches(tvgId) && Regex("^\\d{1,4}$").matches(channelId.trim())) tvgId = channelId.trim()
        isDash = o.optBoolean("dash", false) || streamUrl.lowercase().contains(".mpd")
        licenseUrl = o.optString("licenseUrl", "").trim()
        val srcHeaders = o.optJSONObject("headers")
        val out = LinkedHashMap<String, String>()
        if (srcHeaders != null) {
            val it = srcHeaders.keys()
            while (it.hasNext()) {
                val k = it.next().trim()
                val v = srcHeaders.optString(k, "").trim()
                putHeader(out, k, v)
            }
        }
        putHeader(out, "User-Agent", o.optString("ua", ""))
        putHeader(out, "Referer", o.optString("ref", ""))
        if (out.keys.none { it.equals("User-Agent", true) }) out["User-Agent"] = DEFAULT_UA
        requestHeaders = out
        val keys = LinkedHashMap<String, String>()
        val srcKeys = o.optJSONObject("clearKeys")
        if (srcKeys != null) {
            val it = srcKeys.keys()
            while (it.hasNext()) {
                val rawKey = it.next()
                val kid = rawKey.replace("-", "").lowercase()
                val key = srcKeys.optString(rawKey, "").lowercase()
                if (Regex("^[0-9a-f]{32}$").matches(kid) && Regex("^[0-9a-f]{32}$").matches(key)) keys[kid] = key
            }
        }
        clearKeys = keys
        val list = ArrayList<Mirror>()
        val primary = Mirror(o.optString("sourceId", ""), o.optString("sourceName", ""), streamUrl,
                isDash, licenseUrl, requestHeaders, clearKeys)
        val arr = o.optJSONArray("mirrors")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val m = arr.optJSONObject(i) ?: continue
                val parsed = parseMirror(m)
                if (parsed.url.isEmpty()) continue
                var dup = false
                for (x in list) if (x.url == parsed.url && x.sourceId == parsed.sourceId) { dup = true; break }
                if (!dup) list.add(parsed)
            }
        }
        if (list.isEmpty()) list.add(primary)
        else if (list[0].url != primary.url) list.add(0, primary)
        mirrors = list
        mirrorIndex = 0
        applyMirror(mirrors[0])
    }

    private fun parseMirror(o: JSONObject): Mirror {
        val url = o.optString("url", "").trim()
        val headersIn = o.optJSONObject("headers")
        val hdr = LinkedHashMap<String, String>()
        if (headersIn != null) {
            val it = headersIn.keys()
            while (it.hasNext()) {
                val k = it.next()
                putHeader(hdr, k, headersIn.optString(k, ""))
            }
        }
        putHeader(hdr, "User-Agent", o.optString("ua", ""))
        putHeader(hdr, "Referer", o.optString("ref", ""))
        if (hdr.keys.none { it.equals("User-Agent", true) }) hdr["User-Agent"] = DEFAULT_UA
        val keys = LinkedHashMap<String, String>()
        val srcKeys = o.optJSONObject("clearKeys")
        if (srcKeys != null) {
            val it = srcKeys.keys()
            while (it.hasNext()) {
                val rawKey = it.next()
                val kid = rawKey.replace("-", "").lowercase()
                val key = srcKeys.optString(rawKey, "").lowercase()
                if (Regex("^[0-9a-f]{32}$").matches(kid) && Regex("^[0-9a-f]{32}$").matches(key)) keys[kid] = key
            }
        }
        return Mirror(o.optString("sourceId", ""), o.optString("sourceName", ""), url,
                o.optBoolean("dash", false) || url.lowercase().contains(".mpd"),
                o.optString("licenseUrl", "").trim(), hdr, keys)
    }

    private fun applyMirror(m: Mirror) {
        streamUrl = m.url
        isDash = m.dash || m.url.lowercase().contains(".mpd")
        licenseUrl = m.licenseUrl
        requestHeaders = m.headers
        clearKeys = m.clearKeys
        readyReported = false
    }

    private fun reportHealth(ok: Boolean, reason: String) {
        try {
            val m = mirrors.getOrNull(mirrorIndex)
            RemoteServer.reportSourceHealth(m?.sourceId ?: "", ok, reason)
        } catch (e: Exception) { }
    }

    private fun tryFailover(reason: String): Boolean {
        reportHealth(false, reason)
        if (mirrorIndex + 1 >= mirrors.size) return false
        val old = mirrors[mirrorIndex]
        mirrorIndex++
        val next = mirrors[mirrorIndex]
        applyMirror(next)
        val oldName = old.sourceName.ifEmpty { "Source" }
        val nextName = next.sourceName.ifEmpty { "next source" }
        Log.i(TAG, "failover: $oldName -> $nextName ($reason)")
        try { Toast.makeText(this, "$oldName failed - trying $nextName", Toast.LENGTH_SHORT).show() } catch (e: Exception) { }
        handler.post { if (!isFinishing && !isDestroyed) buildPlayer() }
        return true
    }

    private fun putHeader(out: MutableMap<String, String>, rawKey: String, rawValue: String) {
        val k = rawKey.trim()
        val v = rawValue.trim()
        if (k.isEmpty() || v.isEmpty() || v.contains('\n') || v.contains('\r')) return
        val low = k.lowercase()
        if (low in listOf("host", "origin", "content-length", "connection", "accept-encoding", "transfer-encoding", "upgrade", "keep-alive")) return
        val name = when (low) {
            "cookie" -> "Cookie"
            "user-agent" -> "User-Agent"
            "referer", "referrer" -> "Referer"
            else -> k
        }
        out[name] = v
    }

    private fun mimeFor(): String? {
        val f = streamUrl.lowercase()
        return when {
            isDash || f.contains(".mpd") -> MimeTypes.APPLICATION_MPD
            f.contains(".m3u8") || f.contains(".m3u") -> MimeTypes.APPLICATION_M3U8
            f.contains(".mp4") || f.contains(".m4v") -> MimeTypes.VIDEO_MP4
            else -> null
        }
    }

    private fun buildPlayer() {
        val gen = generation.incrementAndGet()
        try { player?.release() } catch (e: Exception) { }
        player = null
        try { playerView.player = null } catch (e: Exception) { }
        lastError = null
        errorView.visibility = View.GONE
        spinner.visibility = View.VISIBLE
        if (streamUrl.isEmpty()) {
            if (tryFailover("No stream URL")) return
            showError("No stream is available for this channel.")
            return
        }
        val localKeys = LinkedHashMap(clearKeys)
        val needLicense = isDash && localKeys.isEmpty() && licenseUrl.isNotEmpty()
        Thread {
            var keys = localKeys
            var failure: String? = null
            try {
                if (needLicense) {
                    keys = LinkedHashMap(fetchLicenseKeys(licenseUrl))
                    if (keys.isEmpty()) failure = "ClearKey licence returned no keys."
                }
            } catch (e: Exception) {
                failure = e.message ?: "ClearKey licence request failed."
            }
            val fk = keys
            val ffail = failure
            handler.post {
                if (gen != generation.get() || isFinishing || isDestroyed) return@post
                if (ffail != null) { if (tryFailover(ffail)) return@post; showError(ffail); return@post }
                startExo(gen, fk)
            }
        }.start()
    }

    private fun fetchLicenseKeys(url: String): Map<String, String> {
        val hb = okhttp3.Headers.Builder()
            .add("User-Agent", "AniTV")
            .add("Accept", "application/json")
        for ((k, v) in requestHeaders) if (k.equals("Cookie", true)) { try { hb.add(k, v) } catch (e: Exception) { } }
        val req = Request.Builder().url(url).headers(hb.build()).get().build()
        client.newCall(req).execute().use { r ->
            if (!r.isSuccessful) throw RuntimeException("ClearKey licence HTTP ${r.code}")
            val body = r.body?.string() ?: ""
            return ClearKey.parseLicenseJson(body)
        }
    }

    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    private fun startExo(gen: Int, keys: Map<String, String>) {
        try {
            var ua = DEFAULT_UA
            for ((k, v) in requestHeaders) if (k.equals("User-Agent", true)) { ua = v; break }
            val http = DefaultHttpDataSource.Factory()
                .setUserAgent(ua)
                .setDefaultRequestProperties(requestHeaders)
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(20000)
                .setReadTimeoutMs(30000)
            val sources = DefaultMediaSourceFactory(http)
            if (isDash && keys.isNotEmpty()) {
                val callback = LocalMediaDrmCallback(ClearKey.licenseJson(keys).toByteArray(StandardCharsets.UTF_8))
                val drm = DefaultDrmSessionManager.Builder()
                    .setUuidAndExoMediaDrmProvider(C.CLEARKEY_UUID, FrameworkMediaDrm.DEFAULT_PROVIDER)
                    .setMultiSession(false)
                    .build(callback)
                sources.setDrmSessionManagerProvider { drm }
            }
            val attrs = AudioAttributes.Builder()
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .setUsage(C.USAGE_MEDIA)
                .build()
            val exo = ExoPlayer.Builder(this)
                .setMediaSourceFactory(sources)
                .setAudioAttributes(attrs, true)
                .setHandleAudioBecomingNoisy(true)
                .build()
            player = exo
            playerView.player = exo
            exo.addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(state: Int) {
                    if (gen != generation.get()) return
                    spinner.visibility = if (state == Player.STATE_BUFFERING) View.VISIBLE else View.GONE
                    if (state == Player.STATE_READY) {
                        lastError = null
                        errorView.visibility = View.GONE
                        showHudTemporarily()
                        if (!readyReported) { readyReported = true; reportHealth(true, "") }
                    }
                    if (state == Player.STATE_ENDED) showHudTemporarily()
                }
                override fun onPlayerError(error: PlaybackException) {
                    if (gen != generation.get()) return
                    val code = error.errorCodeName
                    val msg = error.message ?: ""
                    Log.e(TAG, "playback error $code $msg")
                    var friendly = "Playback failed."
                    val lower = (code + " " + msg).lowercase()
                    when {
                        lower.contains("403") || lower.contains("http 4") -> friendly = "The stream server rejected the request (HTTP error)."
                        lower.contains("drm") || lower.contains("clearkey") -> friendly = "This stream requires ClearKey DRM support on this TV."
                        lower.contains("network") || lower.contains("timeout") -> friendly = "Network unavailable or the stream timed out."
                        lower.contains("decod") -> friendly = "This TV cannot decode this stream."
                    }
                    if (tryFailover("$code $msg")) return
                    showError("$friendly\n$code")
                }
            })
            val item = MediaItem.Builder().setUri(streamUrl).apply {
                val mime = mimeFor()
                if (mime != null) setMimeType(mime)
            }.build()
            exo.setMediaItem(item)
            exo.playWhenReady = true
            exo.prepare()
            showHudTemporarily()
        } catch (e: Exception) {
            Log.e(TAG, "player setup failed", e)
            if (tryFailover(e.message ?: "player setup failed")) return
            showError(e.message ?: "This stream cannot be played on this device.")
        }
    }

    private fun showError(message: String) {
        lastError = message
        spinner.visibility = View.GONE
        errorView.text = "$message\n\nPress OK to try again  ·  Back to channels"
        errorView.visibility = View.VISIBLE
        showHudTemporarily()
    }

    private fun setHudVisible(show: Boolean) {
        hudVisible = show
        titleView.visibility = if (show) View.VISIBLE else View.GONE
        hintView.visibility = if (show) View.VISIBLE else View.GONE
        epgView.visibility = if (show && epgText.isNotEmpty() && epgView.text.toString() == epgText) View.VISIBLE else View.GONE
    }

    private fun showHudTemporarily() {
        setHudVisible(true)
        handler.removeCallbacks(hideHud)
        handler.postDelayed(hideHud, 5000)
    }

    private fun togglePlayPause() {
        val p = player ?: return
        if (p.isPlaying) p.pause() else p.play()
        showHudTemporarily()
    }

    /** Phone remote OK / arrows / Back while this native player is in front. */
    fun remoteKey(key: String): Boolean {
        when (key) {
            "ok", "play", "pause" -> {
                if (lastError != null) {
                    mirrorIndex = 0
                    if (mirrors.isNotEmpty()) applyMirror(mirrors[0])
                    buildPlayer()
                } else togglePlayPause()
                return true
            }
            "left" -> { seekBy(-10000L); return true }
            "right" -> { seekBy(10000L); return true }
            "back", "home" -> { finish(); return true }
            "up" -> { RemoteServer.adjustSystemVolume("volup"); return true }
            "down" -> { RemoteServer.adjustSystemVolume("voldown"); return true }
            "chup", "chdown" -> { return true }
        }
        return false
    }

    private fun seekBy(delta: Long) {
        val p = player ?: return
        val d = p.duration
        if (d > 0 && d != C.TIME_UNSET) {
            p.seekTo((p.currentPosition + delta).coerceIn(0L, d))
        }
        showHudTemporarily()
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val code = event.keyCode
        if (code == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP) finish()
            return true
        }
        val ok = code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER || code == KeyEvent.KEYCODE_SPACE || code == KeyEvent.KEYCODE_BUTTON_A
        val playPause = code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || code == KeyEvent.KEYCODE_MEDIA_PLAY || code == KeyEvent.KEYCODE_MEDIA_PAUSE
        if (ok || playPause) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                if (lastError != null) buildPlayer() else togglePlayPause()
            }
            showHudTemporarily()
            return true
        }
        if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_DPAD_RIGHT || code == KeyEvent.KEYCODE_MEDIA_REWIND || code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                val delta = if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_MEDIA_REWIND) -10000L else 10000L
                seekBy(delta)
            }
            showHudTemporarily()
            return true
        }
        if (event.action == KeyEvent.ACTION_DOWN) showHudTemporarily()
        return super.dispatchKeyEvent(event)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        hideSystemUi()
    }

    override fun onResume() {
        super.onResume()
        RemoteServer.setForeground(this)
        hideSystemUi()
        playerView.onResume()
        try { player?.play() } catch (e: Exception) { }
        handler.removeCallbacks(reminderTick)
        handler.post(reminderTick)
        if (lastEpgFetch == 0L || System.currentTimeMillis() - lastEpgFetch > 60000) startEpgLoad()
        showHudTemporarily()
    }

    override fun onPause() {
        handler.removeCallbacks(reminderTick)
        try { player?.pause() } catch (e: Exception) { }
        playerView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        epgGeneration.incrementAndGet()
        generation.incrementAndGet()
        handler.removeCallbacksAndMessages(null)
        try { player?.release() } catch (e: Exception) { }
        player = null
        super.onDestroy()
    }

    private fun startEpgLoad() {
        val eid = tvgId
        if (!Regex("^\\d{1,4}$").matches(eid) || channelId.startsWith("__catchup")) {
            epgText = ""
            epgView.visibility = View.GONE
            return
        }
        val gen = epgGeneration.incrementAndGet()
        lastEpgFetch = System.currentTimeMillis()
        Thread {
            var line = ""
            try {
                val now = System.currentTimeMillis()
                val tz = TimeZone.getDefault()
                val localDay = Math.floorDiv(now + tz.getOffset(now), 86400000L)
                val utcDay = Math.floorDiv(now, 86400000L)
                val off = (localDay - utcDay).toInt()
                val url = "https://jiotvapi.cdn.jio.com/apis/v1.3/getepg/get?offset=$off&channel_id=$eid&langId=6"
                val req = Request.Builder().url(url)
                    .header("usergroup", "tvYR7NSNn7rymo3F").header("usertype", "jio")
                    .header("appkey", "NzNiMDhlYzQyNjJm").header("devicetype", "phone")
                    .header("os", "android").header("deviceId", "55a8a2b6299fb995")
                    .header("appversioncode", "404").header("appversion", "7.1.7.P.20260225.1")
                    .header("lbcookie", "1").header("Accept", "application/json")
                    .get().build()
                epgHttp.newCall(req).execute().use { r ->
                    if (!r.isSuccessful) return@use
                    val body = r.body?.string() ?: return@use
                    val arr = JSONObject(body).optJSONArray("epg") ?: return@use
                    var cur: JSONObject? = null
                    var nxt: JSONObject? = null
                    var nxtStart = Long.MAX_VALUE
                    for (i in 0 until arr.length()) {
                        val p = arr.optJSONObject(i) ?: continue
                        var st = p.optLong("startEpoch", 0L)
                        var en = p.optLong("endEpoch", 0L)
                        if (st in 1..99999999999L) st *= 1000
                        if (en in 1..99999999999L) en *= 1000
                        if (now in st until en) cur = p
                        if (st > now && st < nxtStart && en > st) { nxt = p; nxtStart = st }
                    }
                    val parts = ArrayList<String>()
                    cur?.let { p ->
                        val st = p.optLong("startEpoch", 0L).let { if (it in 1..99999999999L) it * 1000 else it }
                        val en = p.optLong("endEpoch", 0L).let { if (it in 1..99999999999L) it * 1000 else it }
                        parts.add("NOW  " + p.optString("showname", "Programme") + "  ·  " + fmtEpgTime(st) + " – " + fmtEpgTime(en))
                    }
                    nxt?.let { p ->
                        val st = p.optLong("startEpoch", 0L).let { if (it in 1..99999999999L) it * 1000 else it }
                        parts.add("NEXT  " + p.optString("showname", "Programme") + "  ·  " + fmtEpgTime(st))
                    }
                    line = parts.joinToString("      ")
                }
            } catch (e: Exception) { Log.d(TAG, "epg: ${e.message}") }
            val text = line
            handler.post {
                if (gen != epgGeneration.get() || isFinishing || isDestroyed) return@post
                epgText = text
                if (text.isEmpty()) { epgView.visibility = View.GONE }
                else {
                    epgView.text = text
                    epgView.visibility = if (hudVisible) View.VISIBLE else View.GONE
                }
            }
        }.start()
    }

    private fun fmtEpgTime(ms: Long): String {
        return try { SimpleDateFormat("h:mm a", Locale.US).format(Date(ms)) } catch (e: Exception) { "" }
    }

    private fun checkNativeReminders() {
        try {
            val sp = getSharedPreferences("lucifer_epg", MODE_PRIVATE)
            val raw = sp.getString("reminders", "") ?: ""
            if (raw.isBlank()) return
            val root = JSONObject(raw)
            val auto = root.optBoolean("autoSwitch", false)
            val arr = root.optJSONArray("reminders") ?: return
            val now = System.currentTimeMillis()
            val keep = JSONArray()
            val due = ArrayList<JSONObject>()
            var changed = false
            for (i in 0 until arr.length()) {
                val r = arr.optJSONObject(i) ?: continue
                val st = r.optLong("startMs", 0L)
                val en = r.optLong("endMs", 0L)
                if (now >= st && now < st + 95000L) { due.add(r); changed = true }
                else if (en > now - 3600000L) keep.put(r)
                else changed = true
            }
            if (changed) {
                root.put("reminders", keep)
                sp.edit().putString("reminders", root.toString()).apply()
            }
            for (r in due) {
                val pTitle = r.optString("programTitle", "Programme")
                val cName = r.optString("channelName", "TV")
                Toast.makeText(this, "Reminder: $pTitle on $cName", Toast.LENGTH_LONG).show()
                val targetId = r.optString("channelId", "")
                val targetTvg = r.optString("channelTvgId", "")
                val same = (targetId.isNotEmpty() && targetId == channelId) || (targetTvg.isNotEmpty() && targetTvg == tvgId)
                Log.i(TAG, "native reminder due: $targetId/$targetTvg same=$same auto=$auto current=$channelId/$tvgId")
                if (auto && !same) {
                    Toast.makeText(this, "Switching to $cName for $pTitle", Toast.LENGTH_SHORT).show()
                    RemoteServer.openChannelInWeb(targetId, cName)
                    try { finish() } catch (e: Exception) { }
                    return
                }
            }
        } catch (e: Exception) { Log.d(TAG, "native reminder: ${e.message}") }
    }
}
