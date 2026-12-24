package com.luciferopensource.iptv.ui;

import android.view.ViewGroup;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.Prefs;

import java.util.ArrayList;
import java.util.List;

/** Horizontal Home carousel. */
public final class ChannelRowAdapter extends RecyclerView.Adapter<ChannelRowAdapter.VH> {
    private final Listener listener;
    private final Prefs prefs;
    private final int widthDp;
    private List<Channel> items = new ArrayList<>();

    public interface Listener {
        void onOpen(Channel c);
        void onFavourite(Channel c);
    }

    public ChannelRowAdapter(Listener listener, Prefs prefs, int widthDp) {
        this.listener = listener;
        this.prefs = prefs;
        this.widthDp = widthDp;
        setHasStableIds(true);
    }

    public void setItems(List<Channel> next) {
        items = next == null ? new ArrayList<>() : next;
        notifyDataSetChanged();
    }

    @Override public long getItemId(int position) { return items.get(position).id.hashCode(); }
    @Override public int getItemCount() { return items.size(); }

    @NonNull
    @Override
    public VH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        ChannelCardView card = new ChannelCardView(parent.getContext());
        int w = Ui.dp(parent.getContext(), widthDp);
        RecyclerView.LayoutParams lp = new RecyclerView.LayoutParams(w, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, Ui.dp(parent.getContext(), 10), 0);
        card.setLayoutParams(lp);
        return new VH(card);
    }

    @Override
    public void onBindViewHolder(@NonNull VH holder, int position) {
        final Channel c = items.get(position);
        holder.card.bind(c, prefs, new ChannelCardView.Listener() {
            @Override public void onOpen(Channel channel) { listener.onOpen(channel); }
            @Override public void onFavourite(Channel channel) { listener.onFavourite(channel); }
        });
    }

    static final class VH extends RecyclerView.ViewHolder {
        final ChannelCardView card;
        VH(ChannelCardView card) { super(card); this.card = card; }
    }
}
