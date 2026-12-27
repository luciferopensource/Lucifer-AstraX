package com.luciferopensource.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognizerIntent
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import org.json.JSONObject

/**
 * Lucifer AstraX for Android TV: the TV web frontend (the same
 * Lucifer AstraX UI used on LG webOS / Tizen, with StreamBox source manager,
 * Appearance glass/liquid/blur controls and Later/Update popup) rendered in a
 * WebView, backed by:
 *  - LocalProxy: localhost media/feed proxy (headers/CORS/ClearKey cookie)
 *  - AndroidTV JS bridge: PalmServiceBridge-compatible Luna shim
 *  - PlayerActivity: native Media3 ExoPlayer (DASH ClearKey / HLS) so playback
 *    does not depend on WebView EME support.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var proxy: LocalProxy? = null
    private val bridge = Bridge()
    private var pendingWatchId = ""
    private var webLoaded = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private val REQ_VOICE = 4107

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        hideSystemUi()

        val lp = LocalProxy(this)
        proxy = lp

        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#07080A"))
        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.databaseEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.useWideViewPort = true
        s.loadWithOverviewMode = true
        s.allowFileAccess = true
        s.allowContentAccess = true
        @Suppress("DEPRECATION") s.allowFileAccessFromFileURLs = true
        @Suppress("DEPRECATION") s.allowUniversalAccessFromFileURLs = true
        s.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        s.cacheMode = WebSettings.LOAD_DEFAULT
        s.userAgentString = s.userAgentString + " LuciferAstraX-AndroidTV/0.13.0"
        s.setSupportZoom(false)
        s.builtInZoomControls = false
        s.displayZoomControls = false
        s.javaScriptCanOpenWindowsAutomatically = false
        s.setSupportMultipleWindows(false)
        try {
            if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                WebView.setWebContentsDebuggingEnabled(true)
            }
        } catch (e: Exception) { }

        web.addJavascriptInterface(bridge, "AndroidTV")
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                webLoaded = true
                tryOpenPendingWatch()
            }
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url?.toString() ?: return false
                if (u.startsWith("file:///android_asset/")) return false
                if (u.startsWith("http://127.0.0.1:") || u.startsWith("http://localhost:")) return false
                if (u.startsWith("http://") || u.startsWith("https://")) {
                    openExternal(u)
                    return true
                }
                return false
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage?): Boolean {
                if (m != null) Log.d("LuciferTVWeb", m.message() + " @" + m.lineNumber())
                return true
            }
        }
        setContentView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        RemoteServer.attach(this, web)
        web.loadUrl("file:///android_asset/web/index.html")
        handleWatchIntent(intent)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        if (intent != null) {
            setIntent(intent)
            handleWatchIntent(intent)
        }
    }

    /** Handles lucifer://watchnext?id=... deep links from Android TV Watch Next cards. */
    private fun handleWatchIntent(intent: Intent?) {
        try {
            val data = intent?.data ?: return
            if (!"lucifer".equals(data.scheme, true)) return
            val id = data.getQueryParameter("id") ?: data.lastPathSegment ?: ""
            if (id.isNotBlank()) {
                pendingWatchId = id
                tryOpenPendingWatch()
            }
        } catch (e: Exception) { Log.w("LuciferTV", "watch intent: ${e.message}") }
    }

    private fun tryOpenPendingWatch(attempt: Int = 0) {
        val id = pendingWatchId
        if (id.isEmpty() || !webLoaded) return
        try {
            web.evaluateJavascript("(function(){try{return !!(window.__luciferWatchNextOpen && window.__luciferWatchNextOpen(" + JSONObject.quote(id) + "))}catch(e){return false}})()") { res ->
                if (res != null && res.contains("true")) {
                    pendingWatchId = ""
                } else if (attempt < 24) {
                    mainHandler.postDelayed({ tryOpenPendingWatch(attempt + 1) }, 500)
                }
            }
        } catch (e: Exception) {
            if (attempt < 24) mainHandler.postDelayed({ tryOpenPendingWatch(attempt + 1) }, 500)
        }
    }

    private fun dispatchVoiceResult(text: String) {
        if (text.isBlank()) return
        val js = "window.__luciferVoiceResult && window.__luciferVoiceResult(" + JSONObject.quote(text) + ")"
        web.evaluateJavascript(js, null)
    }

    private fun launchVoiceSearch() {
        if (!::web.isInitialized) return
        try {
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak to search Lucifer AstraX")
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            startActivityForResult(intent, REQ_VOICE)
        } catch (e: ActivityNotFoundException) {
            Toast.makeText(this, "Voice search is not available on this device", Toast.LENGTH_LONG).show()
        } catch (e: Exception) {
            Toast.makeText(this, "Voice search is not available on this device", Toast.LENGTH_LONG).show()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_VOICE && resultCode == RESULT_OK) {
            val results = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val text = results?.firstOrNull { it.isNotBlank() } ?: ""
            if (text.isNotBlank()) dispatchVoiceResult(text)
        }
    }

    private fun dispatchQuickKey(action: String) {
        if (!::web.isInitialized) return
        val js = "window.__luciferQuickZap && window.__luciferQuickZap.remoteKey(" + JSONObject.quote(action) + ")"
        try { web.evaluateJavascript(js, null) } catch (e: Exception) { Log.d("LuciferTV", "quick key $action failed: ${e.message}") }
    }

    override fun onResume() {
        super.onResume()
        RemoteServer.setForeground(this)
        hideSystemUi()
        try { web.onResume() } catch (e: Exception) { }
    }

    override fun onPause() {
        try { web.onPause() } catch (e: Exception) { }
        super.onPause()
    }

    override fun onDestroy() {
        RemoteServer.detach(this)
        try { proxy?.stop() } catch (e: Exception) { }
        try { web.destroy() } catch (e: Exception) { }
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUi()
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

    /** Android TV remote D-pad/OK/Back -> synthetic web key events. */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val kc = event.keyCode
        val down = event.action == KeyEvent.ACTION_DOWN
        val quick: String? = when (kc) {
            KeyEvent.KEYCODE_CHANNEL_UP -> "chUp"
            KeyEvent.KEYCODE_CHANNEL_DOWN -> "chDown"
            KeyEvent.KEYCODE_LAST_CHANNEL -> "last"
            KeyEvent.KEYCODE_VOICE_ASSIST, KeyEvent.KEYCODE_SEARCH -> "voice"
            KeyEvent.KEYCODE_0, KeyEvent.KEYCODE_1, KeyEvent.KEYCODE_2, KeyEvent.KEYCODE_3, KeyEvent.KEYCODE_4,
            KeyEvent.KEYCODE_5, KeyEvent.KEYCODE_6, KeyEvent.KEYCODE_7, KeyEvent.KEYCODE_8, KeyEvent.KEYCODE_9 -> "digit:" + (kc - KeyEvent.KEYCODE_0)
            KeyEvent.KEYCODE_NUMPAD_0, KeyEvent.KEYCODE_NUMPAD_1, KeyEvent.KEYCODE_NUMPAD_2, KeyEvent.KEYCODE_NUMPAD_3, KeyEvent.KEYCODE_NUMPAD_4,
            KeyEvent.KEYCODE_NUMPAD_5, KeyEvent.KEYCODE_NUMPAD_6, KeyEvent.KEYCODE_NUMPAD_7, KeyEvent.KEYCODE_NUMPAD_8, KeyEvent.KEYCODE_NUMPAD_9 -> "digit:" + (kc - KeyEvent.KEYCODE_NUMPAD_0)
            else -> null
        }
        if (quick != null) {
            if (down) {
                if (quick.startsWith("digit:") && event.repeatCount > 0) return true
                dispatchQuickKey(quick)
            }
            return true
        }
        val code = when (kc) {
            KeyEvent.KEYCODE_DPAD_UP -> 19
            KeyEvent.KEYCODE_DPAD_DOWN -> 20
            KeyEvent.KEYCODE_DPAD_LEFT -> 21
            KeyEvent.KEYCODE_DPAD_RIGHT -> 22
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_BUTTON_A -> 23
            KeyEvent.KEYCODE_BACK -> 4
            else -> -1
        }
        if (code >= 0) {
            if (event.action == KeyEvent.ACTION_DOWN || event.action == KeyEvent.ACTION_UP) {
                val type = if (event.action == KeyEvent.ACTION_DOWN) "down" else "up"
                val rep = if (event.repeatCount > 0) "true" else "false"
                try {
                    web.evaluateJavascript("window.__androidTvKey && window.__androidTvKey('$type',$code,$rep)", null)
                } catch (e: Exception) { }
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    private fun openExternal(url: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
            Log.w("LuciferTV", "open url failed: ${e.message}")
        }
    }

    inner class Bridge {
        @JavascriptInterface
        fun lunaCall(uri: String?, params: String?): String {
            val u = uri ?: ""
            val p = params ?: "{}"
            return try {
                when {
                    u.endsWith("/proxyInfo") -> {
                        val info = proxy?.info()
                        if (info != null) JSONObject().put("returnValue", true).put("port", info.first).put("token", info.second).toString()
                        else JSONObject().put("returnValue", false).put("errorText", "proxy not ready").toString()
                    }
                    u.endsWith("/ping") -> JSONObject().put("returnValue", true).put("platform", "androidtv").toString()
                    u.endsWith("/fetchBytes") -> proxy?.fetchBytes(p) ?: JSONObject().put("returnValue", false).toString()
                    u.endsWith("/httpGet") -> proxy?.httpGet(p) ?: JSONObject().put("returnValue", false).toString()
                    u.endsWith("/remoteStart") -> RemoteServer.startRemote()
                    u.endsWith("/remoteStop") -> RemoteServer.stopRemote()
                    u.endsWith("/remoteInfo") -> RemoteServer.infoRemote()
                    u.endsWith("/remoteForgetAll") -> RemoteServer.forgetAllRemote()
                    u.endsWith("/remoteRemoveClient") -> RemoteServer.removeClientRemote(p)
                    u.endsWith("/partyHostCreate") -> {
                        val outer = try { JSONObject(p) } catch (e: Exception) { JSONObject() }
                        val inner = try { JSONObject(outer.optString("payload", outer.toString())) } catch (e: Exception) { JSONObject() }
                        val req = outer.optJSONObject("req")
                        val hostName = inner.optString("hostName", "").ifEmpty { req?.optString("host", "") ?: "" }.ifEmpty { "Android TV" }
                        val room = PartyHostServer.start(hostName)
                        if (room == null) JSONObject().put("returnValue", false).put("ok", false).put("error", "party_host_failed").toString()
                        else {
                            PartyHostServer.syncFromPayload(outer.optString("payload", ""))
                            val init = inner.optJSONObject("room")
                            if (init != null) PartyHostServer.sync(init.optString("name", ""), init.optString("id", ""), init.optBoolean("live", false), init.optDouble("position", 0.0), init.optBoolean("paused", false), init.optDouble("duration", 0.0))
                            JSONObject().put("returnValue", true).put("ok", true).put("code", room.code).put("room", room.room).put("addr", room.addr).put("host", room.host).put("port", room.port).toString()
                        }
                    }
                    u.endsWith("/partyHostSync") -> {
                        PartyHostServer.syncFromPayload(p)
                        JSONObject().put("returnValue", true).put("ok", PartyHostServer.isRunning()).toString()
                    }
                    u.endsWith("/partyHostStatus") -> {
                        val st = PartyHostServer.statusJson(false)
                        st.put("returnValue", true)
                        st.toString()
                    }
                    u.endsWith("/partyHostStop") -> {
                        PartyHostServer.stop()
                        JSONObject().put("returnValue", true).put("ok", true).toString()
                    }
                    u.contains("applicationManager/launch") -> {
                        val target = try {
                            val o = JSONObject(p)
                            val inner = o.optJSONObject("params")
                            if (inner != null) inner.optString("target", "") else o.optString("target", "")
                        } catch (e: Exception) { "" }
                        if (target.isNotEmpty()) runOnUiThread { openExternal(target) }
                        JSONObject().put("returnValue", true).toString()
                    }
                    u.contains("/openUrl") -> {
                        val target = try { JSONObject(p).optString("url", "") } catch (e: Exception) { "" }
                        if (target.isNotEmpty()) runOnUiThread { openExternal(target) }
                        JSONObject().put("returnValue", true).toString()
                    }
                    else -> JSONObject().put("returnValue", false).put("errorText", "unsupported").toString()
                }
            } catch (e: Exception) {
                try { JSONObject().put("returnValue", false).put("errorText", e.message ?: "bridge error").toString() }
                catch (e2: Exception) { "{\"returnValue\":false}" }
            }
        }

        @JavascriptInterface
        fun playStream(json: String?) {
            if (json.isNullOrEmpty()) return
            runOnUiThread {
                try {
                    startActivity(Intent(this@MainActivity, PlayerActivity::class.java)
                        .putExtra(PlayerActivity.EXTRA_PAYLOAD, json))
                } catch (e: Exception) {
                    Log.e("LuciferTV", "playStream failed", e)
                }
            }
        }

        @JavascriptInterface
        fun exitApp() {
            runOnUiThread { finish() }
        }

        @JavascriptInterface
        fun openUrl(url: String?) {
            if (!url.isNullOrEmpty()) runOnUiThread { openExternal(url) }
        }

        /** Native APK update download + installer (called by the TV update popup). */
        @JavascriptInterface
        fun downloadUpdate(url: String?, version: String?, sha256: String?) {
            if (url.isNullOrEmpty()) return
            try {
                UpdateInstaller.start(this@MainActivity, url, version, sha256)
            } catch (e: Exception) {
                Log.e("LuciferTV", "downloadUpdate failed", e)
            }
        }

        /** EPG reminders synced from the WebView overlay to native PlayerActivity. */
        @JavascriptInterface
        fun remindersSave(json: String?) {
            try {
                getSharedPreferences("lucifer_epg", MODE_PRIVATE).edit().putString("reminders", json ?: "").apply()
            } catch (e: Exception) { Log.w("LuciferTV", "remindersSave: ${e.message}") }
        }

        @JavascriptInterface
        fun remindersGet(): String {
            return try { getSharedPreferences("lucifer_epg", MODE_PRIVATE).getString("reminders", "") ?: "" }
            catch (e: Exception) { "" }
        }

        /** Google Assistant / Android TV voice search. */
        @JavascriptInterface
        fun startVoiceSearch() {
            runOnUiThread { launchVoiceSearch() }
        }

        /** Publishes favourites + recents as Android TV Watch Next cards. */
        @JavascriptInterface
        fun syncWatchNext(json: String?) {
            if (json.isNullOrBlank()) return
            // Watch Next programs were added to TvContract in Android 8.0 (API 26).
            if (Build.VERSION.SDK_INT < 26) {
                Log.d("LuciferTV", "Watch Next needs Android 8.0+ (API ${Build.VERSION.SDK_INT})")
                return
            }
            try {
                val appCtx = applicationContext
                Thread { try { TvWatchNext.sync(appCtx, json) } catch (e: Throwable) { Log.w("LuciferTV", "WatchNext: ${e.message}") } }.start()
            } catch (e: Exception) { Log.w("LuciferTV", "WatchNext thread: ${e.message}") }
        }

        /** Copies diagnostics/log text to the Android clipboard. */
        @JavascriptInterface
        fun copyToClipboard(text: String?) {
            try {
                runOnUiThread {
                    try {
                        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                        cm?.setPrimaryClip(ClipData.newPlainText("Lucifer AstraX logs", text ?: ""))
                    } catch (e: Exception) { Log.w("LuciferTV", "clipboard: ${e.message}") }
                }
            } catch (e: Exception) { }
        }

        @JavascriptInterface
        fun log(msg: String?) {
            if (msg != null) Log.d("LuciferTVJS", msg)
        }
    }
}
