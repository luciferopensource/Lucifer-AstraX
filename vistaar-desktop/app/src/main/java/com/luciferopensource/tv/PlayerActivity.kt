package com.luciferopensource.tv

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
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
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager
import androidx.media3.exoplayer.drm.FrameworkMediaDrm
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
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
        private val ASPECT_KEYS = arrayOf("fit", "fill", "zoom", "16:9", "4:3")
        private val ASPECT_LABELS = arrayOf("Fit", "Fill", "Zoom", "16:9", "4:3")
        private val BUFFER_OPTIONS = intArrayOf(15, 30, 45, 60)
        private val SLEEP_OPTIONS = intArrayOf(0, 15, 30, 45, 60, 90)
        private const val VOD_MIN_MS = 180_000L
    }

    private data class ResumeEntry(val id: String, val name: String, val logo: String, val posMs: Long, val durMs: Long, val at: Long)

    private lateinit var root: FrameLayout
    private lateinit var playerView: PlayerView
    private lateinit var titleView: TextView
    private lateinit var hintView: TextView
    private lateinit var controlsBar: LinearLayout
    private lateinit var reconnectBanner: TextView
    private lateinit var spinner: ProgressBar
    private lateinit var errorView: TextView
    private lateinit var epgView: TextView
    private var player: ExoPlayer? = null
    private val handler = Handler(Looper.getMainLooper())
    private val generation = AtomicInteger(0)
    private val epgGeneration = AtomicInteger(0)
    private val hideHud = Runnable { if (!controlsOpen) setHudVisible(false) }
    private val reminderTick = object : Runnable {
        override fun run() {
            try { checkNativeReminders() } catch (e: Exception) { Log.w(TAG, "reminder: ${e.message}") }
            handler.postDelayed(this, 5000)
        }
    }
    private val playerTick = object : Runnable {
        override fun run() {
            try { tickPlaybackState() } catch (e: Exception) { Log.w(TAG, "tick: ${e.message}") }
            handler.postDelayed(this, 500)
        }
    }

    // Playback Polish state (shared with the WebView localStorage via the bridge).
    private var qualityPref = "auto"
    private var aspectKey = "fit"
    private var bufferSec = 30
    private var autoReconnect = true
    private var sleepAt = 0L
    private var sleepChoiceMinutes = 0
    private val audioPrefs = LinkedHashMap<String, String>()
    private val subsPrefs = LinkedHashMap<String, String>()
    private val resumeMap = LinkedHashMap<String, ResumeEntry>()
    private val savedPrefsKeys = HashSet<String>()

    // Native controls bar (Menu key / phone remote Menu).
    private val controlButtons = ArrayList<TextView>()
    private var controlsOpen = false
    private var controlIndex = 0
    private val controlLabels = ArrayList<String>()
    private var statusText = ""
    private var lastControlsSignature = ""

    // Track selection / resume / reconnect.
    private var tracksSig = ""
    private var resumePrompted = false
    private var lastVodSaveAt = 0L
    private var revertingResume = false
    private var connectivityManager: ConnectivityManager? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private var networkAvailable = true
    private var reconnectPending = false
    private var reconnectWaiting = false
    private var reconnectAttempts = 0
    private var reconnectRunnable: Runnable? = null
    private var stallSince = 0L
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

    // TV quick-zap playlist + Android TV decoder/tunneled settings (from WebView overlay).
    private data class ZapItem(
        val id: String, val name: String, val url: String, val dash: Boolean,
        val headers: Map<String, String>, val ua: String, val ref: String,
        val clearKeys: Map<String, String>, val licenseUrl: String,
        val sourceId: String, val sourceName: String, val tvgId: String = ""
    )
    private var deviceDecoder = "auto"
    private var deviceTunneled = false
    private var quickZapEnabled = true
    private var zapItems: List<ZapItem> = emptyList()
    private var zapOffset = 0
    private var zapTotal = 0
    private var zapIndex = -1
    private var lastZapIndex = -1
    private var zapOsd: TextView? = null
    private var numberBuffer = ""
    private val zapHide = Runnable { zapOsd?.visibility = View.GONE }
    private val numberTimeout = Runnable { commitNumberBuffer() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        hideSystemUi()

        val payload = intent?.getStringExtra(EXTRA_PAYLOAD) ?: ""
        try {
            parsePayload(payload)
            parsePlaybackPayload(payload)
        } catch (e: Exception) {
            Log.e(TAG, "bad payload: ${e.message}")
        }

        root = FrameLayout(this)
        root.setBackgroundColor(Color.parseColor("#07080A"))
        root.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob ->
            if (r - l != or - ol || b - t != ob - ot) applyAspect(false)
        }
        playerView = PlayerView(this).apply {
            setUseController(false)
            resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            setShutterBackgroundColor(Color.BLACK)
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER)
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

        zapOsd = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            setPadding(dp(22), dp(12), dp(22), dp(12))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#F212161E"))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), Color.parseColor("#5538E8FF"))
            }
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.END).apply {
                topMargin = dp(28); rightMargin = dp(40)
            }
        }
        root.addView(zapOsd)

        hintView = TextView(this).apply {
            text = "OK: Play / Pause   \u00b7   \u25c0 \u25b6: Seek 10s   \u00b7   Ch+/Ch\u2212: Zap   \u00b7   Digits: Channel   \u00b7   Menu: Controls   \u00b7   Back: Exit"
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

        reconnectBanner = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(22), dp(10), dp(22), dp(10))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E612161E"))
                cornerRadius = dp(18).toFloat()
                setStroke(dp(1), Color.parseColor("#33FFFFFF"))
            }
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.CENTER_HORIZONTAL).apply {
                topMargin = dp(150)
            }
        }
        root.addView(reconnectBanner)

        controlsBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(6), dp(8), dp(6))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E612161E"))
                cornerRadius = dp(16).toFloat()
                setStroke(dp(1), Color.parseColor("#33FFFFFF"))
            }
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
                bottomMargin = dp(94)
            }
        }
        root.addView(controlsBar, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
            bottomMargin = dp(96)
            leftMargin = dp(16)
            rightMargin = dp(16)
        })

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
        buildControlsBar()
        applyAspect(false)
        updateControlsBar()
        registerNetworkMonitor()
        buildPlayer()
        startEpgLoad()
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun parsePlaybackPayload(payload: String) {
        try {
            val o = JSONObject(payload)
            val pb = o.optJSONObject("playback") ?: return
            val p = pb.optJSONObject("prefs")
            if (p != null) {
                val q = p.optString("quality", "auto")
                qualityPref = if (q == "auto" || q == "1080" || q == "720" || q == "480") q else "auto"
                val a = p.optString("aspect", "fit")
                aspectKey = if (ASPECT_KEYS.contains(a)) a else "fit"
                val b = p.optInt("bufferSec", 30)
                bufferSec = if (BUFFER_OPTIONS.contains(b)) b else 30
                autoReconnect = p.optBoolean("autoReconnect", true)
                sleepAt = p.optLong("sleepAt", 0L)
                p.optJSONObject("audio")?.let { au ->
                    val it = au.keys()
                    while (it.hasNext()) {
                        val k = it.next()
                        val v = au.optString(k, "")
                        if (k.isNotEmpty() && v.isNotEmpty()) audioPrefs[k] = v else audioPrefs.remove(k)
                    }
                }
                p.optJSONObject("subs")?.let { su ->
                    val it = su.keys()
                    while (it.hasNext()) {
                        val k = it.next()
                        val v = su.optString(k, "")
                        if (k.isNotEmpty() && v.isNotEmpty()) subsPrefs[k] = v
                    }
                }
            }
            val arr = pb.optJSONArray("resume")
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val r = arr.optJSONObject(i) ?: continue
                    putResumeFromJson(r, r.optString("id", ""))
                }
            } else {
                val map = pb.optJSONObject("resume")
                if (map != null) {
                    val it = map.keys()
                    while (it.hasNext()) {
                        val k = it.next()
                        val r = map.optJSONObject(k) ?: continue
                        putResumeFromJson(r, k)
                    }
                }
            }
        } catch (e: Exception) { Log.w(TAG, "playback payload: ${e.message}") }
    }

    private fun putResumeFromJson(r: JSONObject, fallbackId: String) {
        val id = r.optString("id", fallbackId)
        if (id.isEmpty()) return
        val posSec = r.optDouble("pos", 0.0)
        val durSec = r.optDouble("dur", 0.0)
        if (posSec >= 5.0 && durSec >= 180.0 && posSec < durSec) {
            resumeMap[id] = ResumeEntry(id, r.optString("name", "Video"), r.optString("logo", ""),
                    (posSec * 1000).toLong(), (durSec * 1000).toLong(), r.optLong("at", 0L))
        }
    }

    private fun prefsJson(): JSONObject {
        val p = JSONObject()
        p.put("quality", qualityPref)
        p.put("aspect", aspectKey)
        p.put("bufferSec", bufferSec)
        p.put("autoReconnect", autoReconnect)
        p.put("sleepAt", sleepAt)
        val au = JSONObject(); for ((k, v) in audioPrefs) au.put(k, v)
        val su = JSONObject(); for ((k, v) in subsPrefs) su.put(k, v)
        p.put("audio", au); p.put("subs", su)
        return p
    }

    private fun syncPrefsToWeb() {
        try {
            val root = JSONObject().put("prefs", prefsJson())
            RemoteServer.reportPlaybackImport(root.toString())
        } catch (e: Exception) { Log.w(TAG, "sync prefs: ${e.message}") }
    }

    private fun syncResumeToWeb(entry: ResumeEntry) {
        try {
            val r = JSONObject()
                .put("id", entry.id).put("name", entry.name).put("logo", entry.logo)
                .put("pos", entry.posMs / 1000.0).put("dur", entry.durMs / 1000.0).put("at", entry.at)
            RemoteServer.reportPlaybackImport(JSONObject().put("resumeOne", r).toString())
        } catch (e: Exception) { Log.w(TAG, "sync resume: ${e.message}") }
    }

    private fun qualityLabel(): String = if (qualityPref == "auto") "Auto" else qualityPref + "p"
    private fun aspectLabel(): String = ASPECT_LABELS.getOrElse(ASPECT_KEYS.indexOf(aspectKey).let { if (it < 0) 0 else it }) { "Fit" }
    private fun audioShortLabel(): String {
        val pref = audioPrefs[channelId] ?: return "Auto"
        if (pref.isEmpty()) return "Auto"
        val base = pref.split("|").firstOrNull() ?: ""
        return if (base.isEmpty() || base == "und") "Track" else base.take(8).uppercase()
    }
    private fun subtitleShortLabel(): String {
        val pref = subsPrefs[channelId] ?: "off"
        if (pref == "off" || pref.isEmpty()) return "Off"
        if (pref == "auto") return "Auto"
        val lab = pref.split("|").getOrNull(1)?.substringBefore("#")?.trim().orEmpty()
        return lab.take(9).ifEmpty { "On" }
    }
    private fun sleepLabel(): String {
        if (sleepAt <= System.currentTimeMillis()) return "Off"
        val mins = Math.ceil((sleepAt - System.currentTimeMillis()) / 60000.0).toInt().coerceAtLeast(1)
        return if (mins >= 60) "${mins / 60}h${if (mins % 60 != 0) " ${mins % 60}m" else ""}" else "${mins}m"
    }
    private fun normalHint(): String = "OK: Play / Pause   \u00b7   \u25c0 \u25b6: Seek 10s   \u00b7   Ch+/Ch\u2212: Zap   \u00b7   Digits: Channel   \u00b7   Menu: Controls   \u00b7   Back: Exit"
    private fun controlsHint(): String = "\u25c0 \u25b6: Choose control   \u00b7   OK: Open / Toggle   \u00b7   Back: Close controls"

    private fun updateHintText() {
        if (!::hintView.isInitialized) return
        val text = when {
            statusText.isNotEmpty() -> statusText
            controlsOpen -> controlsHint()
            else -> normalHint()
        }
        if (hintView.text.toString() != text) hintView.text = text
    }

    private fun buildControlsBar() {
        controlsBar.removeAllViews()
        controlButtons.clear()
        controlLabels.clear()
        val placeholders = arrayOf("Quality", "Audio", "Subtitles", "Aspect", "Buffer", "Sleep", "Reconnect")
        for (i in placeholders.indices) {
            val tv = TextView(this).apply {
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
                gravity = Gravity.CENTER
                maxLines = 1
                setPadding(dp(6), dp(8), dp(6), dp(8))
                text = placeholders[i]
                isFocusable = false
                setOnClickListener {
                    controlIndex = i
                    openControls()
                    activateControl()
                }
            }
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            lp.setMargins(dp(2), 0, dp(2), 0)
            controlsBar.addView(tv, lp)
            controlButtons.add(tv)
            controlLabels.add(placeholders[i])
        }
    }

    private fun updateControlsBar() {
        if (!::controlsBar.isInitialized) return
        val labels = arrayOf(
            "Quality ${qualityLabel()}",
            "Audio ${audioShortLabel()}",
            "Subs ${subtitleShortLabel()}",
            "Aspect ${aspectLabel()}",
            "Buffer ${bufferSec}s",
            "Sleep ${sleepLabel()}",
            "Reconnect ${if (autoReconnect) "ON" else "OFF"}"
        )
        val sig = labels.joinToString("|") + "|" + controlIndex + "|" + controlsOpen
        if (sig == lastControlsSignature) return
        lastControlsSignature = sig
        for (i in controlButtons.indices) {
            val tv = controlButtons[i]
            tv.text = labels.getOrElse(i) { "" }
            val selected = controlsOpen && i == controlIndex
            tv.background = GradientDrawable().apply {
                setColor(if (selected) Color.parseColor("#38E8FF") else Color.parseColor("#26FFFFFF"))
                cornerRadius = dp(11).toFloat()
                if (selected) setStroke(dp(1), Color.parseColor("#B8F6FF"))
            }
            tv.setTextColor(if (selected) Color.parseColor("#071018") else Color.parseColor("#F2F5FA"))
            tv.alpha = if (controlsOpen) (if (i == controlIndex) 1f else 0.86f) else 0.5f
        }
        controlsBar.visibility = if (controlsOpen) View.VISIBLE else View.GONE
        updateHintText()
    }

    private fun openControls() {
        controlsOpen = true
        statusText = ""
        reconnectBanner.visibility = View.GONE
        setHudVisible(true)
        updateControlsBar()
        showHudTemporarily()
    }

    private fun closeControls() {
        controlsOpen = false
        controlsBar.visibility = View.GONE
        updateControlsBar()
        showHudTemporarily()
    }

    private fun toggleControls() {
        if (controlsOpen) closeControls() else openControls()
    }

    private fun activateControl() {
        when (controlIndex) {
            0 -> showQualityDialog()
            1 -> showAudioDialog()
            2 -> showSubtitlesDialog()
            3 -> showAspectDialog()
            4 -> showBufferDialog()
            5 -> showSleepDialog()
            6 -> {
                autoReconnect = !autoReconnect
                if (!autoReconnect) resetReconnect()
                syncPrefsToWeb(); updateControlsBar()
                Toast.makeText(this, if (autoReconnect) "Auto-reconnect ON" else "Auto-reconnect OFF", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun showChoice(title: String, items: Array<String>, selected: Int, onPick: (Int) -> Unit) {
        try {
            val dlg = AlertDialog.Builder(this)
                .setTitle(title)
                .setSingleChoiceItems(items, selected) { d, which ->
                    d.dismiss()
                    onPick(which)
                    showHudTemporarily()
                    updateControlsBar()
                }
                .setNegativeButton("Cancel") { d, _ -> d.dismiss(); updateControlsBar() }
                .create()
            dlg.setOnShowListener {
                dlg.window?.setBackgroundDrawable(GradientDrawable().apply {
                    setColor(Color.parseColor("#F0121620"))
                    cornerRadius = dp(20).toFloat()
                    setStroke(dp(1), Color.parseColor("#33FFFFFF"))
                })
            }
            dlg.show()
        } catch (e: Exception) { Log.w(TAG, "dialog: ${e.message}") }
    }

    private fun showQualityDialog() {
        val keys = arrayOf("auto", "1080", "720", "480")
        val labels = arrayOf("Auto", "1080p  -  Full HD", "720p  -  HD", "480p  -  SD / data saver")
        val sel = keys.indexOf(qualityPref).let { if (it < 0) 0 else it }
        showChoice("Video quality", labels, sel) { i ->
            qualityPref = keys[i]
            tracksSig = ""
            applyTrackPrefs(true)
            syncPrefsToWeb(); updateControlsBar()
            Toast.makeText(this, "Quality: ${qualityLabel()}", Toast.LENGTH_SHORT).show()
        }
    }

    private data class TrackOpt(val gi: Int, val ti: Int, val key: String, val label: String, val selected: Boolean)

    private fun audioOptions(): List<TrackOpt> {
        val out = ArrayList<TrackOpt>()
        val tracks = player?.currentTracks ?: return out
        val groups = tracks.groups
        for (gi in groups.indices) {
            val g = groups[gi]
            if (g.type != C.TRACK_TYPE_AUDIO) continue
            for (ti in 0 until g.length) {
                if (!g.isTrackSupported(ti)) continue
                val f = g.getTrackFormat(ti)
                out.add(TrackOpt(gi, ti, trackKey(f), trackLabel(f, "Audio ${out.size + 1}"), g.isTrackSelected(ti)))
            }
        }
        return out
    }

    private fun textOptions(): List<TrackOpt> {
        val out = ArrayList<TrackOpt>()
        val tracks = player?.currentTracks ?: return out
        val groups = tracks.groups
        for (gi in groups.indices) {
            val g = groups[gi]
            if (g.type != C.TRACK_TYPE_TEXT) continue
            for (ti in 0 until g.length) {
                if (!g.isTrackSupported(ti)) continue
                val f = g.getTrackFormat(ti)
                out.add(TrackOpt(gi, ti, trackKey(f), trackLabel(f, "Subtitles ${out.size + 1}"), g.isTrackSelected(ti)))
            }
        }
        return out
    }

    private fun showAudioDialog() {
        val opts = audioOptions()
        if (opts.isEmpty()) { Toast.makeText(this, "No audio tracks available", Toast.LENGTH_SHORT).show(); return }
        val saved = audioPrefs[channelId].orEmpty()
        val items = ArrayList<String>(); items.add("Auto / default")
        opts.forEach { items.add(it.label + if (it.selected) "  \u2713" else "") }
        var sel = 0
        for (i in opts.indices) if (opts[i].key == saved) sel = i + 1
        showChoice("Audio track & language", items.toTypedArray(), sel) { i ->
            if (i == 0) {
                audioPrefs[channelId] = ""
                player?.let { p ->
                    p.trackSelectionParameters = p.trackSelectionParameters.buildUpon().clearOverridesOfType(C.TRACK_TYPE_AUDIO).build()
                }
                tracksSig = trackPrefSignature()
                Toast.makeText(this, "Audio: Auto / default", Toast.LENGTH_SHORT).show()
            } else {
                val opt = opts[i - 1]
                audioPrefs[channelId] = opt.key
                tracksSig = ""
                applyTrackPrefs(true)
                Toast.makeText(this, "Audio: ${opt.label}", Toast.LENGTH_SHORT).show()
            }
            syncPrefsToWeb(); updateControlsBar()
        }
    }

    private fun showSubtitlesDialog() {
        val opts = textOptions()
        val saved = subsPrefs[channelId] ?: "off"
        val items = ArrayList<String>(); items.add("Off"); items.add("Auto (preferred language)")
        opts.forEach { items.add(it.label + if (it.selected) "  \u2713" else "") }
        var sel = if (saved == "auto") 1 else 0
        for (i in opts.indices) if (opts[i].key == saved) sel = i + 2
        showChoice("Subtitles", items.toTypedArray(), sel) { i ->
            when (i) {
                0 -> subsPrefs[channelId] = "off"
                1 -> subsPrefs[channelId] = "auto"
                else -> subsPrefs[channelId] = opts[i - 2].key
            }
            tracksSig = ""
            applyTrackPrefs(true)
            syncPrefsToWeb(); updateControlsBar()
            Toast.makeText(this, "Subtitles: ${subtitleShortLabel()}", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showAspectDialog() {
        val labels = arrayOf(
            "Fit  -  show the whole picture",
            "Fill  -  fill screen, crop edges",
            "Zoom  -  fill and zoom in",
            "16:9  -  force widescreen frame",
            "4:3  -  force classic frame"
        )
        val sel = ASPECT_KEYS.indexOf(aspectKey).let { if (it < 0) 0 else it }
        showChoice("Aspect ratio", labels, sel) { i ->
            aspectKey = ASPECT_KEYS[i]
            applyAspect(true)
            syncPrefsToWeb(); updateControlsBar()
        }
    }

    private fun showBufferDialog() {
        val items = arrayOf(
            "Auto-reconnect: ${if (autoReconnect) "ON" else "OFF"}",
            "Buffer 15s  -  Data saver",
            "Buffer 30s  -  Balanced",
            "Buffer 45s  -  Smooth",
            "Buffer 60s  -  Maximum"
        )
        var sel = 1
        for (i in BUFFER_OPTIONS.indices) if (BUFFER_OPTIONS[i] == bufferSec) sel = i + 1
        showChoice("Playback & buffer", items, sel) { i ->
            if (i == 0) {
                autoReconnect = !autoReconnect
                if (!autoReconnect) resetReconnect()
                Toast.makeText(this, if (autoReconnect) "Auto-reconnect ON" else "Auto-reconnect OFF", Toast.LENGTH_SHORT).show()
            } else {
                bufferSec = BUFFER_OPTIONS[i - 1]
                Toast.makeText(this, "Player buffer: ${bufferSec}s (next load)", Toast.LENGTH_SHORT).show()
            }
            syncPrefsToWeb(); updateControlsBar()
        }
    }

    private fun showSleepDialog() {
        val labels = arrayOf("Off", "15 minutes", "30 minutes", "45 minutes", "60 minutes", "90 minutes")
        var sel = 0
        if (sleepAt > System.currentTimeMillis()) {
            val leftMin = ((sleepAt - System.currentTimeMillis()) / 60000.0).toInt()
            var bestDiff = Int.MAX_VALUE
            for (i in 1 until SLEEP_OPTIONS.size) {
                val d = Math.abs(SLEEP_OPTIONS[i] - leftMin)
                if (d < bestDiff) { bestDiff = d; sel = i }
            }
        }
        showChoice("Sleep timer", labels, sel) { i ->
            val mins = SLEEP_OPTIONS[i]
            if (mins <= 0) {
                sleepAt = 0L; sleepChoiceMinutes = 0
                Toast.makeText(this, "Sleep timer off", Toast.LENGTH_SHORT).show()
            } else {
                sleepAt = System.currentTimeMillis() + mins * 60000L
                sleepChoiceMinutes = mins
                Toast.makeText(this, "Sleep timer: $mins minutes", Toast.LENGTH_SHORT).show()
            }
            syncPrefsToWeb(); updateControlsBar()
        }
    }

    private fun applyAspect(announce: Boolean) {
        if (!::playerView.isInitialized || !::root.isInitialized) return
        val w = root.width; val h = root.height
        if (w <= 0 || h <= 0) return
        val mode = ASPECT_KEYS.indexOf(aspectKey).let { if (it < 0) 0 else it }
        if (mode == 3 || mode == 4) {
            val ratio = if (mode == 3) 16f / 9f else 4f / 3f
            var vw = w; var vh = Math.round(w / ratio)
            if (vh > h) { vh = h; vw = Math.round(h * ratio) }
            playerView.layoutParams = FrameLayout.LayoutParams(vw, vh, Gravity.CENTER)
            playerView.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FILL
        } else {
            playerView.layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER)
            playerView.resizeMode = when (mode) {
                0 -> AspectRatioFrameLayout.RESIZE_MODE_FIT
                1 -> AspectRatioFrameLayout.RESIZE_MODE_FILL
                else -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
            }
        }
        if (announce) Toast.makeText(this, "Aspect: ${ASPECT_LABELS[mode]}", Toast.LENGTH_SHORT).show()
    }

    private fun fmt(ms: Long): String {
        if (ms <= 0) return "0:00"
        val total = ms / 1000
        val h = total / 3600; val m = (total % 3600) / 60; val s = total % 60
        return if (h > 0) "$h:${String.format(Locale.US, "%02d:%02d", m, s)}" else "$m:${String.format(Locale.US, "%02d", s)}"
    }

    // ---- Track selection helpers ----
    private fun langName(code: String?): String {
        if (code.isNullOrBlank()) return ""
        val base = code.trim().lowercase().split('-', '_').firstOrNull() ?: return ""
        return when (base) {
            "hi", "hin" -> "Hindi"; "en", "eng" -> "English"; "ta", "tam" -> "Tamil"
            "te", "tel" -> "Telugu"; "ml", "mal" -> "Malayalam"; "kn", "kan" -> "Kannada"
            "mr", "mar" -> "Marathi"; "bn", "ben" -> "Bengali"; "gu", "guj" -> "Gujarati"
            "pa", "pan", "pun" -> "Punjabi"; "ur", "urd" -> "Urdu"; "or", "ori" -> "Odia"
            "as", "asm" -> "Assamese"; "ne", "nep" -> "Nepali"; "fr", "fra", "fre" -> "French"
            "bho" -> "Bhojpuri"; "und" -> ""; else -> if (base.length <= 3) base.uppercase() else code.trim()
        }
    }

    private fun langCode(name: String?): String {
        return when (name?.trim()?.lowercase().orEmpty()) {
            "hindi" -> "hi"; "english" -> "en"; "tamil" -> "ta"; "telugu" -> "te"
            "malayalam" -> "ml"; "kannada" -> "kn"; "marathi" -> "mr"; "bengali" -> "bn"
            "gujarati" -> "gu"; "punjabi" -> "pa"; "urdu" -> "ur"; "odia", "oriya" -> "or"
            "assamese" -> "as"; "nepali" -> "ne"; "french" -> "fr"; "bhojpuri" -> "bho"
            else -> { val l = name?.trim()?.lowercase().orEmpty(); if (l.length == 2 || l.length == 3) l else "" }
        }
    }

    private fun trackKey(f: androidx.media3.common.Format): String =
        (f.language ?: "").trim().lowercase() + "|" + (f.label ?: "").trim()

    private fun trackLabel(f: androidx.media3.common.Format, fallback: String): String {
        val lab = (f.label ?: "").trim()
        val nice = langName(f.language)
        var base = if (lab.isNotEmpty()) lab else if (nice.isNotEmpty()) nice else fallback
        if (nice.isNotEmpty() && !base.lowercase().contains(nice.lowercase())) base += "  \u00b7  $nice"
        else if (nice.isEmpty() && !f.language.isNullOrBlank() && !base.lowercase().contains((f.language ?: "").lowercase())) base += "  \u00b7  ${f.language}"
        return base
    }

    private data class Pick(val gi: Int, val ti: Int, val height: Int)

    private fun bestVideoPick(tracks: Tracks, targetHeight: Int): Pick? {
        if (targetHeight <= 0) return null
        var best: Pick? = null; var bestScore = Int.MAX_VALUE
        var fallback: Pick? = null; var fallbackScore = Int.MAX_VALUE
        val groups = tracks.groups
        for (gi in groups.indices) {
            val g = groups[gi]
            if (g.type != C.TRACK_TYPE_VIDEO) continue
            for (ti in 0 until g.length) {
                if (!g.isTrackSupported(ti)) continue
                val h = g.getTrackFormat(ti).height.let { if (it > 0) it else 0 }
                val pick = Pick(gi, ti, h)
                if (h > 0 && h <= targetHeight) {
                    val score = (targetHeight - h) * 1000 + (if (h == targetHeight) 0 else 1)
                    if (score < bestScore) { bestScore = score; best = pick }
                }
                val fs = if (h <= 0) 100000 else Math.abs(h - targetHeight)
                if (fs < fallbackScore) { fallbackScore = fs; fallback = pick }
            }
        }
        return best ?: fallback
    }

    private fun findTrackPick(tracks: Tracks, type: Int, key: String): Pick? {
        if (key.isEmpty()) return null
        val groups = tracks.groups
        for (gi in groups.indices) {
            val g = groups[gi]
            if (g.type != type) continue
            for (ti in 0 until g.length) {
                if (!g.isTrackSupported(ti)) continue
                val k = trackKey(g.getTrackFormat(ti))
                if (k == key || k.split("|").firstOrNull() == key.split("|").firstOrNull()) return Pick(gi, ti, 0)
            }
        }
        return null
    }

    private fun trackPrefSignature(): String =
        "$channelId|$qualityPref|${audioPrefs[channelId].orEmpty()}|${subsPrefs[channelId] ?: "off"}"

    private fun applyTrackPrefs(force: Boolean) {
        val p = player ?: return
        val tracks = p.currentTracks
        if (tracks.groups.isEmpty()) return
        val sig = trackPrefSignature()
        if (!force && sig == tracksSig) return
        tracksSig = sig
        val groups = tracks.groups
        val b = p.trackSelectionParameters.buildUpon()

        if (qualityPref == "auto") b.clearOverridesOfType(C.TRACK_TYPE_VIDEO)
        else {
            bestVideoPick(tracks, qualityPref.toIntOrNull() ?: 0)?.let { pick ->
                b.setOverrideForType(TrackSelectionOverride(groups[pick.gi].mediaTrackGroup, pick.ti))
            }
        }

        val audioKey = audioPrefs[channelId].orEmpty()
        if (audioKey.isNotEmpty()) {
            findTrackPick(tracks, C.TRACK_TYPE_AUDIO, audioKey)?.let { pick ->
                b.setOverrideForType(TrackSelectionOverride(groups[pick.gi].mediaTrackGroup, pick.ti))
            }
        }

        b.clearOverridesOfType(C.TRACK_TYPE_TEXT)
        val subKey = subsPrefs[channelId] ?: "off"
        if (subKey == "off" || subKey.isEmpty()) {
            b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
        } else if (subKey == "auto") {
            b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
            val lc = langCode(langName(groups.firstOrNull { it.type == C.TRACK_TYPE_TEXT }?.let {
                if (it.length > 0) it.getTrackFormat(0).language else null
            }))
            if (lc.isNotEmpty()) b.setPreferredTextLanguage(lc)
        } else {
            val pick = findTrackPick(tracks, C.TRACK_TYPE_TEXT, subKey)
            b.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
            if (pick != null) b.setOverrideForType(TrackSelectionOverride(groups[pick.gi].mediaTrackGroup, pick.ti))
        }
        p.trackSelectionParameters = b.build()
        updateControlsBar()
    }

    // ---- Auto-reconnect, buffer, sleep timer and VOD resume ----
    private fun buildLoadControl(): DefaultLoadControl {
        val maxMs = bufferSec * 1000
        val minMs = Math.min(15000, maxMs)
        val playMs = Math.min(2500, Math.max(1000, maxMs / 6))
        val afterMs = Math.min(5000, Math.max(1500, maxMs / 3))
        return DefaultLoadControl.Builder()
            .setBufferDurationsMs(minMs, maxMs, playMs, afterMs)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build()
    }

    private fun isNetworkAvailable(): Boolean {
        return try {
            val cm = connectivityManager ?: (getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager)?.also { connectivityManager = it }
            val n = cm?.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(n) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (e: Exception) { true }
    }

    private fun registerNetworkMonitor() {
        try {
            val cm = (getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager) ?: return
            connectivityManager = cm
            networkAvailable = isNetworkAvailable()
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    handler.post {
                        networkAvailable = true
                        if (reconnectWaiting && autoReconnect && !isFinishing && !isDestroyed) {
                            reconnectWaiting = false
                            reconnectPending = true
                            reconnectAttempts = 0
                            showStatus("Network restored \u2014 reconnecting\u2026")
                            reconnectRunnable?.let { handler.removeCallbacks(it) }
                            val r = Runnable { reconnectPending = false; if (!isFinishing && autoReconnect) buildPlayer() }
                            reconnectRunnable = r
                            handler.postDelayed(r, 350)
                        }
                    }
                }
                override fun onLost(network: Network) {
                    handler.post {
                        networkAvailable = false
                        if (reconnectWaiting && autoReconnect) showStatus("Network lost \u2014 waiting to reconnect\u2026")
                    }
                }
            }
            networkCallback = cb
            cm.registerNetworkCallback(NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), cb)
        } catch (e: Exception) { Log.w(TAG, "network monitor: ${e.message}") }
    }

    private fun unregisterNetworkMonitor() {
        try { connectivityManager?.let { cm -> networkCallback?.let { cm.unregisterNetworkCallback(it) } } } catch (e: Exception) { }
        networkCallback = null
    }

    private fun showStatus(text: String) {
        statusText = text
        if (::reconnectBanner.isInitialized) {
            reconnectBanner.text = text
            reconnectBanner.visibility = View.VISIBLE
        }
        updateHintText()
        showHudTemporarily()
        if (::spinner.isInitialized) spinner.visibility = View.VISIBLE
    }

    private fun clearStatus() {
        statusText = ""
        if (::reconnectBanner.isInitialized) reconnectBanner.visibility = View.GONE
        updateHintText()
    }

    private fun resetReconnect() {
        reconnectRunnable?.let { handler.removeCallbacks(it) }
        reconnectRunnable = null
        reconnectPending = false
        reconnectWaiting = false
        reconnectAttempts = 0
        stallSince = 0L
        if (null == player || player?.playbackState != Player.STATE_READY) clearStatus()
        else clearStatus()
    }

    private fun isNetworkError(e: PlaybackException): Boolean {
        val code = e.errorCode
        if (code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
            code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ||
            code == PlaybackException.ERROR_CODE_IO_UNSPECIFIED || code == PlaybackException.ERROR_CODE_TIMEOUT) return true
        val m = (e.errorCodeName + " " + (e.message ?: "")).lowercase()
        return isNetworkish(m)
    }

    private fun isNetworkish(raw: String): Boolean {
        val m = raw.lowercase()
        if (Regex("(?i)\\b(401|403|404|410|450)\\b").containsMatchIn(m)) return false
        return m.contains("network") || m.contains("timeout") || m.contains("timed out") || m.contains("connect") ||
                m.contains("offline") || m.contains("unreachable") || m.contains("socket") || m.contains("unknownhost") || m.contains("source error")
    }

    private fun scheduleReconnect(reason: String): Boolean {
        if (!autoReconnect) return false
        if (reconnectPending) return true
        if (reconnectAttempts >= 3) { resetReconnect(); return false }
        if (!isNetworkAvailable()) {
            reconnectWaiting = true; reconnectPending = false
            showStatus("Network lost \u2014 waiting to reconnect\u2026")
            return true
        }
        reconnectAttempts++
        val attempt = reconnectAttempts
        reconnectWaiting = false; reconnectPending = true
        showStatus("Reconnecting\u2026 attempt $attempt of 3")
        val delay = Math.min(6000L, 1200L * attempt)
        reconnectRunnable?.let { handler.removeCallbacks(it) }
        val r = Runnable {
            reconnectRunnable = null
            reconnectPending = false
            if (isFinishing || isDestroyed || !autoReconnect) { clearStatus(); return@Runnable }
            if (!isNetworkAvailable()) {
                reconnectWaiting = true
                showStatus("Network lost \u2014 waiting to reconnect\u2026")
                return@Runnable
            }
            buildPlayer()
        }
        reconnectRunnable = r
        handler.postDelayed(r, delay)
        return true
    }

    private fun isVod(): Boolean {
        val p = player ?: return false
        try { if (p.isCurrentMediaItemLive) return false } catch (e: Exception) { }
        val d = p.duration
        return d > 0 && d != C.TIME_UNSET && d >= VOD_MIN_MS
    }

    private fun maybeOfferResume() {
        if (resumePrompted || revertingResume) return
        if (!isVod()) { resumePrompted = true; return }
        val p = player ?: return
        val rec = resumeMap[channelId]
        if (rec == null) { resumePrompted = true; return }
        val dur = p.duration
        if (rec.posMs < 15000L || rec.posMs > dur - 15000L) {
            resumeMap.remove(channelId)
            val cleared = ResumeEntry(channelId, rec.name, rec.logo, 0, 0, System.currentTimeMillis())
            syncResumeToWeb(cleared)
            resumePrompted = true
            return
        }
        resumePrompted = true
        p.pause()
        try {
            AlertDialog.Builder(this)
                .setTitle("Continue watching")
                .setMessage("Resume ${rec.name} from ${fmt(rec.posMs)}?\n\n${fmt(dur)} total")
                .setPositiveButton("Resume") { _, _ ->
                    revertingResume = true
                    if (player != null) {
                        player?.seekTo(rec.posMs)
                        player?.play()
                        Toast.makeText(this, "Resumed from ${fmt(rec.posMs)}", Toast.LENGTH_SHORT).show()
                    }
                    showHudTemporarily()
                    handler.postDelayed({ revertingResume = false }, 600)
                }
                .setNegativeButton("Start over") { _, _ ->
                    resumeMap.remove(channelId)
                    syncResumeToWeb(ResumeEntry(channelId, rec.name, rec.logo, 0, 0, System.currentTimeMillis()))
                    player?.seekTo(0); player?.play()
                    showHudTemporarily()
                }
                .setCancelable(false)
                .show()
        } catch (e: Exception) { Log.w(TAG, "resume dialog: ${e.message}") }
    }

    private fun saveResume(force: Boolean) {
        if (revertingResume) return
        val p = player ?: return
        if (!isVod() || channelId.isEmpty()) return
        val dur = p.duration
        val pos = p.currentPosition
        if (dur < VOD_MIN_MS || pos < 10000L) return
        val now = System.currentTimeMillis()
        if (!force && now - lastVodSaveAt < 5000L) return
        lastVodSaveAt = now
        val name = title.ifEmpty { "Video" }
        if (p.playbackState == Player.STATE_ENDED || pos >= dur - 25000L || pos >= (dur * 0.985).toLong()) {
            if (resumeMap.containsKey(channelId)) {
                resumeMap.remove(channelId)
                syncResumeToWeb(ResumeEntry(channelId, name, "", 0, 0, now))
            }
            return
        }
        val rec = ResumeEntry(channelId, name, "", pos, dur, now)
        resumeMap[channelId] = rec
        syncResumeToWeb(rec)
    }

    private fun tickPlaybackState() {
        val now = System.currentTimeMillis()
        // Sleep timer
        if (sleepAt > 0L) {
            if (now >= sleepAt) {
                sleepAt = 0L; sleepChoiceMinutes = 0
                try { player?.pause() } catch (e: Exception) { }
                syncPrefsToWeb(); updateControlsBar()
                clearStatus()
                Toast.makeText(this, "Sleep timer ended \u2014 paused", Toast.LENGTH_SHORT).show()
                showHudTemporarily()
            } else updateControlsBar()
        }
        val p = player ?: return
        // VOD resume saves
        if (p.isPlaying) saveResume(false)
        // Buffering / stall watchdog
        val buffering = p.playbackState == Player.STATE_BUFFERING && p.playWhenReady
        if (!buffering || reconnectPending || reconnectWaiting || revertingResume) {
            stallSince = 0L
        } else if (autoReconnect) {
            if (stallSince == 0L) stallSince = now
            else if (now - stallSince > 12000L) {
                stallSince = 0L
                if (reconnectAttempts >= 3) { reconnectAttempts = 0; showStatus("Stream stalled \u2014 reconnecting\u2026"); buildPlayer() }
                else scheduleReconnect("Stream stalled")
            }
        }
    }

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
        parseDeviceAndZap(o)
    }

    private fun parseZapKeys(srcKeys: JSONObject?): Map<String, String> {
        val keys = LinkedHashMap<String, String>()
        if (srcKeys != null) {
            val it = srcKeys.keys()
            while (it.hasNext()) {
                val rawKey = it.next()
                val kid = rawKey.replace("-", "").lowercase()
                val key = srcKeys.optString(rawKey, "").lowercase()
                if (Regex("^[0-9a-f]{32}$").matches(kid) && Regex("^[0-9a-f]{32}$").matches(key)) keys[kid] = key
            }
        }
        return keys
    }

    private fun parseDeviceAndZap(o: JSONObject) {
        try {
            val dev = o.optJSONObject("device")
            if (dev != null) {
                val d = dev.optString("decoder", "auto")
                deviceDecoder = if (d == "hw" || d == "sw" || d == "auto") d else "auto"
                deviceTunneled = dev.optBoolean("tunneled", false)
                quickZapEnabled = dev.optBoolean("quickZap", true)
            }
            zapOffset = o.optInt("zapOffset", 0)
            zapTotal = o.optInt("zapTotal", 0)
            val arr = o.optJSONArray("zap")
            val list = ArrayList<ZapItem>()
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val z = arr.optJSONObject(i) ?: continue
                    val id = z.optString("i", "")
                    val url = z.optString("u", "")
                    if (id.isEmpty() || url.isEmpty()) continue
                    val hdr = LinkedHashMap<String, String>()
                    z.optJSONObject("h")?.let { h ->
                        val it = h.keys()
                        while (it.hasNext()) {
                            val k = it.next()
                            putHeader(hdr, k, h.optString(k, ""))
                        }
                    }
                    putHeader(hdr, "User-Agent", z.optString("ua", ""))
                    putHeader(hdr, "Referer", z.optString("rf", ""))
                    if (hdr.keys.none { it.equals("User-Agent", true) }) hdr["User-Agent"] = DEFAULT_UA
                    list.add(ZapItem(
                        id = id, name = z.optString("n", "Channel"), url = url,
                        dash = z.optBoolean("d", false) || url.lowercase().contains(".mpd"),
                        headers = hdr, ua = z.optString("ua", ""), ref = z.optString("rf", ""),
                        clearKeys = parseZapKeys(z.optJSONObject("ck")), licenseUrl = z.optString("lu", ""),
                        sourceId = z.optString("sid", ""), sourceName = z.optString("sn", ""),
                        tvgId = z.optString("tg", "")
                    ))
                }
            }
            if (list.isNotEmpty()) {
                zapItems = list
                if (zapTotal <= 0) zapTotal = zapOffset + list.size
                zapIndex = list.indexOfFirst { it.id == channelId }
                if (zapIndex < 0) zapIndex = list.indexOfFirst { it.id == tvgId }
            }
        } catch (e: Exception) { Log.w(TAG, "parseDeviceAndZap: ${e.message}") }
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
        stallSince = 0L
        readyReported = false
        tracksSig = ""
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
                if (ffail != null) {
                    if (autoReconnect && isNetworkish(ffail) && scheduleReconnect(ffail)) return@post
                    if (tryFailover(ffail)) return@post
                    showError(ffail); return@post
                }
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

    private fun deviceCodecSelector(): MediaCodecSelector {
        if (deviceDecoder != "hw" && deviceDecoder != "sw") return MediaCodecSelector.DEFAULT
        return MediaCodecSelector { mimeType, requiresSecureDecoder, requiresTunneledPlayback ->
            val all = MediaCodecSelector.DEFAULT.getDecoderInfos(mimeType, requiresSecureDecoder, requiresTunneledPlayback)
            val filtered = all.filter { info ->
                if (deviceDecoder == "sw") info.softwareOnly else info.hardwareAccelerated && !info.softwareOnly
            }
            if (filtered.isEmpty()) all else filtered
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
            val renderers = DefaultRenderersFactory(this)
                .setEnableDecoderFallback(true)
                .setMediaCodecSelector(deviceCodecSelector())
            val trackSelector = DefaultTrackSelector(this)
            try {
                trackSelector.setParameters(trackSelector.buildUponParameters().setTunnelingEnabled(deviceTunneled))
            } catch (e: Exception) { Log.w(TAG, "tunneled params: ${e.message}") }
            val exo = ExoPlayer.Builder(this)
                .setRenderersFactory(renderers)
                .setTrackSelector(trackSelector)
                .setMediaSourceFactory(sources)
                .setAudioAttributes(attrs, true)
                .setHandleAudioBecomingNoisy(true)
                .setLoadControl(buildLoadControl())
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
                        stallSince = 0L
                        if (statusText.isNotEmpty()) { resetReconnect() }
                        applyTrackPrefs(false)
                        maybeOfferResume()
                        updateControlsBar()
                        showHudTemporarily()
                        if (!readyReported) { readyReported = true; reportHealth(true, "") }
                    }
                    if (state == Player.STATE_ENDED) {
                        saveResume(true)
                        showHudTemporarily()
                    }
                }
                override fun onTracksChanged(tracks: Tracks) {
                    if (gen != generation.get()) return
                    applyTrackPrefs(false)
                }
                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    if (gen != generation.get()) return
                    updateControlsBar()
                }
                override fun onPlayerError(error: PlaybackException) {
                    if (gen != generation.get()) return
                    val code = error.errorCodeName
                    val msg = error.message ?: ""
                    Log.e(TAG, "playback error $code $msg")
                    if (autoReconnect && isNetworkError(error) && scheduleReconnect("$code $msg")) return
                    reconnectAttempts = 0
                    reconnectPending = false
                    reconnectWaiting = false
                    clearStatus()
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
        if (::controlsBar.isInitialized) controlsBar.visibility = if (show && controlsOpen) View.VISIBLE else View.GONE
        if (::reconnectBanner.isInitialized) reconnectBanner.visibility = if (statusText.isNotEmpty()) View.VISIBLE else View.GONE
        updateHintText()
    }

    private fun showHudTemporarily() {
        if (controlsOpen) {
            setHudVisible(true)
            handler.removeCallbacks(hideHud)
            return
        }
        setHudVisible(true)
        handler.removeCallbacks(hideHud)
        handler.postDelayed(hideHud, 5000)
    }

    private fun togglePlayPause() {
        val p = player ?: return
        if (p.isPlaying) p.pause() else p.play()
        showHudTemporarily()
    }

    /** Phone remote OK / arrows / Menu / Back while this native player is in front. */
    fun remoteKey(key: String): Boolean {
        if (controlsOpen) {
            when (key) {
                "left" -> { controlIndex = (controlIndex - 1 + controlLabels.size) % controlLabels.size; updateControlsBar(); return true }
                "right" -> { controlIndex = (controlIndex + 1) % controlLabels.size; updateControlsBar(); return true }
                "ok", "play", "pause" -> { activateControl(); return true }
                "back" -> { closeControls(); return true }
                "menu" -> { closeControls(); return true }
                "up", "down", "chup", "chdown" -> return true
            }
        }
        when (key) {
            "menu" -> { toggleControls(); return true }
            "ok", "play", "pause" -> {
                if (lastError != null) {
                    mirrorIndex = 0
                    if (mirrors.isNotEmpty()) applyMirror(mirrors[0])
                    resumePrompted = false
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

    // ---- TV quick zapping: Ch+/Ch-, direct number, last-channel recall ----
    private fun showZapOsd(big: String, line1: String, line2: String) {
        val v = zapOsd ?: return
        v.text = if (line2.isNotEmpty()) "$big  ·  $line1\n$line2" else "$big  ·  $line1"
        v.visibility = View.VISIBLE
        handler.removeCallbacks(zapHide)
        handler.postDelayed(zapHide, 2800)
    }

    private fun applyZapItem(target: Int) {
        if (target < 0 || target >= zapItems.size) return
        val prev = zapIndex
        if (prev >= 0 && prev != target) lastZapIndex = prev
        zapIndex = target
        val z = zapItems[target]
        handler.removeCallbacks(numberTimeout)
        numberBuffer = ""
        try { saveResume(true) } catch (e: Exception) { }
        try { player?.release() } catch (e: Exception) { }
        player = null
        title = z.name
        channelId = z.id
        tvgId = z.tvgId.trim()
        if (!Regex("^\\d{1,4}$").matches(tvgId) && Regex("^\\d{1,4}$").matches(channelId)) tvgId = channelId
        streamUrl = z.url
        isDash = z.dash
        requestHeaders = z.headers
        clearKeys = z.clearKeys
        licenseUrl = z.licenseUrl
        mirrors = listOf(Mirror(z.sourceId, z.sourceName, z.url, z.dash, z.licenseUrl, z.headers, z.clearKeys))
        mirrorIndex = 0
        readyReported = false
        tracksSig = ""
        resumePrompted = false
        lastVodSaveAt = 0L
        lastError = null
        epgText = ""
        lastEpgFetch = 0L
        epgGeneration.incrementAndGet()
        try {
            if (::titleView.isInitialized) titleView.text = if (title.isNotEmpty()) "LUCIFER ASTRAX  ·  $title" else "LUCIFER ASTRAX"
            if (::epgView.isInitialized) epgView.visibility = View.GONE
        } catch (e: Exception) { }
        resetReconnect()
        clearStatus()
        updateHintText()
        buildPlayer()
        try { startEpgLoad() } catch (e: Exception) { }
        val num = zapOffset + target + 1
        val last = if (lastZapIndex >= 0 && lastZapIndex < zapItems.size) zapItems[lastZapIndex].name else ""
        showZapOsd(num.toString(), z.name, if (last.isNotEmpty()) "Last: $last" else "OK: Playback controls  ·  Back: Channels")
    }

    private fun zapBy(delta: Int) {
        if (!quickZapEnabled || zapItems.isEmpty()) return
        val target = if (zapIndex < 0) { if (delta < 0) zapItems.size - 1 else 0 } else (zapIndex + delta + zapItems.size) % zapItems.size
        if (target == zapIndex) { val z = zapItems[target]; showZapOsd((zapOffset + target + 1).toString(), z.name, ""); return }
        applyZapItem(target)
    }

    private fun zapRecallLast() {
        if (!quickZapEnabled) return
        val prev = lastZapIndex
        if (prev < 0 || prev >= zapItems.size || prev == zapIndex) {
            showZapOsd("↩", "No previous channel", "")
            return
        }
        applyZapItem(prev)
    }

    private fun zapNumber(n: Int) {
        if (!quickZapEnabled) return
        if (n <= 0) return
        val local = (n - 1) - zapOffset
        if (local < 0 || local >= zapItems.size) {
            showZapOsd(n.toString(), "Channel not available in quick list", "Loaded $zapOffset–${zapOffset + zapItems.size}")
            return
        }
        if (local == zapIndex) { showZapOsd(n.toString(), zapItems[local].name, "Already watching"); return }
        applyZapItem(local)
    }

    private fun pressZapDigit(d: Int) {
        if (!quickZapEnabled || zapItems.isEmpty()) return
        if (numberBuffer.length >= 4) numberBuffer = ""
        numberBuffer += d.toString()
        handler.removeCallbacks(numberTimeout)
        val n = numberBuffer.toIntOrNull() ?: 0
        val local = (n - 1) - zapOffset
        val line = if (local in zapItems.indices) zapItems[local].name + "  ·  OK to tune" else "No channel at this number"
        showZapOsd(numberBuffer, line, "")
        handler.postDelayed(numberTimeout, 1600)
    }

    private fun commitNumberBuffer() {
        handler.removeCallbacks(numberTimeout)
        val raw = numberBuffer
        numberBuffer = ""
        if (raw.isEmpty()) return
        zapNumber(raw.toIntOrNull() ?: 0)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val code = event.keyCode
        val actionDown = event.action == KeyEvent.ACTION_DOWN
        if (quickZapEnabled) {
            if (code == KeyEvent.KEYCODE_CHANNEL_UP || code == KeyEvent.KEYCODE_PAGE_UP) {
                if (actionDown) zapBy(-1)
                return true
            }
            if (code == KeyEvent.KEYCODE_CHANNEL_DOWN || code == KeyEvent.KEYCODE_PAGE_DOWN) {
                if (actionDown) zapBy(1)
                return true
            }
            if (code == KeyEvent.KEYCODE_LAST_CHANNEL) {
                if (actionDown) zapRecallLast()
                return true
            }
            val digit = when {
                code == KeyEvent.KEYCODE_0 -> 0
                code in KeyEvent.KEYCODE_1..KeyEvent.KEYCODE_9 -> code - KeyEvent.KEYCODE_0
                code in KeyEvent.KEYCODE_NUMPAD_0..KeyEvent.KEYCODE_NUMPAD_9 -> code - KeyEvent.KEYCODE_NUMPAD_0
                else -> -1
            }
            if (digit >= 0) {
                if (actionDown && event.repeatCount == 0) {
                    if (digit == 0 && numberBuffer.isEmpty()) zapRecallLast() else pressZapDigit(digit)
                }
                return true
            }
            if (numberBuffer.isNotEmpty() && (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER)) {
                if (actionDown) commitNumberBuffer()
                return true
            }
        }
        if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_INFO) {
            if (actionDown) toggleControls()
            return true
        }
        if (code == KeyEvent.KEYCODE_BACK) {
            if (controlsOpen) {
                if (actionDown) closeControls()
                return true
            }
            if (actionDown) {
                try { saveResume(true) } catch (e: Exception) { }
                finish()
            }
            return true
        }
        val ok = code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER || code == KeyEvent.KEYCODE_SPACE || code == KeyEvent.KEYCODE_BUTTON_A
        val playPause = code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE || code == KeyEvent.KEYCODE_MEDIA_PLAY || code == KeyEvent.KEYCODE_MEDIA_PAUSE
        if (controlsOpen) {
            if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_DPAD_RIGHT) {
                if (actionDown) {
                    val dir = if (code == KeyEvent.KEYCODE_DPAD_LEFT) -1 else 1
                    controlIndex = (controlIndex + dir + controlLabels.size) % controlLabels.size
                    updateControlsBar()
                }
                return true
            }
            if (ok) {
                if (actionDown) activateControl()
                return true
            }
            if (code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_DPAD_DOWN) return true
            if (actionDown) showHudTemporarily()
            return super.dispatchKeyEvent(event)
        }
        if (code == KeyEvent.KEYCODE_DPAD_UP && ok) return true
        if (ok || playPause) {
            if (actionDown) {
                if (lastError != null) buildPlayer() else togglePlayPause()
            }
            showHudTemporarily()
            return true
        }
        if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_DPAD_RIGHT || code == KeyEvent.KEYCODE_MEDIA_REWIND || code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) {
            if (actionDown) {
                val delta = if (code == KeyEvent.KEYCODE_DPAD_LEFT || code == KeyEvent.KEYCODE_MEDIA_REWIND) -10000L else 10000L
                seekBy(delta)
            }
            showHudTemporarily()
            return true
        }
        if (actionDown) showHudTemporarily()
        return super.dispatchKeyEvent(event)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        hideSystemUi()
        applyAspect(false)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            hideSystemUi()
            applyAspect(false)
        }
    }

    override fun onResume() {
        super.onResume()
        RemoteServer.setForeground(this)
        hideSystemUi()
        playerView.onResume()
        try { player?.play() } catch (e: Exception) { }
        handler.removeCallbacks(reminderTick)
        handler.post(reminderTick)
        handler.removeCallbacks(playerTick)
        handler.post(playerTick)
        if (lastEpgFetch == 0L || System.currentTimeMillis() - lastEpgFetch > 60000) startEpgLoad()
        updateControlsBar()
        showHudTemporarily()
    }

    override fun onPause() {
        handler.removeCallbacks(reminderTick)
        handler.removeCallbacks(playerTick)
        try { saveResume(true) } catch (e: Exception) { }
        try { player?.pause() } catch (e: Exception) { }
        playerView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        epgGeneration.incrementAndGet()
        generation.incrementAndGet()
        handler.removeCallbacks(zapHide)
        handler.removeCallbacks(numberTimeout)
        try { saveResume(true) } catch (e: Exception) { }
        unregisterNetworkMonitor()
        resetReconnect()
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
