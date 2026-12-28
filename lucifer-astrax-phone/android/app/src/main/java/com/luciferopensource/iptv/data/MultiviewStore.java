package com.luciferopensource.iptv.data;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.ArrayList;
import java.util.List;

/** Persists the phone Multiview selection (up to 2 channels — landscape 2-up). */
public final class MultiviewStore {
    public static final int MAX = 2;
    private static final String PREFS = "lucifer_multiview";
    private static final String KEY = "ids";

    private MultiviewStore() { }

    private static SharedPreferences sp(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static List<String> ids(Context c) {
        List<String> out = new ArrayList<>();
        String raw = sp(c).getString(KEY, "");
        if (raw == null) return out;
        for (String part : raw.split(",")) {
            String id = part.trim();
            if (!id.isEmpty() && !out.contains(id) && out.size() < MAX) out.add(id);
        }
        return out;
    }

    private static void save(Context c, List<String> ids) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < ids.size() && i < MAX; i++) {
            if (i > 0) b.append(',');
            b.append(ids.get(i).replace(",", ""));
        }
        sp(c).edit().putString(KEY, b.toString()).apply();
    }

    public static boolean contains(Context c, String id) {
        return id != null && ids(c).contains(id);
    }

    /** Adds a channel. Returns 1 added, 0 already present, -1 full. */
    public static int add(Context c, Channel ch) {
        if (ch == null || ch.id == null) return -1;
        List<String> list = ids(c);
        if (list.contains(ch.id)) return 0;
        if (list.size() >= MAX) return -1;
        list.add(ch.id);
        save(c, list);
        return 1;
    }

    public static boolean remove(Context c, String id) {
        List<String> list = ids(c);
        boolean ok = list.remove(id);
        if (ok) save(c, list);
        return ok;
    }

    public static void clear(Context c) {
        sp(c).edit().remove(KEY).apply();
    }

    public static List<Channel> channels(Context c, List<Channel> all) {
        List<Channel> out = new ArrayList<>();
        List<String> ids = ids(c);
        for (String id : ids) {
            for (Channel ch : all) {
                if (id.equals(ch.id)) { out.add(ch); break; }
            }
        }
        return out;
    }

    public static String signature(Context c) {
        return android.text.TextUtils.join("|", ids(c));
    }
}
