package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.bumptech.glide.Glide;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.Prefs;

import java.util.List;

/** Persistent preview panel used on tablets/landscape. */
public final class PreviewPane extends LinearLayout {
    public interface Listener {
        void onWatch(Channel channel, List<Channel> list);
        void onFavourite(Channel channel);
    }

    private final Prefs prefs;
    private final Listener listener;
    private Channel channel;
    private List<Channel> list;
    private LinearLayout body;

    public PreviewPane(Context c, Prefs prefs, Listener listener) {
        super(c);
        this.prefs = prefs;
        this.listener = listener;
        setOrientation(VERTICAL);
        setPadding(Ui.dp(c, 14), Ui.dp(c, 14), Ui.dp(c, 14), Ui.dp(c, 14));
        Ui.Palette p = Ui.palette(c);
        setBackground(Ui.rounded(p.surface, Ui.dp(c, 18)));
        body = new LinearLayout(c);
        body.setOrientation(VERTICAL);
        addView(body, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        showEmpty();
    }

    private void showEmpty() {
        body.removeAllViews();
        Ui.Palette p = Ui.palette(getContext());
        TextView t = Ui.text(getContext(), "Select a channel to preview", 14, p.muted);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, Ui.dp(getContext(), 36), 0, 0);
        body.addView(t);
    }

    public void bind(Channel c, List<Channel> list) {
        this.channel = c;
        this.list = list;
        Context ctx = getContext();
        Ui.Palette p = Ui.palette(ctx);
        body.removeAllViews();
        ImageView logo = new ImageView(ctx);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setBackground(Ui.rounded(0xFF11151D, Ui.dp(ctx, 16)));
        int s = Ui.dp(ctx, 120);
        body.addView(logo, new LinearLayout.LayoutParams(s, s));
        Glide.with(ctx).load(c.logo.isEmpty() ? null : c.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(logo);

        TextView live = Ui.text(ctx, "LIVE", 9, Color.WHITE);
        live.setTypeface(live.getTypeface(), Typeface.BOLD);
        live.setGravity(Gravity.CENTER);
        live.setBackgroundResource(R.drawable.live_bg);
        live.setPadding(Ui.dp(ctx, 7), Ui.dp(ctx, 3), Ui.dp(ctx, 7), Ui.dp(ctx, 3));
        LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        llp.topMargin = Ui.dp(ctx, 12);
        body.addView(live, llp);

        TextView title = Ui.text(ctx, c.name, 21, p.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        title.setPadding(0, Ui.dp(ctx, 10), 0, 0);
        body.addView(title);
        TextView meta = Ui.text(ctx, c.meta(), 13, p.text2);
        meta.setPadding(0, Ui.dp(ctx, 6), 0, 0);
        body.addView(meta);
        if (!c.memberLabel().isEmpty()) {
            TextView member = Ui.text(ctx, c.memberLabel(), 12, p.accent);
            member.setPadding(0, Ui.dp(ctx, 4), 0, 0);
            body.addView(member);
        }
        TextView desc = Ui.text(ctx, com.luciferopensource.iptv.data.JioRepository.isJioId(c.id)
                ? "Streamed live from your signed-in Jio account. The original logo and classification are kept."
                : "Stream from the configured StreamBox catalogue. The original logo and classification are kept.", 12, p.muted);
        desc.setPadding(0, Ui.dp(ctx, 12), 0, Ui.dp(ctx, 14));
        body.addView(desc);

        TextView watch = Ui.text(ctx, "▶  Watch", 14, Color.WHITE);
        watch.setTypeface(watch.getTypeface(), Typeface.BOLD);
        watch.setGravity(Gravity.CENTER);
        watch.setBackground(Ui.rounded(p.accent, Ui.dp(ctx, 14)));
        watch.setOnClickListener(v -> { if (listener != null) listener.onWatch(channel, list); });
        body.addView(watch, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(ctx, 48)));

        TextView fav = Ui.text(ctx, prefs.isFavourite(c.id) ? "★  Remove favourite" : "☆  Add favourite", 14, p.text);
        fav.setGravity(Gravity.CENTER);
        fav.setBackground(Ui.rounded(p.surface2, Ui.dp(ctx, 14)));
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(ctx, 48));
        flp.topMargin = Ui.dp(ctx, 8);
        fav.setOnClickListener(v -> {
            if (listener != null) listener.onFavourite(channel);
            fav.setText(prefs.isFavourite(channel.id) ? "★  Remove favourite" : "☆  Add favourite");
        });
        body.addView(fav, flp);
        Ui.applyTypography(body);
    }
}
