package com.luciferopensource.tv

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.os.Build
import android.text.TextUtils
import android.view.Window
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
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.text.CueGroup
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
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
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
        private val ASPECT_KEYS = arrayOf("stretch", "fit", "zoom", "wide")
        private val ASPECT_LABELS = arrayOf("Stretch", "Fit", "Zoom", "Wide")
        private val SPEEDS = floatArrayOf(0.25f, 0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f)
        private const val CLR_PINK = 0xFFE5326B.toInt()
        private const val CLR_PANEL = 0xFF0E1015.toInt()
        private const val CLR_TEXT = 0xFFFFFFFF.toInt()
        private const val CLR_MUTED = 0xFFAEB6C4.toInt()
        private val SUB_COLORS = arrayOf("#ffffff", "#ffd21f", "#26d9ff", "#ff5a6e", "#3cf28a", "#b06bff", "#ff8a2a", "#38f2b3", "#3d8bff", "#000000")
        private val SUB_FONTS = arrayOf("Default", "Sans Serif", "Serif", "Monospace", "Rounded")
        private fun parseHex(hex: String?, fallback: Int): Int { return try { Color.parseColor(if (hex.isNullOrEmpty()) "#ffffff" else hex) } catch (e: Exception) { fallback } }
        private fun withOpacity(rgb: Int, pct: Int): Int { val a = (pct.coerceIn(0, 100) * 255) / 100; return (rgb and 0x00FFFFFF) or (a shl 24) }
        private val BUFFER_OPTIONS = intArrayOf(15, 30, 45, 60)
        private val SLEEP_OPTIONS = intArrayOf(0, 15, 30, 45, 60, 90)
        private const val VOD_MIN_MS = 180_000L
    }

    private data class ResumeEntry(val id: String, val name: String, val logo: String, val posMs: Long, val durMs: Long, val at: Long)
    private data class SubStyle(
        var font: String = "Default", var size: Int = 28, var bold: Boolean = false,
        var color: String = "#ffffff", var textOpacity: Int = 100,
        var bgColor: String = "#000000", var bgOpacity: Int = 65,
        var outline: Boolean = true, var outlineColor: String = "#000000", var outlineOpacity: Int = 100,
        var shadow: Boolean = false, var bottomOffset: Int = 36, var delayMs: Int = 0
    )

    private lateinit var root: FrameLayout
    private lateinit var playerView: PlayerView
    private lateinit var titleView: TextView
    private lateinit var metaView: TextView
    private lateinit var controlsBar: LinearLayout
    private lateinit var topBar: LinearLayout
    private lateinit var reconnectBanner: TextView
    private lateinit var spinner: ProgressBar
    private lateinit var errorView: TextView
    private lateinit var epgView: TextView
    private lateinit var seekBar: SeekBar
    private lateinit var liveRow: LinearLayout
    private lateinit var liveBadge: TextView
    private lateinit var timeGroup: LinearLayout
    private lateinit var currentText: TextView
    private lateinit var durationText: TextView
    private lateinit var volumeSlider: SeekBar
    private lateinit var muteBtn: ImageView
    private lateinit var subOverlay: TextView
    private lateinit var playBigBtn: ImageView
    private val mediaButtons = arrayOfNulls<ImageView>(7)
    private val topButtons = arrayOfNulls<ImageView>(5)
    private var speed = 1f
    private var subStyle = SubStyle()
    private var subScrollView: ScrollView? = null
    private var subTab = "lang"
    private var subLangSel = ""
    private var sheetDialog: android.app.Dialog? = null
    private var pendingSeekMs = -1L
    private var volumeDragging = false
    private var audioManager: AudioManager? = null
    private var pendingCueText = ""
    private var pendingCueApply: Runnable? = null
    private var partyUiStatus: TextView? = null
    private var partyPoll: Runnable? = null
    private var partyTick: Runnable? = null
    private var partyGuestToken = ""
    private var partyGuestBase = ""
    private var lastPartySyncAt = 0L
    private var systemBarsVisible = false
    private var userSeeking = false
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
    private val REF_COUNT = 12
    private var refFocus = 0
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

        subOverlay = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            gravity = Gravity.CENTER
            setPadding(dp(18), dp(4), dp(18), dp(5))
            setLineSpacing(0f, 1.12f)
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
                bottomMargin = dp(170)
            }
        }
        root.addView(subOverlay)
        applySubtitleStyle()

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
                topMargin = dp(84); rightMargin = dp(40)
            }
        }
        root.addView(zapOsd)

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

        root.addView(buildRefTopBar(), FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP))
        controlsBar = buildRefBottomBar()
        root.addView(controlsBar, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))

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
        updateControlsBar()
        applyAspect(false)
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
                val rawAspect = p.optString("aspect", "fit").lowercase()
                val a = when (rawAspect) { "fill" -> "zoom"; "16:9" -> "wide"; "4:3" -> "fit"; "contain" -> "fit"; "cover" -> "zoom"; else -> rawAspect }
                aspectKey = if (ASPECT_KEYS.contains(a)) a else "fit"
                val sp = p.optDouble("speed", 1.0).toFloat()
                speed = SPEEDS.firstOrNull { Math.abs(it - sp) < 0.01f } ?: 1f
                p.optJSONObject("subStyle")?.let { st ->
                    val fnt = st.optString("font", subStyle.font); if (SUB_FONTS.contains(fnt)) subStyle.font = fnt
                    subStyle.size = st.optInt("size", subStyle.size).coerceIn(14, 96)
                    subStyle.bold = st.optBoolean("bold", subStyle.bold)
                    val cols = arrayOf("color", "bgColor", "outlineColor")
                    val c1 = st.optString("color", subStyle.color); if (Regex("^#[0-9a-fA-F]{6}$").matches(c1)) subStyle.color = c1.lowercase()
                    val c2 = st.optString("bgColor", subStyle.bgColor); if (Regex("^#[0-9a-fA-F]{6}$").matches(c2)) subStyle.bgColor = c2.lowercase()
                    val c3 = st.optString("outlineColor", subStyle.outlineColor); if (Regex("^#[0-9a-fA-F]{6}$").matches(c3)) subStyle.outlineColor = c3.lowercase()
                    subStyle.textOpacity = st.optInt("textOpacity", subStyle.textOpacity).coerceIn(0, 100)
                    subStyle.bgOpacity = st.optInt("bgOpacity", subStyle.bgOpacity).coerceIn(0, 100)
                    subStyle.outlineOpacity = st.optInt("outlineOpacity", subStyle.outlineOpacity).coerceIn(0, 100)
                    subStyle.outline = st.optBoolean("outline", subStyle.outline)
                    subStyle.shadow = st.optBoolean("shadow", subStyle.shadow)
                    subStyle.bottomOffset = st.optInt("bottomOffset", subStyle.bottomOffset).coerceIn(0, 200)
                    val dm = (Math.round(st.optDouble("delayMs", subStyle.delayMs.toDouble()) / 10.0) * 10).toInt()
                    subStyle.delayMs = dm.coerceIn(0, 10000)
                }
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
        p.put("speed", speed)
        p.put("bufferSec", bufferSec)
        p.put("autoReconnect", autoReconnect)
        p.put("sleepAt", sleepAt)
        val au = JSONObject(); for ((k, v) in audioPrefs) au.put(k, v)
        val su = JSONObject(); for ((k, v) in subsPrefs) su.put(k, v)
        p.put("audio", au); p.put("subs", su)
        val st = JSONObject()
        st.put("font", subStyle.font); st.put("size", subStyle.size); st.put("bold", subStyle.bold)
        st.put("color", subStyle.color); st.put("textOpacity", subStyle.textOpacity)
        st.put("bgColor", subStyle.bgColor); st.put("bgOpacity", subStyle.bgOpacity)
        st.put("outline", subStyle.outline); st.put("outlineColor", subStyle.outlineColor); st.put("outlineOpacity", subStyle.outlineOpacity)
        st.put("shadow", subStyle.shadow); st.put("bottomOffset", subStyle.bottomOffset); st.put("delayMs", subStyle.delayMs)
        p.put("subStyle", st)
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

    private fun updateHintText() { }

    private fun oval(color: Int, strokeColor: Int = 0): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(color)
            if (strokeColor != 0) setStroke(dp(2), strokeColor)
        }
    }

    private fun rounded(color: Int, radiusDp: Int, strokeColor: Int = 0): GradientDrawable {
        return GradientDrawable().apply {
            cornerRadius = dp(radiusDp).toFloat()
            setColor(color)
            if (strokeColor != 0) setStroke(dp(1), strokeColor)
        }
    }

    private fun topAction(iconRes: Int, desc: String, onClick: () -> Unit): ImageView {
        val v = ImageView(this).apply {
            setImageResource(iconRes)
            setColorFilter(Color.WHITE)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            val p = dp(11)
            setPadding(p, p, p, p)
            background = oval(0xD91B1C21.toInt(), 0x33FFFFFF)
            contentDescription = desc
            isClickable = true
            setOnClickListener { onClick() }
            layoutParams = LinearLayout.LayoutParams(dp(46), dp(46)).apply { leftMargin = dp(5); rightMargin = dp(5) }
        }
        return v
    }

    private fun buildRefTopBar(): LinearLayout {
        topBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL or Gravity.END
            setPadding(dp(20), dp(12), dp(20), dp(12))
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0x99000000.toInt(), 0x00000000))
        }
        topBar.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
        topButtons[0] = topAction(R.drawable.ic_ap_group, "Watch Together") { openControlsAt(7); showPartyPanel() }
        topButtons[1] = topAction(R.drawable.ic_ap_external, "Open in external player") { openControlsAt(8); openExternalPlayer() }
        topButtons[2] = topAction(R.drawable.ic_ap_pip, "Picture-in-Picture") { openControlsAt(9); enterPipRef() }
        topButtons[3] = topAction(R.drawable.ic_ap_fullscreen_exit, "Fullscreen") { openControlsAt(10); toggleRefFullscreen() }
        topButtons[4] = topAction(R.drawable.ic_ap_close, "Close player") { openControlsAt(11); closePlayerRef() }
        for (b in topButtons) if (b != null) topBar.addView(b)
        return topBar
    }

    private fun mediaCircle(iconRes: Int, desc: String, sizeDp: Int, onClick: () -> Unit): ImageView {
        return ImageView(this).apply {
            setImageResource(iconRes)
            setColorFilter(Color.WHITE)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            val p = dp(Math.max(7, (sizeDp - 22) / 2))
            setPadding(p, p, p, p)
            background = oval(0x1AFFFFFF)
            contentDescription = desc
            isClickable = true
            setOnClickListener { onClick() }
            layoutParams = LinearLayout.LayoutParams(dp(sizeDp), dp(sizeDp)).apply { leftMargin = dp(3); rightMargin = dp(3) }
        }
    }

    private fun buildRefBottomBar(): LinearLayout {
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(8), dp(18), dp(10))
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(0x00000000, 0xE6000000.toInt()))
        }
        // Info block
        val info = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        titleView = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
            text = if (title.isNotEmpty()) title else "Lucifer AstraX"
        }
        metaView = TextView(this).apply {
            setTextColor(0xFFD4DAE5.toInt())
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        epgView = TextView(this).apply {
            setTextColor(0xFF7FD8FF.toInt())
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            maxLines = 2
            ellipsize = android.text.TextUtils.TruncateAt.END
            visibility = View.GONE
        }
        info.addView(titleView)
        info.addView(metaView)
        info.addView(epgView)
        bar.addView(info, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        // Timeline row: seek bar for VOD, LIVE pill for live streams
        val timelineRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        seekBar = SeekBar(this).apply {
            max = 1000
            setPadding(0, 0, 0, 0)
            progressTintList = android.content.res.ColorStateList.valueOf(CLR_PINK)
            thumbTintList = android.content.res.ColorStateList.valueOf(Color.WHITE)
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(0x55FFFFFF)
            layoutParams = LinearLayout.LayoutParams(0, dp(28), 1f)
        }
        seekBar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(bar: SeekBar?, progress: Int, fromUser: Boolean) { }
            override fun onStartTrackingTouch(bar: SeekBar?) { userSeeking = true; handler.removeCallbacks(hideHud) }
            override fun onStopTrackingTouch(bar: SeekBar?) {
                userSeeking = false
                val p = player
                if (p != null && isVod() && p.duration > 0) {
                    val target = (p.duration * ((bar?.progress ?: 0) / 1000.0)).toLong()
                    try { p.seekTo(target) } catch (e: Exception) { }
                    showHudTemporarily()
                } else if (p != null) {
                    Toast.makeText(this@PlayerActivity, "Live stream \u2014 seeking is not available", Toast.LENGTH_SHORT).show()
                }
            }
        })
        liveRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
        }
        liveBadge = TextView(this).apply {
            text = "LIVE"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(5), dp(12), dp(5))
            background = rounded(CLR_PINK, 7)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { leftMargin = dp(8) }
        }
        liveRow.addView(liveBadge)
        timelineRow.addView(seekBar)
        timelineRow.addView(liveRow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        bar.addView(timelineRow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(30)).apply { topMargin = dp(2) })

        // Media control row: Play/Pause, Aspect, Speed, Subtitles, Audio, Sources, Info + volume + time
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        playBigBtn = ImageView(this).apply {
            setImageResource(R.drawable.ic_ap_play)
            setColorFilter(Color.WHITE)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            val p = dp(11)
            setPadding(p, p, p, p)
            background = oval(CLR_PINK)
            contentDescription = "Play or pause"
            isClickable = true
            setOnClickListener { togglePlayPause() }
            layoutParams = LinearLayout.LayoutParams(dp(48), dp(48)).apply { rightMargin = dp(7) }
        }
        mediaButtons[0] = playBigBtn
        row.addView(playBigBtn)
        val mIcons = intArrayOf(R.drawable.ic_ap_aspect, R.drawable.ic_ap_speed, R.drawable.ic_ap_subtitles,
            R.drawable.ic_ap_audio, R.drawable.ic_ap_sources, R.drawable.ic_ap_info)
        val mDescs = arrayOf("Aspect ratio", "Playback speed", "Subtitles", "Audio tracks", "Sources", "Stream info")
        for (i in mIcons.indices) {
            val btn = mediaCircle(mIcons[i], mDescs[i], 44) {
                when (i) {
                    0 -> showAspectPanel()
                    1 -> showSpeedPanel()
                    2 -> showSubtitlesRef("lang")
                    3 -> showAudioPanel()
                    4 -> showSourcesPanel()
                    5 -> showStreamInfoPanel()
                }
            }
            mediaButtons[i + 1] = btn
            row.addView(btn)
        }
        row.addView(View(this), LinearLayout.LayoutParams(0, 1, 1f))
        muteBtn = ImageView(this).apply {
            setImageResource(R.drawable.ic_ap_volume)
            setColorFilter(Color.WHITE)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            val p = dp(8)
            setPadding(p, p, p, p)
            background = oval(0x1AFFFFFF)
            contentDescription = "Mute or unmute"
            isClickable = true
            setOnClickListener { toggleMuteRef() }
            layoutParams = LinearLayout.LayoutParams(dp(38), dp(38)).apply { rightMargin = dp(4) }
        }
        row.addView(muteBtn)
        volumeSlider = SeekBar(this).apply {
            max = audioManager?.getStreamMaxVolume(AudioManager.STREAM_MUSIC) ?: 15
            setPadding(0, 0, 0, 0)
            progressTintList = android.content.res.ColorStateList.valueOf(CLR_PINK)
            thumbTintList = android.content.res.ColorStateList.valueOf(Color.WHITE)
            progressBackgroundTintList = android.content.res.ColorStateList.valueOf(0x66FFFFFF)
            contentDescription = "Volume"
            layoutParams = LinearLayout.LayoutParams(dp(150), dp(30)).apply { leftMargin = dp(4); rightMargin = dp(6) }
        }
        volumeSlider.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(bar: SeekBar?, progress: Int, fromUser: Boolean) { if (fromUser) setRefVolume(progress, true) }
            override fun onStartTrackingTouch(bar: SeekBar?) { volumeDragging = true; handler.removeCallbacks(hideHud) }
            override fun onStopTrackingTouch(bar: SeekBar?) { volumeDragging = false; showHudTemporarily() }
        })
        row.addView(volumeSlider)
        timeGroup = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { leftMargin = dp(6) }
        }
        val mono = Typeface.MONOSPACE
        currentText = TextView(this).apply {
            setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f); typeface = mono; text = "0:00"
        }
        durationText = TextView(this).apply {
            setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f); typeface = mono; text = "0:00"
        }
        timeGroup.addView(currentText)
        timeGroup.addView(TextView(this).apply { text = " / "; setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f); typeface = mono })
        timeGroup.addView(durationText)
        row.addView(timeGroup)
        bar.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56)).apply { topMargin = dp(2) })
        return bar
    }

    private fun openControlsAt(index: Int) {
        controlsOpen = true
        refFocus = index.coerceIn(0, REF_COUNT - 1)
        updateControlsBar()
    }

    private fun setRefVolume(v: Int, fromUser: Boolean) {
        val am = audioManager ?: return
        try {
            if (fromUser && am.isStreamMute(AudioManager.STREAM_MUSIC)) am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_UNMUTE, 0)
            am.setStreamVolume(AudioManager.STREAM_MUSIC, v.coerceIn(0, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)), 0)
        } catch (e: Exception) { }
    }

    private fun toggleMuteRef() {
        val am = audioManager ?: return
        try {
            val muted = am.isStreamMute(AudioManager.STREAM_MUSIC) || am.getStreamVolume(AudioManager.STREAM_MUSIC) == 0
            if (muted) {
                am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_UNMUTE, 0)
                if (am.getStreamVolume(AudioManager.STREAM_MUSIC) == 0) am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC) / 3), 0)
            } else am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_MUTE, 0)
        } catch (e: Exception) { }
        showHudTemporarily()
    }

    private fun updateControlsBar() {
        if (!::controlsBar.isInitialized) return
        val show = hudVisible
        if (::topBar.isInitialized) topBar.visibility = if (show) View.VISIBLE else View.GONE
        controlsBar.visibility = if (show) View.VISIBLE else View.GONE
        val p = player
        val playing = p?.isPlaying == true
        if (::playBigBtn.isInitialized) {
            playBigBtn.setImageResource(if (playing) R.drawable.ic_ap_pause else R.drawable.ic_ap_play)
            playBigBtn.background = oval(CLR_PINK, if (controlsOpen && refFocus == 0) Color.WHITE else 0)
        }
        for (i in 1..6) {
            val b = mediaButtons[i] ?: continue
            b.background = if (controlsOpen && refFocus == i) oval(withOpacity(CLR_PINK, 92), Color.WHITE) else oval(0x1AFFFFFF)
        }
        for (i in 0..4) {
            val b = topButtons[i] ?: continue
            if (i == 3) b.setImageResource(if (systemBarsVisible) R.drawable.ic_ap_fullscreen else R.drawable.ic_ap_fullscreen_exit)
            b.background = if (controlsOpen && refFocus == 7 + i) oval(withOpacity(CLR_PINK, 92), Color.WHITE) else oval(0xD91B1C21.toInt(), 0x33FFFFFF)
        }
        if (::titleView.isInitialized) {
            val t = title.ifEmpty { channelId.ifEmpty { "Lucifer AstraX" } }
            if (titleView.text.toString() != t) titleView.text = t
            val live = player != null && !isVod()
            val state = when {
                lastError != null -> "Error"
                p == null -> "Loading"
                p.playbackState == Player.STATE_BUFFERING -> "Buffering"
                p.playbackState == Player.STATE_ENDED -> "Ended"
                else -> if (live) "LIVE" else "VOD"
            }
            metaView.text = "Media3 ExoPlayer \u00b7 ${qualityLabel()} \u00b7 $state \u00b7 ${aspectLabel()}"
            epgView.text = epgText
            epgView.visibility = if (epgText.isNotEmpty()) View.VISIBLE else View.GONE
        }
        if (::reconnectBanner.isInitialized) reconnectBanner.visibility = if (statusText.isNotEmpty() && show) View.VISIBLE else View.GONE
        updateRefTimeline()
    }

    private fun updateRefTimeline() {
        val p = player ?: return
        if (!::seekBar.isInitialized) return
        val dur = p.duration
        val live = !isVod()
        val hasDur = dur > 0 && dur != C.TIME_UNSET
        try {
            if (live) {
                seekBar.visibility = View.GONE
                liveRow.visibility = View.VISIBLE
                timeGroup.visibility = View.GONE
            } else {
                seekBar.visibility = View.VISIBLE
                liveRow.visibility = View.GONE
                timeGroup.visibility = View.VISIBLE
                currentText.text = fmt(p.currentPosition)
                durationText.text = fmt(dur)
                if (!userSeeking && hasDur) {
                    val prog = ((p.currentPosition.coerceAtLeast(0L) * 1000) / dur).toInt().coerceIn(0, 1000)
                    if (seekBar.progress != prog) seekBar.progress = prog
                }
            }
        } catch (e: Exception) { }
        val am = audioManager ?: return
        try {
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val cur = am.getStreamVolume(AudioManager.STREAM_MUSIC)
            if (::volumeSlider.isInitialized) {
                if (volumeSlider.max != max) volumeSlider.max = max
                if (!volumeDragging && volumeSlider.progress != cur) volumeSlider.progress = cur
            }
            if (::muteBtn.isInitialized) muteBtn.setImageResource(if (am.isStreamMute(AudioManager.STREAM_MUSIC) || cur == 0) R.drawable.ic_ap_mute else R.drawable.ic_ap_volume)
        } catch (e: Exception) { }
        if (PartyHostServer.isRunning() && System.currentTimeMillis() - lastPartySyncAt >= 400L) {
            lastPartySyncAt = System.currentTimeMillis()
            PartyHostServer.sync(title.ifEmpty { "Lucifer AstraX" }, channelId, live, p.currentPosition / 1000.0, !p.isPlaying, if (hasDur) dur / 1000.0 else 0.0)
        }
    }

    private fun openControls() {
        controlsOpen = true
        refFocus = 0
        statusText = ""
        if (::reconnectBanner.isInitialized) reconnectBanner.visibility = View.GONE
        setHudVisible(true)
        updateControlsBar()
    }

    private fun closeControls() {
        controlsOpen = false
        updateControlsBar()
        showHudTemporarily()
    }

    private fun toggleControls() {
        if (controlsOpen) closeControls() else openControls()
    }

    private fun activateControl() {
        when (refFocus) {
            0 -> togglePlayPause()
            1 -> showAspectPanel()
            2 -> showSpeedPanel()
            3 -> showSubtitlesRef("lang")
            4 -> showAudioPanel()
            5 -> showSourcesPanel()
            6 -> showStreamInfoPanel()
            7 -> showPartyPanel()
            8 -> openExternalPlayer()
            9 -> enterPipRef()
            10 -> toggleRefFullscreen()
            11 -> closePlayerRef()
        }
    }

    // ---------------- Bottom-sheet panels (D-pad focusable) ----------------
    private fun closeSheet() {
        stopPartyUiTick()
        val d = sheetDialog
        sheetDialog = null
        subScrollView = null
        partyUiStatus = null
        try { d?.dismiss() } catch (e: Exception) { }
    }

    private fun openSheet(titleText: String, widthDp: Int = 840, heightDp: Int = 520, onBuild: (LinearLayout, LinearLayout) -> Unit) {
        closeSheet()
        val d = android.app.Dialog(this, android.R.style.Theme_Translucent_NoTitleBar)
        d.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val bg = FrameLayout(this).apply { setBackgroundColor(0xB3000000.toInt()) }
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(16), dp(24), dp(16))
            background = GradientDrawable().apply {
                cornerRadius = dp(22).toFloat()
                setColor(CLR_PANEL)
                setStroke(dp(1), 0x33FFFFFF)
            }
        }
        val head = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        head.addView(TextView(this).apply {
            text = titleText
            setTextColor(CLR_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val x = ImageView(this).apply {
            setImageResource(R.drawable.ic_ap_close)
            setColorFilter(Color.WHITE)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            val p = dp(10); setPadding(p, p, p, p)
            background = oval(0x22FFFFFF)
            contentDescription = "Close panel"
            isFocusable = true
            isFocusableInTouchMode = true
            tag = "sheet:close"
            setOnClickListener { closeSheet() }
            onFocusChangeListener = View.OnFocusChangeListener { v, has -> v.background = if (has) oval(CLR_PINK) else oval(0x22FFFFFF); v.scaleX = if (has) 1.08f else 1f; v.scaleY = if (has) 1.08f else 1f }
        }
        head.addView(x, LinearLayout.LayoutParams(dp(46), dp(46)))
        card.addView(head, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(10) })
        val scroll = ScrollView(this).apply { isVerticalScrollBarEnabled = false; isFocusable = false }
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(2), dp(2), dp(2), dp(2)) }
        scroll.addView(body, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        subScrollView = scroll
        card.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        onBuild(card, body)
        val metrics = resources.displayMetrics
        val w = Math.min((metrics.widthPixels * 0.74).toInt(), dp(widthDp))
        val h = Math.min((metrics.heightPixels * 0.84).toInt(), dp(heightDp))
        bg.addView(card, FrameLayout.LayoutParams(w, h, Gravity.CENTER))
        d.setContentView(bg)
        d.window?.apply {
            setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            setBackgroundDrawable(android.graphics.drawable.ColorDrawable(0xB3000000.toInt()))
        }
        d.setOnDismissListener {
            if (sheetDialog === d) {
                sheetDialog = null
                subScrollView = null
                partyUiStatus = null
                stopPartyUiTick()
            }
        }
        d.setCancelable(true)
        d.setCanceledOnTouchOutside(true)
        d.setOnKeyListener { _, keyCode, event ->
            if (event.action == KeyEvent.ACTION_DOWN && (keyCode == KeyEvent.KEYCODE_BACK || keyCode == KeyEvent.KEYCODE_ESCAPE)) {
                closeSheet()
                true
            } else false
        }
        d.show()
        sheetDialog = d
    }

    private fun refNote(text: String): TextView {
        return TextView(this).apply {
            this.text = text
            setTextColor(CLR_MUTED)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setPadding(dp(4), dp(6), dp(4), dp(10))
            setLineSpacing(0f, 1.1f)
        }
    }

    private fun refSection(titleText: String): TextView {
        return TextView(this).apply {
            text = titleText
            setTextColor(CLR_MUTED)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            letterSpacing = 0.08f
            setPadding(dp(4), dp(12), 0, dp(4))
        }
    }

    private fun refRowBackground(focused: Boolean, selected: Boolean): GradientDrawable {
        return GradientDrawable().apply {
            cornerRadius = dp(12).toFloat()
            setColor(if (selected) CLR_PINK else if (focused) 0x33E5326B else 0x0DFFFFFF)
            if (focused) setStroke(dp(2), Color.WHITE) else if (selected) setStroke(dp(1), 0xFFFFE1EA.toInt())
        }
    }

    private fun refRow(label: String, desc: String? = null, selected: Boolean = false, disabled: Boolean = false, onClick: (() -> Unit)? = null): LinearLayout {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(11), dp(16), dp(11))
            isFocusable = true
            isFocusableInTouchMode = true
            alpha = if (disabled) 0.42f else 1f
            background = refRowBackground(false, selected)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) }
        }
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        col.addView(TextView(this).apply {
            text = label
            setTextColor(CLR_TEXT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        })
        if (!desc.isNullOrEmpty()) col.addView(TextView(this).apply {
            text = desc
            setTextColor(if (selected) 0xFFFFE1EA.toInt() else CLR_MUTED)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
        })
        row.addView(col, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        if (selected) row.addView(TextView(this).apply {
            text = "\u2713"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            setPadding(dp(8), 0, dp(4), 0)
        })
        if (!disabled && onClick != null) row.setOnClickListener { onClick() }
        row.onFocusChangeListener = View.OnFocusChangeListener { v, has ->
            v.background = refRowBackground(has, selected)
            v.scaleX = if (has) 1.015f else 1f
            v.scaleY = if (has) 1.015f else 1f
        }
        return row
    }

    private fun refPill(text: String, on: Boolean, tag: String? = null, onClick: (() -> Unit)?): TextView {
        val v = TextView(this).apply {
            this.text = text
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(9), dp(16), dp(9))
            background = rounded(if (on) CLR_PINK else 0x1AFFFFFF, 10)
            isFocusable = true
            isFocusableInTouchMode = true
            this.tag = tag
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { rightMargin = dp(8); bottomMargin = dp(8) }
        }
        if (onClick != null) v.setOnClickListener { onClick() }
        v.onFocusChangeListener = View.OnFocusChangeListener { view, has ->
            view.background = rounded(if (has) CLR_PINK else if (on) CLR_PINK else 0x1AFFFFFF, 10, if (has) Color.WHITE else 0)
            view.scaleX = if (has) 1.05f else 1f
            view.scaleY = if (has) 1.05f else 1f
        }
        return v
    }

    private fun findViewByTag(v: View, tag: String): View? {
        if (v.tag == tag) return v
        if (v is ViewGroup) {
            for (i in 0 until v.childCount) {
                val r = findViewByTag(v.getChildAt(i), tag)
                if (r != null) return r
            }
        }
        return null
    }

    private fun findFirstFocusable(v: View): View? {
        if (v.isFocusable && v.visibility == View.VISIBLE) return v
        if (v is ViewGroup) {
            for (i in 0 until v.childCount) {
                val r = findFirstFocusable(v.getChildAt(i))
                if (r != null) return r
            }
        }
        return null
    }

    private fun focusFirst(body: View) {
        body.post { findFirstFocusable(body)?.requestFocus() }
    }

    private fun focusSheet(tag: String?, scrollY: Int = 0) {
        handler.post {
            val rootV = sheetDialog?.window?.decorView ?: return@post
            subScrollView?.scrollTo(0, scrollY)
            val target = if (tag != null) findViewByTag(rootV, tag) else null
            (target ?: findFirstFocusable(rootV))?.requestFocus()
        }
    }

    private fun refChoice(titleText: String, items: List<Pair<String, String?>>, selected: Int, onPick: (Int) -> Unit) {
        openSheet(titleText, 760, 470) { _, body ->
            for (i in items.indices) {
                body.addView(refRow(items[i].first, items[i].second, i == selected) {
                    closeSheet()
                    onPick(i)
                })
            }
            focusFirst(body)
        }
    }

    // ---------------- Aspect Ratio panel ----------------
    private fun showAspectPanel() {
        openSheet("Aspect Ratio", 760, 430) { _, body ->
            body.addView(refNote("Changes apply immediately to the video."))
            val desc = arrayOf(
                "Fill the screen, allow aspect-ratio distortion",
                "Show the whole picture with letterboxing",
                "Preserve aspect ratio, crop excess edges",
                "21:9 cinema frame with wider crop"
            )
            for (i in ASPECT_KEYS.indices) {
                body.addView(refRow(ASPECT_LABELS[i], desc[i], aspectKey == ASPECT_KEYS[i]) {
                    aspectKey = ASPECT_KEYS[i]
                    applyAspect(true)
                    syncPrefsToWeb(); updateControlsBar()
                    closeSheet(); showHudTemporarily()
                })
            }
            focusFirst(body)
        }
    }

    // ---------------- Playback Speed panel ----------------
    private fun applySpeedToPlayer() {
        val p = player ?: return
        try { p.playbackParameters = PlaybackParameters(if (isVod()) speed else 1f) } catch (e: Exception) { }
    }

    private fun showSpeedPanel() {
        val live = !isVod()
        openSheet("Playback Speed", 760, 580) { _, body ->
            body.addView(refNote(if (live) "Playback speed is unavailable on live streams. Choose a movie or episode (VOD) to change speed." else "Applies to the current video. 1.0x is normal speed."))
            for (sp in SPEEDS) {
                val label = if (sp == 1f) "1x" else "${sp}x"
                val sel = Math.abs(speed - sp) < 0.01f
                body.addView(refRow(label, if (sel) "Selected" else "", sel, live) {
                    speed = sp
                    applySpeedToPlayer()
                    syncPrefsToWeb(); updateControlsBar()
                    Toast.makeText(this@PlayerActivity, "Playback speed $label", Toast.LENGTH_SHORT).show()
                    closeSheet()
                })
            }
            focusFirst(body)
        }
    }

    // ---------------- Track options ----------------
    private data class TrackOpt(val gi: Int, val ti: Int, val key: String, val label: String, val selected: Boolean, val desc: String = "", val lang: String = "")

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
                val parts = ArrayList<String>()
                if (f.channelCount > 0) parts.add(if (f.channelCount == 2) "Stereo" else if (f.channelCount == 1) "Mono" else "${f.channelCount} ch")
                if (!f.codecs.isNullOrEmpty()) parts.add(f.codecs!!) else if (!f.sampleMimeType.isNullOrEmpty()) parts.add(f.sampleMimeType!!)
                if (f.sampleRate > 0) parts.add(String.format(Locale.US, "%.1f kHz", f.sampleRate / 1000.0))
                if (!f.language.isNullOrBlank()) parts.add(f.language!!)
                val nice = langName(f.language).ifEmpty { f.language?.uppercase(Locale.ROOT) ?: "" }
                out.add(TrackOpt(gi, ti, trackKey(f), trackLabel(f, "Audio ${out.size + 1}"), g.isTrackSelected(ti), parts.joinToString(" \u00b7 "), nice))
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
                val parts = ArrayList<String>()
                if (!f.language.isNullOrBlank()) parts.add(f.language!!)
                if (!f.sampleMimeType.isNullOrEmpty()) parts.add(f.sampleMimeType!!)
                if (!f.label.isNullOrBlank()) parts.add(f.label!!)
                val nice = langName(f.language).ifEmpty { "Unknown" }
                out.add(TrackOpt(gi, ti, trackKey(f), trackLabel(f, "Subtitles ${out.size + 1}"), g.isTrackSelected(ti), parts.joinToString(" \u00b7 "), nice))
            }
        }
        return out
    }

    // ---------------- Audio Tracks panel ----------------
    private fun selectAudioOpt(key: String, label: String) {
        val p = player
        if (key.isEmpty()) {
            audioPrefs[channelId] = ""
            if (p != null) p.trackSelectionParameters = p.trackSelectionParameters.buildUpon().clearOverridesOfType(C.TRACK_TYPE_AUDIO).build()
            tracksSig = trackPrefSignature()
            Toast.makeText(this, "Audio: Auto / default", Toast.LENGTH_SHORT).show()
        } else {
            audioPrefs[channelId] = key
            tracksSig = ""
            applyTrackPrefs(true)
            Toast.makeText(this, "Audio: $label", Toast.LENGTH_SHORT).show()
        }
        syncPrefsToWeb(); updateControlsBar()
        closeSheet(); showHudTemporarily()
    }

    private fun showAudioPanel() {
        val opts = audioOptions()
        openSheet("Audio Tracks", 860, 520) { _, body ->
            if (opts.isEmpty()) {
                body.addView(refNote("No alternative audio tracks were reported on this channel. The default stream audio is playing."))
                focusFirst(body); return@openSheet
            }
            val cur = audioPrefs[channelId].orEmpty()
            val def = player?.let { p -> p.currentTracks.groups.firstOrNull { it.type == C.TRACK_TYPE_AUDIO }?.let { g -> if (g.length > 0) g.getTrackFormat(0).let { f -> listOfNotNull(f.language, f.codecs ?: f.sampleMimeType, if (f.channelCount > 0) (if (f.channelCount == 2) "Stereo" else if (f.channelCount == 1) "Mono" else "${f.channelCount} ch") else null).joinToString(" \u00b7 ") } else "" } ?: "" } ?: ""
            body.addView(refRow("Auto / default", "Channel default audio" + (if (def.isNotEmpty()) " \u00b7 $def" else ""), cur.isEmpty()) { selectAudioOpt("", "Auto / default") })
            for (t in opts) {
                val sel = if (cur.isNotEmpty()) cur == t.key else t.selected
                val desc = (if (t.desc.isNotEmpty()) t.desc else "") + (if (t.selected) (if (t.desc.isNotEmpty()) " \u00b7 " else "") + "Currently playing" else "") +
                    (if (t.lang.isNotEmpty() && !t.label.contains(t.lang, true)) " \u00b7 ${t.lang}" else "")
                body.addView(refRow(t.label, desc, sel) { selectAudioOpt(t.key, t.label) })
            }
            focusFirst(body)
        }
    }

    // ---------------- Sources panel ----------------
    private fun showSourcesPanel() {
        openSheet("Sources", 860, 520) { _, body ->
            body.addView(refNote(if (mirrors.size > 1) "Choose a source for this channel. Playback reloads with that source's URL and headers." else "This channel has one playable source."))
            for (i in mirrors.indices) {
                val m = mirrors[i]
                val kind = if (m.dash) "DASH" else if (m.url.lowercase().contains(".m3u8")) "HLS" else "Direct stream"
                val host = try { android.net.Uri.parse(m.url).host ?: "" } catch (e: Exception) { "" }
                val name = m.sourceName.ifEmpty { m.sourceId.ifEmpty { "Source ${i + 1}" } }
                body.addView(refRow(name + if (i == mirrorIndex) " \u00b7 Current" else "", kind + (if (host.isNotEmpty()) " \u00b7 $host" else ""), i == mirrorIndex) {
                    if (i == mirrorIndex) { closeSheet(); return@refRow }
                    val pos = player?.currentPosition ?: -1L
                    val wasVod = isVod()
                    closeSheet()
                    mirrorIndex = i
                    applyMirror(m)
                    pendingSeekMs = if (wasVod && pos > 1500L) pos else -1L
                    resumePrompted = true
                    readyReported = false
                    tracksSig = ""
                    resetReconnect()
                    buildPlayer()
                    Toast.makeText(this@PlayerActivity, "Switching source\u2026", Toast.LENGTH_SHORT).show()
                })
            }
            focusFirst(body)
        }
    }

    // ---------------- Stream Info panel ----------------
    private fun showStreamInfoPanel() {
        openSheet("Stream Info", 920, 620) { _, body ->
            val p = player
            body.addView(refNote("${title.ifEmpty { "Playback" }} \u00b7 ${if (p != null && isVod()) "VOD" else "LIVE"}" + (if (lastError != null) " \u00b7 ${lastError}" else "")))
            fun sec(t: String) { body.addView(refSection(t)) }
            fun kv(k: String, v: String?) {
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(dp(4), dp(5), dp(4), dp(5)) }
                row.addView(TextView(this).apply { text = k; setTextColor(CLR_MUTED); setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f) }, LinearLayout.LayoutParams(dp(150), ViewGroup.LayoutParams.WRAP_CONTENT))
                val has = !v.isNullOrEmpty()
                row.addView(TextView(this).apply {
                    text = if (has) v else "Not reported"
                    setTextColor(if (has) CLR_TEXT else CLR_MUTED)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                }, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                body.addView(row)
            }
            val m = mirrors.getOrNull(mirrorIndex)
            sec("SOURCE")
            kv("Channel", title.ifEmpty { channelId })
            kv("Provider", m?.sourceName?.ifEmpty { m.sourceId } ?: "Not reported")
            val mHost = try { if (m == null) "" else android.net.Uri.parse(m.url).host ?: "" } catch (e: Exception) { "" }
            kv("Type", if (m == null) null else (if (m.dash) "DASH" else if (m.url.lowercase().contains(".m3u8")) "HLS" else "Progressive") + (if (mHost.isNotEmpty()) " \u00b7 $mHost" else ""))
            kv("Quality", qualityLabel())
            kv("Aspect", aspectLabel())
            sec("VIDEO")
            val vf = try { p?.currentTracks?.groups?.firstOrNull { it.type == C.TRACK_TYPE_VIDEO && it.length > 0 }?.getTrackFormat(0) } catch (e: Exception) { null }
            kv("Codec", vf?.codecs ?: vf?.sampleMimeType)
            kv("Resolution", if (vf != null && vf.width > 0 && vf.height > 0) "${vf.width} \u00d7 ${vf.height}" else null)
            kv("Frame Rate", if (vf != null && vf.frameRate > 0f) String.format(Locale.US, "%.2f fps", vf.frameRate) else null)
            kv("Bitrate", if (vf != null && vf.bitrate > 0) "${vf.bitrate / 1000} kbps" else null)
            val hdr = try {
                val ci = vf?.colorInfo
                if (ci != null && (ci.colorTransfer == C.COLOR_TRANSFER_ST2084 || ci.colorTransfer == C.COLOR_TRANSFER_HLG || ci.colorSpace == C.COLOR_SPACE_BT2020)) "Signalled (not decoded info)" else null
            } catch (e: Exception) { null }
            kv("HDR", hdr)
            sec("AUDIO")
            val af = try { p?.currentTracks?.groups?.firstOrNull { it.type == C.TRACK_TYPE_AUDIO && it.length > 0 }?.getTrackFormat(0) } catch (e: Exception) { null }
            kv("Codec", af?.codecs ?: af?.sampleMimeType)
            kv("Channels", if (af != null && af.channelCount > 0) (if (af.channelCount == 2) "Stereo (2)" else if (af.channelCount == 1) "Mono" else "${af.channelCount} channels") else null)
            kv("Sample Rate", if (af != null && af.sampleRate > 0) String.format(Locale.US, "%.1f kHz", af.sampleRate / 1000.0) else null)
            kv("Language", af?.language)
            kv("Bitrate", if (af != null && af.bitrate > 0) "${af.bitrate / 1000} kbps" else null)
            sec("SUBTITLE")
            val cur = subsPrefs[channelId] ?: "off"
            val subOpts = textOptions()
            val sel = subOpts.firstOrNull { it.key == cur } ?: subOpts.firstOrNull { it.selected }
            kv("Name", if (cur == "off") "Off" else if (cur == "auto") "Auto (preferred language)" else (sel?.label ?: cur))
            kv("Language", if (cur == "off") null else sel?.lang)
            kv("Source", if (cur == "off") null else "Embedded track")
            kv("Format", if (cur == "off") null else "Media3 text track \u00b7 custom overlay")
            kv("Delay", "${subStyle.delayMs} ms")
            sec("PLAYBACK")
            kv("Engine", "Media3 / ExoPlayer 1.3.1")
            kv("State", when {
                p == null -> "Not created"
                p.playbackState == Player.STATE_BUFFERING -> "Buffering"
                p.playbackState == Player.STATE_READY -> if (p.isPlaying) "Playing" else "Paused"
                p.playbackState == Player.STATE_ENDED -> "Ended"
                else -> "Idle"
            })
            kv("Mode", if (isVod()) "VOD" else "LIVE")
            kv("Position", fmt(p?.currentPosition ?: 0L))
            kv("Duration", if (p != null && p.duration > 0 && p.duration != C.TIME_UNSET) fmt(p.duration) else "LIVE / unavailable")
            kv("Speed", String.format(Locale.US, "%.2fx", if (isVod()) speed else 1f))
            kv("Volume", audioManager?.let { am -> val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1); val cur2 = am.getStreamVolume(AudioManager.STREAM_MUSIC); (cur2 * 100 / max).toString() + "%" + (if (am.isStreamMute(AudioManager.STREAM_MUSIC)) " (muted)" else "") } ?: "Not reported")
            sec("PLAYER SETTINGS")
            body.addView(refRow("Video quality", qualityLabel() + " \u00b7 adaptive when Auto") { showQualityDialog() })
            body.addView(refRow("Buffer & auto-reconnect", "Buffer ${bufferSec}s \u00b7 Auto-reconnect ${if (autoReconnect) "ON" else "OFF"}") { showBufferDialog() })
            body.addView(refRow("Sleep timer", sleepLabel()) { showSleepDialog() })
            handler.post {
                val rootV = sheetDialog?.window?.decorView ?: return@post
                findViewByTag(rootV, "sheet:close")?.requestFocus()
            }
        }
    }

    // ---------------- Advanced Subtitle Controller ----------------
    private fun saveSubStyle() {
        syncPrefsToWeb()
        applySubtitleStyle()
    }

    private fun applySubtitleStyle() {
        if (!::subOverlay.isInitialized) return
        val s = subStyle
        val tv = subOverlay
        tv.setTextColor(withOpacity(parseHex(s.color, Color.WHITE), s.textOpacity))
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, s.size.toFloat())
        val base = when (s.font) {
            "Serif" -> Typeface.SERIF
            "Monospace" -> Typeface.MONOSPACE
            "Rounded" -> Typeface.create("sans-serif-medium", Typeface.NORMAL)
            "Sans Serif" -> Typeface.SANS_SERIF
            else -> Typeface.DEFAULT
        }
        tv.setTypeface(base, if (s.bold) Typeface.BOLD else Typeface.NORMAL)
        tv.setPadding(dp(10), dp(4), dp(10), dp(5))
        tv.background = if (s.bgOpacity > 0) rounded(withOpacity(parseHex(s.bgColor, Color.BLACK), s.bgOpacity), 4) else null
        if (Build.VERSION.SDK_INT >= 28) {
            try {
                if (s.outline) tv.setShadowLayer(3f, 0f, 0f, withOpacity(parseHex(s.outlineColor, Color.BLACK), s.outlineOpacity))
                else if (s.shadow) tv.setShadowLayer(4f, 0f, dp(2).toFloat(), 0xCC000000.toInt())
                else tv.setShadowLayer(0f, 0f, 0f, Color.TRANSPARENT)
            } catch (e: Exception) { }
        }
        val lp = tv.layoutParams
        if (lp is FrameLayout.LayoutParams) {
            lp.bottomMargin = dp(130 + s.bottomOffset)
            tv.layoutParams = lp
        }
        if (pendingCueText.isNotEmpty()) {
            tv.text = pendingCueText
            tv.visibility = View.VISIBLE
        }
    }

    private fun queueSubtitleCue(text: String) {
        if (!::subOverlay.isInitialized) return
        pendingCueApply?.let { handler.removeCallbacks(it) }
        pendingCueText = text
        val delay = Math.max(0, subStyle.delayMs).toLong()
        val r = Runnable {
            subOverlay.text = text
            subOverlay.visibility = if (text.isEmpty()) View.GONE else View.VISIBLE
        }
        pendingCueApply = r
        if (delay <= 0L) r.run() else handler.postDelayed(r, delay)
    }

    private fun cueTextFromGroup(group: CueGroup?): String {
        if (group == null || group.cues.isEmpty()) return ""
        val sb = StringBuilder()
        for (cue in group.cues) {
            val t = cue.text?.toString()?.replace(Regex("<[^>]*>"), "")?.trim().orEmpty()
            if (t.isEmpty()) continue
            if (sb.isNotEmpty()) sb.append('\n')
            sb.append(t)
        }
        return sb.toString()
    }

    private fun selectSubs(key: String, label: String) {
        subsPrefs[channelId] = key
        tracksSig = ""
        applyTrackPrefs(true)
        syncPrefsToWeb(); updateControlsBar()
        Toast.makeText(this, "Subtitles: $label", Toast.LENGTH_SHORT).show()
        lastSubsToast = label
    }
    private var lastSubsToast = ""

    private fun showSubtitlesRef(tab: String = "lang", focusTag: String? = null, scrollY: Int = 0) {
        subTab = tab
        if (player == null) { Toast.makeText(this, "Open a channel to manage subtitles", Toast.LENGTH_SHORT).show(); return }
        val texts = textOptions()
        val cur = subsPrefs[channelId] ?: "off"
        val curTrack = texts.firstOrNull { it.key == cur } ?: texts.firstOrNull { it.selected }
        if (subLangSel.isEmpty()) subLangSel = if (cur == "off") "None" else (curTrack?.lang?.ifEmpty { "Unknown" } ?: "None")
        openSheet("Subtitles", 920, 600) { _, body ->
            val tabsRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            for ((tid, tname) in arrayOf("lang" to "Languages", "tracks" to "Subtitles", "style" to "Style")) {
                val p = refPill(tname, tid == tab, "tab:$tid") { subLangSel = ""; showSubtitlesRef(tid) }
                tabsRow.addView(p)
            }
            body.addView(tabsRow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) })
            when (tab) {
                "tracks" -> {
                    body.addView(refNote("Language: $subLangSel"))
                    val items = ArrayList<TrackOpt>()
                    if (subLangSel != "None") {
                        for (t in texts) if (subLangSel == "Unknown" || t.lang.equals(subLangSel, true)) items.add(t)
                    }
                    if (items.isEmpty()) {
                        body.addView(refNote("Pick a language on the Languages tab to see its subtitle tracks."))
                    } else {
                        body.addView(refNote("Engine: Media3 / ExoPlayer \u00b7 tracks are real tracks reported by the current stream."))
                        for (t in items) {
                            val sel = cur == t.key || (curTrack != null && curTrack.key == t.key)
                            body.addView(refRow(t.label, listOfNotNull(t.desc.ifEmpty { null }, if (sel) "Selected" else null, if (t.selected) "Currently playing" else null).joinToString(" \u00b7 "), sel) {
                                selectSubs(t.key, t.label.ifEmpty { "On" })
                                showSubtitlesRef("tracks", "track:${t.key}", subScrollView?.scrollY ?: 0)
                            })
                        }
                    }
                }
                "style" -> buildSubStyleBody(body)
                else -> {
                    val counts = LinkedHashMap<String, Int>()
                    for (t in texts) {
                        val ln = t.lang.ifEmpty { "Unknown" }
                        counts[ln] = (counts[ln] ?: 0) + 1
                    }
                    body.addView(refRow("None", "Turn subtitles off", cur == "off" && subLangSel == "None") {
                        selectSubs("off", "Off")
                        showSubtitlesRef("lang")
                    })
                    body.addView(refRow("Auto (preferred language)", "Use the stream/preferred-language subtitle track", cur == "auto") {
                        selectSubs("auto", "Auto (preferred language)")
                        showSubtitlesRef("lang")
                    })
                    if (counts.isEmpty()) body.addView(refNote("No embedded subtitle tracks were reported on this channel."))
                    val langs = counts.keys.sortedWith(compareBy<String> { if (it == "Unknown") 0 else 1 }.thenBy { it.lowercase() })
                    for (ln in langs) {
                        val n = counts[ln] ?: 0
                        body.addView(refRow(ln, "$n track" + (if (n == 1) "" else "s"), subLangSel == ln && cur != "off") {
                            subLangSel = ln
                            showSubtitlesRef("tracks", "track:$ln")
                        })
                    }
                }
            }
            focusSheet(focusTag, scrollY)
        }
    }

    private fun styleUpdate(tag: String, mutation: () -> Unit) {
        val y = subScrollView?.scrollY ?: 0
        mutation()
        saveSubStyle()
        showSubtitlesRef("style", tag, y)
    }

    private fun buildSubStyleBody(body: LinearLayout) {
        val p = player
        val cur = subsPrefs[channelId] ?: "off"
        val opts = textOptions()
        val curTrack = opts.firstOrNull { it.key == cur } ?: opts.firstOrNull { it.selected }
        body.addView(refNote("Format: Media3 text track via custom overlay (WebVTT / SRT / embedded)" + (if (curTrack != null) " \u00b7 ${curTrack.label}" else " \u00b7 no active track")))
        // Delay stepper
        body.addView(refSection("Subtitle delay"))
        val delayRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        delayRow.addView(refPill("\u2212", false, "style:delay:minus") {
            if (subStyle.delayMs <= 0) Toast.makeText(this, "ExoPlayer can delay subtitles (positive); earlier-than-source timing needs mpv.", Toast.LENGTH_LONG).show()
            else styleUpdate("style:delay:minus") { subStyle.delayMs = Math.max(0, subStyle.delayMs - 50) }
        })
        delayRow.addView(TextView(this).apply {
            text = (if (subStyle.delayMs > 0) "+" else "") + String.format(Locale.US, "%.3f", subStyle.delayMs / 1000.0) + "s"
            setTextColor(CLR_TEXT); setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f); typeface = Typeface.MONOSPACE; gravity = Gravity.CENTER
            setPadding(dp(16), dp(8), dp(16), dp(8)); background = rounded(0x14FFFFFF, 8)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { rightMargin = dp(8) }
        })
        delayRow.addView(refPill("+", false, "style:delay:plus") { styleUpdate("style:delay:plus") { subStyle.delayMs = Math.min(10000, subStyle.delayMs + 50) } })
        delayRow.addView(refPill("Reset", true, "style:delay:reset") { styleUpdate("style:delay:reset") { subStyle.delayMs = 0 } })
        body.addView(delayRow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(6) })
        body.addView(refNote("Positive delay holds captions on screen longer; negative values are not supported by ExoPlayer on this TV."))
        // Font family
        body.addView(refSection("Font"))
        val fontRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        for (f in SUB_FONTS) fontRow.addView(refPill(f, subStyle.font == f, "style:font:$f") { styleUpdate("style:font:$f") { subStyle.font = f } })
        body.addView(fontRow)
        // Font size
        body.addView(refSection("Font size"))
        val sizeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        sizeRow.addView(refPill("\u2212", false, "style:size:minus") { styleUpdate("style:size:minus") { subStyle.size = Math.max(14, subStyle.size - 2) } })
        sizeRow.addView(TextView(this).apply {
            text = "${subStyle.size}px"; setTextColor(CLR_TEXT); setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f); typeface = Typeface.MONOSPACE; gravity = Gravity.CENTER
            setPadding(dp(16), dp(8), dp(16), dp(8)); background = rounded(0x14FFFFFF, 8)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { rightMargin = dp(8) }
        })
        sizeRow.addView(refPill("+", false, "style:size:plus") { styleUpdate("style:size:plus") { subStyle.size = Math.min(96, subStyle.size + 2) } })
        body.addView(sizeRow)
        // Bold
        body.addView(refSection("Bold"))
        val boldRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        boldRow.addView(refPill("On", subStyle.bold, "style:bold:on") { styleUpdate("style:bold:on") { subStyle.bold = true } })
        boldRow.addView(refPill("Off", !subStyle.bold, "style:bold:off") { styleUpdate("style:bold:off") { subStyle.bold = false } })
        body.addView(boldRow)
        addSubColorSection(body, "Color", subStyle.color, "style:color") { hex -> styleUpdate("style:color:$hex") { subStyle.color = hex } }
        addSubStepperSection(body, "Text opacity", "${subStyle.textOpacity}%", "style:textop", 100, 5) { dir ->
            subStyle.textOpacity = Math.max(0, Math.min(100, subStyle.textOpacity + dir * 5))
        }
        addSubColorSection(body, "Background color", subStyle.bgColor, "style:bg") { hex -> styleUpdate("style:bg:$hex") { subStyle.bgColor = hex } }
        addSubStepperSection(body, "Background opacity", "${subStyle.bgOpacity}%", "style:bgop", 100, 5) { dir ->
            subStyle.bgOpacity = Math.max(0, Math.min(100, subStyle.bgOpacity + dir * 5))
        }
        // Outline
        body.addView(refSection("Outline"))
        val outRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        outRow.addView(refPill("On", subStyle.outline, "style:outline:on") { styleUpdate("style:outline:on") { subStyle.outline = true } })
        outRow.addView(refPill("Off", !subStyle.outline, "style:outline:off") { styleUpdate("style:outline:off") { subStyle.outline = false } })
        body.addView(outRow)
        addSubColorSection(body, "Outline color", subStyle.outlineColor, "style:outlinecolor") { hex -> styleUpdate("style:outlinecolor:$hex") { subStyle.outlineColor = hex } }
        addSubStepperSection(body, "Outline opacity", "${subStyle.outlineOpacity}%", "style:outlineop", 100, 5) { dir ->
            subStyle.outlineOpacity = Math.max(0, Math.min(100, subStyle.outlineOpacity + dir * 5))
        }
        body.addView(refSection("Drop shadow"))
        val shRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        shRow.addView(refPill("On", subStyle.shadow, "style:shadow:on") { styleUpdate("style:shadow:on") { subStyle.shadow = true } })
        shRow.addView(refPill("Off", !subStyle.shadow, "style:shadow:off") { styleUpdate("style:shadow:off") { subStyle.shadow = false } })
        body.addView(shRow)
        addSubStepperSection(body, "Bottom offset", "${subStyle.bottomOffset}px", "style:offset", 200, 4) { dir ->
            subStyle.bottomOffset = Math.max(0, Math.min(200, subStyle.bottomOffset + dir * 4))
        }
        // Auto sync
        body.addView(refSection("Auto Sync Status"))
        body.addView(refNote("Manual timing \u00b7 delay ${String.format(Locale.US, "%.3f", subStyle.delayMs / 1000.0)}s. Reload re-applies the selected subtitle track; Capture resets delay to 0 ms."))
        val syncRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        syncRow.addView(refPill("Reload", false, "style:sync:reload") {
            tracksSig = ""
            applyTrackPrefs(true)
            applySubtitleStyle()
            Toast.makeText(this, "Subtitles reloaded", Toast.LENGTH_SHORT).show()
        })
        syncRow.addView(refPill("Capture", false, "style:sync:capture") {
            styleUpdate("style:sync:capture") { subStyle.delayMs = 0 }
            Toast.makeText(this, "Subtitle delay reset to 0 ms (captured)", Toast.LENGTH_SHORT).show()
        })
        body.addView(syncRow)
        body.addView(refPill("Reset appearance", true, "style:reset") {
            styleUpdate("style:reset") { subStyle = SubStyle() }
            Toast.makeText(this, "Subtitle appearance reset", Toast.LENGTH_SHORT).show()
        })
        if (p == null) body.addView(refNote("No active playback."))
    }

    private fun addSubStepperSection(body: LinearLayout, label: String, value: String, tagBase: String, maxVal: Int, step: Int, apply: (Int) -> Unit) {
        body.addView(refSection(label))
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        row.addView(refPill("\u2212", false, "$tagBase:minus") { styleUpdate("$tagBase:minus") { apply(-1) } })
        row.addView(TextView(this).apply {
            text = value; setTextColor(CLR_TEXT); setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f); typeface = Typeface.MONOSPACE; gravity = Gravity.CENTER
            setPadding(dp(16), dp(8), dp(16), dp(8)); background = rounded(0x14FFFFFF, 8)
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { rightMargin = dp(8) }
        })
        row.addView(refPill("+", false, "$tagBase:plus") { styleUpdate("$tagBase:plus") { apply(1) } })
        body.addView(row)
    }

    private fun addSubColorSection(body: LinearLayout, label: String, selected: String, tagBase: String, pick: (String) -> Unit) {
        body.addView(refSection(label))
        for (chunk in SUB_COLORS.toList().chunked(5)) {
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(0, 0, 0, dp(4)) }
            for (c in chunk) {
                val sel = c.equals(selected, true)
                val sw = View(this).apply {
                    background = oval(parseHex(c, Color.WHITE), if (sel) Color.WHITE else 0x55FFFFFF)
                    isFocusable = true
                    isFocusableInTouchMode = true
                    contentDescription = "Colour $c"
                    tag = "$tagBase:$c"
                    layoutParams = LinearLayout.LayoutParams(dp(38), dp(38)).apply { rightMargin = dp(10); topMargin = dp(2); bottomMargin = dp(2) }
                }
                sw.setOnClickListener { pick(c) }
                sw.onFocusChangeListener = View.OnFocusChangeListener { v, has ->
                    v.background = oval(parseHex(c, Color.WHITE), if (has) CLR_PINK else if (sel) Color.WHITE else 0x55FFFFFF)
                    v.scaleX = if (has) 1.15f else 1f
                    v.scaleY = if (has) 1.15f else 1f
                }
                row.addView(sw)
            }
            body.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
    }

    // ---------------- Quality / buffer / sleep settings (in Stream Info) ----------------
    private fun showQualityDialog() {
        val keys = arrayOf("auto", "1080", "720", "480")
        val labels = arrayOf("Auto", "1080p \u2014 Full HD", "720p \u2014 HD", "480p \u2014 SD / data saver")
        val sel = keys.indexOf(qualityPref).let { if (it < 0) 0 else it }
        refChoice("Video quality", labels.mapIndexed { i, l -> l to (if (i == 0) "Adaptive bitrate from the stream" else "Prefer this video height when the stream offers it") }, sel) { i ->
            qualityPref = keys[i]
            tracksSig = ""
            applyTrackPrefs(true)
            syncPrefsToWeb(); updateControlsBar()
            Toast.makeText(this, "Quality: ${qualityLabel()}", Toast.LENGTH_SHORT).show()
        }
    }

    private fun showBufferDialog() {
        val items = ArrayList<Pair<String, String?>>()
        items.add("Auto-reconnect: ${if (autoReconnect) "ON" else "OFF"}" to "Retry the stream after network drops and stalls")
        val labels = mapOf(15 to "Data saver", 30 to "Balanced", 45 to "Smooth", 60 to "Maximum")
        for (b in BUFFER_OPTIONS) items.add("Buffer ${b}s \u2014 ${labels[b] ?: ""}" to (if (b == bufferSec) "Selected" else null))
        var sel = 1
        for (i in BUFFER_OPTIONS.indices) if (BUFFER_OPTIONS[i] == bufferSec) sel = i + 1
        refChoice("Playback & buffer", items, sel) { i ->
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
        refChoice("Sleep timer", labels.map { it to null }, sel) { i ->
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

    // ---------------- Watch Together / Party panel ----------------
    private fun stopPartyUiTick() {
        partyTick?.let { handler.removeCallbacks(it) }
        partyTick = null
    }

    private fun partyStatusText(): String {
        if (!PartyHostServer.isRunning()) return "Not hosting. Start a party so friends on the same Wi-Fi can join with the room code. Everyone plays from their own source."
        val r = PartyHostServer.currentRoom() ?: return "Not hosting."
        val names = PartyHostServer.guestNames()
        val sb = StringBuilder()
        sb.append("Hosting \u00b7 Room ").append(r.code).append('\n')
        sb.append("Address ").append(r.addr).append('\n')
        sb.append("Participants ").append(PartyHostServer.participants())
        if (names.isNotEmpty()) sb.append(" \u00b7 ").append(names.joinToString(", "))
        sb.append('\n').append("Share the address and room code with friends on the same Wi-Fi.")
        return sb.toString()
    }

    private fun startPartyHost() {
        if (PartyHostServer.isRunning()) return
        val name = ("${Build.MANUFACTURER} ${Build.MODEL}").trim().ifEmpty { "Android TV" }
        val room = PartyHostServer.start(name)
        if (room == null) { Toast.makeText(this, "Could not start watch party", Toast.LENGTH_LONG).show(); return }
        lastPartySyncAt = 0L
        val p = player
        PartyHostServer.sync(title.ifEmpty { "Lucifer AstraX" }, channelId, p != null && !isVod(), (p?.currentPosition ?: 0L) / 1000.0, p?.isPlaying != true, if (p != null && p.duration > 0 && p.duration != C.TIME_UNSET) p.duration / 1000.0 else 0.0)
        Toast.makeText(this, "Watch party started: room ${room.code}", Toast.LENGTH_LONG).show()
    }

    private fun stopPartyHost() {
        PartyHostServer.stop()
        Toast.makeText(this, "Watch party stopped", Toast.LENGTH_SHORT).show()
    }

    private fun joinParty(addr: String, code: String, guestName: String, status: TextView) {
        partyGuestToken = ""
        val base = if (addr.startsWith("http://") || addr.startsWith("https://")) addr.trimEnd('/') else "http://$addr"
        partyGuestBase = base
        status.text = "Joining room\u2026"
        Thread {
            try {
                val req = JSONObject().put("code", code).put("name", guestName).toString()
                val r = Request.Builder().url("$base/api/party/join").post(req.toRequestBody("application/json".toMediaType())).build()
                client.newCall(r).execute().use { resp ->
                    val body = resp.body?.string() ?: ""
                    val jo = JSONObject(body)
                    if (!jo.optBoolean("ok", false)) throw Exception(jo.optString("error", "join failed"))
                    partyGuestToken = jo.optString("token", "")
                    handler.post {
                        status.text = "Connected to host \u00b7 syncing playback"
                        Toast.makeText(this, "Watch party joined", Toast.LENGTH_SHORT).show()
                        startPartyGuestPoll(status)
                    }
                }
            } catch (e: Exception) {
                val msg = e.message ?: "host unavailable"
                handler.post { status.text = "Could not join: $msg" }
            }
        }.start()
    }

    private fun startPartyGuestPoll(status: TextView) {
        partyPoll?.let { handler.removeCallbacks(it) }
        val poll = object : Runnable {
            override fun run() {
                if (partyGuestToken.isEmpty()) return
                val token = partyGuestToken
                val base = partyGuestBase
                Thread {
                    try {
                        val u = "$base/api/party/state?token=" + android.net.Uri.encode(token)
                        val r = Request.Builder().url(u).get().build()
                        client.newCall(r).execute().use { resp ->
                            val body = resp.body?.string() ?: ""
                            handler.post { applyPartyGuestState(body, status) }
                        }
                    } catch (e: Exception) { }
                    if (partyGuestToken.isNotEmpty() && partyPoll === this) handler.postDelayed(this, 1200)
                }.start()
            }
        }
        partyPoll = poll
        handler.postDelayed(poll, 600)
    }

    private fun applyPartyGuestState(body: String, status: TextView) {
        try {
            val j = JSONObject(body)
            if (!j.optBoolean("ok", false)) {
                status.text = "Room closed by host"
                partyGuestToken = ""
                return
            }
            val st = j.optJSONObject("state") ?: return
            val sid = st.optString("id", "")
            val sname = st.optString("name", "")
            val live = st.optBoolean("live", false)
            val posSec = st.optDouble("position", 0.0)
            val paused = st.optBoolean("paused", false)
            if (sid.isNotEmpty() && sid != channelId) {
                val idx = zapItems.indexOfFirst { it.id == sid || (sname.isNotEmpty() && it.name.equals(sname, true)) }
                if (idx >= 0) {
                    status.text = "Switched to host's channel \u00b7 $sname"
                    applyZapItem(idx)
                    return
                }
                status.text = "Host is watching \"$sname\" \u2014 not found in your sources"
                return
            }
            status.text = "Synced with host \u00b7 $sname" + (if (live) " (live)" else "")
            val p = player ?: return
            if (live) return
            val target = Math.round(posSec * 1000.0)
            if (p.currentPosition != C.TIME_UNSET && Math.abs(p.currentPosition - target) > 1500L) {
                try { p.seekTo(target) } catch (e: Exception) { }
            }
            if (paused && p.isPlaying) p.pause() else if (!paused && !p.isPlaying) p.play()
        } catch (e: Exception) { }
    }

    private fun showPartyPanel() {
        openSheet("Watch party", 880, 620) { _, body ->
            body.addView(refNote("Watch together"))
            body.addView(refNote("Invite your friends. Everyone plays from their own sources and stays in sync."))
            val hosting = PartyHostServer.isRunning()
            body.addView(refPill(if (hosting) "Stop watch party" else "Start watch party", true, "party:start") {
                if (hosting) stopPartyHost() else startPartyHost()
                showPartyPanel()
            })
            val hostStatus = TextView(this).apply {
                text = partyStatusText()
                setTextColor(CLR_TEXT)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
                setPadding(dp(10), dp(10), dp(10), dp(10))
                background = rounded(0x14FFFFFF, 10)
            }
            body.addView(hostStatus, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(6) })
            partyUiStatus = hostStatus
            stopPartyUiTick()
            val tick = object : Runnable {
                override fun run() {
                    val tv = partyUiStatus ?: return
                    tv.text = partyStatusText()
                    handler.postDelayed(this, 1500)
                }
            }
            partyTick = tick
            handler.postDelayed(tick, 1500)
            body.addView(refSection("Join with a room code"))
            fun editField(hint: String, inputType: Int = android.text.InputType.TYPE_CLASS_TEXT): EditText {
                return EditText(this).apply {
                    this.hint = hint
                    setHintTextColor(CLR_MUTED)
                    setTextColor(Color.WHITE)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                    setSingleLine(true)
                    this.inputType = inputType
                    setPadding(dp(14), dp(10), dp(14), dp(10))
                    background = rounded(0x14FFFFFF, 10)
                    isFocusable = true
                    isFocusableInTouchMode = true
                    layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) }
                }
            }
            val addr = editField("Host address e.g. 192.168.0.5:47831")
            val code = editField("6-digit room code", android.text.InputType.TYPE_CLASS_NUMBER)
            val name = editField("Your name")
            body.addView(addr); body.addView(code); body.addView(name)
            val status = TextView(this).apply {
                text = if (partyGuestToken.isNotEmpty()) "Connected to host \u00b7 syncing playback" else "Watch parties are experimental. Host address and room code are required to join."
                setTextColor(CLR_MUTED)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                setPadding(dp(4), dp(6), dp(4), dp(10))
            }
            body.addView(status)
            body.addView(refPill("Join", true, "party:join") {
                val a = addr.text.toString().trim(); val c = code.text.toString().trim(); val n = name.text.toString().trim().ifEmpty { "Guest" }
                if (a.isEmpty() || !Regex("\\d{6}").matches(c)) { status.text = "Enter the host address and 6-digit room code."; return@refPill }
                joinParty(a, c, n, status)
            })
            focusFirst(body)
        }
    }

    // ---------------- Top-right secondary actions ----------------
    private fun openExternalPlayer() {
        if (streamUrl.isEmpty()) { Toast.makeText(this, "No stream to open", Toast.LENGTH_SHORT).show(); return }
        try {
            val mime = mimeFor() ?: "video/*"
            val i = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(android.net.Uri.parse(streamUrl), mime)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(i)
            if (requestHeaders.isNotEmpty() || clearKeys.isNotEmpty()) Toast.makeText(this, "Opened externally \u2014 provider headers/DRM may not transfer", Toast.LENGTH_LONG).show()
        } catch (e: Exception) {
            Toast.makeText(this, "No external player is available on this TV", Toast.LENGTH_LONG).show()
        }
    }

    private fun enterPipRef() {
        if (Build.VERSION.SDK_INT < 26 || !packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            Toast.makeText(this, "Picture-in-Picture is not available on this TV", Toast.LENGTH_SHORT).show(); return
        }
        try {
            val params = android.app.PictureInPictureParams.Builder()
                .setAspectRatio(android.util.Rational(16, 9))
                .build()
            val ok = enterPictureInPictureMode(params)
            if (!ok) Toast.makeText(this, "Picture-in-Picture is not available right now", Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
            Toast.makeText(this, "Picture-in-Picture is not available", Toast.LENGTH_SHORT).show()
        }
    }

    private fun toggleRefFullscreen() {
        systemBarsVisible = !systemBarsVisible
        if (systemBarsVisible) {
            try { window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE } catch (e: Exception) { }
        } else hideSystemUi()
        updateControlsBar()
        Toast.makeText(this, if (systemBarsVisible) "Fullscreen off \u2014 system bars shown" else "Fullscreen on", Toast.LENGTH_SHORT).show()
    }

    private fun closePlayerRef() {
        try { saveResume(true) } catch (e: Exception) { }
        finish()
    }


    private fun applyAspect(announce: Boolean) {
        if (!::playerView.isInitialized || !::root.isInitialized) return
        val w = root.width; val h = root.height
        if (w <= 0 || h <= 0) return
        val mode = ASPECT_KEYS.indexOf(aspectKey).let { if (it < 0) 1 else it }
        if (mode == 3) {
            val ratio = 21f / 9f
            var vw = w; var vh = Math.round(w / ratio)
            if (vh > h) { vh = h; vw = Math.round(h * ratio) }
            playerView.layoutParams = FrameLayout.LayoutParams(vw, vh, Gravity.CENTER)
            playerView.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
        } else {
            playerView.layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER)
            playerView.resizeMode = when (mode) {
                0 -> AspectRatioFrameLayout.RESIZE_MODE_FILL
                1 -> AspectRatioFrameLayout.RESIZE_MODE_FIT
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
        try { updateRefTimeline() } catch (e: Exception) { }
    }

    private fun hideSystemUi() {
        if (systemBarsVisible) return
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
            try { playerView.subtitleView?.visibility = View.GONE } catch (e: Exception) { }
            exo.addListener(object : Player.Listener {
                override fun onPlaybackStateChanged(state: Int) {
                    if (gen != generation.get()) return
                    spinner.visibility = if (state == Player.STATE_BUFFERING) View.VISIBLE else View.GONE
                    if (state == Player.STATE_READY) {
                        lastError = null
                        errorView.visibility = View.GONE
                        stallSince = 0L
                        if (statusText.isNotEmpty()) { resetReconnect() }
                        if (pendingSeekMs >= 0L) {
                            val target = pendingSeekMs
                            pendingSeekMs = -1L
                            try { exo.seekTo(target) } catch (e: Exception) { }
                        }
                        applyTrackPrefs(false)
                        applySpeedToPlayer()
                        applySubtitleStyle()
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
                override fun onCues(cueGroup: CueGroup) {
                    if (gen != generation.get()) return
                    queueSubtitleCue(cueTextFromGroup(cueGroup))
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
        if (::topBar.isInitialized) topBar.visibility = if (show) View.VISIBLE else View.GONE
        if (::controlsBar.isInitialized) controlsBar.visibility = if (show) View.VISIBLE else View.GONE
        if (::reconnectBanner.isInitialized) reconnectBanner.visibility = if (show && statusText.isNotEmpty()) View.VISIBLE else View.GONE
        updateControlsBar()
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
        if (p.playbackState == Player.STATE_ENDED) { try { p.seekTo(0) } catch (e: Exception) { } }
        if (p.isPlaying) p.pause() else p.play()
        updateControlsBar()
        showHudTemporarily()
    }

    /** Phone remote OK / arrows / Menu / Back while this native player is in front. */
    fun remoteKey(key: String): Boolean {
        if (controlsOpen) {
            when (key) {
                "left" -> { refFocus = (refFocus - 1 + REF_COUNT) % REF_COUNT; updateControlsBar(); return true }
                "right" -> { refFocus = (refFocus + 1) % REF_COUNT; updateControlsBar(); return true }
                "up" -> { refFocus = if (refFocus < 7) 7 + Math.min(refFocus, 4) else refFocus; updateControlsBar(); return true }
                "down" -> { refFocus = if (refFocus >= 7) refFocus - 7 else refFocus; updateControlsBar(); return true }
                "ok", "play", "pause" -> { activateControl(); return true }
                "back", "menu" -> { closeControls(); return true }
                "chup", "chdown" -> return true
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
            "up" -> { openControls(); return true }
            "down" -> { openControls(); return true }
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
        resetReconnect()
        clearStatus()
        try { updateControlsBar() } catch (e: Exception) { }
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
                    refFocus = (refFocus + dir + REF_COUNT) % REF_COUNT
                    updateControlsBar()
                }
                return true
            }
            if (code == KeyEvent.KEYCODE_DPAD_UP) {
                if (actionDown) {
                    refFocus = if (refFocus < 7) 7 + Math.min(refFocus, 4) else refFocus
                    updateControlsBar()
                }
                return true
            }
            if (code == KeyEvent.KEYCODE_DPAD_DOWN) {
                if (actionDown) {
                    refFocus = if (refFocus >= 7) refFocus - 7 else refFocus
                    updateControlsBar()
                }
                return true
            }
            if (ok) {
                if (actionDown) activateControl()
                return true
            }
            if (actionDown) showHudTemporarily()
            return super.dispatchKeyEvent(event)
        }
        if (code == KeyEvent.KEYCODE_DPAD_UP || code == KeyEvent.KEYCODE_DPAD_DOWN) {
            if (actionDown) openControls()
            return true
        }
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
        try { closeSheet() } catch (e: Exception) { }
        try { PartyHostServer.stop() } catch (e: Exception) { }
        partyGuestToken = ""
        partyPoll?.let { handler.removeCallbacks(it) }
        stopPartyUiTick()
        pendingCueApply?.let { handler.removeCallbacks(it) }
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
                try { updateControlsBar() } catch (e: Exception) { }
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
