package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.content.FileProvider;

import com.luciferopensource.iptv.data.DvrRecorder;
import com.luciferopensource.iptv.data.I18n;
import com.luciferopensource.iptv.ui.Dialogs;
import com.luciferopensource.iptv.ui.Ui;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Lists DVR recordings and VOD downloads saved in app storage. */
public class DvrActivity extends BaseActivity {
    private LinearLayout content;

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
        TextView title = Ui.text(this, "Recordings & Downloads", 21, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "DVR recordings and VOD downloads · clear streams only", 11, ui.muted);
        titles.addView(title);
        titles.addView(sub);
        header.addView(titles, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        root.addView(header);

        ScrollView scroll = new ScrollView(this);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), Ui.dp(this, 80));
        scroll.addView(content, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        Ui.applySystemBars(this);
        rebuild();
    }

    @Override
    protected void onResume() {
        super.onResume();
        rebuild();
    }

    private void rebuild() {
        if (content == null) return;
        content.removeAllViews();
        section("DVR recordings", DvrRecorder.folder(this, false));
        section("VOD downloads", DvrRecorder.folder(this, true));
        TextView hint = Ui.text(this, "Record live channels with the ● button in the player; download VOD titles with the Download button. DRM/ClearKey, encrypted HLS and DASH streams stay protected and can't be saved. Files live in the app's Movies/Lucifer AstraX folder and open in your video player.", 12, ui.muted);
        hint.setLineSpacing(0, 1.15f);
        hint.setPadding(Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10));
        content.addView(hint);
        Ui.applyTypography(content);
    }

    private void section(String label, File dir) {
        TextView t = Ui.text(this, label.toUpperCase(Locale.ROOT), 10, ui.muted);
        t.setLetterSpacing(0.1f);
        t.setPadding(Ui.dp(this, 8), Ui.dp(this, 16), Ui.dp(this, 8), Ui.dp(this, 6));
        content.addView(t);
        File[] files = dir == null ? null : dir.listFiles((d, name) -> !name.endsWith(".part"));
        List<File> list = files == null ? new ArrayList<>() : new ArrayList<>(Arrays.asList(files));
        list.sort((a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        if (list.isEmpty()) {
            TextView empty = Ui.text(this, "Nothing saved yet.", 12, ui.muted);
            empty.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
            empty.setBackground(Ui.surface(this, Ui.dp(this, 14)));
            content.addView(empty);
            return;
        }
        for (File f : list) content.addView(fileRow(f));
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
        SimpleDateFormat fmt = new SimpleDateFormat("dd MMM, HH:mm", Locale.US);
        TextView meta = Ui.text(this, fmt.format(new Date(f.lastModified())) + "  ·  " + sizeLabel(f.length()), 11, ui.muted);
        texts.addView(name);
        texts.addView(meta);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView play = small("Play", false, v -> openFile(f));
        LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
        plp.leftMargin = Ui.dp(this, 6);
        row.addView(play, plp);
        LinearLayout.LayoutParams dlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 36));
        dlp.leftMargin = Ui.dp(this, 6);
        TextView del = small("Delete", true, v -> Dialogs.confirm(this, "Delete file?", f.getName(), "Delete", () -> {
            //noinspection ResultOfMethodCallIgnored
            try { f.delete(); } catch (Exception ignored) { }
            rebuild();
        }));
        row.addView(del, dlp);
        row.setOnClickListener(v -> openFile(f));
        return row;
    }

    private TextView small(String label, boolean danger, View.OnClickListener click) {
        TextView b = Ui.text(this, label, 12, danger ? 0xFFFF6B81 : ui.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(Ui.dp(this, 12), 0, Ui.dp(this, 12), 0);
        b.setBackground(Ui.surface(this, Ui.dp(this, 10)));
        b.setOnClickListener(click);
        return b;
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

    private static String sizeLabel(long bytes) {
        if (bytes >= 1024 * 1024) return String.format(Locale.US, "%.1f MB", bytes / 1048576.0);
        return String.format(Locale.US, "%d KB", Math.max(1, bytes / 1024));
    }
}
