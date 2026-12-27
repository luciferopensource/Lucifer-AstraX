package com.luciferopensource.iptv;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.luciferopensource.iptv.data.DvrRecorder;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.SafStore;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.Ui;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Download manager: active transfers with progress bar, speed, size, elapsed
 * time, time left and cancel; saved VOD downloads / DVR recordings; and the
 * save-location picker.
 *
 * Active cards are created once per job and updated in place on every tick so
 * buttons stay stable while the numbers tick (no view flicker, taps never miss).
 */
public class DvrActivity extends BaseActivity {
    private static final int REQ_STORAGE = 4412;
    private static final int REQ_TREE = 4413;
    private static final long POLL_MS = 800L;

    private static final class ActiveCard {
        DvrRecorder job;
        LinearLayout root;
        TextView state, meta, cancel;
        ProgressBar bar;
        boolean indetDone;
        int lastProgress = -1;
        int lastIndet = -1;
    }

    private LinearLayout content, activeSection, activeBox, filesBox;
    // Phase 4: Downloads | Recordings tabs
    private boolean downloadsTab = true;
    private TextView downloadsTabChip, recordingsTabChip;
    private TextView locationPath;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<String, long[]> rateTrack = new HashMap<>();
    private final Map<String, Double> speedTrack = new HashMap<>();
    private final Map<String, ActiveCard> cards = new LinkedHashMap<>();
    private String pendingLocation = null;
    private int lastActiveCount = 0;
    private Uri customTree = null;

    private final Runnable poll = new Runnable() {
        @Override public void run() {
            if (activeBox == null) return;
            List<DvrRecorder> active = DvrRecorder.activeJobs();
            renderActive(active);
            if (active.size() < lastActiveCount) {
                // A job finished / was cancelled: refresh the saved files list.
                renderFiles();
            }
            lastActiveCount = active.size();
            handler.postDelayed(this, POLL_MS);
        }
    };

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
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setPadding(Ui.dp(this, 6), 0, 0, 0);
        TextView title = Ui.text(this, "Downloads", 21, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Watch offline \u00b7 active transfers \u00b7 recordings & save location", 11, ui.muted);
        titles.addView(title);
        titles.addView(sub);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(header);

        // Phase 4: Downloads | Recordings tabs
        LinearLayout tabsRow = new LinearLayout(this);
        tabsRow.setOrientation(LinearLayout.HORIZONTAL);
        tabsRow.setGravity(Gravity.CENTER_VERTICAL);
        tabsRow.setPadding(Ui.dp(this, 12), Ui.dp(this, 0), Ui.dp(this, 12), Ui.dp(this, 8));
        downloadsTabChip = Ui.chip(this, "\u2193  Downloads", true, v -> selectTab(true));
        downloadsTabChip.setContentDescription("Downloads tab");
        recordingsTabChip = Ui.chip(this, "\u25CF  Recordings", false, v -> selectTab(false));
        recordingsTabChip.setContentDescription("Recordings tab");
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tlp.setMargins(0, 0, Ui.dp(this, 8), 0);
        tabsRow.addView(downloadsTabChip, tlp);
        tabsRow.addView(recordingsTabChip, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(tabsRow);

        ScrollView scroll = new ScrollView(this);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 80));

        // Save-location card
        LinearLayout loc = new LinearLayout(this);
        loc.setOrientation(LinearLayout.VERTICAL);
        loc.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
        loc.setBackground(Ui.surface(this, Ui.dp(this, 16)));
        TextView lt = Ui.text(this, "SAVE LOCATION", 10, ui.muted);
        lt.setLetterSpacing(0.1f);
        lt.setTypeface(lt.getTypeface(), Typeface.BOLD);
        locationPath = Ui.text(this, "", 12, ui.text);
        locationPath.setPadding(0, Ui.dp(this, 5), 0, Ui.dp(this, 4));
        locationPath.setLineSpacing(0, 1.12f);
        loc.addView(lt);
        loc.addView(locationPath);
        LinearLayout locRow = new LinearLayout(this);
        locRow.setOrientation(LinearLayout.HORIZONTAL);
        locRow.setPadding(0, Ui.dp(this, 6), 0, 0);
        TextView change = Ui.chip(this, "Change location", false, v -> chooseLocation());
        locRow.addView(change);
        loc.addView(locRow);
        content.addView(loc);

        // Active transfers
        activeSection = new LinearLayout(this);
        activeSection.setOrientation(LinearLayout.VERTICAL);
        activeSection.setVisibility(View.GONE);
        activeSection.addView(sectionHeader("Active transfers"));
        activeBox = new LinearLayout(this);
        activeBox.setOrientation(LinearLayout.VERTICAL);
        activeSection.addView(activeBox);
        content.addView(activeSection);

        // Saved files
        filesBox = new LinearLayout(this);
        filesBox.setOrientation(LinearLayout.VERTICAL);
        content.addView(filesBox);

        scroll.addView(content, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        Ui.applySystemBars(this);
        selectTab(true);
        rebuildAll();
    }

    @Override
    protected void onResume() {
        super.onResume();
        rebuildAll();
        handler.removeCallbacks(poll);
        handler.post(poll);
    }

    @Override
    protected void onPause() {
        handler.removeCallbacks(poll);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        cards.clear();
        super.onDestroy();
    }

    private void rebuildAll() {
        if (content == null) return;
        customTree = null;
        if ("custom".equals(prefs.downloadLocation())) {
            Uri tu = SafStore.treeUri(this);
            if (tu != null) customTree = tu;
        }
        renderLocation();
        renderFiles();
        List<DvrRecorder> active = DvrRecorder.activeJobs();
        renderActive(active);
        lastActiveCount = active.size();
    }

    private TextView sectionHeader(String label) {
        TextView t = Ui.text(this, label.toUpperCase(Locale.ROOT), 10, ui.muted);
        t.setLetterSpacing(0.1f);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setPadding(Ui.dp(this, 8), Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 8));
        return t;
    }

    private void renderLocation() {
        if (locationPath == null) return;
        String mode = prefs.downloadLocation();
        String path;
        String label;
        if ("custom".equals(mode) && customTree != null) {
            path = SafStore.describeTree(this, customTree);
            label = "Custom folder (picked in file manager)";
        } else {
            if (Prefs.DL_LOC_PUBLIC.equals(mode)) label = "Public Downloads folder (shared)";
            else if (mode != null && mode.startsWith("vol:")) label = "External storage volume " + mode.substring(4);
            else label = "App storage (default)";
            path = DvrRecorder.folder(this, true).getAbsolutePath();
        }
        String text = path + "\n" + label + "  \u00b7  new downloads and recordings save here";
        if (!text.contentEquals(locationPath.getText())) locationPath.setText(text);
    }

    private void chooseLocation() {
        final List<String> ids = new ArrayList<>();
        final List<String> labels = new ArrayList<>();
        ids.add(Prefs.DL_LOC_APP);
        labels.add("App storage (default) \u2014 internal app Movies folder");
        ids.add("custom");
        labels.add("Custom folder\u2026 \u2014 choose or create a folder in the file manager");
        try {
            File[] dirs = getExternalFilesDirs(null);
            if (dirs != null) {
                for (int i = 1; i < dirs.length; i++) {
                    if (dirs[i] == null) continue;
                    ids.add("vol:" + i);
                    labels.add("External storage " + (i + 1) + " (SD card)");
                }
            }
        } catch (Exception ignored) { }
        if (Build.VERSION.SDK_INT <= 28) {
            ids.add(Prefs.DL_LOC_PUBLIC);
            labels.add("Public Downloads folder \u2014 Download/Lucifer AstraX (shared)");
        }
        String cur = prefs.downloadLocation();
        if ("custom".equals(cur) && customTree == null) cur = Prefs.DL_LOC_APP;
        int sel = Math.max(0, ids.indexOf(cur));
        Dialogs.options(this, "Save downloads to", labels.toArray(new String[0]), sel, i -> {
            if (i < 0 || i >= ids.size()) return;
            String pick = ids.get(i);
            if ("custom".equals(pick)) { launchTreePicker(); return; }
            if (Prefs.DL_LOC_PUBLIC.equals(pick)
                    && ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                pendingLocation = pick;
                ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
                return;
            }
            applyLocation(pick);
        });
    }

    /** Opens the system file manager (DocumentsUI) so the user can pick or create any folder. */
    private void launchTreePicker() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        try { startActivityForResult(i, REQ_TREE); }
        catch (Exception e) { Ui.toast(this, "No file manager found to pick a custom folder"); }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_TREE) return;
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
        Uri tree = data.getData();
        try {
            getContentResolver().takePersistableUriPermission(tree,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (Exception ignored) { }
        prefs.setDownloadTreeUri(tree.toString());
        prefs.setDownloadLocation("custom");
        rebuildAll();
        Ui.toast(this, "Save location: " + SafStore.describeTree(this, tree));
    }

    private void applyLocation(String pick) {
        prefs.setDownloadLocation(pick);
        rebuildAll();
        Ui.toast(this, "Save location: " + DvrRecorder.folder(this, true).getAbsolutePath());
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_STORAGE) {
            boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            String pick = pendingLocation;
            pendingLocation = null;
            if (ok && pick != null) applyLocation(pick);
            else Ui.toast(this, "Storage permission denied — keeping app storage");
        }
    }

    private void renderActive(List<DvrRecorder> active) {
        if (activeBox == null || activeSection == null) return;
        if (active.isEmpty()) {
            if (activeSection.getVisibility() == View.VISIBLE) {
                activeSection.setVisibility(View.GONE);
                activeBox.removeAllViews();
            }
            cards.clear();
            return;
        }
        if (activeSection.getVisibility() != View.VISIBLE) activeSection.setVisibility(View.VISIBLE);
        // Drop cards whose job ended.
        java.util.Iterator<Map.Entry<String, ActiveCard>> it = cards.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, ActiveCard> e = it.next();
            boolean still = false;
            for (DvrRecorder j : active) if (j.jobId().equals(e.getKey())) { still = true; break; }
            if (!still) {
                try { activeBox.removeView(e.getValue().root); } catch (Exception ignored) { }
                it.remove();
            }
        }
        long now = System.currentTimeMillis();
        for (DvrRecorder job : active) {
            ActiveCard card = cards.get(job.jobId());
            if (card == null) {
                card = buildActiveCard(job);
                cards.put(job.jobId(), card);
                activeBox.addView(card.root);
            }
            updateActiveCard(card, job, now);
        }
    }

    private ActiveCard buildActiveCard(final DvrRecorder job) {
        ActiveCard card = new ActiveCard();
        card.job = job;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
        root.setBackground(Ui.surface(this, Ui.dp(this, 16)));
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.setMargins(0, 0, 0, Ui.dp(this, 8));
        root.setLayoutParams(clp);

        LinearLayout topRow = new LinearLayout(this);
        topRow.setOrientation(LinearLayout.HORIZONTAL);
        topRow.setGravity(Gravity.CENTER_VERTICAL);
        TextView name = Ui.text(this, job.title(), 14, ui.text);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        name.setMaxLines(1);
        name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        topRow.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView tag = Ui.text(this, job.isDownload() ? "\u2193 DOWNLOAD" : "\u25CF RECORDING", 9, ui.accent2);
        tag.setTypeface(tag.getTypeface(), Typeface.BOLD);
        tag.setLetterSpacing(0.08f);
        tag.setPadding(Ui.dp(this, 7), Ui.dp(this, 3), Ui.dp(this, 7), Ui.dp(this, 3));
        tag.setBackground(Ui.surface(this, Ui.dp(this, 8)));
        tag.setContentDescription(job.isDownload() ? "Downloading" : "Recording");
        topRow.addView(tag);
        root.addView(topRow);

        TextView state = Ui.text(this, "", 12, ui.accent2);
        state.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 6));
        root.addView(state);

        ProgressBar bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        bar.setProgressTintList(Ui.tint(ui.accent));
        bar.setProgressBackgroundTintList(Ui.tint(prefs.isLight() ? 0x2211151D : 0x33FFFFFF));
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 10));
        blp.setMargins(0, Ui.dp(this, 2), 0, Ui.dp(this, 8));
        root.addView(bar, blp);

        TextView meta = Ui.text(this, "", 11, ui.muted);
        meta.setLineSpacing(0, 1.1f);
        root.addView(meta);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.END);
        actions.setPadding(0, Ui.dp(this, 8), 0, 0);
        final TextView cancel = small("Cancel", true, v -> {
            job.stop();
            Ui.toast(this, "Cancelling…");
            handler.removeCallbacks(poll);
            handler.postDelayed(poll, 180);
        });
        actions.addView(cancel);
        root.addView(actions);

        card.root = root;
        card.state = state;
        card.meta = meta;
        card.cancel = cancel;
        card.bar = bar;
        return card;
    }

    private void updateActiveCard(ActiveCard card, DvrRecorder job, long now) {
        long bytes = job.bytes();
        long total = job.total();
        int segDone = job.segmentsDone();
        int segTotal = job.segmentsTotal();
        long elapsedMs = Math.max(0L, now - job.startedAt());
        double elapsed = elapsedMs / 1000.0;

        // Speed: bytes delta per second, lightly smoothed.
        long[] prev = rateTrack.get(job.jobId());
        double inst = 0;
        if (prev != null && now - prev[1] >= 150) {
            long db = Math.max(0L, bytes - prev[0]);
            inst = db * 1000.0 / (now - prev[1]);
        }
        rateTrack.put(job.jobId(), new long[]{bytes, now});
        if (inst > 0) {
            Double old = speedTrack.get(job.jobId());
            speedTrack.put(job.jobId(), old == null ? inst : old * 0.55 + inst * 0.45);
        }
        Double sp = speedTrack.get(job.jobId());
        double speed = sp == null ? 0 : sp;

        boolean knownBytes = total > 0;
        boolean knownSeg = segTotal > 0;
        boolean known = knownBytes || knownSeg;
        int pct = knownBytes ? (int) Math.min(100L, bytes * 100L / total)
                : (knownSeg ? Math.min(100, segDone * 100 / Math.max(1, segTotal)) : -1);
        long eta = -1;
        if (known) {
            if (pct >= 100) eta = 0;
            else if (knownBytes && speed > 1) eta = (long) ((total - bytes) / speed);
            else if (knownSeg && segDone > 0) eta = (long) (elapsed / segDone * (segTotal - segDone));
        }

        String state = (job.isDownload() ? "Downloading" : "Recording") + (known ? "  ·  " + pct + "%" : "  ·  working…");
        if (!state.contentEquals(card.state.getText())) card.state.setText(state);

        int wantIndet = known ? 0 : 1;
        if (card.lastIndet != wantIndet) {
            card.bar.setIndeterminate(wantIndet == 1);
            card.lastIndet = wantIndet;
            card.lastProgress = -1;
        }
        if (known && card.lastProgress != pct) {
            card.bar.setProgress(Math.max(0, Math.min(100, pct)));
            card.lastProgress = pct;
        }

        StringBuilder stats = new StringBuilder();
        if (knownBytes) {
            stats.append(fmtBytes(bytes)).append(" / ").append(fmtBytes(total));
        } else {
            stats.append(fmtBytes(bytes)).append(" saved");
            if (knownSeg) stats.append("  ·  segment ").append(segDone).append(" / ").append(segTotal);
        }
        if (speed > 0) stats.append("  ·  ").append(fmtSpeed(speed));
        stats.append("  ·  elapsed ").append(fmtTime(elapsed));
        if (eta >= 0) stats.append(eta == 0 ? "  ·  finishing…" : "  ·  " + fmtTime(eta) + " left");
        String meta = stats.toString();
        if (!meta.contentEquals(card.meta.getText())) card.meta.setText(meta);

        if (!job.isRunning() && card.cancel.getText().length() > 0 && !"Cancelling…".contentEquals(card.cancel.getText())) {
            card.cancel.setText("Cancelling…");
        }
    }

    private void selectTab(boolean downloads) {
        downloadsTab = downloads;
        if (downloadsTabChip != null) {
            styleTab(downloadsTabChip, downloads);
            styleTab(recordingsTabChip, !downloads);
        }
        renderFiles();
    }

    private void styleTab(TextView chip, boolean on) {
        chip.setTextColor(on ? 0xFF15100A : ui.text2);
        float r = Ui.dp(this, 18);
        chip.setBackground(Ui.tap(this, on ? Ui.rounded(ui.accent, r) : Ui.surface(this, r), r));
        chip.setContentDescription((chip == downloadsTabChip ? "Downloads tab" : "Recordings tab") + (on ? ", selected" : ""));
    }

    private void renderFiles() {
        if (filesBox == null) return;
        filesBox.removeAllViews();
        if (customTree != null) {
            filesBox.addView(sectionHeader("Custom folder files"));
            addSafSection(customTree);
        } else if (downloadsTab) {
            filesBox.addView(sectionHeader("Saved downloads"));
            addFolderSection(DvrRecorder.folder(this, true));
        } else {
            filesBox.addView(sectionHeader("DVR recordings"));
            addFolderSection(DvrRecorder.folder(this, false));
        }
        TextView hint = Ui.text(this, downloadsTab
                ? "Downloaded episodes and movies play here offline \u2014 tap Play to watch inside Lucifer AstraX without a network. Download catch-up episodes from the TV Guide, or VOD titles with the Download button in the player."
                : "Record live channels with the record button in the player. Recordings are saved here, separate from your Downloads tab. DRM/ClearKey, encrypted HLS and DASH streams stay protected and can't be saved.", 12, ui.muted);
        hint.setLineSpacing(0, 1.15f);
        hint.setPadding(Ui.dp(this, 8), Ui.dp(this, 14), Ui.dp(this, 8), Ui.dp(this, 10));
        filesBox.addView(hint);
        Ui.applyTypography(filesBox);
    }

    private void addSafSection(Uri tree) {
        List<SafStore.Entry> list = SafStore.list(this, tree);
        if (list.isEmpty()) {
            TextView empty = Ui.text(this, "Nothing saved yet.", 12, ui.muted);
            empty.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
            empty.setBackground(Ui.surface(this, Ui.dp(this, 14)));
            filesBox.addView(empty);
            return;
        }
        for (SafStore.Entry e : list) filesBox.addView(safRow(e));
    }

    private LinearLayout safRow(final SafStore.Entry e) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 14), Ui.dp(this, 11), Ui.dp(this, 10), Ui.dp(this, 11));
        row.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        row.setLayoutParams(lp);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView name = Ui.text(this, e.name, 12, ui.text);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        name.setMaxLines(2);
        name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        SimpleDateFormat fmt = new SimpleDateFormat("dd MMM, HH:mm", Locale.US);
        long mod = e.modified > 0 ? e.modified : System.currentTimeMillis();
        TextView meta = Ui.text(this, fmt.format(new Date(mod)) + "  \u00b7  " + fmtBytes(e.size), 11, ui.muted);
        texts.addView(name);
        texts.addView(meta);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView play = small("Play", false, v -> openSafFile(e.uri, e.name));
        LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
        plp.leftMargin = Ui.dp(this, 6);
        row.addView(play, plp);
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
        dlp.leftMargin = Ui.dp(this, 6);
        TextView del = small("Delete", true, v -> Dialogs.confirm(this, "Delete file?", e.name, "Delete", () -> {
            if (!SafStore.delete(this, e.uri)) Ui.toast(this, "Could not delete this file");
            renderFiles();
        }));
        row.addView(del, dlp);
        row.setOnClickListener(v -> openSafFile(e.uri, e.name));
        return row;
    }

    private void openSafFile(Uri uri, String name) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, SafStore.mimeOf(name));
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            Ui.toast(this, "No video player app found for this file");
        }
    }

    private void addFolderSection(File dir) {
        File[] files = dir == null ? null : dir.listFiles((d, name) -> !name.endsWith(".part"));
        List<File> list = files == null ? new ArrayList<>() : new ArrayList<>(Arrays.asList(files));
        list.sort((a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        if (list.isEmpty()) {
            TextView empty = Ui.text(this, "Nothing saved yet.", 12, ui.muted);
            empty.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
            empty.setBackground(Ui.surface(this, Ui.dp(this, 14)));
            filesBox.addView(empty);
            return;
        }
        for (File f : list) filesBox.addView(fileRow(f));
    }

    private LinearLayout fileRow(final File f) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(Ui.dp(this, 14), Ui.dp(this, 11), Ui.dp(this, 10), Ui.dp(this, 11));
        row.setBackground(Ui.surface(this, Ui.dp(this, 14)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, Ui.dp(this, 6));
        row.setLayoutParams(lp);
        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        TextView name = Ui.text(this, f.getName(), 12, ui.text);
        name.setTypeface(name.getTypeface(), Typeface.BOLD);
        name.setMaxLines(2);
        name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        SimpleDateFormat fmt = new SimpleDateFormat("dd MMM, HH:mm", Locale.US);
        TextView meta = Ui.text(this, fmt.format(new Date(f.lastModified())) + "  ·  " + fmtBytes(f.length()), 11, ui.muted);
        texts.addView(name);
        texts.addView(meta);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView play = small("Play", false, v -> openInApp(f));
        play.setContentDescription("Play " + f.getName() + " offline");
        LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
        plp.leftMargin = Ui.dp(this, 6);
        row.addView(play, plp);
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
        dlp.leftMargin = Ui.dp(this, 6);
        TextView del = small("Delete", true, v -> Dialogs.confirm(this, "Delete file?", f.getName(), "Delete", () -> {
            //noinspection ResultOfMethodCallIgnored
            try { f.delete(); } catch (Exception ignored) { }
            renderFiles();
        }));
        del.setContentDescription("Delete " + f.getName());
        row.addView(del, dlp);
        row.setOnClickListener(v -> openInApp(f));
        return row;
    }

    private TextView small(String label, boolean danger, View.OnClickListener click) {
        TextView b = Ui.text(this, label, 12, danger ? 0xFFFF6B81 : ui.text);
        b.setContentDescription(label);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        b.setBackground(Ui.surface(this, Ui.dp(this, 10)));
        b.setOnClickListener(click);
        return b;
    }

    /** Phase 4: play a saved download/recording inside the Lucifer player, fully offline. */
    private void openInApp(final File f) {
        if (f == null || !f.isFile() || f.length() <= 0) { Ui.toast(this, "This file is empty or missing"); return; }
        try {
            String name = f.getName().replaceFirst("\\.[A-Za-z0-9]+$", "").replaceFirst("_\\d{8}-\\d{6}$", "").replace('_', ' ').trim();
            if (name.isEmpty()) name = f.getName();
            Intent i = new Intent(this, PlayerActivity.class);
            i.putExtra(PlayerActivity.EXTRA_LOCAL_FILE, f.getAbsolutePath());
            i.putExtra(PlayerActivity.EXTRA_LOCAL_TITLE, name);
            startActivity(i);
        } catch (Exception e) {
            openFile(f);
        }
    }

    private void openFile(File f) {
        try {
            Uri uri = FileProvider.getUriForFile(this, BuildConfig.APPLICATION_ID + ".updates", f);
            String lower = f.getName().toLowerCase(Locale.ROOT);
            String mime = lower.endsWith(".ts") ? "video/mp2t" : (lower.endsWith(".webm") ? "video/webm" : (lower.endsWith(".mkv") ? "video/x-matroska" : "video/mp4"));
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, mime);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            Ui.toast(this, "No video player app found for this file");
        }
    }

    private static String fmtBytes(long bytes) {
        if (bytes >= 1024L * 1024L * 1024L) return String.format(Locale.US, "%.2f GB", bytes / 1073741824.0);
        if (bytes >= 1024L * 1024L) return String.format(Locale.US, "%.1f MB", bytes / 1048576.0);
        if (bytes >= 1024L) return String.format(Locale.US, "%d KB", Math.max(1, bytes / 1024L));
        return Math.max(0, bytes) + " B";
    }

    private static String fmtSpeed(double bps) {
        if (bps >= 1048576.0) return String.format(Locale.US, "%.1f MB/s", bps / 1048576.0);
        if (bps >= 1024.0) return String.format(Locale.US, "%d KB/s", Math.round(bps / 1024.0));
        return Math.round(bps) + " B/s";
    }

    private static String fmtTime(double sec) {
        long s = Math.max(0, Math.round(sec));
        long h = s / 3600, m = (s % 3600) / 60, r = s % 60;
        if (h > 0) return String.format(Locale.US, "%d:%02d:%02d", h, m, r);
        return String.format(Locale.US, "%02d:%02d", m, r);
    }
}
