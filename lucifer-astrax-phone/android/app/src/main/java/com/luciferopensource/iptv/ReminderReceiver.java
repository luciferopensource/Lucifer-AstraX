package com.luciferopensource.iptv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import com.luciferopensource.iptv.data.RemindersStore;
import com.luciferopensource.iptv.ui.ReminderNotifier;

/** Fires when a saved TV reminder reaches its programme start time. */
public class ReminderReceiver extends BroadcastReceiver {
    public static final String ACTION_REMIND = "com.luciferopensource.iptv.action.REMIND";

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            if (intent == null) return;
            String id = intent.getStringExtra("id");
            if (id == null || id.isEmpty()) return;
            // Do not consume the reminder when no notification can be delivered
            // (permission denied, restricted channel or Wi-Fi-only block); it
            // stays in the store so the in-app fallback can still surface it.
            if (!ReminderNotifier.canNotify(context)) return;
            RemindersStore.Reminder pending = RemindersStore.peek(context, id);
            if (pending == null || !ReminderNotifier.allowedFor(context, pending)) return;
            RemindersStore.Reminder r = RemindersStore.consumeById(context, id);
            if (r == null) return;
            ReminderNotifier.notify(context, r);
        } catch (Exception e) {
            Log.w("LuciferEpg", "reminder receiver: " + e.getMessage());
        }
    }
}
