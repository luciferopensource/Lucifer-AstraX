package com.luciferopensource.iptv.ui;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.MotionEvent;
import android.view.View;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.animation.DecelerateInterpolator;
import android.widget.Checkable;

/**
 * iOS-style sliding on/off switch: green (#34C759) ON track, neutral gray OFF track,
 * white knob that slides and can be dragged with a finger. Used by Settings screens.
 */
public class IosSwitch extends View implements Checkable {
    public interface OnCheckedChangeListener { void onCheckedChanged(IosSwitch view, boolean isChecked); }

    private static final int TRACK_ON = 0xFF34C759;
    private static final int TRACK_OFF = 0x66787880;
    private static final int KNOB = 0xFFFFFFFF;

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();
    private final float density;
    private final float trackW, trackH;
    private boolean checked;
    private float anim;                 // 0 = off, 1 = on
    private ValueAnimator animator;
    private OnCheckedChangeListener listener;
    private boolean dragging;
    private boolean moved;
    private float downX;
    private float startAnim;

    public IosSwitch(Context context) {
        this(context, null);
    }

    public IosSwitch(Context context, AttributeSet attrs) {
        super(context, attrs);
        density = context.getResources().getDisplayMetrics().density;
        trackW = 51f * density;
        trackH = 31f * density;
        paint.setStyle(Paint.Style.FILL);
        setClickable(true);
        setFocusable(true);
        setPadding(0, 0, 0, 0);
    }

    public IosSwitch(Context context, boolean checked) {
        this(context);
        this.checked = checked;
        this.anim = checked ? 1f : 0f;
        setContentDescription(checked ? "On" : "Off");
    }

    public void setOnCheckedChangeListener(OnCheckedChangeListener l) {
        listener = l;
    }

    @Override
    public boolean isChecked() { return checked; }

    @Override
    public void setChecked(boolean value) {
        setChecked(value, false, false);
    }

    /** Sets the state; optionally animates the knob and optionally notifies the listener. */
    public void setChecked(boolean value, boolean animate, boolean notify) {
        boolean changed = checked != value;
        checked = value;
        float target = value ? 1f : 0f;
        if (animator != null) {
            animator.cancel();
            animator = null;
        }
        if (animate && Math.abs(target - anim) > 0.001f) {
            animator = ValueAnimator.ofFloat(anim, target);
            animator.setDuration(Math.max(60L, (long) (Math.abs(target - anim) * 220f)));
            animator.setInterpolator(new DecelerateInterpolator());
            animator.addUpdateListener(a -> {
                anim = (Float) a.getAnimatedValue();
                invalidate();
            });
            animator.start();
        } else {
            anim = target;
            invalidate();
        }
        try { setContentDescription(value ? "On" : "Off"); } catch (Exception ignored) { }
        if (notify && changed && listener != null) listener.onCheckedChanged(this, checked);
    }

    @Override
    public void toggle() {
        setChecked(!checked, true, true);
    }

    public void toggle(boolean notify) {
        setChecked(!checked, true, notify);
    }

    @Override
    protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        float pad = 2f * density;
        int w = resolveSize(Math.round(trackW + pad * 2f), widthMeasureSpec);
        int h = resolveSize(Math.round(trackH + pad * 2f), heightMeasureSpec);
        setMeasuredDimension(w, h);
    }

    private static int blend(int from, int to, float f) {
        float t = Math.max(0f, Math.min(1f, f));
        int a = (int) (((from >>> 24) & 0xFF) + ((((to >>> 24) & 0xFF) - ((from >>> 24) & 0xFF)) * t));
        int r = (int) (((from >>> 16) & 0xFF) + ((((to >>> 16) & 0xFF) - ((from >>> 16) & 0xFF)) * t));
        int g = (int) (((from >>> 8) & 0xFF) + ((((to >>> 8) & 0xFF) - ((from >>> 8) & 0xFF)) * t));
        int b = (int) ((from & 0xFF) + (((to & 0xFF) - (from & 0xFF)) * t));
        return (a << 24) | (r << 16) | (g << 8) | b;
    }

    private float travel() {
        return Math.max(1f, (trackW - 4f * density) - (trackH - 4f * density));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float pad = 2f * density;
        float left = pad, top = pad, right = getWidth() - pad, bottom = getHeight() - pad;
        float h = Math.min(bottom - top, trackH);
        float w = Math.min(right - left, trackW);
        float l = left + Math.max(0f, ((right - left) - w) / 2f);
        top = top + Math.max(0f, ((bottom - top) - h) / 2f);
        bottom = top + h;
        float radius = h / 2f;

        paint.setColor(blend(TRACK_OFF, TRACK_ON, anim));
        rect.set(l, top, l + w, bottom);
        canvas.drawRoundRect(rect, radius, radius, paint);

        float knobPad = 2f * density;
        float knobR = radius - knobPad;
        float minCx = l + knobPad + knobR;
        float maxCx = l + w - knobPad - knobR;
        float cx = minCx + (maxCx - minCx) * Math.max(0f, Math.min(1f, anim));
        float cy = top + h / 2f;

        // Soft two-layer shadow under the white knob.
        paint.setColor(0x2E000000);
        canvas.drawCircle(cx, cy + 1.6f * density, knobR + 0.4f * density, paint);
        paint.setColor(0x1C000000);
        canvas.drawCircle(cx, cy + 2.8f * density, knobR - 0.4f * density, paint);
        paint.setColor(KNOB);
        canvas.drawCircle(cx, cy, knobR, paint);
    }

    @Override
    public boolean onTouchEvent(MotionEvent ev) {
        float pad = 2f * density;
        float knobPad = 2f * density;
        float knobR = (trackH - pad * 2f) / 2f - knobPad;
        float range = Math.max(1f, (Math.min(getWidth() - pad * 2f, trackW) - knobPad * 2f) - knobR * 2f);
        int action = ev.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            if (animator != null) { animator.cancel(); animator = null; }
            dragging = true;
            moved = false;
            downX = ev.getX();
            startAnim = anim;
            if (getParent() != null) getParent().requestDisallowInterceptTouchEvent(true);
            return true;
        }
        if (action == MotionEvent.ACTION_MOVE && dragging) {
            float dx = ev.getX() - downX;
            if (Math.abs(dx) > 2.5f * density) moved = true;
            anim = Math.max(0f, Math.min(1f, startAnim + dx / range));
            invalidate();
            return true;
        }
        if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
            if (!dragging) return false;
            dragging = false;
            if (getParent() != null) getParent().requestDisallowInterceptTouchEvent(false);
            if (action == MotionEvent.ACTION_UP && !moved) {
                performClick();
            } else {
                boolean target = anim >= 0.5f;
                setChecked(target, true, target != checked);
            }
            return true;
        }
        return super.onTouchEvent(ev);
    }

    @Override
    public boolean performClick() {
        super.performClick();
        toggle();
        return true;
    }

    @Override
    public CharSequence getAccessibilityClassName() {
        return "android.widget.Switch";
    }

    @Override
    public void onInitializeAccessibilityEvent(AccessibilityEvent event) {
        super.onInitializeAccessibilityEvent(event);
        event.setClassName("android.widget.Switch");
        event.setChecked(checked);
    }

    @Override
    public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info) {
        super.onInitializeAccessibilityNodeInfo(info);
        info.setClassName("android.widget.Switch");
        info.setCheckable(true);
        info.setChecked(checked);
    }
}
