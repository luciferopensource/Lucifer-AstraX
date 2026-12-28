package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.MultiviewStore;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** Separate Sports Hub for the phone: live cricket / football / sports channels with Add to Multiview. */
public class SportsHubActivity extends BaseActivity {
    private static final Pattern SPORTS = Pattern.compile("(?i)((^| )(sport|sports|cricket|football|soccer|tennis|kabaddi|olympic|olympics|golf|hockey|badminton|wwe|wrestling|khel)( |$)|star sports|sony sports|sony ten|star select|espn|willow|eurosport|dd sports|sports18|ten sports|1sports|premier sports|fifa|nba|motogp|formula)");
    private LinearLayout list;
    private TextView countView, watchBtn;
    private final List<Channel> all = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        all.addAll(repo().channels());

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 6));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finish());
        bar.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView title = Ui.text(this, "\uD83C\uDFC6 Sports Hub", 19, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        titles.addView(title);
        countView = Ui.text(this, "Cricket, football & live sports \u00b7 add up to 2", 11, ui.accent2);
        titles.addView(countView);
        bar.addView(titles);
        watchBtn = Ui.chip(this, "Watch Multiview (0)", true, v -> openMultiview());
        watchBtn.setContentDescription("Watch Multiview");
        bar.addView(watchBtn);
        root.addView(bar);

        TextView hint = Ui.text(this, "Multiview plays two live channels together in landscape (audio on the highlighted tile). Add up to 2 sports channels here, or use \u201cAdd to Multiview\u201d from the TV Guide.", 12, ui.muted);
        hint.setPadding(Ui.dp(this, 16), Ui.dp(this, 2), Ui.dp(this, 16), Ui.dp(this, 8));
        hint.setLineSpacing(0f, 1.12f);
        root.addView(hint);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 28));
        scroll.addView(list, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
        Ui.applySystemBars(this);
        Ui.applyTypography(root);
        render();
    }

    @Override
    protected void onResume() {
        super.onResume();
        render();
    }

    private List<Channel> sportsChannels() {
        List<Channel> out = new ArrayList<>();
        List<Channel> ordered = ChannelMeta.visibleOrdered(all, prefs);
        for (Channel c : ordered) {
            if (c == null || ChannelMeta.isVod(c) || prefs.isHidden(c.id) || prefs.isChannelBlocked(c)) continue;
            String nm = c.name == null ? "" : c.name.toLowerCase(Locale.ROOT);
            if (nm.matches("^(test|demo|sample)(\\d|\\b).*")) continue;
            String nowTitle = "";
            try { EpgRepository.Program n = EpgRepository.freeNow(c); if (n != null && n.title != null) nowTitle = n.title; } catch (Exception ignored) { }
            String hay = (c.name == null ? "" : c.name) + "   " + nowTitle;
            if (SPORTS.matcher(hay).find()) out.add(c);
        }
        final List<Channel> base = new ArrayList<>(out);
        Collections.sort(out, (a, b) -> {
            int as = score(a), bs = score(b);
            if (as != bs) return bs - as;
            return Integer.compare(base.indexOf(a), base.indexOf(b));
        });
        return out;
    }

    private int score(Channel c) {
        String now = "";
        try { EpgRepository.Program n = EpgRepository.freeNow(c); if (n != null && n.title != null) now = n.title; } catch (Exception ignored) { }
        String hay = ((c.name == null ? "" : c.name) + " " + now).toLowerCase(Locale.ROOT);
        int s = 0;
        if (hay.contains("cricket")) s += 100;
        if (hay.contains("star sports") || hay.contains("sony sports") || hay.contains("star select")) s += 60;
        if (hay.contains("football") || hay.contains("soccer") || hay.contains("fifa")) s += 40;
        if (hay.contains("sports") || hay.contains("sport")) s += 20;
        if (c.hd) s += 2;
        return s;
    }

    private void render() {
        if (list == null) return;
        list.removeAllViews();
        int n = MultiviewStore.ids(this).size();
        countView.setText(n + " of " + MultiviewStore.MAX + " selected \u00b7 cricket, football & live sports");
        watchBtn.setText("Watch Multiview (" + n + ")");
        List<Channel> sports = sportsChannels();
        if (sports.isEmpty()) {
            TextView empty = Ui.text(this, "No sports channels found. Check your sources or language filters.", 14, ui.muted);
            empty.setPadding(Ui.dp(this, 8), Ui.dp(this, 20), Ui.dp(this, 8), Ui.dp(this, 20));
            list.addView(empty);
            return;
        }
        int shown = Math.min(sports.size(), 80);
        for (int i = 0; i < shown; i++) {
            final Channel c = sports.get(i);
            boolean added = MultiviewStore.contains(this, c.id);
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 10));
            row.setBackground(Ui.surface(this, Ui.dp(this, 14)));
            LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            rlp.setMargins(0, 0, 0, Ui.dp(this, 7));

            LinearLayout info = new LinearLayout(this);
            info.setOrientation(LinearLayout.VERTICAL);
            info.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            TextView nm = Ui.text(this, c.name, 15, ui.text);
            nm.setTypeface(nm.getTypeface(), Typeface.BOLD);
            nm.setMaxLines(1);
            nm.setEllipsize(android.text.TextUtils.TruncateAt.END);
            info.addView(nm);
            String now = "";
            try { EpgRepository.Program pr = EpgRepository.freeNow(c); if (pr != null && pr.title != null) now = pr.title; } catch (Exception ignored) { }
            TextView sub = Ui.text(this, (now.isEmpty() ? "Live sports" : now) + "  \u00b7  " + (c.hd ? "HD" : "SD") + (added ? "  \u00b7  In Multiview" : ""), 11, added ? ui.accent2 : ui.muted);
            sub.setMaxLines(1);
            sub.setEllipsize(android.text.TextUtils.TruncateAt.END);
            sub.setPadding(0, Ui.dp(this, 2), 0, 0);
            info.addView(sub);
            row.addView(info);

            TextView btn = Ui.chip(this, added ? "Remove" : "\uFF0B Add", added, v -> {
                if (MultiviewStore.contains(SportsHubActivity.this, c.id)) {
                    MultiviewStore.remove(SportsHubActivity.this, c.id);
                    Ui.toast(SportsHubActivity.this, "Removed " + c.name + " from Multiview");
                } else {
                    int res = MultiviewStore.add(SportsHubActivity.this, c);
                    if (res == 1) {
                        Ui.toast(SportsHubActivity.this, "Added " + c.name + " to Multiview");
                    } else if (res == 0) {
                        Ui.toast(SportsHubActivity.this, c.name + " is already in Multiview");
                    } else {
                        Ui.toast(SportsHubActivity.this, "Phone Multiview holds 2 channels \u2014 tap Remove on one first");
                    }
                }
                render();
            });
            btn.setContentDescription((added ? "Remove " : "Add ") + c.name + (added ? " from Multiview" : " to Multiview"));
            LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            blp.leftMargin = Ui.dp(this, 10);
            row.addView(btn, blp);
            list.addView(row, rlp);
        }
        if (sports.size() > shown) {
            TextView more = Ui.text(this, "Showing first " + shown + " of " + sports.size() + " sports channels.", 11, ui.muted);
            more.setPadding(Ui.dp(this, 6), Ui.dp(this, 6), Ui.dp(this, 6), 0);
            list.addView(more);
        }
    }

    private void openMultiview() {
        if (MultiviewStore.ids(this).isEmpty()) {
            Ui.toast(this, "Add at least one sports channel first");
            return;
        }
        try { startActivity(new Intent(this, MultiviewActivity.class)); }
        catch (Exception e) { Ui.toast(this, "Could not open Multiview"); }
    }
}
