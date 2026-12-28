package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.bumptech.glide.Glide;
import com.bumptech.glide.request.target.CustomTarget;
import com.bumptech.glide.request.transition.Transition;

import java.util.HashMap;
import java.util.Map;

/**
 * Chameleon Glass for the phone player: extracts live accent colours from the channel logo
 * (same idea as the TV/desktop web frontend) and falls back to a deterministic palette derived
 * from the channel name when the logo is missing, colourless or offline. No network call is made
 * here beyond the logo image already loaded by the player; the palette cache is in-memory only.
 */
public final class Chameleon {
    private Chameleon() {}

    public interface Callback { void onAccent(int accent, int accent2); }

    private static final Map<String, int[]> CACHE = new HashMap<>();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private static int hash(String s) {
        int h = 0x811c9dc5;
        if (s != null) {
            for (int i = 0; i < s.length(); i++) {
                h ^= s.charAt(i);
                h *= 0x01000193;
            }
        }
        return h & 0x7fffffff;
    }

    /** Deterministic vivid palette derived from a channel name / id. */
    public static int[] fallback(String name) {
        float hue = hash(name == null ? "lucifer" : name) % 360;
        int a = Color.HSVToColor(new float[]{hue, 0.72f, 0.96f});
        float hb = (hue + 46 + (hash("b" + name) % 70)) % 360;
        int b = Color.HSVToColor(new float[]{hb, 0.68f, 0.96f});
        return new int[]{a, b};
    }

    public static void clearCache() { CACHE.clear(); }

    /**
     * Resolves a palette for the channel logo. The callback always runs on the main thread.
     * Results are cached per logo URL so zapping back to a channel is instant.
     */
    public static void accentFor(Context ctx, String logoUrl, String name, Callback cb) {
        final String url = logoUrl == null ? "" : logoUrl.trim();
        if (cb == null) return;
        if (url.isEmpty() || !(url.startsWith("http://") || url.startsWith("https://"))) {
            int[] fb = fallback(name);
            MAIN.post(() -> cb.onAccent(fb[0], fb[1]));
            return;
        }
        int[] hit = CACHE.get(url);
        if (hit != null) {
            MAIN.post(() -> cb.onAccent(hit[0], hit[1]));
            return;
        }
        final Context app = ctx.getApplicationContext();
        MAIN.post(() -> {
            try {
                Glide.with(app).asBitmap().load(url).disallowHardwareConfig().into(new CustomTarget<Bitmap>() {
                    @Override public void onResourceReady(@NonNull Bitmap resource, @Nullable Transition<? super Bitmap> transition) {
                        int[] pal = fromBitmap(resource);
                        if (pal == null) pal = fallback(name);
                        if (CACHE.size() > 60) CACHE.clear();
                        CACHE.put(url, pal);
                        final int a = pal[0], b = pal[1];
                        MAIN.post(() -> cb.onAccent(a, b));
                    }

                    @Override public void onLoadCleared(@Nullable Drawable placeholder) { }

                    @Override public void onLoadFailed(@Nullable Drawable errorDrawable) {
                        int[] pal = fallback(name);
                        final int a = pal[0], b = pal[1];
                        MAIN.post(() -> cb.onAccent(a, b));
                    }
                });
            } catch (Throwable t) {
                int[] pal = fallback(name);
                MAIN.post(() -> cb.onAccent(pal[0], pal[1]));
            }
        });
    }

    /** Extracts up to two vivid accents from a logo bitmap; null when it has no usable colour (e.g. white text on transparent). */
    public static int[] fromBitmap(Bitmap src) {
        if (src == null) return null;
        try { if (android.os.Build.VERSION.SDK_INT >= 26 && src.getConfig() == Bitmap.Config.HARDWARE) return null; } catch (Throwable ignored) { }
        try {
            int w = 48, h = 48;
            Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(bmp);
            c.drawColor(Color.TRANSPARENT);
            float scale = Math.min((float) w / src.getWidth(), (float) h / src.getHeight());
            float dw = src.getWidth() * scale, dh = src.getHeight() * scale;
            android.graphics.Matrix matrix = new android.graphics.Matrix();
            matrix.setScale(scale, scale);
            matrix.postTranslate((w - dw) / 2f, (h - dh) / 2f);
            c.drawBitmap(src, matrix, null);
            int[] px = new int[w * h];
            bmp.getPixels(px, 0, w, 0, 0, w, h);
            bmp.recycle();
            return fromPixels(px);
        } catch (Throwable t) {
            return null;
        }
    }

    /** Bins vivid pixels by hue and returns {primary, secondary} accents (or null when no chromatic pixels exist). */
    public static int[] fromPixels(int[] px) {
        if (px == null || px.length == 0) return null;
        final int BINS = 36;
        float[] wgt = new float[BINS];
        float[] rSum = new float[BINS], gSum = new float[BINS], bSum = new float[BINS];
        float[] hsv = new float[3];
        float total = 0;
        for (int p : px) {
            if (Color.alpha(p) < 110) continue;
            int r = Color.red(p), g = Color.green(p), b = Color.blue(p);
            int mx = Math.max(r, Math.max(g, b)), mn = Math.min(r, Math.min(g, b));
            if (mx - mn < 8) continue;
            Color.RGBToHSV(r, g, b, hsv);
            float s = hsv[1], v = hsv[2];
            float l = (mx + mn) / 510f;
            if (l > 0.90f && s < 0.35f) continue;
            if (l < 0.07f) continue;
            if (s < 0.14f && l > 0.20f) continue;
            float wgtPx = (0.18f + s * s) * (1f - Math.abs(l - 0.52f) * 1.25f);
            if (wgtPx <= 0.01f) continue;
            int bin = Math.min(BINS - 1, (int) (hsv[0] / 10f));
            wgt[bin] += wgtPx; rSum[bin] += r * wgtPx; gSum[bin] += g * wgtPx; bSum[bin] += b * wgtPx;
            total += wgtPx;
        }
        if (total <= 0) return null;
        int best = -1, second = -1;
        for (int i = 0; i < BINS; i++) if (best < 0 || wgt[i] > wgt[best]) best = i;
        if (best < 0 || wgt[best] <= 0) return null;
        Color.RGBToHSV(Math.round(rSum[best] / wgt[best]), Math.round(gSum[best] / wgt[best]), Math.round(bSum[best] / wgt[best]), hsv);
        float bestHue = hsv[0];
        float secondBest = -1f;
        for (int i = 0; i < BINS; i++) {
            if (i == best || wgt[i] <= 0) continue;
            Color.RGBToHSV(Math.round(rSum[i] / wgt[i]), Math.round(gSum[i] / wgt[i]), Math.round(bSum[i] / wgt[i]), hsv);
            float d = Math.abs(hsv[0] - bestHue) % 360f;
            if (d > 180f) d = 360f - d;
            if (d >= 42f && wgt[i] > secondBest) { secondBest = wgt[i]; second = i; }
        }
        Color.RGBToHSV(Math.round(rSum[best] / wgt[best]), Math.round(gSum[best] / wgt[best]), Math.round(bSum[best] / wgt[best]), hsv);
        float ha = hsv[0];
        float sa = Math.max(hsv[1] * 1.16f, 0.62f);
        int a = Color.HSVToColor(new float[]{ha, Math.min(sa, 0.94f), 0.97f});
        float hb, sb;
        if (second >= 0 && secondBest >= wgt[best] * 0.16f) {
            Color.RGBToHSV(Math.round(rSum[second] / wgt[second]), Math.round(gSum[second] / wgt[second]), Math.round(bSum[second] / wgt[second]), hsv);
            hb = hsv[0]; sb = Math.min(Math.max(hsv[1] * 1.14f, 0.58f), 0.92f);
        } else {
            hb = (ha + ((hash(String.valueOf(Math.round(rSum[best] / wgt[best]))) & 1) == 0 ? 52f : 308f)) % 360f;
            sb = Math.min(Math.max(sa * 0.94f, 0.62f), 0.9f);
        }
        int b = Color.HSVToColor(new float[]{hb, sb, 0.95f});
        return new int[]{a, b};
    }
}
