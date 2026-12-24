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
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.view.View;

import com.luciferopensource.iptv.data.Prefs;

/**
 * Live material preview used by Appearance. It renders a small colourful scene,
 * then draws the same glass tint/sheen/border recipe over a blurred copy. Moving
 * Intensity changes only material parameters; moving Blur changes only the
 * sharpness of the backdrop.
 */
public final class GlassPreviewView extends View {
    private final Paint artPaint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint bitmapPaint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint tintPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint highlightPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint sheenPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint glossPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF outer = new RectF();
    private final RectF sample = new RectF();
    private final Matrix matrix = new Matrix();
    private Bitmap full;
    private Bitmap blurredLow;
    private int builtWidth;
    private int builtHeight;
    private int builtBlur = -1;
    private int intensity;
    private int liquid;
    private int blur;
    private float lastLiquid = -1f;
    private boolean light;
    private int textColor;
    private int mutedColor;
    private final float density;

    public GlassPreviewView(Context context) {
        super(context);
        Prefs prefs = Ui.app(context).prefs();
        intensity = prefs.glassIntensity();
        liquid = prefs.glassLiquid();
        blur = prefs.glassBlur();
        light = prefs.isLight();
        textColor = Ui.palette(context).text;
        mutedColor = Ui.palette(context).muted;
        density = context.getResources().getDisplayMetrics().density;
        borderPaint.setStyle(Paint.Style.STROKE);
        borderPaint.setStrokeWidth(Math.max(1f, density));
        highlightPaint.setStrokeWidth(Math.max(1f, density));
    }

    public void setStyle(int intensity, int liquid, int blur) {
        this.intensity = Math.max(0, Math.min(100, intensity));
        this.liquid = Math.max(0, Math.min(100, liquid));
        this.blur = Math.max(0, Math.min(100, blur));
        if (blur != builtBlur) rebuildBlur();
        invalidate();
    }

    @Override protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        buildArtwork(w, h);
    }

    private void buildArtwork(int w, int h) {
        if (w <= 0 || h <= 0) return;
        if (full != null) full.recycle();
        full = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(full);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

        p.setShader(new LinearGradient(0, 0, w, h,
                new int[]{0xFF0A1830, 0xFF1D0D2C, 0xFF071016},
                new float[]{0f, 0.55f, 1f}, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);
        p.setShader(new RadialGradient(w * 0.82f, h * 0.05f, Math.max(w, h) * 0.65f,
                new int[]{0x5538B8E8, 0x00000000}, new float[]{0f, 1f}, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);
        p.setShader(new RadialGradient(w * 0.08f, h * 1.05f, Math.max(w, h) * 0.7f,
                new int[]{0x447C5CFF, 0x00000000}, new float[]{0f, 1f}, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, w, h, p);

        float pad = dp(10);
        float cardW = w * 0.30f;
        float cardH = h * 0.78f;
        p.setShader(new LinearGradient(0, pad, cardW, pad + cardH,
                new int[]{0xFFB21748, 0xFF6A143D}, null, Shader.TileMode.CLAMP));
        c.drawRoundRect(new RectF(pad, pad, pad + cardW, pad + cardH), dp(12), dp(12), p);
        p.setShader(new LinearGradient(w * 0.37f, pad, w * 0.37f + cardW, pad + cardH,
                new int[]{0xFF0B5B52, 0xFF123E2B}, null, Shader.TileMode.CLAMP));
        c.drawRoundRect(new RectF(w * 0.36f, pad, w * 0.36f + cardW, pad + cardH),
                dp(12), dp(12), p);
        p.setShader(new LinearGradient(w * 0.70f, pad, w, pad + cardH,
                new int[]{0xFFB44A12, 0xFF4D0C17}, null, Shader.TileMode.CLAMP));
        c.drawRoundRect(new RectF(w * 0.69f, pad, w - pad, pad + cardH),
                dp(12), dp(12), p);

        Paint ink = new Paint(Paint.ANTI_ALIAS_FLAG);
        ink.setColor(0xCCFFFFFF);
        c.drawRoundRect(new RectF(pad + dp(12), pad + dp(12), pad + cardW - dp(12),
                pad + cardH * 0.52f), dp(7), dp(7), ink);
        ink.setColor(0x88FFFFFF);
        c.drawRect(pad + dp(14), pad + cardH * 0.62f, pad + cardW - dp(24),
                pad + cardH * 0.66f, ink);
        c.drawRect(pad + dp(14), pad + cardH * 0.70f, pad + cardW * 0.62f,
                pad + cardH * 0.73f, ink);

        ink.setColor(0xE6FFFFFF);
        c.drawCircle(w * 0.77f, h * 0.43f, dp(13), ink);
        ink.setColor(0xFFE53935);
        c.drawRect(w * 0.79f, h * 0.55f, w - dp(18), h * 0.62f, ink);
        ink.setColor(0xCCFFFFFF);
        c.drawRect(w * 0.73f, h * 0.70f, w * 0.93f, h * 0.74f, ink);

        if (blurredLow != null) blurredLow.recycle();
        blurredLow = null;
        builtBlur = -1;
        builtWidth = w;
        builtHeight = h;
    }

    private void rebuildBlur() {
        if (full == null || full.isRecycled()) return;
        if (blurredLow != null) blurredLow.recycle();
        int lowW = Math.max(1, full.getWidth() / 3);
        int lowH = Math.max(1, full.getHeight() / 3);
        Bitmap low = Bitmap.createScaledBitmap(full, lowW, lowH, true);
        int radius = Math.round(Math.max(0f, Math.min(1f, blur / 100f)) * 9f);
        blurredLow = GlassBackdrop.blur(low, radius);
        if (blurredLow != low && !low.isRecycled()) low.recycle();
        builtBlur = blur;
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        int w = getWidth();
        int h = getHeight();
        if (w <= 0 || h <= 0) return;
        if (full == null || full.isRecycled() || w != builtWidth || h != builtHeight) {
            buildArtwork(w, h);
        }
        if (blur != builtBlur) rebuildBlur();
        if (full == null) return;

        outer.set(dp(1), dp(1), w - dp(1), h - dp(1));
        float outerRadius = dp(18);
        matrix.reset();
        matrix.setScale(outer.width() / full.getWidth(), outer.height() / full.getHeight());
        matrix.postTranslate(outer.left, outer.top);
        BitmapShader fullShader = new BitmapShader(full, Shader.TileMode.CLAMP,
                Shader.TileMode.CLAMP);
        fullShader.setLocalMatrix(matrix);
        artPaint.setShader(fullShader);
        canvas.drawRoundRect(outer, outerRadius, outerRadius, artPaint);

        float insetX = dp(24);
        float insetY = dp(15);
        sample.set(outer.left + insetX, outer.top + insetY,
                outer.right - insetX, outer.bottom - insetY);
        float sampleRadius = dp(22);

        Bitmap source = (blur <= 0 || blurredLow == null) ? full : blurredLow;
        matrix.reset();
        matrix.setScale(sample.width() / source.getWidth(), sample.height() / source.getHeight());
        matrix.postTranslate(sample.left, sample.top);
        BitmapShader shader = new BitmapShader(source, Shader.TileMode.CLAMP,
                Shader.TileMode.CLAMP);
        shader.setLocalMatrix(matrix);
        bitmapPaint.setShader(shader);
        float lv = liquid / 100f;
        if (lv != lastLiquid) {
            lastLiquid = lv;
            ColorMatrix saturation = new ColorMatrix();
            saturation.setSaturation(GlassStyle.saturation(lv));
            bitmapPaint.setColorFilter(new ColorMatrixColorFilter(saturation));
        }
        canvas.drawRoundRect(sample, sampleRadius, sampleRadius, bitmapPaint);

        float v = intensity / 100f;
        int tint = GlassStyle.previewTint(light, v);
        tintPaint.setColor(tint);
        canvas.drawRoundRect(sample, sampleRadius, sampleRadius, tintPaint);

        Paint sheen = sheenPaint;
        sheen.setShader(new LinearGradient(sample.left, sample.top, sample.left,
                sample.top + sample.height() * 0.58f,
                0xFFFFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
        sheen.setAlpha(GlassStyle.sheenAlpha(light, lv));
        canvas.drawRoundRect(sample, sampleRadius, sampleRadius, sheen);

        glossPaint.setShader(new LinearGradient(sample.left, sample.top, sample.right,
                sample.top + sample.height() * 0.9f,
                0xFFFFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
        glossPaint.setAlpha(GlassStyle.glossAlpha(light, lv));
        canvas.drawRoundRect(sample, sampleRadius, sampleRadius, glossPaint);

        int border = GlassStyle.border(light, v);
        borderPaint.setColor(border);
        borderPaint.setAlpha(Color.alpha(border));
        canvas.drawRoundRect(sample, sampleRadius, sampleRadius, borderPaint);
        int hi = GlassStyle.highlight(light, lv);
        highlightPaint.setColor(hi);
        highlightPaint.setAlpha(Color.alpha(hi));
        canvas.drawLine(sample.left + sampleRadius, sample.top + dp(1),
                sample.right - sampleRadius, sample.top + dp(1), highlightPaint);

        textPaint.setColor(textColor);
        textPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        textPaint.setTextSize(dp(11.5f));
        canvas.drawText("LUCIFER ASTRAX", sample.left + dp(18),
                sample.top + sample.height() * 0.48f, textPaint);
        textPaint.setColor(mutedColor);
        textPaint.setTypeface(Typeface.DEFAULT);
        textPaint.setTextSize(dp(8.5f));
        canvas.drawText("Glass " + intensity + "%  ·  Liquid " + liquid + "%  ·  Blur " + blur + "%",
                sample.left + dp(18), sample.top + sample.height() * 0.68f, textPaint);
    }

    @Override protected void onDetachedFromWindow() {
        if (full != null && !full.isRecycled()) full.recycle();
        if (blurredLow != null && !blurredLow.isRecycled()) blurredLow.recycle();
        full = null;
        blurredLow = null;
        super.onDetachedFromWindow();
    }

    private float dp(float value) {
        return value * density;
    }
}
