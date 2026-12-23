package com.luciferopensource.tv

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.util.LinkedHashMap

/** Builds and parses ClearKey licences (same JWK format as the phone app). */
object ClearKey {
    fun licenseJson(keys: Map<String, String>): String {
        val arr = JSONArray()
        for ((kidHex, keyHex) in keys) {
            val kid = hex(kidHex)
            val key = hex(keyHex)
            if (kid.size != 16 || key.size != 16) continue
            val o = JSONObject()
            o.put("kty", "oct")
            o.put("kid", Base64.encodeToString(kid, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            o.put("k", Base64.encodeToString(key, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
            arr.put(o)
        }
        return JSONObject().put("keys", arr).put("type", "temporary").toString()
    }

    fun parseLicenseJson(body: String?): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        if (body.isNullOrBlank()) return out
        val trimmed = body.trim().removePrefix("\uFEFF").trim()
        try {
            val keys: JSONArray = when {
                trimmed.startsWith("{") -> JSONObject(trimmed).optJSONArray("keys") ?: JSONArray()
                trimmed.startsWith("[") -> JSONArray(trimmed)
                else -> JSONArray()
            }
            for (i in 0 until keys.length()) {
                val k = keys.optJSONObject(i) ?: continue
                val kid = b64Hex(k.optString("kid", ""))
                val key = b64Hex(k.optString("k", ""))
                if (kid.matches(Regex("^[0-9a-f]{32}$")) && key.matches(Regex("^[0-9a-f]{32}$"))) out[kid] = key
            }
        } catch (ignored: Exception) { }
        return out
    }

    fun b64Hex(value: String?): String {
        return try {
            var s = (value ?: "").trim().replace('-', '+').replace('_', '/')
            while (s.length % 4 != 0) s += "="
            val raw = Base64.decode(s, Base64.DEFAULT)
            raw.joinToString("") { "%02x".format(it.toInt() and 0xff) }
        } catch (e: Exception) { "" }
    }

    private fun hex(s: String?): ByteArray {
        val v = (s ?: "").trim()
        if (v.length % 2 != 0) return ByteArray(0)
        val out = ByteArray(v.length / 2)
        for (i in out.indices) {
            val hi = Character.digit(v[i * 2], 16)
            val lo = Character.digit(v[i * 2 + 1], 16)
            if (hi < 0 || lo < 0) return ByteArray(0)
            out[i] = ((hi shl 4) or lo).toByte()
        }
        return out
    }
}
