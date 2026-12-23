package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;
import android.view.View;

import com.luciferopensource.iptv.data.Prefs;

import java.lang.ref.WeakReference;

/**
 * A glass background that draws a blurred snapshot of the hosting activity behind
 * its own rounded bounds. The snapshot is generated once per screen at low
 * resolution and shared by every glass surface, so the blur is real but cheap.
 */
public final class GlassDrawable extends Drawable {
    private final Context app;
    private final float radiusPx;
    private final boolean strong;
    private final Paint bitmapPaint = new Paint(Paint.ANTI_ALIAS_FLAG
            | Paint.FILTER_BITMAP_FLAG | Paint.DITHER_FLAG);
    private final Paint tintPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint highlightPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint sheenPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint shadePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint edgePaint = new Paint(Paint.ANTI_ALIAS_FLAG
            | Paint.FILTER_BITMAP_FLAG);
    private final Paint glossPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint scrimPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fallbackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF boundsRect = new RectF();
    private final RectF rimRect = new RectF();
    private final Matrix bitmapMatrix = new Matrix();
    private final Matrix edgeMatrix = new Matrix();
    private final int[] hostLocation = new int[2];
    private final int[] contentLocation = new int[2];
    private Shader sheenShader;
    private Shader shadeShader;
    private Shader glossShader;
    private BitmapShader bitmapShader;
    private BitmapShader edgeShader;
    private Bitmap shaderBitmap;
    private Bitmap edgeBitmap;
    private int shaderWidth = -1;
    private int shaderHeight = -1;
    private WeakReference<View> hostRef;
    private int alpha = 255;
    private float lastLiquid = -1f;

    public GlassDrawable(Context context, float radiusPx, boolean strong) {
        this.app = context.getApplicationContext();
        this.radiusPx = Math.max(1f, radiusPx);
        this.strong = strong;
        borderPaint.setStyle(Paint.Style.STROKE);
        borderPaint.setStrokeWidth(Math.max(1f, Ui.dp(context, 1)));
        highlightPaint.setStrokeWidth(Math.max(1f, Ui.dp(context, 1)));
        edgePaint.setStyle(Paint.Style.STROKE);
        edgePaint.setStrokeWidth(Math.max(2f, Ui.dp(context, 4)));
    }

    public void attach(View view) {
        if (view == null) return;
        View previous = hostRef == null ? null : hostRef.get();
        if (previous == view) return;
        hostRef = new WeakReference<>(view);
        GlassBackdrop backdrop = GlassBackdrop.of(view.getContext());
        if (backdrop != null) backdrop.register(this, view);
        invalidateSelf();
    }

    @Override
    public void draw(Canvas canvas) {
        Callback callback = getCallback();
        if (callback instanceof View) attach((View) callback);
        boundsRect.set(getBounds());
        if (boundsRect.isEmpty()) return;

        View host = hostRef == null ? null : hostRef.get();
        GlassBackdrop backdrop = host == null ? null : GlassBackdrop.of(host.getContext());
        Bitmap blurred = backdrop == null ? null : backdrop.bitmapFor(host);
        boolean light = Ui.app(app).prefs().isLight();
        float intensity = Ui.glassIntensity(app) / 100f;
        float liquid = Ui.glassLiquid(app) / 100f;
        if (liquid != lastLiquid) {
            lastLiquid = liquid;
            ColorMatrix saturation = new ColorMatrix();
            saturation.setSaturation(GlassStyle.saturation(liquid));
            bitmapPaint.setColorFilter(new ColorMatrixColorFilter(saturation));
        }
        boolean drewBlur = false;
        if (blurred != null && !blurred.isRecycled() && host != null) {
            View contentView = backdrop.contentView();
            if (contentView == null) return;
            host.getLocationOnScreen(hostLocation);
            contentView.getLocationOnScreen(contentLocation);
            float left = contentLocation[0] - hostLocation[0];
            float top = contentLocation[1] - hostLocation[1];
            bitmapMatrix.setScale(backdrop.contentWidth() / (float) blurred.getWidth(),
                    backdrop.contentHeight() / (float) blurred.getHeight());
            bitmapMatrix.postTranslate(left, top);
            if (bitmapShader == null || shaderBitmap != blurred) {
                bitmapShader = new BitmapShader(blurred, Shader.TileMode.CLAMP,
                        Shader.TileMode.CLAMP);
                shaderBitmap = blurred;
            }
            bitmapShader.setLocalMatrix(bitmapMatrix);
            bitmapPaint.setShader(bitmapShader);
            bitmapPaint.setAlpha(alpha);
            canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, bitmapPaint);

            if (GlassStyle.edgeAlpha(light, intensity) > 0) {
                edgeMatrix.set(bitmapMatrix);
                edgeMatrix.postScale(1.03f, 1.03f,
                        boundsRect.centerX(), boundsRect.centerY());
                if (edgeShader == null || edgeBitmap != blurred) {
                    edgeShader = new BitmapShader(blurred, Shader.TileMode.CLAMP,
                            Shader.TileMode.CLAMP);
                    edgeBitmap = blurred;
                }
                edgeShader.setLocalMatrix(edgeMatrix);
                edgePaint.setShader(edgeShader);
                edgePaint.setColor(0xFFFFFFFF);
                edgePaint.setAlpha((int) (GlassStyle.edgeAlpha(light, intensity)
                        * (alpha / 255f)));
                float inset = edgePaint.getStrokeWidth() * 0.5f;
                rimRect.set(boundsRect);
                rimRect.inset(inset, inset);
                canvas.drawRoundRect(rimRect, Math.max(1f, radiusPx - inset),
                        Math.max(1f, radiusPx - inset), edgePaint);
            }
            drewBlur = true;
        }
        if (!drewBlur) {
            int start = light ? 0xF0FFFFFF : 0xF012141A;
            int end = light ? 0xEAF0F3FA : 0xE80D0F14;
            fallbackPaint.setShader(new LinearGradient(boundsRect.left, boundsRect.top,
                    boundsRect.right, boundsRect.bottom, start, end, Shader.TileMode.CLAMP));
            canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, fallbackPaint);
        }
        int tint = GlassStyle.tint(light, intensity, strong);
        tintPaint.setColor(tint);
        tintPaint.setAlpha((int) (Color.alpha(tint) * (alpha / 255f)));
        canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, tintPaint);
        if (strong) {
            scrimPaint.setColor(0xFF000000);
            float scrim = (light ? 0x1F : 0x3D) * intensity;
            scrimPaint.setAlpha((int) (scrim * (alpha / 255f)));
            canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, scrimPaint);
        }
        int bw = Math.round(boundsRect.width());
        int bh = Math.round(boundsRect.height());
        if (bw != shaderWidth || bh != shaderHeight) {
            shaderWidth = bw;
            shaderHeight = bh;
            sheenShader = new LinearGradient(boundsRect.left, boundsRect.top,
                    boundsRect.left, boundsRect.top + bh * 0.58f,
                    0xFFFFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP);
            shadeShader = new LinearGradient(boundsRect.left, boundsRect.bottom - bh * 0.42f,
                    boundsRect.left, boundsRect.bottom,
                    0x00000000, 0xFF000000, Shader.TileMode.CLAMP);
            glossShader = new LinearGradient(boundsRect.left, boundsRect.top,
                    boundsRect.right, boundsRect.top + bh * 0.9f,
                    0xFFFFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP);
        }
        sheenPaint.setShader(sheenShader);
        sheenPaint.setAlpha((int) (GlassStyle.sheenAlpha(light, liquid) * (alpha / 255f)));
        canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, sheenPaint);
        shadePaint.setShader(shadeShader);
        shadePaint.setAlpha((int) (GlassStyle.shadeAlpha(light, intensity) * (alpha / 255f)));
        canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, shadePaint);
        glossPaint.setShader(glossShader);
        glossPaint.setAlpha((int) (GlassStyle.glossAlpha(light, liquid) * (alpha / 255f)));
        canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, glossPaint);
        int hi = GlassStyle.highlight(light, liquid);
        highlightPaint.setColor(hi);
        highlightPaint.setAlpha((int) (Color.alpha(hi) * (alpha / 255f)));
        canvas.drawLine(boundsRect.left + radiusPx, boundsRect.top + 1,
                boundsRect.right - radiusPx, boundsRect.top + 1, highlightPaint);

        int border = GlassStyle.border(light, intensity);
        borderPaint.setColor(border);
        borderPaint.setAlpha((int) (Color.alpha(border) * (alpha / 255f)));
        canvas.drawRoundRect(boundsRect, radiusPx, radiusPx, borderPaint);
    }

    @Override public void setAlpha(int alpha) {
        this.alpha = Math.max(0, Math.min(255, alpha));
        invalidateSelf();
    }

    @Override public int getAlpha() { return alpha; }

    @Override public void setColorFilter(android.graphics.ColorFilter colorFilter) {
        // Glass tint and contrast are controlled by the theme tokens.
    }

    @Override public int getOpacity() { return android.graphics.PixelFormat.TRANSLUCENT; }
}
