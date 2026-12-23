package com.luciferopensource.iptv.remote;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Persists paired TVs, the active TV and the last portable sync snapshot. */
public final class RemoteStore {
    private static final String PREFS = "lucifer_remote_client";
    private static final String K_DEVICES = "devices";
    private static final String K_ACTIVE = "active";
    private static final String K_SYNC = "lastSync";

    private final SharedPreferences sp;

    public RemoteStore(Context context) {
        sp = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public List<RemoteDevice> devices() {
        List<RemoteDevice> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(sp.getString(K_DEVICES, "[]"));
            for (int i = 0; i < a.length(); i++) {
                RemoteDevice d = RemoteDevice.fromJson(a.optJSONObject(i));
                if (d != null) out.add(d);
            }
        } catch (Exception ignored) { }
        return out;
    }

    public RemoteDevice active() {
        String key = sp.getString(K_ACTIVE, "");
        RemoteDevice first = null;
        for (RemoteDevice d : devices()) {
            if (first == null) first = d;
            if (d.key().equals(key)) return d;
        }
        return first;
    }

    /** Adds/replaces a paired TV and makes it the active device. */
    public void saveDevice(RemoteDevice d) {
        if (d == null) return;
        List<RemoteDevice> list = devices();
        List<RemoteDevice> next = new ArrayList<>();
        next.add(d);
        for (RemoteDevice x : list) if (!x.key().equals(d.key())) next.add(x);
        JSONArray a = new JSONArray();
        for (RemoteDevice x : next) a.put(x.toJson());
        sp.edit().putString(K_DEVICES, a.toString()).putString(K_ACTIVE, d.key()).apply();
    }

    public void setActive(String key) {
        sp.edit().putString(K_ACTIVE, key == null ? "" : key).apply();
    }

    public void forgetDevice(String key) {
        List<RemoteDevice> list = devices();
        JSONArray a = new JSONArray();
        RemoteDevice active = active();
        String nextActive = active != null && !active.key().equals(key) ? active.key() : "";
        for (RemoteDevice x : list) {
            if (x.key().equals(key)) continue;
            a.put(x.toJson());
            if (nextActive.isEmpty()) nextActive = x.key();
        }
        sp.edit().putString(K_DEVICES, a.toString()).putString(K_ACTIVE, nextActive).apply();
    }

    public void forgetAll() {
        sp.edit().remove(K_DEVICES).remove(K_ACTIVE).apply();
    }

    public String getLastSync() {
        return sp.getString(K_SYNC, "");
    }

    public void setLastSync(String json) {
        if (json == null || json.length() > 400 * 1024) return;
        sp.edit().putString(K_SYNC, json).apply();
    }

    public static JSONObject parseJson(String raw) {
        if (raw == null) return null;
        try { return new JSONObject(raw); } catch (Exception e) { return null; }
    }
}
