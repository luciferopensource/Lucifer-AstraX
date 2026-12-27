package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.bumptech.glide.Glide;
import com.google.android.material.card.MaterialCardView;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.Prefs;

/**
 * Phase 3 live card: clean tonal surface (no full-card gradient/glass overlay),
 * centred channel logo inside a quiet media panel, a progress ring around the logo
 * (live programme elapsed progress or saved VOD position), LIVE pill and brightness-aware text.
 */
public final class ChannelCardView extends MaterialCardView {
    public interface Listener {
        void onOpen(Channel channel);
        void onFavourite(Channel channel);
    }

    private final LinearLayout body;
    private final MediaFrame frame;
    private final ProgressRingView ring;
    private final ImageView logo;
    private final TextView live;
    private final TextView name;
    private final TextView meta;
    private final TextView programme;
    private final ImageView star;
    private Channel channel;

    public ChannelCardView(Context c) {
        super(c);
        setCardBackgroundColor(Color.TRANSPARENT);
        setRadius(Ui.dp(c, 18));
        setStrokeWidth(1);
        setStrokeColor(0x1FFFFFFF);
        setUseCompatPadding(false);
        setPreventCornerOverlap(false);

        body = new LinearLayout(c);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(Ui.dp(c, 10), Ui.dp(c, 10), Ui.dp(c, 10), Ui.dp(c, 10));

        frame = new MediaFrame(c);
        frame.setBackground(Ui.rounded(0xFF0B0D12, Ui.dp(c, 15)));

        // Quiet ring around the centred logo: live programme progress / VOD resume position.
        ring = new ProgressRingView(c);
        int rs = Ui.dp(c, 80);
        FrameLayout.LayoutParams rlp = new FrameLayout.LayoutParams(rs, rs);
        rlp.gravity = Gravity.CENTER;
        frame.addView(ring, rlp);

        logo = new ImageView(c);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setPadding(Ui.dp(c, 6), Ui.dp(c, 6), Ui.dp(c, 6), Ui.dp(c, 6));
        logo.setImageResource(R.drawable.logo_placeholder);
        int ls = Ui.dp(c, 56);
        FrameLayout.LayoutParams llp = new FrameLayout.LayoutParams(ls, ls);
        llp.gravity = Gravity.CENTER;
        frame.addView(logo, llp);

        live = new TextView(c);
        live.setText(R.string.live);
        live.setTextColor(Color.WHITE);
        live.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9);
        live.setTypeface(live.getTypeface(), Typeface.BOLD);
        live.setGravity(Gravity.CENTER);
        live.setBackgroundResource(R.drawable.live_bg);
        live.setPadding(Ui.dp(c, 7), 0, Ui.dp(c, 7), 0);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(c, 20));
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.setMargins(Ui.dp(c, 6), Ui.dp(c, 6), 0, 0);
        frame.addView(live, lp);

        star = new ImageView(c);
        star.setImageResource(R.drawable.ic_star_filled);
        star.setColorFilter(0xFFF5B83D);
        star.setPadding(Ui.dp(c, 8), Ui.dp(c, 8), Ui.dp(c, 8), Ui.dp(c, 8));
        star.setBackground(Ui.selectable(c));
        FrameLayout.LayoutParams slp = new FrameLayout.LayoutParams(Ui.dp(c, 36), Ui.dp(c, 36));
        slp.gravity = Gravity.TOP | Gravity.END;
        slp.setMargins(0, Ui.dp(c, 2), Ui.dp(c, 2), 0);
        frame.addView(star, slp);
        body.addView(frame);

        name = new TextView(c);
        name.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        name.setMaxLines(2);
        name.setMinHeight(Ui.dp(c, 36));
        name.setEllipsize(TextUtils.TruncateAt.END);
        name.setPadding(0, Ui.dp(c, 8), 0, 0);
        body.addView(name);

        meta = new TextView(c);
        meta.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        meta.setMaxLines(1);
        meta.setMinHeight(Ui.dp(c, 18));
        meta.setEllipsize(TextUtils.TruncateAt.END);
        meta.setPadding(0, Ui.dp(c, 2), 0, 0);
        body.addView(meta);

        programme = new TextView(c);
        programme.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        programme.setTypeface(programme.getTypeface(), Typeface.BOLD);
        programme.setMaxLines(1);
        programme.setEllipsize(TextUtils.TruncateAt.END);
        programme.setPadding(0, Ui.dp(c, 2), 0, 0);
        programme.setVisibility(android.view.View.GONE);
        body.addView(programme);

        addView(body, new LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setClickable(true);
        setFocusable(true);
    }

    public void bind(Channel c, Prefs prefs, Listener listener) {
        channel = c;
        Context ctx = getContext();
        Ui.Palette p = Ui.palette(ctx);
        boolean light = prefs.isLight();
        body.setBackground(Ui.rounded(Ui.blend(p.surface, p.accent, light ? 0.05f : 0.09f), Ui.dp(ctx, 18)));
        setStrokeColor(light ? 0x1611151D : 0x1FFFFFFF);
        frame.setBackground(Ui.rounded(light ? 0xFFEDF1F8 : 0xFF0A0C11, Ui.dp(ctx, 15)));
        name.setTextColor(p.text);
        meta.setTextColor(p.text2);
        programme.setTextColor(light ? p.accent : p.accent2);
        name.setText(c.name);
        meta.setText(c.meta());
        boolean favNow = prefs.isFavourite(c.id);
        star.setVisibility(favNow ? android.view.View.VISIBLE : android.view.View.GONE);
        star.setContentDescription(favNow ? "Remove " + c.name + " from favourites" : "Add " + c.name + " to favourites");
        Glide.with(logo).load(c.logo.isEmpty() ? null : c.logo)
                .placeholder(R.drawable.logo_placeholder)
                .error(R.drawable.logo_placeholder)
                .fitCenter()
                .into(logo);
        star.setOnClickListener(v -> {
            Ui.haptic(v);
            if (listener != null) listener.onFavourite(c);
        });
        setOnClickListener(v -> {
            Ui.haptic(v);
            if (listener != null) listener.onOpen(c);
        });
        setOnLongClickListener(v -> {
            Ui.haptic(v);
            if (listener != null) listener.onFavourite(c);
            return true;
        });
        setContentDescription(c.name + ", " + c.meta() + (prefs.isKidsProfile() ? ", kids approved" : ""));
        refreshProgramme(prefs, p);
        EpgRepository.ensureFree(ctx.getApplicationContext(), () -> post(() -> {
            if (channel == c) refreshProgramme(prefs, Ui.palette(ctx));
        }));
        Ui.applyTypography(this);
    }

    private void refreshProgramme(Prefs prefs, Ui.Palette p) {
        if (channel == null) return;
        Context ctx = getContext();
        boolean light = prefs.isLight();
        int track = light ? 0x2A11151D : 0x4DFFFFFF;
        org.json.JSONObject vp = prefs.vodProgressFor(channel.id);
        if (vp != null) {
            long pos = vp.optLong("p", 0L), dur = Math.max(1L, vp.optLong("d", 1L));
            float frac = Math.max(0f, Math.min(1f, pos / (float) dur));
            ring.setRing(frac, track, p.accent, true);
            live.setText("\u21BB CONTINUE");
            live.setPadding(Ui.dp(ctx, 7), 0, Ui.dp(ctx, 7), 0);
            live.setBackground(Ui.rounded(p.accent, Ui.dp(ctx, 6)));
            programme.setVisibility(android.view.View.GONE);
            setContentDescription(channel.name + ", Continue watching " + Math.round(frac * 100f) + "%, " + channel.meta());
            return;
        }
        if (!channel.vod && !channel.isVodLike()) {
            EpgRepository.Program now = EpgRepository.freeNow(channel);
            if (now != null && now.title != null && !now.title.isEmpty() && now.end > now.start) {
                long t = System.currentTimeMillis();
                float frac = Math.max(0f, Math.min(1f, (t - now.start) / (float) (now.end - now.start)));
                ring.setRing(frac, track, light ? p.accent : p.accent2, true);
                String text = "Now: " + now.title;
                if (!text.contentEquals(programme.getText())) programme.setText(text);
                programme.setVisibility(android.view.View.VISIBLE);
                setContentDescription(channel.name + ", Now: " + now.title + ", " + channel.meta());
                live.setText(R.string.live);
                live.setBackgroundResource(R.drawable.live_bg);
                live.setPadding(Ui.dp(ctx, 7), 0, Ui.dp(ctx, 7), 0);
                return;
            }
        }
        ring.hideRing();
        programme.setVisibility(android.view.View.GONE);
        live.setText(R.string.live);
        live.setBackgroundResource(R.drawable.live_bg);
        live.setPadding(Ui.dp(ctx, 7), 0, Ui.dp(ctx, 7), 0);
    }

    public Channel channel() { return channel; }

    /** Fixed-height clean media panel (logo + ring) so cards line up at every column width. */
    private static final class MediaFrame extends FrameLayout {
        MediaFrame(Context c) { super(c); }

        @Override
        protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
            int height = Ui.dp(getContext(), 92);
            super.onMeasure(widthMeasureSpec, MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY));
        }
    }
}
