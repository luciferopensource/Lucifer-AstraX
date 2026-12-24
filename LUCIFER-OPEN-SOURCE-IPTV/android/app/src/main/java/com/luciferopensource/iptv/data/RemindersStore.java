package com.luciferopensource.iptv.data;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import com.luciferopensource.iptv.ReminderReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Persistent TV reminders for the phone app: storage, alarms and due checks. */
public final class RemindersStore {
    private static final String PREFS = "lucifer_epg";
    private static final String KEY_REMINDERS = "reminders";
    private static final String KEY_AUTO = "auto";
    private static final String KEY_FIRED = "fired";

    public static final class Reminder {
        public final String id, channelId, channelName, channelTvgId, programTitle, desc, srno;
        public final long startMs, endMs, createdAt;

        Reminder(String id, String channelId, String channelName, String channelTvgId,
                 String programTitle, String desc, String srno, long startMs, long endMs, long createdAt) {
            this.id = id;
            this.channelId = channelId == null ? "" : channelId;
            this.channelName = channelName == null ? "" : channelName;
            this.channelTvgId = channelTvgId == null ? "" : channelTvgId;
            this.programTitle = programTitle == null ? "" : programTitle;
            this.desc = desc == null ? "" : desc;
            this.srno = srno == null ? "" : srno;
            this.startMs = startMs;
            this.endMs = endMs;
            this.createdAt = createdAt;
        }

        JSONObject json() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id); o.put("channelId", channelId); o.put("channelName", channelName);
                o.put("channelTvgId", channelTvgId); o.put("programTitle", programTitle);
                o.put("desc", desc); o.put("srno", srno); o.put("startMs", startMs);
                o.put("endMs", endMs); o.put("createdAt", createdAt);
            } catch (Exception ignored) { }
            return o;
        }

        static Reminder from(JSONObject o) {
            if (o == null) return null;
            String id = o.optString("id", "");
            if (id.isEmpty() || o.optLong("startMs", 0L) <= 0) return null;
            return new Reminder(id, o.optString("channelId", ""), o.optString("channelName", ""),
                    o.optString("channelTvgId", ""), o.optString("programTitle", ""),
                    o.optString("desc", ""), o.optString("srno", ""),
                    o.optLong("startMs", 0L), o.optLong("endMs", 0L), o.optLong("createdAt", 0L));
        }
    }

    public static final class Due {
        public final Reminder reminder;
        public final boolean sameChannel;
        Due(Reminder r, boolean same) { reminder = r; sameChannel = same; }
    }

    private RemindersStore() { }

    private static SharedPreferences sp(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static String idFor(Channel ch, EpgRepository.Program p) {
        if (ch == null || p == null) return "";
        String sr = p.srno == null ? "" : p.srno;
        return ch.id + "|" + p.start + "|" + (sr.isEmpty() ? p.title : sr);
    }

    public static synchronized List<Reminder> load(Context c) {
        List<Reminder> out = new ArrayList<>();
        try {
            String raw = sp(c).getString(KEY_REMINDERS, "[]");
            JSONArray arr = new JSONArray(raw == null ? "[]" : raw);
            for (int i = 0; i < arr.length(); i++) {
                Reminder r = Reminder.from(arr.optJSONObject(i));
                if (r != null) out.add(r);
            }
        } catch (Exception ignored) { }
        Collections.sort(out, (a, b) -> Long.compare(a.startMs, b.startMs));
        return out;
    }

    private static void save(Context c, List<Reminder> list) {
        JSONArray arr = new JSONArray();
        for (Reminder r : list) arr.put(r.json());
        sp(c).edit().putString(KEY_REMINDERS, arr.toString()).apply();
    }

    public static List<Reminder> upcoming(Context c) {
        long now = System.currentTimeMillis();
        List<Reminder> out = new ArrayList<>();
        for (Reminder r : load(c)) if (r.endMs > now - 60000L) out.add(r);
        return out;
    }

    public static boolean has(Context c, Channel ch, EpgRepository.Program p) {
        if (ch == null || p == null) return false;
        String id = idFor(ch, p);
        for (Reminder r : load(c)) if (r.id.equals(id)) return true;
        return false;
    }

    /** Adds a reminder; returns true when newly set. */
    public static synchronized boolean add(Context c, Channel ch, EpgRepository.Program p) {
        if (ch == null || p == null || p.start <= 0 || p.end <= p.start) return false;
        long now = System.currentTimeMillis();
        if (p.end < now) return false;
        String id = idFor(ch, p);
        List<Reminder> list = load(c);
        for (Reminder r : list) if (r.id.equals(id)) return false;
        Reminder r = new Reminder(id, ch.id, ch.name, EpgRepository.epgId(ch), p.title,
                p.desc.length() > 320 ? p.desc.substring(0, 320) : p.desc, p.srno,
                p.start, p.end, now);
        list.add(r);
        Collections.sort(list, (a, b) -> Long.compare(a.startMs, b.startMs));
        save(c, list);
        schedule(c, r);
        return true;
    }

    public static synchronized boolean remove(Context c, String id) {
        if (id == null || id.isEmpty()) return false;
        List<Reminder> list = load(c);
        boolean removed = false;
        for (int i = list.size() - 1; i >= 0; i--) {
            if (list.get(i).id.equals(id)) { list.remove(i); removed = true; }
        }
        if (removed) {
            save(c, list);
            cancel(c, id);
        }
        return removed;
    }

    /** Toggles the reminder; returns true when it is now set. */
    public static boolean toggle(Context c, Channel ch, EpgRepository.Program p) {
        if (ch == null || p == null) return false;
        String id = idFor(ch, p);
        if (has(c, ch, p)) { remove(c, id); return false; }
        return add(c, ch, p);
    }

    public static boolean autoSwitch(Context c) {
        return sp(c).getBoolean(KEY_AUTO, true);
    }

    public static void setAutoSwitch(Context c, boolean on) {
        sp(c).edit().putBoolean(KEY_AUTO, on).apply();
    }

    // ------------------------------------------------------------------
    // Alarms + notifications
    // ------------------------------------------------------------------
    private static PendingIntent alarmIntent(Context c, Reminder r) {
        Intent i = new Intent(c, ReminderReceiver.class);
        i.setAction(ReminderReceiver.ACTION_REMIND);
        i.putExtra("id", r.id);
        i.putExtra("reminder", r.json().toString());
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, r.id.hashCode(), i, flags);
    }

    public static void schedule(Context c, Reminder r) {
        if (r == null || r.startMs <= System.currentTimeMillis() + 1000L) return;
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = alarmIntent(c, r);
            if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, r.startMs, pi);
            else am.set(AlarmManager.RTC_WAKEUP, r.startMs, pi);
        } catch (Exception ignored) { }
    }

    public static void cancel(Context c, String id) {
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(c, ReminderReceiver.class);
            i.setAction(ReminderReceiver.ACTION_REMIND);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getBroadcast(c, id.hashCode(), i, flags);
            am.cancel(pi);
            pi.cancel();
        } catch (Exception ignored) { }
    }

    public static void scheduleAll(Context c) {
        long now = System.currentTimeMillis();
        for (Reminder r : load(c)) if (r.startMs > now) schedule(c, r);
    }

    private static List<String> firedIds(Context c) {
        List<String> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(sp(c).getString(KEY_FIRED, "[]"));
            for (int i = 0; i < arr.length(); i++) out.add(arr.optString(i, ""));
        } catch (Exception ignored) { }
        return out;
    }

    private static void markFired(Context c, String id) {
        List<String> fired = firedIds(c);
        if (fired.contains(id)) return;
        fired.add(id);
        if (fired.size() > 80) fired = fired.subList(fired.size() - 80, fired.size());
        JSONArray arr = new JSONArray();
        for (String s : fired) arr.put(s);
        sp(c).edit().putString(KEY_FIRED, arr.toString()).apply();
    }

    /** Returns the stored reminder without consuming it (alarm pre-checks). */
    public static synchronized Reminder peek(Context c, String id) {
        if (id == null || id.isEmpty()) return null;
        for (Reminder r : load(c)) if (r.id.equals(id)) return r;
        return null;
    }

    /** Used by the alarm receiver: take the reminder only if still scheduled and not yet fired. */
    public static synchronized Reminder consumeById(Context c, String id) {
        if (id == null || id.isEmpty()) return null;
        if (firedIds(c).contains(id)) return null;
        List<Reminder> list = load(c);
        Reminder hit = null;
        for (int i = 0; i < list.size(); i++) {
            if (list.get(i).id.equals(id)) { hit = list.remove(i); break; }
        }
        if (hit == null) return null;
        save(c, list);
        markFired(c, id);
        cancel(c, id);
        return hit;
    }

    /**
     * In-app check used by the player and every foreground screen.
     * Finds a reminder that is starting now (within 95 seconds of start) and consumes it.
     */
    public static synchronized Due consumeDue(Context c, String currentChannelId, String currentTvgId) {
        long now = System.currentTimeMillis();
        // prune very old reminders so the list stays useful
        List<Reminder> list = load(c);
        boolean pruned = false;
        for (int i = list.size() - 1; i >= 0; i--) {
            Reminder r = list.get(i);
            if (r.endMs > 0 && now - r.endMs > 3 * 3600000L) { list.remove(i); pruned = true; }
        }
        if (pruned) save(c, list);
        List<String> fired = firedIds(c);
        for (int i = 0; i < list.size(); i++) {
            Reminder r = list.get(i);
            if (now >= r.startMs && now < r.startMs + 95000L && !fired.contains(r.id)) {
                list.remove(i);
                save(c, list);
                markFired(c, r.id);
                cancel(c, r.id);
                boolean same = (currentChannelId != null && !currentChannelId.isEmpty() && currentChannelId.equals(r.channelId))
                        || (currentTvgId != null && !currentTvgId.isEmpty() && !r.channelTvgId.isEmpty()
                            && currentTvgId.equals(r.channelTvgId));
                return new Due(r, same);
            }
        }
        return null;
    }
}
