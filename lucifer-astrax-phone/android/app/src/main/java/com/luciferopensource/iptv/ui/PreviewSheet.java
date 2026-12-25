package com.luciferopensource.iptv.ui;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.bumptech.glide.Glide;
import com.google.android.material.bottomsheet.BottomSheetDialog;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.Prefs;

import java.util.List;

public final class PreviewSheet {
    public interface Listener {
        void onWatch(Channel channel, List<Channel> list);
        void onFavourite(Channel channel);
        default void onHide(Channel channel) {}
        default void onFolder(Channel channel) {}
    }

    private final Context context;
    private final Prefs prefs;
    private final Channel channel;
    private final List<Channel> list;
    private final Listener listener;

    public PreviewSheet(Context context, Prefs prefs, Channel channel, List<Channel> list, Listener listener) {
        this.context = context;
        this.prefs = prefs;
        this.channel = channel;
        this.list = list;
        this.listener = listener;
    }

    public void show() {
        Ui.Palette p = Ui.palette(context);
        BottomSheetDialog dialog = new BottomSheetDialog(context);
        LinearLayout root = new LinearLayout(context);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(Ui.dp(context, 20), Ui.dp(context, 16), Ui.dp(context, 20), Ui.dp(context, 22));
        root.setBackground(Ui.panelSurface(context, Ui.dp(context, 22)));
        root.setClickable(true);

        LinearLayout top = new LinearLayout(context);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        ImageView logo = new ImageView(context);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        logo.setBackground(Ui.rounded(0xFF11151D, Ui.dp(context, 14)));
        int ls = Ui.dp(context, 76);
        top.addView(logo, new LinearLayout.LayoutParams(ls, ls));
        Glide.with(context).load(channel.logo.isEmpty() ? null : channel.logo)
                .placeholder(R.drawable.logo_placeholder).error(R.drawable.logo_placeholder)
                .fitCenter().into(logo);

        LinearLayout titleBox = new LinearLayout(context);
        titleBox.setOrientation(LinearLayout.VERTICAL);
        titleBox.setPadding(Ui.dp(context, 14), 0, 0, 0);
        TextView name = Ui.text(context, channel.name, 20, p.text);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        TextView meta = Ui.text(context, channel.meta(), 13, p.text2);
        TextView members = Ui.text(context, channel.memberLabel(), 12, p.accent);
        titleBox.addView(name);
        titleBox.addView(meta);
        if (!channel.memberLabel().isEmpty()) titleBox.addView(members);
        top.addView(titleBox, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(top);

        TextView desc = Ui.text(context, (com.luciferopensource.iptv.data.ChannelMeta.isVod(channel)
                ? "VOD title" : "Channel") + " · " + com.luciferopensource.iptv.data.ChannelMeta.qualityOf(channel)
                + " · " + com.luciferopensource.iptv.data.ChannelMeta.countryOf(channel)
                + (com.luciferopensource.iptv.data.ChannelMeta.sourcesLabel(channel).isEmpty() ? "" : " · " + com.luciferopensource.iptv.data.ChannelMeta.sourcesLabel(channel))
                + ". Original logo and classification are preserved.", 13, p.text2);
        desc.setPadding(0, Ui.dp(context, 14), 0, Ui.dp(context, 14));
        root.addView(desc);

        LinearLayout actions = new LinearLayout(context);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        TextView watch = action(context, "Watch", p.accent, Color.WHITE);
        watch.setOnClickListener(v -> {
            dialog.dismiss();
            if (listener != null) listener.onWatch(channel, list);
        });
        actions.addView(watch, new LinearLayout.LayoutParams(0, Ui.dp(context, 50), 1f));
        TextView fav = action(context, prefs.isFavourite(channel.id) ? "Unfavourite" : "Favourite", p.surface2, p.text);
        fav.setOnClickListener(v -> {
            if (listener != null) listener.onFavourite(channel);
            fav.setText(prefs.isFavourite(channel.id) ? "Unfavourite" : "Favourite");
            fav.setBackground(Ui.rounded(p.surface2, Ui.dp(context, 14)));
        });
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(0, Ui.dp(context, 50), 1f);
        flp.setMargins(Ui.dp(context, 8), 0, 0, 0);
        actions.addView(fav, flp);
        TextView hide = action(context, "Hide", p.surface2, p.text2);
        hide.setOnClickListener(v -> {
            dialog.dismiss();
            if (listener != null) listener.onHide(channel);
        });
        LinearLayout.LayoutParams hlp = new LinearLayout.LayoutParams(0, Ui.dp(context, 50), 0.72f);
        hlp.setMargins(Ui.dp(context, 8), 0, 0, 0);
        actions.addView(hide, hlp);
        root.addView(actions);

        TextView later = action(context, prefs.isWatchLater(channel.id) ? "✓  In Watch later" : "+  Watch later", p.surface2, p.text);
        later.setOnClickListener(v -> {
            boolean added = prefs.toggleWatchLater(channel.id);
            later.setText(added ? "✓  In Watch later" : "+  Watch later");
            Ui.toast(context, added ? "Added to Watch later" : "Removed from Watch later");
        });
        LinearLayout.LayoutParams wlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(context, 46));
        wlp.topMargin = Ui.dp(context, 8);
        root.addView(later, wlp);

        dialog.setContentView(root);
        dialog.setOnShowListener(d -> {
            Ui.styleWindow(dialog.getWindow(), context);
            View sheet = dialog.findViewById(com.google.android.material.R.id.design_bottom_sheet);
            if (sheet != null) sheet.setBackgroundColor(Color.TRANSPARENT);
        });
        Ui.applyTypography(root);
        dialog.show();
    }

    private TextView action(Context c, String text, int bg, int fg) {
        TextView t = Ui.text(c, text, 14, fg);
        t.setGravity(Gravity.CENTER);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setBackground(Ui.rounded(bg, Ui.dp(c, 14)));
        t.setMinHeight(Ui.dp(c, 48));
        return t;
    }
}
