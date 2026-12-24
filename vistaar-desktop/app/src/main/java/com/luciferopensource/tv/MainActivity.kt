package com.luciferopensource.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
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
        s.userAgentString = s.userAgentString + " LuciferAstraX-AndroidTV/0.11.0"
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
        val code = when (event.keyCode) {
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

        @JavascriptInterface
        fun log(msg: String?) {
            if (msg != null) Log.d("LuciferTVJS", msg)
        }
    }
}
