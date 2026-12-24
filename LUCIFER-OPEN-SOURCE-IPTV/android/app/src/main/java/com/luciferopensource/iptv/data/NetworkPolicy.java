package com.luciferopensource.iptv.data;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;

/** Wi-Fi detection and mobile-data policy for Wi-Fi only / Data saver. */
public final class NetworkPolicy {
    private NetworkPolicy() {}

    public static boolean isWifiOrEthernet(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            Network n = cm.getActiveNetwork();
            if (n == null) return true; // offline: let playback report the network error
            NetworkCapabilities caps = cm.getNetworkCapabilities(n);
            if (caps == null) return true;
            return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET);
        } catch (Exception e) { return true; }
    }

    /** True when playback is currently blocked by the Wi-Fi only preference. */
    public static boolean blockedByWifiOnly(Context c, Prefs prefs) {
        return prefs != null && prefs.wifiOnly() && !isWifiOrEthernet(c);
    }

    public static String transportLabel(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return "Unknown";
            Network n = cm.getActiveNetwork();
            if (n == null) return "Offline";
            NetworkCapabilities caps = cm.getNetworkCapabilities(n);
            if (caps == null) return "Unknown";
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return "Wi-Fi";
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "Ethernet";
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "Mobile data";
            return "Other";
        } catch (Exception e) { return "Unknown"; }
    }
}
