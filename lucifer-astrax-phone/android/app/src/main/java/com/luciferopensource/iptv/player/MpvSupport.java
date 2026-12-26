package com.luciferopensource.iptv.player;

import android.content.Context;
import android.os.Build;

/** Availability probe for the bundled libmpv native library (never exposed unless it really loads). */
public final class MpvSupport {
    public static final Object LOCK = new Object();
    private static Boolean available;
    private static String reason = "";

    private MpvSupport() { }

    public static synchronized boolean isAvailable(Context c) {
        if (available != null) return available;
        if (Build.VERSION.SDK_INT < 26) {
            available = false;
            reason = "Requires Android 8.0 or newer";
            return false;
        }
        String abi = Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0
                ? Build.SUPPORTED_ABIS[0] : "";
        if (!(abi.equals("arm64-v8a") || abi.equals("armeabi-v7a")
                || abi.equals("x86") || abi.equals("x86_64"))) {
            available = false;
            reason = "No libmpv native library for this CPU (" + abi + ")";
            return false;
        }
        try {
            Class.forName("dev.jdtech.mpv.MPVLib");
            available = true;
            reason = "";
        } catch (Throwable t) {
            available = false;
            reason = "libmpv could not load (" + t.getClass().getSimpleName() + ")";
        }
        return available;
    }

    public static synchronized void markUnavailable(String why) {
        available = false;
        reason = why == null || why.isEmpty() ? "libmpv unavailable" : why;
    }

    public static synchronized String reason(Context c) {
        if (available == null) isAvailable(c);
        return reason == null ? "" : reason;
    }

    public static String abiSummary() {
        if (Build.SUPPORTED_ABIS == null || Build.SUPPORTED_ABIS.length == 0) return "unknown";
        StringBuilder sb = new StringBuilder();
        for (String a : Build.SUPPORTED_ABIS) {
            if (sb.length() > 0) sb.append(", ");
            sb.append(a);
        }
        return sb.toString();
    }
}
