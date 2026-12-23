package com.luciferopensource.iptv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import com.luciferopensource.iptv.data.RemindersStore;

/** Re-schedules reminder alarms after a device reboot or app update. */
public class ReminderBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            RemindersStore.scheduleAll(context);
        }
    }
}
