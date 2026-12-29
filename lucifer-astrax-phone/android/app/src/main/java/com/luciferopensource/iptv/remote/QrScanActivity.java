package com.luciferopensource.iptv.remote;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.hardware.Camera;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.HybridBinarizer;

import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Camera QR scanner for pairing with the Lucifer AstraX TV phone remote. */
public class QrScanActivity extends Activity implements SurfaceHolder.Callback {
    public static final String EXTRA_RESULT = "scan_result";
    public static final String EXTRA_MODE = "scan_mode";
    private static final int REQ_CAMERA = 731;

    private SurfaceView preview;
    private SurfaceHolder holder;
    private Camera camera;
    private int previewW = 0, previewH = 0;
    private boolean surfaceReady = false;
    private boolean permissionAsked = false;
    private TextView hint;
    private final Handler main = new Handler(Looper.getMainLooper());
    private ExecutorService decodePool;
    private HandlerThread cameraThread;
    private final AtomicBoolean decoding = new AtomicBoolean(false);
    private final AtomicBoolean done = new AtomicBoolean(false);
    private MultiFormatReader reader;
    private int rotation = 90;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        preview = new SurfaceView(this);
        holder = preview.getHolder();
        holder.addCallback(this);
        root.addView(preview, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        ScannerOverlay overlay = new ScannerOverlay(this);
        root.addView(overlay, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        String scanMode = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_MODE);
        boolean backupMode = "backup".equals(scanMode);
        boolean partyMode = "party".equals(scanMode);
        TextView title = new TextView(this);
        title.setText(partyMode ? "Scan Watch Party QR" : (backupMode ? "Scan backup QR" : "Scan TV QR"));
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(26), 0, 0);
        FrameLayout.LayoutParams tlp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP);
        root.addView(title, tlp);

        hint = new TextView(this);
        hint.setText("Open Settings → Phone Remote & Sync on the TV, then point the camera at its QR code.");
        hint.setTextColor(0xFFD6DCE8);
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(dp(26), dp(12), dp(26), dp(28));
        hint.setLineSpacing(0, 1.15f);
        if (backupMode) hint.setText("Point the camera at the Lucifer AstraX backup QR shown on the other device.");
        FrameLayout.LayoutParams hlp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        root.addView(hint, hlp);

        setContentView(root);
        decodePool = Executors.newSingleThreadExecutor();
        cameraThread = new HandlerThread("lucifer-qr-camera");
        cameraThread.start();
        reader = new MultiFormatReader();
        Map<DecodeHintType, Object> hints = new EnumMap<>(DecodeHintType.class);
        hints.put(DecodeHintType.POSSIBLE_FORMATS, Collections.singletonList(BarcodeFormat.QR_CODE));
        hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        reader.setHints(hints);

        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            permissionAsked = true;
        } else {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
        }
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            permissionAsked = true;
            if (granted) {
                if (surfaceReady) openCamera();
            } else {
                hint.setText("Camera permission is needed to scan the QR. Press Back and use manual TV address + code entry instead.");
                Toast.makeText(this, "Camera permission denied", Toast.LENGTH_SHORT).show();
            }
        }
    }

    @Override
    public void surfaceCreated(SurfaceHolder h) {
        surfaceReady = true;
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) openCamera();
    }

    @Override
    public void surfaceChanged(SurfaceHolder h, int format, int width, int height) { }

    @Override
    public void surfaceDestroyed(SurfaceHolder h) {
        surfaceReady = false;
        releaseCamera();
    }

    @SuppressWarnings("deprecation")
    private void openCamera() {
        if (camera != null || done.get()) return;
        try {
            camera = Camera.open();
            if (camera == null) {
                hint.setText("No camera available. Press Back and use manual TV address + code entry.");
                return;
            }
            Camera.CameraInfo info = new Camera.CameraInfo();
            Camera.getCameraInfo(0, info);
            int degrees = getWindowManager().getDefaultDisplay().getRotation() == 0 ? 0 : 90;
            if (info.facing == Camera.CameraInfo.CAMERA_FACING_FRONT) {
                rotation = (info.orientation + degrees) % 360;
                rotation = (360 - rotation) % 360;
            } else {
                rotation = (info.orientation - degrees + 360) % 360;
            }
            Camera.Parameters p = camera.getParameters();
            List<Camera.Size> sizes = p.getSupportedPreviewSizes();
            Camera.Size best = null;
            long bestArea = -1;
            for (Camera.Size s : sizes) {
                long area = (long) s.width * s.height;
                if (s.width > 1280 || s.height > 1280) continue;
                if (area > bestArea && area <= 1280L * 800L) { best = s; bestArea = area; }
            }
            if (best == null && sizes != null && !sizes.isEmpty()) best = sizes.get(0);
            if (best != null) {
                previewW = best.width;
                previewH = best.height;
                p.setPreviewSize(previewW, previewH);
            }
            List<String> focusModes = p.getSupportedFocusModes();
            if (focusModes != null) {
                if (focusModes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO)) p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_VIDEO);
                else if (focusModes.contains(Camera.Parameters.FOCUS_MODE_AUTO)) p.setFocusMode(Camera.Parameters.FOCUS_MODE_AUTO);
            }
            camera.setParameters(p);
            camera.setDisplayOrientation(90);
            camera.setPreviewDisplay(holder);
            camera.setPreviewCallback(new Camera.PreviewCallback() {
                @Override
                public void onPreviewFrame(byte[] data, Camera cam) {
                    if (data == null || done.get() || previewW <= 0 || previewH <= 0) return;
                    if (!decoding.compareAndSet(false, true)) return;
                    final byte[] frame = data.clone();
                    final int w = previewW, h = previewH;
                    try {
                        decodePool.execute(new Runnable() {
                            @Override public void run() {
                                try { decodeFrame(frame, w, h); }
                                catch (Throwable ignored) { }
                                finally { decoding.set(false); }
                            }
                        });
                    } catch (Exception e) {
                        decoding.set(false);
                    }
                }
            });
            camera.startPreview();
        } catch (Exception e) {
            releaseCamera();
            hint.setText("Could not open the camera. Press Back and use manual TV address + code entry.");
        }
    }

    private void decodeFrame(byte[] nv21, int w, int h) {
        if (done.get()) return;
        byte[] lum = null;
        int outW, outH;
        if (rotation == 90 || rotation == 270) {
            outW = h; outH = w;
            lum = new byte[outW * outH];
            if (rotation == 90) {
                for (int y = 0; y < h; y++) {
                    int row = y * w;
                    int nx = h - 1 - y;
                    for (int x = 0; x < w; x++) lum[x * outW + nx] = nv21[row + x];
                }
            } else {
                for (int y = 0; y < h; y++) {
                    int row = y * w;
                    for (int x = 0; x < w; x++) lum[(w - 1 - x) * outW + y] = nv21[row + x];
                }
            }
        } else {
            outW = w; outH = h;
            lum = new byte[w * h];
            System.arraycopy(nv21, 0, lum, 0, Math.min(lum.length, nv21.length));
        }
        try {
            PlanarYUVLuminanceSource source = new PlanarYUVLuminanceSource(lum, outW, outH, 0, 0, outW, outH, false);
            BinaryBitmap bitmap = new BinaryBitmap(new HybridBinarizer(source));
            Result result = reader.decodeWithState(bitmap);
            if (result != null && result.getText() != null && !result.getText().trim().isEmpty()) {
                finishWithResult(result.getText().trim());
            }
        } catch (Exception ignored) {
            // No QR in this frame (NotFound / Checksum / Format) - keep scanning.
        }
    }

    private void finishWithResult(final String text) {
        if (!done.compareAndSet(false, true)) return;
        main.post(new Runnable() {
            @Override public void run() {
                releaseCamera();
                Intent data = new Intent();
                data.putExtra(EXTRA_RESULT, text);
                setResult(RESULT_OK, data);
                finish();
            }
        });
    }

    @SuppressWarnings("deprecation")
    private void releaseCamera() {
        Camera c = camera;
        camera = null;
        if (c != null) {
            try { c.setPreviewCallback(null); } catch (Exception ignored) { }
            try { c.stopPreview(); } catch (Exception ignored) { }
            try { c.release(); } catch (Exception ignored) { }
        }
    }

    @Override
    protected void onPause() {
        releaseCamera();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        done.set(true);
        releaseCamera();
        try { if (decodePool != null) decodePool.shutdownNow(); } catch (Exception ignored) { }
        try { if (cameraThread != null) cameraThread.quitSafely(); } catch (Exception ignored) { }
        super.onDestroy();
    }

    /** Dark scrim with a clear square frame and AstraX accent corners. */
    private static final class ScannerOverlay extends View {
        private final Paint scrim = new Paint();
        private final Paint frame = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint accent = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF rect = new RectF();

        ScannerOverlay(Activity a) {
            super(a);
            scrim.setColor(0xB0000000);
            frame.setColor(0xFFFFFFFF);
            frame.setStyle(Paint.Style.STROKE);
            frame.setStrokeWidth(a.getResources().getDisplayMetrics().density * 2f);
            accent.setColor(0xFF7C5CFF);
            accent.setStyle(Paint.Style.STROKE);
            accent.setStrokeWidth(a.getResources().getDisplayMetrics().density * 4f);
            accent.setStrokeCap(Paint.Cap.ROUND);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            int w = getWidth(), h = getHeight();
            float side = Math.min(w * 0.72f, h * 0.46f);
            float left = (w - side) / 2f;
            float top = (h - side) / 2f - h * 0.02f;
            rect.set(left, top, left + side, top + side);
            float d = getResources().getDisplayMetrics().density;
            float radius = 26f * d;
            canvas.drawRect(0, 0, w, rect.top, scrim);
            canvas.drawRect(0, rect.bottom, w, h, scrim);
            canvas.drawRect(0, rect.top, rect.left, rect.bottom, scrim);
            canvas.drawRect(rect.right, rect.top, w, rect.bottom, scrim);
            canvas.drawRoundRect(rect, radius, radius, frame);
            float len = 42f * d;
            float off = 6f * d;
            // Top-left
            canvas.drawLine(rect.left - off, rect.top - off + len, rect.left - off, rect.top - off, accent);
            canvas.drawLine(rect.left - off, rect.top - off, rect.left - off + len, rect.top - off, accent);
            // Top-right
            canvas.drawLine(rect.right + off - len, rect.top - off, rect.right + off, rect.top - off, accent);
            canvas.drawLine(rect.right + off, rect.top - off, rect.right + off, rect.top - off + len, accent);
            // Bottom-left
            canvas.drawLine(rect.left - off, rect.bottom + off - len, rect.left - off, rect.bottom + off, accent);
            canvas.drawLine(rect.left - off, rect.bottom + off, rect.left - off + len, rect.bottom + off, accent);
            // Bottom-right
            canvas.drawLine(rect.right + off - len, rect.bottom + off, rect.right + off, rect.bottom + off, accent);
            canvas.drawLine(rect.right + off, rect.bottom + off - len, rect.right + off, rect.bottom + off, accent);
        }
    }
}
