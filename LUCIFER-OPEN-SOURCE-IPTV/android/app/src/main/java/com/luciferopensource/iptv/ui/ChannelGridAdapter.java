package com.luciferopensource.iptv.ui;

import android.view.ViewGroup;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.DiffUtil;
import androidx.recyclerview.widget.ListAdapter;
import androidx.recyclerview.widget.RecyclerView;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.Prefs;

public final class ChannelGridAdapter extends ListAdapter<Channel, ChannelGridAdapter.VH> {
    public interface Listener {
        void onOpen(Channel channel);
        void onFavourite(Channel channel);
    }

    private final Listener listener;
    private final Prefs prefs;
    private final boolean longPressFavourite;

    public ChannelGridAdapter(Listener listener, Prefs prefs) {
        this(listener, prefs, true);
    }

    public ChannelGridAdapter(Listener listener, Prefs prefs, boolean longPressFavourite) {
        super(DIFF);
        this.listener = listener;
        this.prefs = prefs;
        this.longPressFavourite = longPressFavourite;
        setHasStableIds(true);
    }

    @Override
    public long getItemId(int position) {
        return getItem(position).id.hashCode();
    }

    @NonNull
    @Override
    public VH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        ChannelCardView card = new ChannelCardView(parent.getContext());
        card.setLayoutParams(new RecyclerView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return new VH(card);
    }

    @Override
    public void onBindViewHolder(@NonNull VH holder, int position) {
        Channel c = getItem(position);
        holder.card.bind(c, prefs, new ChannelCardView.Listener() {
            @Override public void onOpen(Channel channel) { listener.onOpen(channel); }
            @Override public void onFavourite(Channel channel) { listener.onFavourite(channel); }
        });
        if (!longPressFavourite) holder.card.setOnLongClickListener(null);
    }

    public void refreshFavourite(Channel c) {
        int pos = getCurrentList().indexOf(c);
        if (pos >= 0) notifyItemChanged(pos);
    }

    static final class VH extends RecyclerView.ViewHolder {
        final ChannelCardView card;
        VH(ChannelCardView card) { super(card); this.card = card; }
    }

    private static final DiffUtil.ItemCallback<Channel> DIFF = new DiffUtil.ItemCallback<Channel>() {
        @Override
        public boolean areItemsTheSame(@NonNull Channel a, @NonNull Channel b) {
            return a.id.equals(b.id);
        }
        @Override
        public boolean areContentsTheSame(@NonNull Channel a, @NonNull Channel b) {
            return a.id.equals(b.id) && a.name.equals(b.name) && a.logo.equals(b.logo)
                    && a.category.equals(b.category) && a.language.equals(b.language)
                    && a.sourceIds.equals(b.sourceIds);
        }
    };
}
