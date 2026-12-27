package com.luciferopensource.iptv.ui;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.view.animation.DecelerateInterpolator;

/**
 * Circular progress ring around channel logos.
 * Live channels: elapsed part of the current programme. VOD: saved watch position.
 */
public class ProgressRingView extends View {
    private final Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint arcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF oval = new RectF();
    private final float stroke;
    private float progress = 0f;
    private float shown = 0f;
    private boolean active = false;
    private ValueAnimator animator;

    public ProgressRingView(Context c) {
        super(c);
        stroke = Ui.dp(c, 3);
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(stroke);
        arcPaint.setStyle(Paint.Style.STROKE);
        arcPaint.setStrokeWidth(stroke);
        arcPaint.setStrokeCap(Paint.Cap.ROUND);
    }

    public void setRing(float fraction, int trackColor, int arcColor, boolean animate) {
        float p = Math.max(0f, Math.min(1f, fraction));
        active = true;
        trackPaint.setColor(trackColor);
        arcPaint.setColor(arcColor);
        progress = p;
        if (animator != null) { animator.cancel(); animator = null; }
        if (animate && isAttachedToWindow() && Math.abs(shown - p) > 0.005f) {
            animator = ValueAnimator.ofFloat(shown, p);
            animator.setDuration(520L);
            animator.setInterpolator(new DecelerateInterpolator());
            animator.addUpdateListener(a -> {
                Object v = a.getAnimatedValue();
                shown = v instanceof Float ? (Float) v : p;
                invalidate();
            });
            animator.start();
        } else {
            shown = p;
            invalidate();
        }
    }

    public void hideRing() {
        if (animator != null) { animator.cancel(); animator = null; }
        if (!active && shown == 0f) return;
        active = false;
        progress = 0f;
        shown = 0f;
        invalidate();
    }

    public float progress() { return progress; }
    public boolean active() { return active; }

    @Override
    protected void onDetachedFromWindow() {
        if (animator != null) { animator.cancel(); animator = null; }
        super.onDetachedFromWindow();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        if (!active) return;
        float w = getWidth(), h = getHeight();
        float r = Math.min(w, h) / 2f - stroke;
        if (r <= 0f) return;
        oval.set(w / 2f - r, h / 2f - r, w / 2f + r, h / 2f + r);
        trackPaint.setAlpha(90);
        canvas.drawArc(oval, 0f, 360f, false, trackPaint);
        canvas.drawArc(oval, -90f, Math.max(0.02f, shown) * 360f, false, arcPaint);
    }
}
