package com.luciferopensource.iptv.data;

import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Small in-memory playback log ring buffer used by the Diagnostics screen. */
public final class DiagLog {
    private DiagLog() {}

    private static final int MAX = 260;
    private static final ArrayDeque<String> LINES = new ArrayDeque<>();
    private static final SimpleDateFormat FMT = new SimpleDateFormat("HH:mm:ss.SSS", Locale.US);

    public static void log(String tag, String message) {
        try {
            String line = "[" + FMT.format(new Date()) + "] [" + (tag == null ? "app" : tag) + "] " + (message == null ? "" : message);
            synchronized (LINES) {
                while (LINES.size() >= MAX) LINES.pollFirst();
                LINES.addLast(line);
            }
        } catch (Exception ignored) { }
    }

    public static List<String> lines() {
        synchronized (LINES) { return new ArrayList<>(LINES); }
    }

    public static String dump() {
        StringBuilder sb = new StringBuilder();
        for (String l : lines()) sb.append(l).append('\n');
        return sb.toString();
    }

    public static void clear() {
        synchronized (LINES) { LINES.clear(); }
    }
}
