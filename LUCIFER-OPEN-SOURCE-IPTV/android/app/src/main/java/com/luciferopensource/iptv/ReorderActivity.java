package com.luciferopensource.iptv;

import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.ItemTouchHelper;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;

/** Manual channel order editor (drag or arrow buttons). */
public class ReorderActivity extends BaseActivity {
    private final List<Channel> items = new ArrayList<>();
    private Adapter adapter;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(Ui.dp(this, 12), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 8));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 6), 0, 0, 0);
        TextView title = Ui.text(this, "Reorder channels", 20, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Drag ≡ or use ↑ ↓. Order applies to Home rows, Browse, Search, Favourites, folders and groups.", 11, ui.muted);
        sub.setMaxLines(2);
        titles.addView(title);
        titles.addView(sub);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView reset = Ui.text(this, "Reset", 12, ui.text);
        reset.setTypeface(reset.getTypeface(), Typeface.BOLD);
        reset.setGravity(Gravity.CENTER);
        reset.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        reset.setMinHeight(Ui.dp(this, 38));
        reset.setBackground(Ui.surface(this, Ui.dp(this, 12)));
        reset.setOnClickListener(v -> {
            prefs.resetChannelOrder();
            load();
            Ui.toast(this, "Channel order reset");
        });
        header.addView(reset);
        root.addView(header);

        TextView note = Ui.text(this, "Only visible channels are listed. Hidden channels are managed from Favourites & Collections.", 11, ui.muted);
        note.setPadding(Ui.dp(this, 16), 0, Ui.dp(this, 16), Ui.dp(this, 6));
        root.addView(note);

        RecyclerView rv = new RecyclerView(this);
        rv.setLayoutManager(new LinearLayoutManager(this));
        rv.setClipToPadding(false);
        rv.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 24));
        adapter = new Adapter();
        rv.setAdapter(adapter);
        new ItemTouchHelper(new ItemTouchHelper.SimpleCallback(ItemTouchHelper.UP | ItemTouchHelper.DOWN, 0) {
            @Override public boolean onMove(@NonNull RecyclerView recyclerView, @NonNull RecyclerView.ViewHolder viewHolder, @NonNull RecyclerView.ViewHolder target) {
                int from = viewHolder.getAdapterPosition(), to = target.getAdapterPosition();
                if (from == RecyclerView.NO_POSITION || to == RecyclerView.NO_POSITION) return false;
                Channel c = items.remove(from);
                items.add(to, c);
                save();
                adapter.notifyItemMoved(from, to);
                return true;
            }
            @Override public void onSwiped(@NonNull RecyclerView.ViewHolder viewHolder, int direction) {}
            @Override public boolean isLongPressDragEnabled() { return true; }
        }).attachToRecyclerView(rv);
        root.addView(rv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        Ui.applySystemBars(this);
        load();
    }

    private void load() {
        items.clear();
        items.addAll(ChannelMeta.visibleOrdered(repo().channels(), prefs));
        if (adapter != null) adapter.notifyDataSetChanged();
    }

    private void save() {
        // Save the complete visible order so subsequent moves are stable.
        List<String> ids = new ArrayList<>();
        for (Channel c : items) ids.add(c.id);
        // Preserve hidden IDs at the tail if any were previously ranked.
        List<String> prev = prefs.channelOrder();
        for (String id : prev) if (!ids.contains(id) && prefs.isHidden(id)) ids.add(id);
        prefs.saveChannelOrder(ids);
    }

    private void move(int pos, int delta) {
        int to = pos + delta;
        if (pos < 0 || pos >= items.size() || to < 0 || to >= items.size()) return;
        Channel c = items.remove(pos);
        items.add(to, c);
        save();
        adapter.notifyDataSetChanged();
    }

    private final class Adapter extends RecyclerView.Adapter<Adapter.VH> {
        final class VH extends RecyclerView.ViewHolder {
            final TextView idx, name, meta, handle, up, down;
            VH(LinearLayout row, TextView idx, TextView name, TextView meta, TextView handle, TextView up, TextView down) {
                super(row); this.idx = idx; this.name = name; this.meta = meta; this.handle = handle; this.up = up; this.down = down;
            }
        }
        @NonNull @Override public VH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            LinearLayout row = new LinearLayout(parent.getContext());
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(Ui.dp(parent.getContext(), 12), Ui.dp(parent.getContext(), 10), Ui.dp(parent.getContext(), 8), Ui.dp(parent.getContext(), 10));
            row.setBackground(Ui.surface(parent.getContext(), Ui.dp(parent.getContext(), 14)));
            RecyclerView.LayoutParams lp = new RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(0, 0, 0, Ui.dp(parent.getContext(), 6));
            row.setLayoutParams(lp);
            TextView handle = Ui.text(parent.getContext(), "≡", 20, ui.muted);
            handle.setPadding(Ui.dp(parent.getContext(), 4), 0, Ui.dp(parent.getContext(), 10), 0);
            row.addView(handle);
            TextView idx = Ui.text(parent.getContext(), "1", 11, ui.muted);
            idx.setMinWidth(Ui.dp(parent.getContext(), 24));
            row.addView(idx);
            LinearLayout texts = new LinearLayout(parent.getContext());
            texts.setOrientation(LinearLayout.VERTICAL);
            texts.setPadding(Ui.dp(parent.getContext(), 4), 0, Ui.dp(parent.getContext(), 4), 0);
            TextView name = Ui.text(parent.getContext(), "", 14, ui.text);
            name.setTypeface(name.getTypeface(), Typeface.BOLD);
            name.setMaxLines(1);
            name.setEllipsize(android.text.TextUtils.TruncateAt.END);
            TextView meta = Ui.text(parent.getContext(), "", 11, ui.muted);
            meta.setMaxLines(1);
            meta.setEllipsize(android.text.TextUtils.TruncateAt.END);
            texts.addView(name); texts.addView(meta);
            row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            TextView up = Ui.text(parent.getContext(), "↑", 18, ui.text);
            up.setGravity(Gravity.CENTER);
            up.setMinWidth(Ui.dp(parent.getContext(), 38));
            up.setMinHeight(Ui.dp(parent.getContext(), 38));
            up.setBackground(Ui.selectable(parent.getContext()));
            row.addView(up);
            TextView down = Ui.text(parent.getContext(), "↓", 18, ui.text);
            down.setGravity(Gravity.CENTER);
            down.setMinWidth(Ui.dp(parent.getContext(), 38));
            down.setMinHeight(Ui.dp(parent.getContext(), 38));
            down.setBackground(Ui.selectable(parent.getContext()));
            row.addView(down);
            return new VH(row, idx, name, meta, handle, up, down);
        }
        @Override public void onBindViewHolder(@NonNull VH h, int position) {
            if (position < 0 || position >= items.size()) return;
            final Channel c = items.get(position);
            h.idx.setText(String.valueOf(position + 1));
            h.name.setText(c.name);
            h.meta.setText(c.category + " · " + c.language + " · " + ChannelMeta.countryOf(c) + " · " + ChannelMeta.qualityOf(c));
            h.up.setAlpha(position == 0 ? 0.25f : 1f);
            h.down.setAlpha(position == items.size() - 1 ? 0.25f : 1f);
            h.up.setOnClickListener(v -> move(h.getAdapterPosition(), -1));
            h.down.setOnClickListener(v -> move(h.getAdapterPosition(), 1));
            Ui.applyTypography(h.itemView);
        }
        @Override public int getItemCount() { return items.size(); }
    }
}
