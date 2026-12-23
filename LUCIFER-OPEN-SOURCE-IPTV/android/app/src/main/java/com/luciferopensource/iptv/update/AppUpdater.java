package com.luciferopensource.iptv.update;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.appcompat.app.AlertDialog;
import androidx.core.content.FileProvider;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.BuildConfig;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.ui.Ui;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import okhttp3.CacheControl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Native in-app updater for the Android APK.
 * Checks the shared Lucifer AstraX update manifest at launch (at most every 12h),
 * offers Later / Update, downloads the APK with SHA-256 verification, checks
 * the package name and signing certificate match the installed app, then
 * hands it to Android's package installer (data is preserved on update).
 */
public final class AppUpdater {
    private AppUpdater() {}

    private static final long CHECK_INTERVAL_MS = 12L * 60L * 60L * 1000L;
    private static final long MAX_APK_BYTES = 80L * 1024L * 1024L;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build();
    private static volatile boolean autoChecked = false;
    private static volatile boolean checking = false;
    private static volatile boolean downloading = false;

    private static final class Info {
        int versionCode;
        String versionName = "";
        String url = "";
        String sha256 = "";
        String notes = "";
        long size;
    }

    private static boolean alive(Activity a) {
        if (a == null || a.isFinishing()) return false;
        return Build.VERSION.SDK_INT < 17 || !a.isDestroyed();
    }

    /** Called from MainActivity after the disclaimer is accepted; throttled to once per 12h. */
    public static void autoCheck(Activity a, Prefs prefs) {
        if (autoChecked || prefs == null || !prefs.disclaimerAccepted()) return;
        autoChecked = true;
        long last = prefs.updateLastCheck();
        if (last > 0 && System.currentTimeMillis() - last < CHECK_INTERVAL_MS) return;
        MAIN.postDelayed(() -> {
            if (alive(a)) check(a, prefs, false);
        }, 1800L);
    }

    /** Settings row: always check now and report the result. */
    public static void checkNow(Activity a, Prefs prefs) {
        check(a, prefs, true);
    }

    private static void check(Activity a, Prefs prefs, boolean manual) {
        if (!alive(a)) return;
        if (checking) {
            if (manual) Ui.toast(a, "Checking for updates…");
            return;
        }
        if (manual) Ui.toast(a, "Checking for updates…");
        checking = true;
        new Thread(() -> {
            Info info = null;
            String error = null;
            try {
                info = fetch(prefs);
            } catch (Exception e) {
                error = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            }
            final Info found = info;
            final String err = error;
            MAIN.post(() -> {
                checking = false;
                if (!alive(a)) return;
                if (err != null) {
                    if (manual) Ui.toast(a, "Couldn't check for updates. Try again later.");
                    return;
                }
                prefs.setUpdateLastCheck(System.currentTimeMillis());
                if (found != null && isNewer(found)) {
                    showUpdateDialog(a, prefs, found);
                } else if (manual) {
                    Ui.toast(a, "You're up to date (v" + BuildConfig.VERSION_NAME + ")");
                }
            });
        }, "lucifer-update-check").start();
    }

    private static Info fetch(Prefs prefs) throws Exception {
        String manifest = prefs.updateManifestUrl();
        if (manifest == null) manifest = "";
        manifest = manifest.trim();
        if (!manifest.startsWith("https://") && !manifest.startsWith("http://")) {
            throw new IOException("Update manifest URL is not configured");
        }
        Request req = new Request.Builder()
                .url(manifest)
                .header("User-Agent", "LuciferUpdater/" + BuildConfig.VERSION_NAME)
                .header("Accept", "application/json")
                .cacheControl(CacheControl.FORCE_NETWORK)
                .build();
        try (Response r = HTTP.newCall(req).execute()) {
            if (!r.isSuccessful() || r.body() == null) throw new IOException("HTTP " + r.code());
            String body = r.body().string();
            if (body.length() > 512 * 1024) throw new IOException("Manifest too large");
            JSONObject root = new JSONObject(body);
            JSONObject platforms = root.optJSONObject("platforms");
            JSONObject p = platforms == null ? null : platforms.optJSONObject("android");
            if (p == null) return null;
            Info info = new Info();
            info.versionCode = p.optInt("versionCode", 0);
            info.versionName = p.optString("versionName", "").trim();
            info.url = p.optString("url", "").trim();
            info.sha256 = p.optString("sha256", "").trim().toLowerCase(Locale.ROOT);
            info.notes = p.optString("notes", "").trim();
            info.size = p.optLong("size", 0L);
            if (info.url.isEmpty()) return null;
            if (!info.url.startsWith("https://") && !info.url.startsWith("http://")) return null;
            return info;
        }
    }

    private static boolean isNewer(Info info) {
        if (info.versionCode > 0) return info.versionCode > BuildConfig.VERSION_CODE;
        return versionNewer(info.versionName, BuildConfig.VERSION_NAME);
    }

    private static boolean versionNewer(String remote, String local) {
        int[] a = versionParts(remote), b = versionParts(local);
        for (int i = 0; i < Math.max(a.length, b.length); i++) {
            int x = i < a.length ? a[i] : 0, y = i < b.length ? b[i] : 0;
            if (x != y) return x > y;
        }
        return false;
    }

    private static int[] versionParts(String v) {
        String s = v == null ? "" : v.trim().replaceFirst("^[vV]", "");
        String[] raw = s.split("\\.");
        int[] out = new int[raw.length];
        for (int i = 0; i < raw.length; i++) {
            String digits = raw[i].replaceAll("[^0-9].*$", "");
            try { out[i] = digits.isEmpty() ? 0 : Integer.parseInt(digits); } catch (Exception e) { out[i] = 0; }
        }
        return out;
    }

    private static void showUpdateDialog(Activity a, Prefs prefs, Info info) {
        Ui.Palette p = Ui.palette(a);
        String version = info.versionName.isEmpty() ? ("v" + info.versionCode) : info.versionName;
        StringBuilder msg = new StringBuilder();
        msg.append("Lucifer AstraX ").append(version).append(" is available. You have ")
                .append(BuildConfig.VERSION_NAME).append(".");
        if (!info.notes.isEmpty()) {
            String notes = info.notes.length() > 700 ? info.notes.substring(0, 697) + "…" : info.notes;
            msg.append("\n\n").append(notes);
        }
        if (info.size > 0) msg.append("\n\nSize: ").append(fmtBytes(info.size));
        AlertDialog dlg = new MaterialAlertDialogBuilder(a)
                .setTitle("Update available")
                .setMessage(msg.toString())
                .setNegativeButton("Later", null)
                .setPositiveButton("Update", (d, w) -> startDownload(a, prefs, info))
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            if (dlg.getWindow() != null) Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
        });
        dlg.show();
    }

    private static void startDownload(Activity a, Prefs prefs, Info info) {
        if (downloading || !alive(a)) return;
        downloading = true;
        Ui.Palette p = Ui.palette(a);
        int pad = Ui.dp(a, 24);
        LinearLayout box = new LinearLayout(a);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, Ui.dp(a, 18), pad, Ui.dp(a, 8));
        TextView status = Ui.text(a, "Downloading update…", 13, p.text);
        status.setTypeface(status.getTypeface(), Typeface.BOLD);
        ProgressBar bar = new ProgressBar(a, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        bar.setProgress(0);
        bar.setProgressTintList(Ui.tint(p.accent));
        bar.setProgressBackgroundTintList(Ui.tint(Ui.app(a).prefs().isLight() ? 0x2211151D : 0x33FFFFFF));
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(a, 24));
        blp.topMargin = Ui.dp(a, 12);
        box.addView(status);
        box.addView(bar, blp);
        TextView pct = Ui.text(a, "0%", 12, p.text2);
        pct.setGravity(Gravity.END);
        pct.setPadding(0, Ui.dp(a, 4), 0, 0);
        box.addView(pct);

        AlertDialog progress = new MaterialAlertDialogBuilder(a)
                .setTitle("Updating Lucifer AstraX")
                .setView(box)
                .setCancelable(false)
                .create();
        progress.setOnShowListener(x -> {
            Ui.styleDialog(progress);
            if (progress.getWindow() != null) Ui.applyTypography(progress.getWindow().getDecorView());
        });
        progress.show();

        final Context appCtx = a.getApplicationContext();
        new Thread(() -> {
            File dir = new File(appCtx.getCacheDir(), "updates");
            File out = new File(dir, "update-" + (info.versionCode > 0 ? info.versionCode : "new") + ".apk");
            try {
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Could not prepare update folder");
                if (out.exists() && !out.delete()) throw new IOException("Could not replace old update file");
                Request req = new Request.Builder()
                        .url(info.url)
                        .header("User-Agent", "LuciferUpdater/" + BuildConfig.VERSION_NAME)
                        .build();
                try (Response r = HTTP.newCall(req).execute()) {
                    if (!r.isSuccessful() || r.body() == null) {
                        throw new IOException("Download failed (HTTP " + r.code() + ")");
                    }
                    long total = r.body().contentLength();
                    if (total <= 0 && info.size > 0) total = info.size;
                    if (total > MAX_APK_BYTES) throw new IOException("Update file is too large");
                    long readTotal = 0;
                    int lastPct = -1;
                    long lastUi = 0;
                    try (InputStream in = r.body().byteStream();
                         FileOutputStream fos = new FileOutputStream(out)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            fos.write(buf, 0, n);
                            readTotal += n;
                            if (readTotal > MAX_APK_BYTES) throw new IOException("Update file is too large");
                            if (total > 0) {
                                int percent = (int) Math.min(100, readTotal * 100 / total);
                                long now = SystemClock.elapsedRealtime();
                                if (percent != lastPct && (percent == 100 || now - lastUi >= 90)) {
                                    lastPct = percent;
                                    lastUi = now;
                                    final int pShow = percent;
                                    MAIN.post(() -> {
                                        if (!progress.isShowing()) return;
                                        bar.setProgress(pShow);
                                        pct.setText(pShow + "%");
                                        status.setText(pShow >= 100 ? "Verifying update…" : "Downloading update…");
                                    });
                                }
                            }
                        }
                    }
                    if (info.size > 0 && out.length() != info.size) {
                        throw new IOException("Update size mismatch");
                    }
                    if (!info.sha256.isEmpty()) {
                        String got = sha256(out);
                        if (!got.equalsIgnoreCase(info.sha256)) {
                            throw new IOException("Update verification failed");
                        }
                    }
                    verifyPackage(appCtx, out);
                    MAIN.post(() -> {
                        downloading = false;
                        if (progress.isShowing()) progress.dismiss();
                        if (alive(a)) installApk(a, prefs, out);
                        else prefs.setPendingUpdateApk(out.getAbsolutePath());
                    });
                }
            } catch (Exception e) {
                try { if (out.exists()) out.delete(); } catch (Exception ignored) {}
                final String msg = e.getMessage() == null ? "Update failed" : e.getMessage();
                MAIN.post(() -> {
                    downloading = false;
                    if (progress.isShowing()) progress.dismiss();
                    if (alive(a)) showError(a, msg);
                });
            }
        }, "lucifer-update-download").start();
    }

    private static void showError(Activity a, String message) {
        Ui.Palette p = Ui.palette(a);
        String safe = message == null ? "" : message;
        if (safe.length() > 170) safe = safe.substring(0, 167) + "…";
        AlertDialog dlg = new MaterialAlertDialogBuilder(a)
                .setTitle("Update failed")
                .setMessage("The update could not be installed. " + (safe.isEmpty() ? "Please try again." : safe))
                .setPositiveButton("OK", null)
                .create();
        dlg.setOnShowListener(x -> {
            Ui.styleDialog(dlg);
            if (dlg.getWindow() != null) Ui.applyTypography(dlg.getWindow().getDecorView());
            dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
        });
        dlg.show();
    }

    private static void verifyPackage(Context ctx, File apk) throws Exception {
        PackageManager pm = ctx.getPackageManager();
        String path = apk.getAbsolutePath();
        if (Build.VERSION.SDK_INT >= 28) {
            PackageInfo archive = pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNING_CERTIFICATES);
            if (archive == null || archive.packageName == null) throw new IOException("Update package is invalid");
            if (!ctx.getPackageName().equals(archive.packageName)) throw new IOException("Update package name mismatch");
            if (archive.getLongVersionCode() < currentVersionCode(pm, ctx)) throw new IOException("Update package is older than the installed app");
            Set<String> archiveSigners = signerDigests(archive.signingInfo);
            PackageInfo current = pm.getPackageInfo(ctx.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
            Set<String> currentSigners = signerDigests(current.signingInfo);
            if (archiveSigners.isEmpty() || currentSigners.isEmpty() || !currentSigners.containsAll(archiveSigners)) {
                throw new IOException("Update signing certificate does not match the installed app");
            }
        } else {
            @SuppressWarnings("deprecation")
            PackageInfo archive = pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNATURES);
            if (archive == null || archive.packageName == null) throw new IOException("Update package is invalid");
            if (!ctx.getPackageName().equals(archive.packageName)) throw new IOException("Update package name mismatch");
            @SuppressWarnings("deprecation")
            long archiveCode = archive.versionCode;
            if (archiveCode < currentVersionCode(pm, ctx)) throw new IOException("Update package is older than the installed app");
            Set<String> archiveSigners = legacySignerDigests(archive);
            @SuppressWarnings("deprecation")
            PackageInfo current = pm.getPackageInfo(ctx.getPackageName(), PackageManager.GET_SIGNATURES);
            Set<String> currentSigners = legacySignerDigests(current);
            if (archiveSigners.isEmpty() || currentSigners.isEmpty() || !currentSigners.containsAll(archiveSigners)) {
                throw new IOException("Update signing certificate does not match the installed app");
            }
        }
    }

    private static long currentVersionCode(PackageManager pm, Context ctx) throws Exception {
        PackageInfo current = pm.getPackageInfo(ctx.getPackageName(), 0);
        if (Build.VERSION.SDK_INT >= 28) return current.getLongVersionCode();
        @SuppressWarnings("deprecation")
        long code = current.versionCode;
        return code;
    }

    private static Set<String> signerDigests(SigningInfo info) throws Exception {
        Set<String> out = new HashSet<>();
        if (info == null) return out;
        Signature[] sigs = info.hasMultipleSigners()
                ? info.getApkContentsSigners() : info.getSigningCertificateHistory();
        if (sigs != null) for (Signature s : sigs) out.add(sha256(s.toByteArray()));
        return out;
    }

    private static Set<String> legacySignerDigests(PackageInfo info) throws Exception {
        Set<String> out = new HashSet<>();
        if (info == null || info.signatures == null) return out;
        for (Signature s : info.signatures) out.add(sha256(s.toByteArray()));
        return out;
    }

    private static void installApk(Activity a, Prefs prefs, File apk) {
        if (Build.VERSION.SDK_INT >= 26 && !a.getPackageManager().canRequestPackageInstalls()) {
            prefs.setPendingUpdateApk(apk.getAbsolutePath());
            Ui.Palette p = Ui.palette(a);
            AlertDialog dlg = new MaterialAlertDialogBuilder(a)
                    .setTitle("Allow update installation")
                    .setMessage("Android needs permission to install this update. Open Settings, enable “Allow from this source” for Lucifer AstraX, then come back — the update continues automatically.")
                    .setNegativeButton("Later", null)
                    .setPositiveButton("Open settings", (d, w) -> {
                        try {
                            a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + a.getPackageName())));
                        } catch (Exception e) {
                            Ui.toast(a, "Open Settings → Apps → Special access → Install unknown apps");
                        }
                    }).create();
            dlg.setOnShowListener(x -> {
                Ui.styleDialog(dlg);
                if (dlg.getWindow() != null) Ui.applyTypography(dlg.getWindow().getDecorView());
                dlg.getButton(AlertDialog.BUTTON_NEGATIVE).setTextColor(p.text2);
                dlg.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(p.accent);
            });
            dlg.show();
            return;
        }
        launchInstaller(a, prefs, apk);
    }

    private static void launchInstaller(Activity a, Prefs prefs, File apk) {
        try {
            Uri uri = FileProvider.getUriForFile(a, a.getPackageName() + ".updates", apk);
            Intent i = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            prefs.setPendingUpdateApk("");
            a.startActivity(i);
        } catch (Exception e) {
            showError(a, "Could not open the package installer");
        }
    }

    /** Resumes an update awaiting the "install unknown apps" permission (Android 8+). */
    public static void resumePendingInstall(Activity a, Prefs prefs) {
        if (!alive(a) || prefs == null) return;
        String path = prefs.pendingUpdateApk();
        if (path == null || path.isEmpty()) return;
        File apk = new File(path);
        if (!apk.isFile()) { prefs.setPendingUpdateApk(""); return; }
        if (Build.VERSION.SDK_INT >= 26 && !a.getPackageManager().canRequestPackageInstalls()) return;
        MAIN.postDelayed(() -> {
            if (alive(a)) launchInstaller(a, prefs, apk);
        }, 350L);
    }

    private static String fmtBytes(long n) {
        if (n >= 1048576L) return String.format(Locale.US, "%.1f MB", n / 1048576.0);
        return Math.max(1, Math.round(n / 1024.0)) + " KB";
    }

    private static String sha256(File file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new java.io.FileInputStream(file)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        }
        return hex(md.digest());
    }

    private static String sha256(byte[] data) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(data));
    }

    private static String hex(byte[] bytes) {
        StringBuilder b = new StringBuilder(bytes.length * 2);
        for (byte x : bytes) b.append(String.format(Locale.US, "%02x", x & 0xff));
        return b.toString();
    }
}
