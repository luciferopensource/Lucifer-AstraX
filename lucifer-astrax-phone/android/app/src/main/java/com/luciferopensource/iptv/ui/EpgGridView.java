package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.text.TextPaint;
import android.text.TextUtils;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.OverScroller;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.bumptech.glide.Glide;
import com.bumptech.glide.request.target.CustomTarget;
import com.bumptech.glide.request.transition.Transition;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Phone guide timeline grid: fixed logo channel column on the left, horizontally
 * scrollable 24-hour timeline on the right, transparent ruler with 30-minute
 * ticks and a white now line, dark rounded programme blocks with a blue selected
 * block (matching the shared Windows / TV Quick Guide look).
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

    private static final int COLOR_SELECTED = 0xFF3D68EE;
    private static final int COLOR_DARK_BLOCK = 0xFF1E232E;
    private static final int COLOR_DARK_LIVE = 0xFF2B3242;
    private static final int COLOR_LIGHT_BLOCK = 0xFFE0E7F2;
    private static final int COLOR_LIGHT_LIVE = 0xFFC9D8F5;

    private final List<Row> rows = new ArrayList<>();
    private Listener listener;
    private int dayOffset = 0;
    private String dayLabel = "Today";
    private long dayStart, dayEnd;
    private Set<String> favouriteIds = Collections.emptySet();

    private final float density, scaled;
    private float rowHeight, channelCol, rulerHeight, pxPerMinute;
    private Ui.Palette palette;
    private boolean darkTheme = true;

    private final Paint bgPaint = new Paint();
    private final Paint blockPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint titlePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint subPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint rulerTextPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint cornerTextPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint channelNamePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint nowPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint clockBgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint clockTextPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint trianglePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint tilePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fallbackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint heartPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();
    private final RectF tileRect = new RectF();
    private final Rect clip = new Rect();
    private final Path tilePath = new Path();
    private final Path trianglePath = new Path();
    private final SimpleDateFormat timeFmt = new SimpleDateFormat("h:mm a", Locale.US);
    private final SimpleDateFormat clockFmt = new SimpleDateFormat("HH:mm", Locale.US);
    private final ScaleGestureDetector scaleDetector;
    private float minPxPerMinute, maxPxPerMinute, zoomFocusTime;
    private boolean scaling;

    private int selectedRow = -1;
    private EpgRepository.Program selectedProgram;

    private final Map<String, Bitmap> logoCache = new HashMap<>();
    private final Set<String> logoRequested = new HashSet<>();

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
        rowHeight = dp(64);
        channelCol = dp(100);
        rulerHeight = dp(34);
        pxPerMinute = dp(3.0f);
        minPxPerMinute = dp(1.2f);
        maxPxPerMinute = dp(12.0f);
        palette = Ui.palette(context);
        scroller = new OverScroller(context);
        velocity = VelocityTracker.obtain();
        touchSlop = ViewConfiguration.get(context).getScaledTouchSlop();
        scaleDetector = new ScaleGestureDetector(context, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override
            public boolean onScaleBegin(@NonNull ScaleGestureDetector detector) {
                if (rows.isEmpty()) return false;
                scaling = true;
                dragging = false;
                if (velocity != null) velocity.clear();
                if (!scroller.isFinished()) scroller.abortAnimation();
                zoomFocusTime = timeAtX(detector.getFocusX());
                return true;
            }

            @Override
            public boolean onScale(@NonNull ScaleGestureDetector detector) {
                float next = Math.max(minPxPerMinute, Math.min(maxPxPerMinute, pxPerMinute * detector.getScaleFactor()));
                if (Math.abs(next - pxPerMinute) < 0.0001f) return true;
                pxPerMinute = next;
                float focusX = detector.getFocusX();
                double minutes = (zoomFocusTime - dayStart) / 60000.0;
                scrollToF(focusX - channelCol - (float) (minutes * pxPerMinute), scrollYf);
                invalidate();
                return true;
            }
        });
        scaleDetector.setQuickScaleEnabled(false);
        setFocusable(false);
        configurePaints();
    }

    private long timeAtX(float x) {
        float px = x - channelCol + scrollXf;
        return dayStart + (long) (px / Math.max(0.001f, pxPerMinute) * 60000f);
    }

    /** Current timeline zoom in pixels per minute (used by UI tests / accessibility). */
    public float zoomPpm() { return pxPerMinute; }

    private float dp(float v) { return v * density; }
    private float sp(float v) { return v * scaled; }

    private void configurePaints() {
        int bg = palette.bg;
        int lum = (((bg >> 16) & 0xFF) + ((bg >> 8) & 0xFF) + (bg & 0xFF)) / 3;
        darkTheme = lum < 110;
        bgPaint.setColor(palette.bg);
        bgPaint.setStyle(Paint.Style.FILL);
        linePaint.setColor(palette.hair);
        linePaint.setStrokeWidth(Math.max(1f, dp(1)));
        titlePaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        titlePaint.setTextSize(sp(11.5f));
        subPaint.setTextSize(sp(8.4f));
        rulerTextPaint.setColor(darkTheme ? 0xFFE2E8F4 : palette.text2);
        rulerTextPaint.setTextSize(sp(10.2f));
        rulerTextPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.NORMAL));
        cornerTextPaint.setColor(darkTheme ? Color.WHITE : palette.text);
        cornerTextPaint.setTextSize(sp(11.2f));
        cornerTextPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        channelNamePaint.setColor(palette.text2);
        channelNamePaint.setTextSize(sp(8.8f));
        nowPaint.setColor(darkTheme ? 0xE6FFFFFF : 0xCC11151D);
        nowPaint.setStrokeWidth(dp(1.4f));
        clockBgPaint.setColor(palette.accent);
        clockBgPaint.setStyle(Paint.Style.FILL);
        clockTextPaint.setColor(Color.WHITE);
        clockTextPaint.setTextSize(sp(9.4f));
        clockTextPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        clockTextPaint.setTextAlign(Paint.Align.CENTER);
        trianglePaint.setColor(darkTheme ? 0xFFFFFFFF : 0xFF11151D);
        trianglePaint.setStyle(Paint.Style.FILL);
        blockPaint.setStyle(Paint.Style.FILL);
        tilePaint.setColor(Color.WHITE);
        fallbackPaint.setColor(0xFF0A1020);
        fallbackPaint.setTextAlign(Paint.Align.CENTER);
        fallbackPaint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        fallbackPaint.setTextSize(sp(12f));
        heartPaint.setColor(0xFFE8485A);
        heartPaint.setTextAlign(Paint.Align.RIGHT);
        heartPaint.setTextSize(sp(11f));
    }

    public void refreshTheme() {
        palette = Ui.palette(getContext());
        configurePaints();
        invalidate();
    }

    public void setListener(Listener l) { listener = l; }

    public void setFavourites(Set<String> ids) {
        favouriteIds = ids == null ? Collections.<String>emptySet() : new HashSet<>(ids);
        invalidate();
    }

    public void setDay(int offset, List<Row> newRows) {
        dayOffset = offset;
        dayLabel = EpgRepository.dayLabel(offset);
        dayStart = EpgRepository.dayStart(offset);
        dayEnd = dayStart + 24L * 3600000L;
        rows.clear();
        if (newRows != null) rows.addAll(newRows);
        selectedRow = -1;
        selectedProgram = null;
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
        selectedRow = -1;
        selectedProgram = null;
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
        if (selectedProgram == null && rows.contains(row)) {
            long now = System.currentTimeMillis();
            for (EpgRepository.Program p : row.programs) {
                if (now >= p.start && now < p.end) {
                    selectedRow = rows.indexOf(row);
                    selectedProgram = p;
                    break;
                }
            }
        }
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

    /** True while the channel rows are scrolled down, so pull-to-refresh waits for the top. */
    public boolean canScrollUp() { return scrollYf > 2f; }

    public void centerOn(long timeMs) {
        float px = (timeMs - dayStart) / 60000f * pxPerMinute;
        float viewW = Math.max(0, getWidth() - channelCol);
        scrollToF(px - viewW * 0.32f, scrollYf);
        positioned = true;
    }

    private static String initialsOf(String name) {
        if (name == null) return "TV";
        String[] parts = name.replaceAll("[^A-Za-z0-9 ]", " ").trim().split("\\s+");
        StringBuilder b = new StringBuilder();
        for (String p : parts) {
            if (!p.isEmpty() && b.length() < 2) b.append(Character.toUpperCase(p.charAt(0)));
        }
        return b.length() == 0 ? "TV" : b.toString();
    }

    private void requestLogo(final Channel c) {
        if (c == null || c.logo == null) return;
        final String url = c.logo.trim();
        if (url.isEmpty() || logoCache.containsKey(url) || logoRequested.contains(url)) return;
        logoRequested.add(url);
        try {
            Glide.with(getContext()).asBitmap().load(url).into(new CustomTarget<Bitmap>(96, 96) {
                @Override
                public void onResourceReady(@NonNull Bitmap resource, @Nullable Transition<? super Bitmap> transition) {
                    if (!logoCache.containsKey(url)) logoCache.put(url, resource);
                    invalidate();
                }

                @Override
                public void onLoadFailed(@Nullable Drawable errorDrawable) {
                    // Keep the white initials tile as fallback; do not retry the same URL.
                }

                @Override
                public void onLoadCleared(@Nullable Drawable placeholder) { }
            });
        } catch (Exception ignored) { }
    }

    private void drawChannelCell(Canvas canvas, Row row, int rowIndex, float y0) {
        Channel c = row.channel;
        final float tile = dp(40);
        final float rise = dp(9);
        float left = dp(6);
        float top = y0 + (rowHeight - tile) / 2f - rise;
        if (top < y0 + dp(3)) top = y0 + dp(3);
        tileRect.set(left, top, left + tile, top + tile);
        float radius = dp(10f);
        tilePath.reset();
        tilePath.addRoundRect(tileRect, radius, radius, Path.Direction.CW);
        canvas.save();
        canvas.clipPath(tilePath);
        canvas.drawRoundRect(tileRect, radius, radius, tilePaint);
        Bitmap bmp = c.logo == null ? null : logoCache.get(c.logo);
        if (bmp != null && bmp.getWidth() > 0 && bmp.getHeight() > 0) {
            float pad = dp(4);
            float availW = tile - pad * 2f;
            float availH = tile - pad * 2f;
            float scale = Math.min(availW / bmp.getWidth(), availH / bmp.getHeight());
            float bw = bmp.getWidth() * scale;
            float bh = bmp.getHeight() * scale;
            float bx = tileRect.left + (tile - bw) / 2f;
            float by = tileRect.top + (tile - bh) / 2f;
            rect.set(bx, by, bx + bw, by + bh);
            canvas.drawBitmap(bmp, null, rect, null);
        } else {
            String ini = initialsOf(c.name);
            Paint.FontMetrics fm = fallbackPaint.getFontMetrics();
            float ty = tileRect.centerY() - (fm.ascent + fm.descent) / 2f;
            canvas.drawText(ini, tileRect.centerX(), ty, fallbackPaint);
        }
        canvas.restore();
        if (favouriteIds.contains(c.id)) {
            canvas.drawText("\u2665", tileRect.right - dp(2), tileRect.top + dp(11), heartPaint);
        }
        // Channel name under the logo tile (trimmed to fit the column).
        TextPaint tp = new TextPaint(channelNamePaint);
        CharSequence fitted = TextUtils.ellipsize(c.name == null ? "" : c.name, tp, channelCol - dp(10), TextUtils.TruncateAt.END);
        float baseline = Math.min(y0 + rowHeight - dp(5), tileRect.bottom + dp(12));
        canvas.drawText(fitted.toString(), dp(5), baseline, channelNamePaint);
        requestLogo(c);
    }

    private boolean isSelected(Row row, int rowIndex, EpgRepository.Program p) {
        if (selectedProgram == null || p == null) return false;
        return rowIndex == selectedRow
                && selectedProgram.start == p.start
                && selectedProgram.end == p.end
                && (selectedProgram.title == null ? p.title == null : selectedProgram.title.equals(p.title));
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
        final int blockBg = darkTheme ? COLOR_DARK_BLOCK : COLOR_LIGHT_BLOCK;
        final int liveBg = darkTheme ? COLOR_DARK_LIVE : COLOR_LIGHT_LIVE;
        final int textColor = darkTheme ? Color.WHITE : 0xFF11151D;
        final int timeColor = darkTheme ? 0xB8FFFFFF : 0x9911151D;
        final float radius = dp(8f);

        // ---- timeline area (below ruler, right of the logo column) ----
        canvas.save();
        canvas.clipRect(channelCol, rulerHeight, w, h);

        // Subtle half-hour vertical guides.
        long guide = dayStart;
        int gi = 0;
        while (guide < dayEnd) {
            float x = channelCol + (guide - dayStart) / 60000f * pxPerMinute - sx;
            if (x >= channelCol - 2 && x <= w + 2) {
                linePaint.setColor(palette.hair);
                linePaint.setAlpha(gi % 2 == 0 ? 0x26 : 0x12);
                linePaint.setStrokeWidth(Math.max(1f, dp(1)));
                canvas.drawLine(x, rulerHeight, x, h, linePaint);
            }
            guide += 30L * 60000L;
            gi++;
        }

        for (int i = firstRow; i <= lastRow; i++) {
            Row row = rows.get(i);
            float y0 = rulerHeight + i * rowHeight - sy;
            float y1 = y0 + rowHeight;
            if (y1 < rulerHeight - 1 || y0 > h + 1) continue;

            if (row.programs == null) {
                subPaint.setColor(palette.muted);
                subPaint.setTextSize(sp(11f));
                canvas.drawText(row.loading ? "Loading guide\u2026" : "", channelCol + dp(10), y0 + rowHeight * 0.56f, subPaint);
                continue;
            }
            if (row.programs.isEmpty()) {
                subPaint.setColor(palette.muted);
                subPaint.setTextSize(sp(11f));
                canvas.drawText("No schedule for this day", channelCol + dp(10), y0 + rowHeight * 0.56f, subPaint);
                continue;
            }
            for (EpgRepository.Program p : row.programs) {
                if (p.end <= dayStart || p.start >= dayEnd) continue;
                long visStart = Math.max(p.start, dayStart);
                long visEnd = Math.min(p.end, dayEnd);
                float x0 = channelCol + (visStart - dayStart) / 60000f * pxPerMinute - sx;
                float x1 = channelCol + (visEnd - dayStart) / 60000f * pxPerMinute - sx;
                if (x1 <= channelCol + 1 || x0 >= w - 1) continue;
                rect.set(Math.max(x0, channelCol) + dp(1.5f), y0 + dp(4), x1 - dp(1.5f), y1 - dp(4));
                if (rect.right - rect.left < dp(2)) continue;
                boolean live = now >= p.start && now < p.end;
                boolean sel = isSelected(row, i, p);
                blockPaint.setColor(sel ? COLOR_SELECTED : (live ? liveBg : blockBg));
                canvas.drawRoundRect(rect, radius, radius, blockPaint);
                if (rect.right - rect.left > dp(18)) {
                    String title = p.title == null || p.title.isEmpty() ? "Programme" : p.title;
                    titlePaint.setColor(sel ? Color.WHITE : textColor);
                    titlePaint.setTextSize(sp(11.5f));
                    Paint.FontMetrics fm = titlePaint.getFontMetrics();
                    float tx = rect.left + dp(8);
                    int save = canvas.save();
                    canvas.clipRect(rect.left + dp(4), rect.top, rect.right - dp(3), rect.bottom);
                    if (sel || live) {
                        float ty = rect.top + rect.height() * 0.40f - (fm.ascent + fm.descent) / 2f;
                        canvas.drawText(title, tx, ty, titlePaint);
                        subPaint.setColor(sel ? 0xD9FFFFFF : timeColor);
                        subPaint.setTextSize(sp(8.4f));
                        Paint.FontMetrics sf = subPaint.getFontMetrics();
                        float subY = rect.top + rect.height() * 0.76f - (sf.ascent + sf.descent) / 2f;
                        canvas.drawText(EpgRepository.fmtTime(p.start) + " \u2013 " + EpgRepository.fmtTime(p.end), tx, subY, subPaint);
                    } else {
                        float ty = rect.centerY() - (fm.ascent + fm.descent) / 2f;
                        canvas.drawText(title, tx, ty, titlePaint);
                    }
                    canvas.restoreToCount(save);
                }
            }
        }
        canvas.restore();

        // ---- channel column (fixed horizontally, scrolls vertically) ----
        canvas.save();
        canvas.clipRect(0, rulerHeight, channelCol, h);
        for (int i = firstRow; i <= lastRow; i++) {
            Row row = rows.get(i);
            float y0 = rulerHeight + i * rowHeight - sy;
            float y1 = y0 + rowHeight;
            if (y1 < rulerHeight - 1 || y0 > h + 1) continue;
            int save = canvas.save();
            canvas.clipRect(0, Math.max(rulerHeight, y0), channelCol, Math.min(h, y1));
            drawChannelCell(canvas, row, i, y0);
            canvas.restoreToCount(save);
        }
        canvas.restore();

        // ---- now line across timeline ----
        boolean nowInDay = now >= dayStart && now < dayEnd;
        float nx = 0f;
        if (nowInDay) {
            nx = channelCol + (now - dayStart) / 60000f * pxPerMinute - sx;
            if (nx >= channelCol && nx <= w) {
                canvas.save();
                canvas.clipRect(channelCol, rulerHeight, w, h);
                canvas.drawLine(nx, rulerHeight, nx, h, nowPaint);
                canvas.restore();
            }
        }

        // ---- transparent ruler: today label, 30-min ticks and labels, now marker ----
        canvas.save();
        canvas.clipRect(0, 0, w, rulerHeight);
        canvas.drawText(dayLabel, dp(7), rulerHeight * 0.64f, cornerTextPaint);
        canvas.clipRect(channelCol, 0, w, rulerHeight);
        long tick = dayStart;
        float lastLabelRight = channelCol - dp(600);
        while (tick < dayEnd) {
            float x = channelCol + (tick - dayStart) / 60000f * pxPerMinute - sx;
            if (x >= channelCol - dp(2) && x <= w + dp(2)) {
                linePaint.setColor(darkTheme ? 0x55FFFFFF : palette.hair);
                linePaint.setAlpha(darkTheme ? 0x66 : 0xCC);
                linePaint.setStrokeWidth(Math.max(1f, dp(1)));
                canvas.drawLine(x, rulerHeight - dp(10), x, rulerHeight - dp(3), linePaint);
            }
            if (x >= channelCol - dp(60) && x <= w) {
                String label = timeFmt.format(new Date(tick));
                float tw = rulerTextPaint.measureText(label);
                float lx = x + dp(7);
                if (lx > channelCol + dp(2) && lx > lastLabelRight + dp(12) && lx + tw < w - dp(2)) {
                    canvas.drawText(label, lx, rulerHeight * 0.64f, rulerTextPaint);
                    lastLabelRight = lx + tw;
                }
            }
            tick += 30L * 60000L;
        }
        if (nowInDay && nx >= channelCol - dp(24) && nx <= w + dp(24)) {
            // Live NOW clock pill: HH:mm directly above the now marker.
            String nowLabel = clockFmt.format(new Date(now));
            float tw = clockTextPaint.measureText(nowLabel);
            float cw = tw + dp(12), ch = dp(16);
            float cx = Math.max(channelCol + dp(2), Math.min(w - cw - dp(2), nx - cw / 2f));
            float cy = dp(2);
            rect.set(cx, cy, cx + cw, cy + ch);
            canvas.drawRoundRect(rect, ch / 2f, ch / 2f, clockBgPaint);
            Paint.FontMetrics cf = clockTextPaint.getFontMetrics();
            canvas.drawText(nowLabel, cx + cw / 2f, cy + ch / 2f - (cf.ascent + cf.descent) / 2f, clockTextPaint);
        }
        if (nowInDay && nx >= channelCol + dp(2) && nx <= w - dp(2)) {
            float half = dp(5f), top = rulerHeight - dp(9f);
            trianglePath.reset();
            trianglePath.moveTo(nx - half, top);
            trianglePath.lineTo(nx + half, top);
            trianglePath.lineTo(nx, rulerHeight);
            trianglePath.close();
            canvas.drawPath(trianglePath, trianglePaint);
        }
        canvas.restore();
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
        if (p != null) {
            selectedRow = rowIdx;
            selectedProgram = p;
            invalidate();
            listener.onProgramTap(row.channel, p);
        }
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (velocity == null) velocity = VelocityTracker.obtain();
        int action = e.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) scaling = false;
        // Pinch-to-zoom the timeline (1.2dp..12dp per minute) while keeping the
        // programme under the pinch focus anchored in place.
        scaleDetector.onTouchEvent(e);
        if (action == MotionEvent.ACTION_POINTER_DOWN) {
            scaling = true;
            dragging = false;
            velocity.clear();
            if (!scroller.isFinished()) scroller.abortAnimation();
            return true;
        }
        if (scaling || e.getPointerCount() > 1) {
            if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                scaling = false;
                dragging = false;
                recycleVelocity();
            }
            return true;
        }
        switch (action) {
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
        if (velocity != null) {
            velocity.recycle();
            velocity = null;
        }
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
