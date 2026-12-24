package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;

/**
 * Restrained window backdrop behind the glass material. A near-black (or near-white)
 * vertical gradient plus one very soft cool glow gives the frosted panels depth
 * without turning the screen into a colourful wallpaper.
 */
public final class AmbientDrawable extends Drawable {
    private final boolean light;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private int cachedWidth = -1;
    private int cachedHeight = -1;
    private LinearGradient base;
    private RadialGradient glow;

    public AmbientDrawable(Context context) {
        light = Ui.palette(context).text == 0xFF11151D;
    }

    @Override public void draw(Canvas canvas) {
        Rect bounds = getBounds();
        if (bounds.isEmpty()) return;
        int w = bounds.width();
        int h = bounds.height();
        if (base == null || w != cachedWidth || h != cachedHeight) {
            cachedWidth = w;
            cachedHeight = h;
            base = new LinearGradient(bounds.left, bounds.top, bounds.left, bounds.bottom,
                    light ? new int[]{0xFFF7F8FB, 0xFFEEF1F5, 0xFFF8F9FB}
                            : new int[]{0xFF07080A, 0xFF0A0C10, 0xFF07080A},
                    new float[]{0f, 0.5f, 1f}, Shader.TileMode.CLAMP);
            glow = new RadialGradient(bounds.left + w * 0.92f, bounds.top - h * 0.04f,
                    Math.max(w, h) * 0.62f,
                    new int[]{light ? 0x1AC9DFF0 : 0x121E3B4A, 0x00000000},
                    new float[]{0f, 1f}, Shader.TileMode.CLAMP);
        }
        paint.setShader(base);
        canvas.drawRect(bounds, paint);
        paint.setShader(glow);
        canvas.drawRect(bounds, paint);
    }

    @Override public void setAlpha(int alpha) { }
    @Override public void setColorFilter(android.graphics.ColorFilter colorFilter) { }
    @Override public int getOpacity() { return android.graphics.PixelFormat.OPAQUE; }
}
