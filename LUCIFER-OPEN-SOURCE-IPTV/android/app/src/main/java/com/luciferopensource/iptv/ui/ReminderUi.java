package com.luciferopensource.iptv.ui;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.CountDownTimer;
import android.view.View;

import androidx.appcompat.app.AlertDialog;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.LuciferApp;
import com.luciferopensource.iptv.PlayerActivity;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.NetworkPolicy;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.RemindersStore;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;

/** In-app reminder popup with optional auto-switch countdown. */
public final class ReminderUi {
    private static WeakReference<AlertDialog> activeDialog = new WeakReference<>(null);
    private static CountDownTimer activeTimer;

    private ReminderUi() { }

    public static void askNotificationPermission(Activity a) {
        if (a == null || Build.VERSION.SDK_INT < 33) return;
        if (ContextCompat.checkSelfPermission(a, android.Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) return;
        try {
            ActivityCompat.requestPermissions(a,
                    new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 7201);
        } catch (Exception ignored) { }
    }

    private static boolean popupBusy() {
        AlertDialog d = activeDialog.get();
        return d != null && d.isShowing();
    }

    /** Called from foreground screens (not the player): checks reminders with no current channel. */
    public static void checkForeground(Activity a) {
        if (a == null || a.isFinishing() || a.isDestroyed()) return;
        if (popupBusy()) return;
        RemindersStore.Due due = RemindersStore.consumeDue(a, "", "");
        if (due != null) show(a, due);
    }

    /** Called from PlayerActivity: knows which channel is playing for same-channel handling. */
    public static void checkPlayer(Activity a, String channelId, String tvgId) {
        if (a == null || a.isFinishing() || a.isDestroyed()) return;
        if (popupBusy()) return;
        RemindersStore.Due due = RemindersStore.consumeDue(a, channelId, tvgId);
        if (due != null) show(a, due);
    }

    public static void show(final Activity a, final RemindersStore.Due due) {
        final RemindersStore.Reminder r = due.reminder;
        final boolean same = due.sameChannel;
        final boolean auto = !same && RemindersStore.autoSwitch(a);
        final Ui.Palette p = Ui.palette(a);
        String title = "Reminder · Starting now";
        String when = EpgRepository.fmtTime(r.startMs) + " – " + EpgRepository.fmtTime(r.endMs);
        StringBuilder msg = new StringBuilder();
        msg.append(r.programTitle.isEmpty() ? "Programme" : r.programTitle).append("\n")
                .append("On ").append(r.channelName.isEmpty() ? "your channel" : r.channelName)
                .append(" · ").append(when);
        if (!r.desc.isEmpty()) {
            String d = r.desc.length() > 220 ? r.desc.substring(0, 220) + "…" : r.desc;
            msg.append("\n\n").append(d);
        }
        if (same) msg.append("\n\nYou are already watching this channel.");

        String positive = same ? "Watching now" : (auto ? "Watch now (8)" : "Watch now");
        MaterialAlertDialogBuilder b = new MaterialAlertDialogBuilder(a)
                .setTitle(title)
                .setMessage(msg.toString())
                .setPositiveButton(positive, null);
        if (!same) b.setNegativeButton("Stay", null);
        final AlertDialog dlg = b.create();
        activeDialog = new WeakReference<>(dlg);

        final boolean[] switched = {false};
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(same ? p.accent2 : p.accent);
            if (dlg.getButton(AlertDialog.BUTTON_NEGATIVE) != null) {
                dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            }
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                if (switched[0]) return;
                switched[0] = true;
                cancelTimer();
                dlg.dismiss();
                if (!same) openTarget(a, r);
            });
            if (!same) {
                dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener(v -> {
                    switched[0] = true;
                    cancelTimer();
                    dlg.dismiss();
                });
            }
        });
        dlg.setOnCancelListener(d -> {
            switched[0] = true;
            cancelTimer();
        });
        dlg.setOnDismissListener(d -> cancelTimer());
        dlg.show();

        if (auto) {
            cancelTimer();
            activeTimer = new CountDownTimer(8000L, 1000L) {
                @Override public void onTick(long millisUntilFinished) {
                    if (dlg.isShowing() && dlg.getButton(AlertDialog.BUTTON_POSITIVE) != null) {
                        int left = (int) Math.ceil(millisUntilFinished / 1000.0);
                        dlg.getButton(AlertDialog.BUTTON_POSITIVE).setText("Watch now (" + left + ")");
                    }
                }
                @Override public void onFinish() {
                    if (switched[0]) return;
                    switched[0] = true;
                    if (dlg.isShowing()) dlg.dismiss();
                    openTarget(a, r);
                }
            };
            activeTimer.start();
        }
    }

    private static void cancelTimer() {
        try { if (activeTimer != null) activeTimer.cancel(); } catch (Exception ignored) { }
        activeTimer = null;
    }

    /** Opens the reminder's channel in the native player, enforcing parental and network policies. */
    public static void openTarget(final Activity a, final RemindersStore.Reminder r) {
        if (a == null || r == null) return;
        try {
            final LuciferApp app = (LuciferApp) a.getApplication();
            final Prefs prefs = app.prefs();
            Channel target = app.repo().find(r.channelId);
            if (target == null && !r.channelTvgId.isEmpty()) {
                for (Channel c : app.repo().channels()) {
                    if (r.channelTvgId.equals(EpgRepository.epgId(c))) { target = c; break; }
                }
            }
            if (target == null && !r.channelName.isEmpty()) {
                for (Channel c : app.repo().channels()) {
                    if (r.channelName.equalsIgnoreCase(c.name)) { target = c; break; }
                }
            }
            if (target == null) {
                Ui.toast(a, "Reminder channel is no longer available");
                return;
            }
            final Channel chosen = target;
            final Runnable proceed = () -> {
                if (a.isFinishing() || a.isDestroyed()) return;
                if (NetworkPolicy.blockedByWifiOnly(a, prefs)) {
                    Dialogs.wifiOnlyDialog(a, prefs, () -> openNow(a, chosen));
                } else {
                    openNow(a, chosen);
                }
            };
            if (prefs.isChannelBlocked(chosen)) {
                Dialogs.requireParentPin(a, prefs, "Blocked by Parental Lock",
                        "Enter parent PIN to watch this channel", proceed);
            } else {
                proceed.run();
            }
        } catch (Exception e) {
            try { Ui.toast(a, "Could not open the reminder channel"); } catch (Exception ignored) { }
        }
    }

    private static void openNow(final Activity a, final Channel target) {
        if (a == null || target == null || a.isFinishing() || a.isDestroyed()) return;
        try {
            Intent i = new Intent(a, PlayerActivity.class);
            i.putExtra(PlayerActivity.EXTRA_ID, target.id);
            ArrayList<String> ids = new ArrayList<>();
            ids.add(target.id);
            i.putStringArrayListExtra(PlayerActivity.EXTRA_IDS, ids);
            i.putExtra(PlayerActivity.EXTRA_INDEX, 0);
            if (a instanceof PlayerActivity) {
                // PlayerActivity is singleTop: start a fresh task root so the
                // new channel loads instead of reusing the current player via
                // onNewIntent (which would leave the old channel playing).
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                a.startActivity(i);
                a.finish();
            } else {
                i.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                a.startActivity(i);
            }
        } catch (Exception e) {
            try { Ui.toast(a, "Could not open the reminder channel"); } catch (Exception ignored) { }
        }
    }
}
