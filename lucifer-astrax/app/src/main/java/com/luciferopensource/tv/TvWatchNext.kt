package com.luciferopensource.tv

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.media.tv.TvContract
import android.net.Uri
import android.util.Log
import org.json.JSONArray

/**
 * Publishes Lucifer AstraX favourites / recent channels as Android TV
 * "Watch Next" cards on the home screen. Uses the framework TvProvider
 * (no Leanback dependency). Failures are logged and ignored on devices
 * without a TV input provider (phones / emulators).
 */
object TvWatchNext {
    private const val TAG = "LuciferWatchNext"
    private const val PROVIDER_PREFIX = "lucifer:"

    fun sync(context: Context, rawJson: String?) {
        if (rawJson.isNullOrBlank()) return
        try {
            val arr = JSONArray(rawJson)
            val resolver = context.contentResolver
            val pkg = context.packageName
            // Remove previously published rows for this package.
            try {
                val projection = arrayOf(TvContract.WatchNextPrograms._ID, TvContract.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID)
                val sel = TvContract.WatchNextPrograms.COLUMN_PACKAGE_NAME + "=?"
                resolver.query(TvContract.WatchNextPrograms.CONTENT_URI, projection, sel, arrayOf(pkg), null)?.use { c ->
                    val idCol = c.getColumnIndex(TvContract.WatchNextPrograms._ID)
                    val pidCol = c.getColumnIndex(TvContract.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID)
                    val ids = ArrayList<Long>()
                    while (c.moveToNext()) {
                        val pid = if (pidCol >= 0) c.getString(pidCol) ?: "" else ""
                        if (pidCol < 0 || pid.startsWith(PROVIDER_PREFIX)) ids.add(c.getLong(idCol))
                    }
                    for (id in ids) {
                        try { resolver.delete(ContentUris.withAppendedId(TvContract.WatchNextPrograms.CONTENT_URI, id), null, null) } catch (e: Exception) { }
                    }
                }
            } catch (e: Exception) { Log.d(TAG, "query/delete skipped: ${e.message}") }

            var inserted = 0
            val now = System.currentTimeMillis()
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("id", "").trim()
                val name = o.optString("name", "").trim()
                if (id.isEmpty() || name.isEmpty()) continue
                val kind = o.optString("kind", "continue")
                val category = o.optString("category", "")
                val language = o.optString("language", "")
                val logo = o.optString("logo", "")
                val intent = Uri.parse("lucifer://watchnext?id=" + Uri.encode(id)).toString()
                val values = ContentValues().apply {
                    put(TvContract.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID, PROVIDER_PREFIX + id)
                    put(TvContract.WatchNextPrograms.COLUMN_WATCH_NEXT_TYPE, if (kind == "watchlist") TvContract.WatchNextPrograms.WATCH_NEXT_TYPE_WATCHLIST else TvContract.WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE)
                    put(TvContract.WatchNextPrograms.COLUMN_TYPE, TvContract.WatchNextPrograms.TYPE_CHANNEL)
                    put(TvContract.WatchNextPrograms.COLUMN_TITLE, name)
                    put(TvContract.WatchNextPrograms.COLUMN_SHORT_DESCRIPTION, listOf(category, language).filter { it.isNotBlank() }.joinToString(" · ") + " · Lucifer AstraX")
                    put(TvContract.WatchNextPrograms.COLUMN_LONG_DESCRIPTION, "Watch $name live on Lucifer AstraX")
                    put(TvContract.WatchNextPrograms.COLUMN_INTENT_URI, intent)
                    put(TvContract.WatchNextPrograms.COLUMN_DURATION_MILLIS, 3600000L)
                    put(TvContract.WatchNextPrograms.COLUMN_START_TIME_UTC_MILLIS, now)
                    put(TvContract.WatchNextPrograms.COLUMN_LAST_PLAYBACK_POSITION_MILLIS, 0L)
                    put(TvContract.WatchNextPrograms.COLUMN_LIVE, 1)
                    put(TvContract.WatchNextPrograms.COLUMN_SEARCHABLE, 1)
                    put(TvContract.WatchNextPrograms.COLUMN_AVAILABILITY, TvContract.WatchNextPrograms.AVAILABILITY_FREE_WITH_SUBSCRIPTION)
                    put(TvContract.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_DATA, 1)
                    if (logo.startsWith("http://") || logo.startsWith("https://")) {
                        put(TvContract.WatchNextPrograms.COLUMN_POSTER_ART_URI, logo)
                        put(TvContract.WatchNextPrograms.COLUMN_THUMBNAIL_URI, logo)
                    }
                }
                try {
                    val uri = resolver.insert(TvContract.WatchNextPrograms.CONTENT_URI, values)
                    if (uri != null) inserted++
                } catch (e: Exception) {
                    Log.d(TAG, "insert failed: ${e.message}")
                }
            }
            Log.i(TAG, "Watch Next synced: $inserted items")
        } catch (e: Exception) {
            Log.w(TAG, "sync failed: ${e.message}")
        }
    }
}
