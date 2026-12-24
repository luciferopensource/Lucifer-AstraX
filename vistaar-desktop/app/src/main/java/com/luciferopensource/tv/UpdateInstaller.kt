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
    private const val MIN_BYTES = 100_000L
    private const val MAX_BYTES = 250L * 1024 * 1024

    private fun hostAllowed(url: okhttp3.HttpUrl): Boolean {
        val host = url.host.lowercase()
        return url.scheme == "https" && (host == "github.com" || host.endsWith(".githubusercontent.com"))
    }

    fun start(activity: Activity, rawUrl: String?, rawVersion: String?, rawSha: String?) {
        val urlStr = rawUrl?.trim().orEmpty()
        val version = rawVersion?.trim().orEmpty()
        val expectedSha = rawSha?.trim()?.lowercase().orEmpty()
        val app = activity.applicationContext
        val main = Handler(Looper.getMainLooper())

        Thread {
            var partFile: File? = null
            try {
                val url = urlStr.toHttpUrlOrNull() ?: throw IllegalArgumentException("Invalid update URL")
                if (!hostAllowed(url)) throw IllegalArgumentException("Update host not allowed")
                if (!expectedSha.matches(Regex("[0-9a-f]{64}"))) {
                    throw IllegalArgumentException("Update manifest has no valid SHA-256")
                }
                main.post { toast(app, "Downloading Lucifer AstraX update\u2026") }

                val dir = File(app.cacheDir, "updates").apply { mkdirs() }
                dir.listFiles()?.forEach { if (it.isFile) it.delete() }
                val safeVersion = version.replace(Regex("[^0-9A-Za-z._-]"), "_").ifEmpty { "update" }
                val out = File(dir, "Lucifer-AstraX-AndroidTV-$safeVersion.apk")
                val part = File(dir, out.name + ".part")
                partFile = part
                val req = Request.Builder()
                    .url(url)
                    .header("User-Agent", "lucifer-tv-updater")
                    .header("Accept", "application/vnd.android.package-archive,*/*")
                    .get().build()
                LocalProxy.downloadClient(app).newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) throw RuntimeException("HTTP ${resp.code}")
                    // OkHttp follows redirects; validate the final URL as well so a
                    // redirect cannot bypass the GitHub host allowlist.
                    if (!hostAllowed(resp.request.url)) throw RuntimeException("Update redirect host not allowed")
                    val body = resp.body ?: throw RuntimeException("Empty update response")
                    val declared = body.contentLength()
                    if (declared > MAX_BYTES) throw RuntimeException("Update file is too large")
                    var total = 0L
                    part.outputStream().use { os ->
                        body.byteStream().use { input ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                val n = input.read(buf)
                                if (n < 0) break
                                if (n == 0) continue
                                total += n
                                if (total > MAX_BYTES) throw RuntimeException("Update file is too large")
                                os.write(buf, 0, n)
                            }
                        }
                    }
                }
                if (part.length() < MIN_BYTES) throw RuntimeException("Update file is too small")
                if (!sha256(part).equals(expectedSha, ignoreCase = true)) {
                    throw RuntimeException("Update checksum mismatch")
                }
                if (out.exists()) out.delete()
                if (!part.renameTo(out)) {
                    part.copyTo(out, overwrite = true)
                    part.delete()
                }
                partFile = null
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
                try { partFile?.delete() } catch (_: Exception) { }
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
