package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.util.TypedValue;
import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.OverScroller;

import androidx.annotation.NonNull;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Scrollable 2D EPG timeline grid: fixed channel column on the left, horizontally
 * scrollable 24-hour timeline on the right, fixed time ruler on top.
 */
public class EpgGridView extends View {
    public static final class Row {
        public final Channel channel;
        public final String epgId;
        public List<EpgRepository.Program> programs;
        public boolean loading;
        public boolean loaded;

        public Row(Channel c) {
            channel = c;
            epgId = EpgRepository.epgId(c);
        }
    }

    public interface Listener {
        void onVisibleRows(int first, int last);
        void onProgramTap(Channel channel, EpgRepository.Program program);
        void onChannelTap(Channel channel);
    }

    private static final int[] BLOCK_COLORS = {
            0xFF7C5CFF, 0xFF2FB7D6, 0xFF3B82F6, 0xFF10B981,
            0xFFF59E0B, 0xFFEC4899, 0xFF8B5CF6, 0xFF14B8A6
    };

    private final List<Row> rows = new ArrayList<>();
    private Listener listener;
    private int dayOffset = 0;
    private long dayStart, dayEnd;

    private final float density, scaled;
    private float rowHeight, channelCol, rulerHeight, pxPerMinute;
    private Ui.Palette palette;

    private final Paint bgPaint = new Paint();
    private final Paint rowPaint = new Paint();
    private final Paint rulerPaint = new Paint();
    private final Paint colPaint = new Paint();
    private final Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint blockPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint barPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint titlePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint subPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint rulerTextPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint nowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint nowTagPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();
    private final Rect clip = new Rect();
    private final SimpleDateFormat timeFmt = new SimpleDateFormat("h:mm a", Locale.US);

    private OverScroller scroller;
    private VelocityTracker velocity;
    private int touchSlop;
    private float downX, downY, lastX, lastY;
    private boolean dragging;
    private float scrollXf, scrollYf;
    private boolean positioned;
    private int lastNotifyFirst = -1, lastNotifyLast = -1;

    public EpgGridView(Context context) {
        super(context);
        density = context.getResources().getDisplayMetrics().density;
        scaled = context.getResources().getDisplayMetrics().scaledDensity;
        rowHeight = dp(62);
        channelCol = dp(108);
        rulerHeight = dp(34);
        pxPerMinute = dp(3.0f);
        palette = Ui.palette(context);
        scroller = new OverScroller(context);
        velocity = VelocityTracker.obtain();
        touchSlop = ViewConfiguration.get(context).getScaledTouchSlop();
        setFocusable(false);
        configurePaints();
    }

    private float dp(float v) { return v * density; }
    private float sp(float v) { return v * scaled; }

    private void configurePaints() {
        bgPaint.setColor(palette.bg);
        rowPaint.setColor(palette.surface);
        rulerPaint.setColor(palette.surface2);
        colPaint.setColor(palette.surface);
        linePaint.setColor(palette.hair);
        linePaint.setStrokeWidth(Math.max(1f, dp(1)));
        titlePaint.setColor(palette.text);
        titlePaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        titlePaint.setTextSize(sp(11.5f));
        subPaint.setColor(palette.muted);
        subPaint.setTextSize(sp(10f));
        rulerTextPaint.setColor(palette.text2);
        rulerTextPaint.setTextSize(sp(10.5f));
        rulerTextPaint.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.NORMAL));
        nowPaint.setColor(palette.live);
        nowPaint.setStrokeWidth(dp(1.6f));
        nowTagPaint.setColor(palette.live);
        blockPaint.setStyle(Paint.Style.FILL);
        barPaint.setStyle(Paint.Style.FILL);
    }

    public void refreshTheme() {
        palette = Ui.palette(getContext());
        configurePaints();
        invalidate();
    }

    public void setListener(Listener l) { listener = l; }

    public void setDay(int offset, List<Row> newRows) {
        dayOffset = offset;
        dayStart = EpgRepository.dayStart(offset);
        dayEnd = dayStart + 24L * 3600000L;
        rows.clear();
        if (newRows != null) rows.addAll(newRows);
        scrollXf = 0;
        scrollYf = 0;
        positioned = false;
        lastNotifyFirst = -1;
        lastNotifyLast = -1;
        if (getWidth() > 0) { positionForDay(); notifyVisible(true); }
        invalidate();
    }

    public void setRowsOnly(List<Row> newRows) {
        rows.clear();
        if (newRows != null) rows.addAll(newRows);
        scrollYf = 0;
        lastNotifyFirst = -1;
        lastNotifyLast = -1;
        notifyVisible(true);
        invalidate();
    }

    public List<Row> rows() { return rows; }
    public int dayOffset() { return dayOffset; }
    public float rowHeight() { return rowHeight; }
    public float rulerHeight() { return rulerHeight; }

    public void applyPrograms(Row row, List<EpgRepository.Program> list) {
        if (row == null) return;
        row.programs = list == null ? new ArrayList<EpgRepository.Program>() : list;
        row.loaded = true;
        row.loading = false;
        if (rows.contains(row)) invalidate();
    }

    public void setLoading(Row row) {
        if (row == null) return;
        row.loading = true;
        if (rows.contains(row)) invalidate();
    }

    @Override
    protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        int w = MeasureSpec.getSize(widthMeasureSpec);
        int h = MeasureSpec.getSize(heightMeasureSpec);
        if (MeasureSpec.getMode(widthMeasureSpec) == MeasureSpec.UNSPECIFIED) w = (int) dp(360);
        if (MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.UNSPECIFIED) h = (int) dp(480);
        setMeasuredDimension(w, h);
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        if (!positioned) positionForDay();
        clampScroll();
        notifyVisible(true);
    }

    private void positionForDay() {
        positioned = true;
        scrollYf = 0;
        if (dayOffset == 0) {
            long now = System.currentTimeMillis();
            float nowPx = (now - dayStart) / 60000f * pxPerMinute;
            float viewW = Math.max(0, getWidth() - channelCol);
            scrollXf = Math.max(0, nowPx - viewW * 0.32f);
        } else {
            // Start future days in prime time (7 pm).
            float sevenPm = 19f * 60f * pxPerMinute;
            scrollXf = Math.max(0, sevenPm - Math.max(0, getWidth() - channelCol) * 0.15f);
        }
        clampScroll();
    }

    private int maxScrollX() {
        float timeline = 24f * 60f * pxPerMinute;
        return Math.max(0, Math.round(timeline - Math.max(0, getWidth() - channelCol)));
    }

    private int maxScrollY() {
        float content = rows.size() * rowHeight;
        return Math.max(0, Math.round(content - Math.max(0, getHeight() - rulerHeight)));
    }

    private void clampScroll() {
        scrollXf = Math.max(0, Math.min(scrollXf, maxScrollX()));
        scrollYf = Math.max(0, Math.min(scrollYf, maxScrollY()));
    }

    private void scrollToF(float x, float y) {
        float nx = Math.max(0, Math.min(x, maxScrollX()));
        float ny = Math.max(0, Math.min(y, maxScrollY()));
        if (Math.abs(nx - scrollXf) < 0.01f && Math.abs(ny - scrollYf) < 0.01f) return;
        scrollXf = nx;
        scrollYf = ny;
        invalidate();
        notifyVisible(false);
    }

    private void notifyVisible(boolean force) {
        if (listener == null || rows.isEmpty()) return;
        int first = Math.max(0, (int) Math.floor(scrollYf / rowHeight));
        int visible = (int) Math.ceil(Math.max(0, getHeight() - rulerHeight) / rowHeight) + 1;
        int last = Math.min(rows.size() - 1, first + visible);
        if (!force && first == lastNotifyFirst && last == lastNotifyLast) return;
        lastNotifyFirst = first;
        lastNotifyLast = last;
        listener.onVisibleRows(first, last);
    }

    public void refreshNow() { invalidate(); }

    public void centerOn(long timeMs) {
        float px = (timeMs - dayStart) / 60000f * pxPerMinute;
        float viewW = Math.max(0, getWidth() - channelCol);
        scrollToF(px - viewW * 0.32f, scrollYf);
        positioned = true;
    }

    @Override
    protected void onDraw(@NonNull Canvas canvas) {
        int w = getWidth(), h = getHeight();
        canvas.drawRect(0, 0, w, h, bgPaint);
        if (rows.isEmpty()) {
            Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
            p.setColor(palette.muted);
            p.setTextSize(sp(14));
            p.setTextAlign(Paint.Align.CENTER);
            canvas.drawText("No EPG channels match the current filter.", w / 2f, h / 2f, p);
            return;
        }
        final long now = System.currentTimeMillis();
        final int sx = Math.round(scrollXf), sy = Math.round(scrollYf);
        final int firstRow = Math.max(0, (int) Math.floor(scrollYf / rowHeight));
        final int lastRow = Math.min(rows.size() - 1,
                (int) Math.ceil((scrollYf + (h - rulerHeight)) / rowHeight) + 1);

        // ---- timeline area (below ruler, right of the channel column) ----
        canvas.save();
        canvas.clipRect(channelCol, rulerHeight, w, h);

        // vertical half-hour grid lines
        long tick = dayStart;
        int idx = 0;
        while (tick < dayEnd) {
            float x = channelCol + (tick - dayStart) / 60000f * pxPerMinute - sx;
            if (x >= channelCol - 2 && x <= w + 2) {
                linePaint.setColor(idx % 2 == 0 ? palette.hair : (palette.hair & 0x00FFFFFF));
                linePaint.setAlpha(idx % 2 == 0 ? 0x30 : 0x16);
                canvas.drawLine(x, rulerHeight, x, h, linePaint);
            }
            tick += 30L * 60000L;
            idx++;
        }

        for (int i = firstRow; i <= lastRow; i++) {
            Row row = rows.get(i);
            float y0 = rulerHeight + i * rowHeight - sy;
            float y1 = y0 + rowHeight;
            if (y1 < rulerHeight - 1 || y0 > h + 1) continue;
            // separator
            linePaint.setColor(palette.hair);
            linePaint.setAlpha(0x22);
            canvas.drawLine(channelCol, y1, w, y1, linePaint);

            if (row.programs == null) {
                subPaint.setColor(palette.muted);
                subPaint.setTextSize(sp(11f));
                canvas.drawText(row.loading ? "Loading guide…" : "", channelCol + dp(14), y0 + rowHeight * 0.58f, subPaint);
                continue;
            }
            if (row.programs.isEmpty()) {
                subPaint.setColor(palette.muted);
                subPaint.setTextSize(sp(11f));
                canvas.drawText("No schedule for this day", channelCol + dp(14), y0 + rowHeight * 0.58f, subPaint);
                continue;
            }
            for (EpgRepository.Program p : row.programs) {
                if (p.end <= dayStart || p.start >= dayEnd) continue;
                long visStart = Math.max(p.start, dayStart);
                long visEnd = Math.min(p.end, dayEnd);
                float x0 = channelCol + (visStart - dayStart) / 60000f * pxPerMinute - sx;
                float x1 = channelCol + (visEnd - dayStart) / 60000f * pxPerMinute - sx;
                if (x1 <= channelCol + 1 || x0 >= w - 1) continue;
                rect.set(Math.max(x0, channelCol) + dp(1.5f), y0 + dp(3), x1 - dp(1.5f), y1 - dp(3));
                if (rect.right - rect.left < dp(2)) continue;
                int color = BLOCK_COLORS[Math.floorMod((row.channel.name + "|" + p.title).hashCode(), BLOCK_COLORS.length)];
                boolean live = now >= p.start && now < p.end;
                blockPaint.setColor(color);
                blockPaint.setAlpha(live ? 0x44 : 0x28);
                float radius = dp(8);
                canvas.drawRoundRect(rect, radius, radius, blockPaint);
                // left accent bar
                barPaint.setColor(color);
                RectF bar = new RectF(rect.left, rect.top, rect.left + dp(3), rect.bottom);
                canvas.save();
                canvas.clipRect(rect);
                canvas.drawRect(bar, barPaint);
                // title + time clipped to the block
                if (rect.right - rect.left > dp(26)) {
                    titlePaint.setColor(palette.text);
                    titlePaint.setTextSize(sp(11.5f));
                    String t = p.title == null || p.title.isEmpty() ? "Programme" : p.title;
                    float tx = rect.left + dp(8);
                    float ty = y0 + rowHeight * 0.46f;
                    Paint.FontMetrics fm = titlePaint.getFontMetrics();
                    // vertically center the title in the upper half
                    ty = rect.top + (rect.height() * 0.40f) - (fm.ascent + fm.descent) / 2f;
                    int save = canvas.save();
                    canvas.clipRect(rect.left + dp(6), rect.top, rect.right - dp(3), rect.bottom);
                    canvas.drawText(t, tx, ty, titlePaint);
                    subPaint.setColor(live ? palette.accent : palette.muted);
                    subPaint.setTextSize(sp(9.5f));
                    float subY = rect.top + (rect.height() * 0.78f) - (subPaint.getFontMetrics().ascent + subPaint.getFontMetrics().descent) / 2f;
                    canvas.drawText(EpgRepository.fmtTime(p.start) + " – " + EpgRepository.fmtTime(p.end), tx, subY, subPaint);
                    canvas.restoreToCount(save);
                }
                canvas.restore();
                if (live) {
                    linePaint.setColor(color);
                    linePaint.setAlpha(0xCC);
                    linePaint.setStrokeWidth(dp(1.3f));
                    canvas.drawRoundRect(rect, radius, radius, linePaint);
                    linePaint.setStrokeWidth(Math.max(1f, dp(1)));
                }
            }
        }

        // NOW line
        if (now >= dayStart && now < dayEnd) {
            float nx = channelCol + (now - dayStart) / 60000f * pxPerMinute - sx;
            if (nx >= channelCol && nx <= w) {
                canvas.drawLine(nx, rulerHeight, nx, h, nowPaint);
            }
        }
        canvas.restore();

        // ---- channel column (fixed horizontally, scrolls vertically) ----
        canvas.save();
        canvas.clipRect(0, rulerHeight, channelCol, h);
        canvas.drawRect(0, rulerHeight, channelCol, h, colPaint);
        for (int i = firstRow; i <= lastRow; i++) {
            Row row = rows.get(i);
            float y0 = rulerHeight + i * rowHeight - sy;
            float y1 = y0 + rowHeight;
            if (y1 < rulerHeight - 1 || y0 > h + 1) continue;
            canvas.save();
            canvas.clipRect(0, Math.max(rulerHeight, y0), channelCol, Math.min(h, y1));
            titlePaint.setColor(palette.text);
            titlePaint.setTextSize(sp(12f));
            titlePaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            float ty = y0 + rowHeight * 0.42f - (titlePaint.getFontMetrics().ascent + titlePaint.getFontMetrics().descent) / 2f;
            canvas.drawText(row.channel.name, dp(10), ty, titlePaint);
            subPaint.setColor(palette.muted);
            subPaint.setTextSize(sp(9.5f));
            float sy2 = y0 + rowHeight * 0.72f - (subPaint.getFontMetrics().ascent + subPaint.getFontMetrics().descent) / 2f;
            canvas.drawText(row.channel.category + " · " + row.epgId, dp(10), sy2, subPaint);
            canvas.restore();
            linePaint.setColor(palette.hair);
            linePaint.setAlpha(0x22);
            canvas.drawLine(0, y1, channelCol, y1, linePaint);
        }
        canvas.restore();

        // ---- time ruler (fixed on top, scrolls horizontally) ----
        canvas.save();
        canvas.clipRect(channelCol, 0, w, rulerHeight);
        canvas.drawRect(channelCol, 0, w, rulerHeight, rulerPaint);
        tick = dayStart;
        while (tick < dayEnd) {
            float x = channelCol + (tick - dayStart) / 60000f * pxPerMinute - sx;
            if (x >= channelCol - dp(30) && x <= w + dp(30)) {
                canvas.drawLine(x, rulerHeight - dp(7), x, rulerHeight, rulerTextPaint);
                String label = timeFmt.format(new Date(tick));
                float tw = rulerTextPaint.measureText(label);
                if (x - tw / 2 > channelCol && x + tw / 2 < w) {
                    canvas.drawText(label, x - tw / 2, rulerHeight * 0.62f, rulerTextPaint);
                }
            }
            tick += 30L * 60000L;
        }
        // NOW tag in ruler
        if (now >= dayStart && now < dayEnd) {
            float nx = channelCol + (now - dayStart) / 60000f * pxPerMinute - sx;
            if (nx >= channelCol + dp(20) && nx <= w - dp(20)) {
                float tw = rulerTextPaint.measureText("NOW");
                rect.set(nx - tw / 2 - dp(5), rulerHeight * 0.18f, nx + tw / 2 + dp(5), rulerHeight * 0.86f);
                canvas.drawRoundRect(rect, dp(5), dp(5), nowTagPaint);
                Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG);
                tp.setColor(Color.WHITE);
                tp.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
                tp.setTextSize(sp(9f));
                float ty = rect.centerY() - (tp.getFontMetrics().ascent + tp.getFontMetrics().descent) / 2f;
                canvas.drawText("NOW", nx - tw / 2, ty, tp);
            }
        }
        canvas.restore();

        // corner cell + column divider
        canvas.drawRect(0, 0, channelCol, rulerHeight, rulerPaint);
        subPaint.setColor(palette.text2);
        subPaint.setTextSize(sp(10.5f));
        subPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        canvas.drawText("CHANNEL", dp(10), rulerHeight * 0.62f, subPaint);
        subPaint.setTypeface(Typeface.DEFAULT);
        linePaint.setColor(palette.hair);
        linePaint.setAlpha(0x66);
        linePaint.setStrokeWidth(Math.max(1f, dp(1)));
        canvas.drawLine(channelCol, 0, channelCol, h, linePaint);
        canvas.drawLine(0, rulerHeight, w, rulerHeight, linePaint);
    }

    private void handleTap(float x, float y) {
        if (listener == null || y < rulerHeight || rows.isEmpty()) return;
        int rowIdx = (int) Math.floor((y - rulerHeight + scrollYf) / rowHeight);
        if (rowIdx < 0 || rowIdx >= rows.size()) return;
        Row row = rows.get(rowIdx);
        if (x < channelCol) {
            listener.onChannelTap(row.channel);
            return;
        }
        if (row.programs == null || row.programs.isEmpty()) return;
        float px = x - channelCol + scrollXf;
        long time = dayStart + (long) (px / pxPerMinute * 60000f);
        EpgRepository.Program p = EpgRepository.at(row.programs, time);
        if (p != null) listener.onProgramTap(row.channel, p);
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (velocity == null) velocity = VelocityTracker.obtain();
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                if (!scroller.isFinished()) scroller.abortAnimation();
                velocity.clear();
                velocity.addMovement(e);
                downX = lastX = e.getX();
                downY = lastY = e.getY();
                dragging = false;
                return true;
            case MotionEvent.ACTION_MOVE: {
                velocity.addMovement(e);
                float x = e.getX(), y = e.getY();
                if (!dragging && (Math.abs(x - downX) > touchSlop || Math.abs(y - downY) > touchSlop)) {
                    dragging = true;
                    // consume the slop so the first drag does not jump
                    lastX = downX;
                    lastY = downY;
                }
                if (dragging) {
                    scrollToF(scrollXf + (lastX - x), scrollYf + (lastY - y));
                    lastX = x;
                    lastY = y;
                }
                return true;
            }
            case MotionEvent.ACTION_UP: {
                velocity.addMovement(e);
                if (!dragging) {
                    handleTap(e.getX(), e.getY());
                } else {
                    velocity.computeCurrentVelocity(1000);
                    float vx = velocity.getXVelocity(), vy = velocity.getYVelocity();
                    int minFling = ViewConfiguration.get(getContext()).getScaledMinimumFlingVelocity();
                    if (Math.abs(vx) > minFling || Math.abs(vy) > minFling) {
                        scroller.fling(Math.round(scrollXf), Math.round(scrollYf),
                                -Math.round(vx), -Math.round(vy),
                                0, maxScrollX(), 0, maxScrollY());
                        postInvalidateOnAnimation();
                    }
                }
                dragging = false;
                recycleVelocity();
                return true;
            }
            case MotionEvent.ACTION_CANCEL:
                dragging = false;
                recycleVelocity();
                return true;
        }
        return super.onTouchEvent(e);
    }

    private void recycleVelocity() {
        if (velocity != null) { velocity.recycle(); velocity = null; }
    }

    @Override
    public void computeScroll() {
        if (scroller.computeScrollOffset()) {
            scrollToF(scroller.getCurrX(), scroller.getCurrY());
            postInvalidateOnAnimation();
        }
    }

    @Override
    protected void onDetachedFromWindow() {
        super.onDetachedFromWindow();
        recycleVelocity();
    }
}
