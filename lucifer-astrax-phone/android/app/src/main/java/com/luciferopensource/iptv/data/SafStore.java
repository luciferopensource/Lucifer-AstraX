package com.luciferopensource.iptv.data;

import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;

import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Storage Access Framework helper for a user-picked custom download/recording
 * folder (ACTION_OPEN_DOCUMENT_TREE). Works under scoped storage on modern
 * Android versions; the tree URI permission is persisted by the activity.
 */
public final class SafStore {
    private SafStore() { }

    public static final class Entry {
        public final String name;
        public final long size;
        public final long modified;
        public final Uri uri;

        Entry(String name, long size, long modified, Uri uri) {
            this.name = name;
            this.size = size;
            this.modified = modified;
            this.uri = uri;
        }
    }

    private static SharedPreferences sp(Context ctx) {
        return ctx.getSharedPreferences("lucifer_prefs", Context.MODE_PRIVATE);
    }

    public static String treeUriString(Context ctx) {
        try { return sp(ctx).getString("downloadTreeUri", ""); } catch (Exception e) { return ""; }
    }

    public static Uri treeUri(Context ctx) {
        String s = treeUriString(ctx);
        if (s == null || s.isEmpty()) return null;
        try { return Uri.parse(s); } catch (Exception e) { return null; }
    }

    public static boolean isCustom(Context ctx) {
        return "custom".equals(sp(ctx).getString("downloadLocation", "app")) && treeUri(ctx) != null;
    }

    public static String mimeOf(String name) {
        String n = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".ts")) return "video/mp2t";
        if (n.endsWith(".webm")) return "video/webm";
        if (n.endsWith(".mkv")) return "video/x-matroska";
        if (n.endsWith(".mov")) return "video/quicktime";
        if (n.endsWith(".part")) return "application/octet-stream";
        return "video/mp4";
    }

    private static Uri treeDocUri(Uri tree) {
        try {
            return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        } catch (Exception e) { return null; }
    }

    /** Human-friendly folder text, e.g. "Internal storage / Download / AstraX Videos". */
    public static String describeTree(Context ctx, Uri tree) {
        if (tree == null) return "";
        String id = "";
        String label = "";
        try { id = DocumentsContract.getTreeDocumentId(tree); } catch (Exception ignored) { }
        try {
            Uri doc = treeDocUri(tree);
            if (doc != null) {
                String[] cols = { DocumentsContract.Document.COLUMN_DISPLAY_NAME };
                try (Cursor c = ctx.getContentResolver().query(doc, cols, null, null, null)) {
                    if (c != null && c.moveToFirst()) label = c.getString(0);
                }
            }
        } catch (Exception ignored) { }
        if (id.startsWith("primary:")) {
            String tail = id.substring("primary:".length());
            if (tail.isEmpty()) return "Internal storage";
            return "Internal storage / " + tail.replace("/", " / ");
        }
        if (id.contains(":")) {
            String vol = id.substring(0, id.indexOf(':'));
            String tail = id.substring(id.indexOf(':') + 1);
            String volName = vol.equalsIgnoreCase("home") ? "Documents" : ("Storage " + vol);
            return tail.isEmpty() ? volName : (volName + " / " + tail.replace("/", " / "));
        }
        return !label.isEmpty() ? label : id;
    }

    /** Creates a document in the picked tree folder. Returns null on failure. */
    public static Uri createFile(Context ctx, Uri tree, String mime, String displayName) {
        try {
            Uri parent = treeDocUri(tree);
            if (parent == null) return null;
            ContentResolver cr = ctx.getContentResolver();
            return DocumentsContract.createDocument(cr, parent, mime == null ? "application/octet-stream" : mime, displayName);
        } catch (Exception e) { return null; }
    }

    public static OutputStream openWrite(Context ctx, Uri doc) {
        try { return ctx.getContentResolver().openOutputStream(doc, "w"); } catch (Exception e) { return null; }
    }

    /** Renames a part document to its final name. Returns the final document URI (or null). */
    public static Uri rename(Context ctx, Uri doc, String newName) {
        try {
            Uri out = DocumentsContract.renameDocument(ctx.getContentResolver(), doc, newName);
            if (out != null) return out;
        } catch (Exception ignored) { }
        return null;
    }

    public static boolean delete(Context ctx, Uri doc) {
        try {
            if (DocumentsContract.deleteDocument(ctx.getContentResolver(), doc)) return true;
        } catch (Exception ignored) { }
        try { return ctx.getContentResolver().delete(doc, null, null) > 0; } catch (Exception e) { return false; }
    }

    /** Lists non-directory, non-.part documents in the picked folder, newest first. */
    public static List<Entry> list(Context ctx, Uri tree) {
        List<Entry> out = new ArrayList<>();
        if (tree == null) return out;
        try {
            String id = DocumentsContract.getTreeDocumentId(tree);
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id);
            String[] cols = {
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE,
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED,
            };
            try (Cursor c = ctx.getContentResolver().query(children, cols, null, null, null)) {
                if (c != null) {
                    while (c.moveToNext()) {
                        String mime = c.getString(2);
                        if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) continue;
                        String name = c.getString(1);
                        if (name == null || name.contains(".part")) continue;
                        long size = c.isNull(3) ? 0 : c.getLong(3);
                        long mod = c.isNull(4) ? 0 : c.getLong(4);
                        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                        out.add(new Entry(name, size, mod, doc));
                    }
                }
            }
        } catch (Exception ignored) { }
        Collections.sort(out, new Comparator<Entry>() {
            @Override public int compare(Entry a, Entry b) { return Long.compare(b.modified, a.modified); }
        });
        return out;
    }
}
