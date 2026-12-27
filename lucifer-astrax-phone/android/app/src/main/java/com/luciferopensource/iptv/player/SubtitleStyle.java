package com.luciferopensource.iptv.player;

/** Shared subtitle appearance + timing model used by both playback engines. */
public final class SubtitleStyle {
    public String font = "Default";   // Default, Sans Serif, Serif, Monospace, Rounded
    public int size = 28;
    public boolean bold = false;
    public String color = "#ffffff";
    public int textOpacity = 100;
    public String bgColor = "#000000";
    public int bgOpacity = 65;
    public boolean outline = true;
    public String outlineColor = "#000000";
    public int outlineOpacity = 100;
    public boolean shadow = false;
    public int bottomOffset = 36;
    public int delayMs = 0;

    public SubtitleStyle copy() {
        SubtitleStyle s = new SubtitleStyle();
        s.font = font; s.size = size; s.bold = bold; s.color = color; s.textOpacity = textOpacity;
        s.bgColor = bgColor; s.bgOpacity = bgOpacity; s.outline = outline; s.outlineColor = outlineColor;
        s.outlineOpacity = outlineOpacity; s.shadow = shadow; s.bottomOffset = bottomOffset; s.delayMs = delayMs;
        return s;
    }

    public int colorRgb(String hex, int fallback) {
        try {
            String h = hex == null ? "" : hex.trim();
            if (h.startsWith("#")) h = h.substring(1);
            if (h.length() == 6) return 0xFF000000 | Integer.parseInt(h, 16);
        } catch (Exception ignored) { }
        return fallback;
    }

    public static int withOpacity(int rgb, int opacityPct) {
        int a = Math.max(0, Math.min(100, opacityPct)) * 255 / 100;
        return (rgb & 0x00FFFFFF) | (a << 24);
    }

    public int textColor() { return withOpacity(colorRgb(color, 0xFFFFFFFF), textOpacity); }
    public int backgroundColor() { return withOpacity(colorRgb(bgColor, 0xFF000000), bgOpacity); }
    public int outlineColor() { return withOpacity(colorRgb(outlineColor, 0xFF000000), outlineOpacity); }

    public String mpvColor(String hex, int opacityPct) {
        int rgb = colorRgb(hex, 0xFFFFFFFF);
        int a = Math.max(0, Math.min(100, opacityPct)) * 255 / 100;
        return String.format(java.util.Locale.US, "#%06X%02X", rgb & 0x00FFFFFF, a);
    }
}
