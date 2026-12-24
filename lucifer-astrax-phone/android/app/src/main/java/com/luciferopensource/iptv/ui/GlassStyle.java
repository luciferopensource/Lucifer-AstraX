package com.luciferopensource.iptv.ui;

import android.graphics.Color;

/**
 * Central optical parameters for the liquid-glass material.
 * Glass (intensity) controls tint, opacity, border and edge definition;
 * Liquid controls sheen, specular highlights, gloss and colour richness;
 * Blur is handled independently by {@link GlassBackdrop}.
 */
public final class GlassStyle {
    private GlassStyle() { }

    private static float i(float value) {
        return Math.max(0f, Math.min(1f, value));
    }

    private static int alpha(float value) {
        return Math.max(0, Math.min(255, Math.round(value * 255f)));
    }

    /** Glass body: tint and opacity strength. */
    public static int tint(boolean light, float intensity, boolean strong) {
        float v = i(intensity);
        float a = 0.05f + 0.19f * v
                + (strong ? (light ? 0.12f : 0.22f) * v : 0f);
        int rgb = light ? 0xFFFFFF : 0x1A1D24;
        return (alpha(a) << 24) | rgb;
    }

    /** Glass body: border definition strength. */
    public static int border(boolean light, float intensity) {
        float v = i(intensity);
        float a = 0.05f + (light ? 0.17f : 0.20f) * v;
        return (alpha(a) << 24) | (light ? 0x11151D : 0xFFFFFF);
    }

    /** Liquid finish: specular top highlight strength. */
    public static int highlight(boolean light, float liquid) {
        float v = i(liquid);
        float a = 0.06f + 0.24f * v;
        return (alpha(a) << 24) | 0xFFFFFF;
    }

    /** Liquid finish: soft top sheen strength. */
    public static int sheenAlpha(boolean light, float liquid) {
        float v = i(liquid);
        return alpha((light ? 0.015f : 0.010f) + 0.09f * v);
    }

    /** Glass body: bottom shade strength. */
    public static int shadeAlpha(boolean light, float intensity) {
        float v = i(intensity);
        return alpha(0.008f + (light ? 0.04f : 0.06f) * v);
    }

    /** Glass body: refracted edge rim strength. */
    public static int edgeAlpha(boolean light, float intensity) {
        float v = i(intensity);
        return alpha(0.02f + (light ? 0.11f : 0.14f) * v);
    }

    /** Liquid finish: diagonal gloss strength. */
    public static int glossAlpha(boolean light, float liquid) {
        float v = i(liquid);
        return alpha((light ? 0.012f : 0.010f) + 0.06f * v);
    }

    /** Liquid finish: backdrop colour richness (saturation multiplier). */
    public static float saturation(float liquid) {
        float v = i(liquid);
        return 0.86f + 0.44f * v;
    }

    public static int previewTint(boolean light, float intensity) {
        return tint(light, intensity, false);
    }

    public static int withAlpha(int color, int alpha) {
        return (Math.max(0, Math.min(255, alpha)) << 24) | (color & 0x00FFFFFF);
    }

    public static float luma(int color) {
        return (0.2126f * Color.red(color) + 0.7152f * Color.green(color)
                + 0.0722f * Color.blue(color)) / 255f;
    }
}
