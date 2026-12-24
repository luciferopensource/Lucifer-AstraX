package com.luciferopensource.iptv.ui;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.luciferopensource.iptv.LuciferApp;
import com.luciferopensource.iptv.PlayerActivity;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.NetworkPolicy;
import com.luciferopensource.iptv.data.RemindersStore;

import java.util.ArrayList;

/** System notification shown when a TV reminder starts while the app is in the background. */
public final class ReminderNotifier {
    private static final String CHANNEL_ID = "lucifer_reminders";
    private static final String CHANNEL_NAME = "TV reminders";

    private ReminderNotifier() { }

    public static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Alerts when a programme you set a reminder for starts");
            nm.createNotificationChannel(ch);
        } catch (Exception ignored) { }
    }

    public static boolean canNotify(Context c) {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    /** True when the reminder may be delivered now without bypassing app policies. */
    public static boolean allowedFor(Context c, RemindersStore.Reminder r) {
        if (c == null || r == null) return false;
        try {
            Context appCtx = c.getApplicationContext();
            if (!(appCtx instanceof LuciferApp)) return true;
            LuciferApp app = (LuciferApp) appCtx;
            if (NetworkPolicy.blockedByWifiOnly(appCtx, app.prefs())) return false;
            Channel ch = app.repo().find(r.channelId);
            if (ch != null && app.prefs().isChannelBlocked(ch)) return false;
        } catch (Exception ignored) { }
        return true;
    }

    public static void notify(Context c, RemindersStore.Reminder r) {
        if (r == null || !canNotify(c) || !allowedFor(c, r)) return;
        try {
            ensureChannel(c);
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            Intent open = new Intent(c, PlayerActivity.class);
            open.putExtra(PlayerActivity.EXTRA_ID, r.channelId);
            ArrayList<String> ids = new ArrayList<>();
            ids.add(r.channelId);
            open.putStringArrayListExtra(PlayerActivity.EXTRA_IDS, ids);
            open.putExtra(PlayerActivity.EXTRA_INDEX, 0);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(c, r.id.hashCode(), open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            String when = EpgRepository.fmtTime(r.startMs) + " – " + EpgRepository.fmtTime(r.endMs);
            String body = "On " + (r.channelName.isEmpty() ? "your channel" : r.channelName) + " · " + when;
            NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_play)
                    .setContentTitle("Starting now: " + (r.programTitle.isEmpty() ? "Programme" : r.programTitle))
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(
                            body + (r.desc.isEmpty() ? "" : "\n" + r.desc)))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setCategory(NotificationCompat.CATEGORY_REMINDER)
                    .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                    .setAutoCancel(true)
                    .setContentIntent(pi)
                    .addAction(R.drawable.ic_play, "Watch now", pi);
            nm.notify(r.id.hashCode(), b.build());
        } catch (Exception ignored) { }
    }
}
