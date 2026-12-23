package com.luciferopensource.iptv.ui;

import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewTreeObserver;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Owns bounded blurred snapshots for one activity. Same-window glass uses the
 * base snapshot (glass panels hidden during capture). Dialog/sheet glass uses a
 * richer overlay snapshot that includes the already-rendered glass rows, so a
 * popup visibly frosts the real screen behind it instead of a flat colour field.
 */
public final class GlassBackdrop {
    private static final Map<Activity, GlassBackdrop> CACHE = new HashMap<>();

    private final WeakReference<Activity> activityRef;
    private final WeakReference<View> contentRef;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<WeakReference<GlassDrawable>> drawables = new ArrayList<>();
    private final List<WeakReference<View>> hosts = new ArrayList<>();
    private final List<WeakReference<View>> overlayHosts = new ArrayList<>();
    private Bitmap bitmap;
    private Bitmap overlay;
    private int width;
    private int height;
    private int blurPercent = -1;
    private int divisor = 4;
    private boolean scheduled;
    private boolean dirty = true;
    private boolean overlayDirty = true;
    private boolean released;
    private final Runnable captureRunnable = this::capture;
    private final Runnable scrollRefresh = () -> {
        if (released) return;
        dirty = true;
        overlayDirty = true;
        schedule(40);
    };
    private final ViewTreeObserver.OnScrollChangedListener scrollListener = this::onScrollChanged;

    private GlassBackdrop(Activity activity, View content) {
        activityRef = new WeakReference<>(activity);
        contentRef = new WeakReference<>(content);
        content.getViewTreeObserver().addOnScrollChangedListener(scrollListener);
    }

    public static synchronized GlassBackdrop of(Context context) {
        Activity activity = Ui.activity(context);
        if (activity == null) return null;
        GlassBackdrop existing = CACHE.get(activity);
        if (existing != null && !existing.released) return existing;
        View content = activity.findViewById(android.R.id.content);
        if (content == null) return null;
        GlassBackdrop backdrop = new GlassBackdrop(activity, content);
        CACHE.put(activity, backdrop);
        return backdrop;
    }

    public static synchronized void release(Activity activity) {
        if (activity == null) return;
        GlassBackdrop backdrop = CACHE.remove(activity);
        if (backdrop != null) {
            backdrop.released = true;
            backdrop.handler.removeCallbacksAndMessages(null);
            View content = backdrop.contentRef.get();
            if (content != null) {
                content.getViewTreeObserver().removeOnScrollChangedListener(backdrop.scrollListener);
            }
            if (backdrop.bitmap != null && !backdrop.bitmap.isRecycled()) backdrop.bitmap.recycle();
            if (backdrop.overlay != null && !backdrop.overlay.isRecycled()) backdrop.overlay.recycle();
            backdrop.bitmap = null;
            backdrop.overlay = null;
        }
    }

    private void onScrollChanged() {
        if (released) return;
        handler.removeCallbacks(scrollRefresh);
        handler.postDelayed(scrollRefresh, 220);
    }

    public static void refresh(Activity activity) {
        GlassBackdrop backdrop = of(activity);
        if (backdrop != null) {
            backdrop.dirty = true;
            backdrop.overlayDirty = true;
            backdrop.schedule(180);
        }
    }

    void register(GlassDrawable drawable, View host) {
        if (drawable == null || host == null || released) return;
        boolean added = false;
        boolean hasDrawable = false;
        for (WeakReference<GlassDrawable> ref : drawables) {
            if (ref.get() == drawable) { hasDrawable = true; break; }
        }
        if (!hasDrawable) {
            drawables.add(new WeakReference<>(drawable));
            added = true;
        }
        View content = contentRef.get();
        boolean contentHost = content != null && host.getRootView() == content.getRootView();
        if (contentHost) {
            boolean hasHost = false;
            for (WeakReference<View> ref : hosts) {
                if (ref.get() == host) { hasHost = true; break; }
            }
            if (!hasHost) {
                hosts.add(new WeakReference<>(host));
                dirty = true;
                added = true;
            }
        } else {
            boolean hasHost = false;
            for (WeakReference<View> ref : overlayHosts) {
                if (ref.get() == host) { hasHost = true; break; }
            }
            if (!hasHost) {
                overlayHosts.add(new WeakReference<>(host));
                overlayDirty = true;
                added = true;
            }
        }
        if (added) schedule(60);
    }

    Bitmap bitmapFor(View host) {
        View content = contentRef.get();
        if (host != null && content != null
                && host.getRootView() != content.getRootView() && overlay != null) {
            return overlay;
        }
        return bitmap;
    }

    public View contentView() { return contentRef.get(); }
    public int contentWidth() { return width; }
    public int contentHeight() { return height; }

    private void schedule(long delay) {
        if (released || scheduled) return;
        scheduled = true;
        handler.postDelayed(captureRunnable, delay);
    }

    private boolean overlayVisible() {
        View content = contentRef.get();
        if (content == null) return false;
        for (WeakReference<View> ref : overlayHosts) {
            View v = ref.get();
            if (v != null && v.isAttachedToWindow()
                    && v.getRootView() != content.getRootView()) return true;
        }
        return false;
    }

    private void capture() {
        scheduled = false;
        if (released) return;
        Activity activity = activityRef.get();
        View content = contentRef.get();
        if (activity == null || content == null
                || content.getWidth() <= 1 || content.getHeight() <= 1) {
            schedule(120);
            return;
        }
        final int cw = content.getWidth();
        final int ch = content.getHeight();
        final int percent = Ui.glassBlur(activity);
        final int nextDivisor = divisorFor(percent);
        boolean baseStale = dirty || bitmap == null || cw != width || ch != height
                || percent != blurPercent || nextDivisor != divisor;
        if (!baseStale && !overlayDirty) return;

        if (baseStale) {
            Bitmap snapshot = snapshot(content, cw, ch, nextDivisor, true);
            if (snapshot == null) return;
            Bitmap blurred = blur(snapshot, radiusFor(activity, percent, nextDivisor));
            if (blurred != snapshot && !snapshot.isRecycled()) snapshot.recycle();
            if (bitmap != null && !bitmap.isRecycled()) bitmap.recycle();
            bitmap = blurred;
            width = cw;
            height = ch;
            blurPercent = percent;
            divisor = nextDivisor;
            dirty = false;
            overlayDirty = true;
        }

        if (overlayDirty && overlayVisible()) {
            Bitmap snapshot = snapshot(content, cw, ch, divisor, false);
            if (snapshot != null) {
                Bitmap blurred = blur(snapshot, radiusFor(activity, percent, divisor));
                if (blurred != snapshot && !snapshot.isRecycled()) snapshot.recycle();
                if (overlay != null && !overlay.isRecycled()) overlay.recycle();
                overlay = blurred;
                overlayDirty = false;
            }
        }
        if (!overlayVisible()) overlayDirty = false;

        for (WeakReference<GlassDrawable> ref : new ArrayList<>(drawables)) {
            GlassDrawable drawable = ref.get();
            if (drawable != null) drawable.invalidateSelf();
        }
    }

    private Bitmap snapshot(View content, int cw, int ch, int div, boolean hideHosts) {
        int bw = Math.max(1, cw / div);
        int bh = Math.max(1, ch / div);
        List<View> hidden = new ArrayList<>();
        List<Float> alphas = new ArrayList<>();
        if (hideHosts) {
            for (WeakReference<View> ref : hosts) {
                View v = ref.get();
                if (v == null || !v.isAttachedToWindow()) continue;
                if (v.getRootView() != content.getRootView()) continue;
                hidden.add(v);
                alphas.add(v.getAlpha());
                v.setAlpha(0f);
            }
        }
        Bitmap snap = null;
        try {
            snap = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(snap);
            canvas.scale(bw / (float) cw, bh / (float) ch);
            content.draw(canvas);
        } catch (Throwable ignored) {
            if (snap != null) snap.recycle();
            snap = null;
        } finally {
            for (int i = 0; i < hidden.size(); i++) hidden.get(i).setAlpha(alphas.get(i));
        }
        return snap;
    }

    private static int divisorFor(int percent) {
        if (percent <= 15) return 2;
        if (percent <= 50) return 3;
        return 4;
    }

    private static int radiusFor(Activity activity, int percent, int div) {
        float max = Ui.isLowRam(activity) ? 44f : 60f;
        return Math.round(Math.max(0f, Math.min(1f, percent / 100f)) * max / div);
    }

    static Bitmap blur(Bitmap source, int radius) {
        if (radius <= 0) return source;
        int w = source.getWidth();
        int h = source.getHeight();
        int[] pixels = new int[w * h];
        source.getPixels(pixels, 0, w, 0, 0, w, h);
        int[] temp = new int[w * h];
        for (int pass = 0; pass < 3; pass++) {
            boxHorizontal(pixels, temp, w, h, radius);
            boxVertical(temp, pixels, w, h, radius);
        }
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        out.setPixels(pixels, 0, w, 0, 0, w, h);
        return out;
    }

    private static void boxHorizontal(int[] in, int[] out, int w, int h, int radius) {
        int window = radius * 2 + 1;
        for (int y = 0; y < h; y++) {
            int row = y * w;
            long a = 0, r = 0, g = 0, b = 0;
            for (int x = -radius; x <= radius; x++) {
                int px = in[row + Math.max(0, Math.min(w - 1, x))];
                a += (px >>> 24) & 255; r += (px >> 16) & 255;
                g += (px >> 8) & 255; b += px & 255;
            }
            for (int x = 0; x < w; x++) {
                out[row + x] = ((int) (a / window) << 24)
                        | ((int) (r / window) << 16)
                        | ((int) (g / window) << 8)
                        | (int) (b / window);
                int add = in[row + Math.min(w - 1, x + radius + 1)];
                int sub = in[row + Math.max(0, x - radius)];
                a += ((add >>> 24) & 255) - ((sub >>> 24) & 255);
                r += ((add >> 16) & 255) - ((sub >> 16) & 255);
                g += ((add >> 8) & 255) - ((sub >> 8) & 255);
                b += (add & 255) - (sub & 255);
            }
        }
    }

    private static void boxVertical(int[] in, int[] out, int w, int h, int radius) {
        int window = radius * 2 + 1;
        for (int x = 0; x < w; x++) {
            long a = 0, r = 0, g = 0, b = 0;
            for (int y = -radius; y <= radius; y++) {
                int px = in[Math.max(0, Math.min(h - 1, y)) * w + x];
                a += (px >>> 24) & 255; r += (px >> 16) & 255;
                g += (px >> 8) & 255; b += px & 255;
            }
            for (int y = 0; y < h; y++) {
                out[y * w + x] = ((int) (a / window) << 24)
                        | ((int) (r / window) << 16)
                        | ((int) (g / window) << 8)
                        | (int) (b / window);
                int add = in[Math.min(h - 1, y + radius + 1) * w + x];
                int sub = in[Math.max(0, y - radius) * w + x];
                a += ((add >>> 24) & 255) - ((sub >>> 24) & 255);
                r += ((add >> 16) & 255) - ((sub >> 16) & 255);
                g += ((add >> 8) & 255) - ((sub >> 8) & 255);
                b += (add & 255) - (sub & 255);
            }
        }
    }
}
