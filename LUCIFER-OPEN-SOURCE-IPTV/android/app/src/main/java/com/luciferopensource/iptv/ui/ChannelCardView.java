package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Color;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import com.bumptech.glide.Glide;
import com.google.android.material.card.MaterialCardView;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.Prefs;

/** Reusable channel card, preserving the original logo and the TV card language. */
public final class ChannelCardView extends MaterialCardView {
    public interface Listener {
        void onOpen(Channel channel);
        void onFavourite(Channel channel);
    }

    private final LinearLayout body;
    private final ImageView logo;
    private final TextView live;
    private final TextView name;
    private final TextView meta;
    private final TextView programme;
    private final ImageView star;
    private final ProgressBar vodBar;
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
        body.setPadding(Ui.dp(c, 12), Ui.dp(c, 12), Ui.dp(c, 12), Ui.dp(c, 12));

        MediaFrame frame = new MediaFrame(c);
        frame.setBackground(Ui.rounded(0xFF11151D, Ui.dp(c, 13)));

        logo = new ImageView(c);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setPadding(Ui.dp(c, 10), Ui.dp(c, 10), Ui.dp(c, 10), Ui.dp(c, 10));
        logo.setImageResource(R.drawable.logo_placeholder);
        frame.addView(logo, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        live = new TextView(c);
        live.setText(R.string.live);
        live.setTextColor(Color.WHITE);
        live.setTextSize(TypedValue.COMPLEX_UNIT_SP, 9);
        live.setTypeface(live.getTypeface(), android.graphics.Typeface.BOLD);
        live.setGravity(Gravity.CENTER);
        live.setBackgroundResource(R.drawable.live_bg);
        live.setPadding(Ui.dp(c, 8), 0, Ui.dp(c, 8), 0);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(c, 22));
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.setMargins(Ui.dp(c, 8), Ui.dp(c, 8), 0, 0);
        frame.addView(live, lp);

        star = new ImageView(c);
        star.setImageResource(R.drawable.ic_star_filled);
        star.setColorFilter(0xFFF5B83D);
        star.setPadding(Ui.dp(c, 9), Ui.dp(c, 9), Ui.dp(c, 9), Ui.dp(c, 9));
        star.setBackground(Ui.selectable(c));
        FrameLayout.LayoutParams slp = new FrameLayout.LayoutParams(
                Ui.dp(c, 40), Ui.dp(c, 40));
        slp.gravity = Gravity.TOP | Gravity.END;
        slp.setMargins(0, Ui.dp(c, 2), Ui.dp(c, 2), 0);
        frame.addView(star, slp);

        vodBar = new ProgressBar(c, null, android.R.attr.progressBarStyleHorizontal);
        vodBar.setMax(1000);
        vodBar.setProgressTintList(Ui.tint(0xFF38E8FF));
        vodBar.setProgressBackgroundTintList(Ui.tint(0x33FFFFFF));
        FrameLayout.LayoutParams vlp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(c, 4));
        vlp.gravity = Gravity.BOTTOM;
        frame.addView(vodBar, vlp);
        body.addView(frame);

        name = new TextView(c);
        name.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        name.setTextColor(Color.WHITE);
        name.setTypeface(name.getTypeface(), android.graphics.Typeface.BOLD);
        name.setMaxLines(2);
        name.setMinHeight(Ui.dp(c, 38));
        name.setEllipsize(TextUtils.TruncateAt.END);
        name.setPadding(0, Ui.dp(c, 9), 0, 0);
        body.addView(name);

        meta = new TextView(c);
        meta.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        meta.setTextColor(0xFFD4DAE5);
        meta.setMaxLines(2);
        meta.setMinHeight(Ui.dp(c, 30));
        meta.setEllipsize(TextUtils.TruncateAt.END);
        meta.setPadding(0, Ui.dp(c, 3), 0, 0);
        body.addView(meta);

        programme = new TextView(c);
        programme.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        programme.setTextColor(0xFF9FE7FF);
        programme.setTypeface(programme.getTypeface(), android.graphics.Typeface.BOLD);
        programme.setMaxLines(1);
        programme.setEllipsize(TextUtils.TruncateAt.END);
        programme.setPadding(0, Ui.dp(c, 2), 0, 0);
        programme.setVisibility(View.GONE);
        body.addView(programme);

        body.setBackground(Ui.cardGradient(c, "channel"));
        addView(body, new LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setClickable(true);
        setFocusable(true);
    }

    public void bind(Channel c, Prefs prefs, Listener listener) {
        channel = c;
        body.setBackground(Ui.cardGradient(getContext(), c.name));
        setStrokeColor(prefs.isLight() ? 0x1411151D : 0x1FFFFFFF);
        name.setText(c.name);
        meta.setText(c.meta());
        org.json.JSONObject vp = prefs.vodProgressFor(c.id);
        if (vp != null) {
            long pos = vp.optLong("p", 0L), dur = Math.max(1L, vp.optLong("d", 1L));
            vodBar.setProgress((int) Math.max(0, Math.min(1000, pos * 1000 / dur)));
            vodBar.setVisibility(View.VISIBLE);
            live.setText("CONTINUE");
        } else {
            vodBar.setVisibility(View.GONE);
            live.setText(R.string.live);
        }
        Glide.with(logo).load(c.logo.isEmpty() ? null : c.logo)
                .placeholder(R.drawable.logo_placeholder)
                .error(R.drawable.logo_placeholder)
                .fitCenter()
                .into(logo);
        star.setVisibility(prefs.isFavourite(c.id) ? View.VISIBLE : View.GONE);
        star.setOnClickListener(v -> { if (listener != null) listener.onFavourite(c); });
        setOnClickListener(v -> { if (listener != null) listener.onOpen(c); });
        setOnLongClickListener(v -> {
            if (listener != null) listener.onFavourite(c);
            return true;
        });
        setContentDescription(c.name + ", " + c.meta());
        refreshProgramme();
        EpgRepository.ensureFree(getContext().getApplicationContext(), () -> post(() -> { if (channel == c) refreshProgramme(); }));
        Ui.applyTypography(this);
    }

    private void refreshProgramme() {
        if (channel == null || channel.vod || channel.isVodLike()) {
            programme.setVisibility(View.GONE);
            return;
        }
        EpgRepository.Program p = EpgRepository.freeNow(channel);
        if (p == null || p.title == null || p.title.isEmpty()) {
            programme.setVisibility(View.GONE);
            return;
        }
        String text = "Now: " + p.title;
        if (!text.contentEquals(programme.getText())) programme.setText(text);
        programme.setVisibility(View.VISIBLE);
        setContentDescription(channel.name + ", Now: " + p.title + ", " + channel.meta());
    }

    public Channel channel() { return channel; }

    /** 16:9 media area so logos stay balanced at every column width. */
    private static final class MediaFrame extends FrameLayout {
        MediaFrame(Context c) { super(c); }

        @Override
        protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
            int width = MeasureSpec.getSize(widthMeasureSpec);
            int height = Math.round(width * 9f / 16f);
            super.onMeasure(widthMeasureSpec,
                    MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY));
        }
    }
}
