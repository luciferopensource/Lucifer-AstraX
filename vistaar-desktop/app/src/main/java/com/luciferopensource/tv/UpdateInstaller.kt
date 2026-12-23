package com.luciferopensource.tv

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.widget.Toast
import androidx.core.content.FileProvider
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Request
import java.io.File
import java.security.MessageDigest

/**
 * Native Android TV updater: downloads the signed Lucifer AstraX update APK from the
 * GitHub release in the manifest, verifies its SHA-256, and hands it to the
 * system package installer (same debug signing key = updates in place).
 */
object UpdateInstaller {
    private const val TAG = "LuciferUpdate"

    fun start(activity: Activity, rawUrl: String?, rawVersion: String?, rawSha: String?) {
        val urlStr = rawUrl?.trim().orEmpty()
        val version = rawVersion?.trim().orEmpty()
        val expectedSha = rawSha?.trim()?.lowercase().orEmpty()
        val app = activity.applicationContext
        val main = Handler(Looper.getMainLooper())

        Thread {
            try {
                val url = urlStr.toHttpUrlOrNull() ?: throw IllegalArgumentException("Invalid update URL")
                val host = url.host.lowercase()
                if (url.scheme != "https" || (host != "github.com" && !host.endsWith(".githubusercontent.com"))) {
                    throw IllegalArgumentException("Update host not allowed")
                }
                main.post { toast(app, "Downloading Lucifer AstraX update\u2026") }

                val dir = File(app.cacheDir, "updates").apply { mkdirs() }
                dir.listFiles()?.forEach { if (it.isFile) it.delete() }
                val safeVersion = version.replace(Regex("[^0-9A-Za-z._-]"), "_").ifEmpty { "update" }
                val out = File(dir, "Lucifer-AstraX-AndroidTV-$safeVersion.apk")
                val part = File(dir, out.name + ".part")
                val req = Request.Builder()
                    .url(url)
                    .header("User-Agent", "lucifer-tv-updater")
                    .header("Accept", "application/vnd.android.package-archive,*/*")
                    .get().build()
                LocalProxy.downloadClient(app).newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) throw RuntimeException("HTTP ${resp.code}")
                    val body = resp.body ?: throw RuntimeException("Empty update response")
                    part.outputStream().use { os -> body.byteStream().copyTo(os, 64 * 1024) }
                }
                if (part.length() < 100_000L) throw RuntimeException("Update file is too small")
                if (expectedSha.isNotEmpty() && !sha256(part).equals(expectedSha, ignoreCase = true)) {
                    part.delete()
                    throw RuntimeException("Update checksum mismatch")
                }
                if (out.exists()) out.delete()
                if (!part.renameTo(out)) {
                    part.copyTo(out, overwrite = true)
                    part.delete()
                }
                Log.i(TAG, "update downloaded: ${out.length()} bytes")
                main.post {
                    if (activity.isFinishing || activity.isDestroyed) {
                        toast(app, "Update downloaded. Open Lucifer AstraX to install it again.")
                        return@post
                    }
                    try {
                        toast(app, "Opening installer\u2026")
                        val uri = FileProvider.getUriForFile(activity, activity.packageName + ".files", out)
                        val intent = Intent(Intent.ACTION_VIEW)
                            .setDataAndType(uri, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        activity.startActivity(intent)
                    } catch (e: Exception) {
                        Log.e(TAG, "installer launch failed", e)
                        toast(app, "Installer failed: ${e.message ?: "unknown error"}")
                        try {
                            activity.startActivity(Intent(Intent.ACTION_VIEW,
                                Uri.parse("https://github.com/luciferopensource/Lucifer-AstraX/releases/latest"))
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        } catch (ignored: Exception) { }
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "update download failed", e)
                main.post { toast(app, "Update download failed: ${e.message ?: "network error"}") }
            }
        }.start()
    }

    private fun toast(context: android.content.Context, text: String) {
        try { Toast.makeText(context, text, Toast.LENGTH_LONG).show() } catch (e: Exception) { }
    }

    private fun sha256(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
    }
}
