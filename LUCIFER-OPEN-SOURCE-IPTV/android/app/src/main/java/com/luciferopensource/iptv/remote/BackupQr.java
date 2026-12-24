package com.luciferopensource.iptv.remote;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.util.Base64;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.EnumMap;
import java.util.Map;
import java.util.zip.Deflater;
import java.util.zip.DeflaterOutputStream;
import java.util.zip.Inflater;
import java.util.zip.InflaterOutputStream;

/** Compact backup code + QR generator for Lucifer AstraX sync backups. */
public final class BackupQr {
    public static final String PREFIX_RAW = "ASTRAX-BACKUP1:";
    public static final String PREFIX_DEFLATE = "ASTRAX-BACKUP1Z:";
    public static final int MAX_CODE_CHARS = 2300;

    private BackupQr() { }

    public static String encode(JSONObject sync) throws Exception {
        if (sync == null) throw new Exception("Nothing to export");
        byte[] raw = sync.toString().getBytes(StandardCharsets.UTF_8);
        String plain = PREFIX_RAW + Base64.encodeToString(raw, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        String packed = PREFIX_DEFLATE + Base64.encodeToString(deflate(raw), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        String code = packed.length() < plain.length() ? packed : plain;
        if (code.length() > MAX_CODE_CHARS) throw new Exception("Backup is too large for a QR code - use Export backup file");
        return code;
    }

    public static JSONObject decode(String text) throws Exception {
        String s = text == null ? "" : text.trim();
        boolean packed = s.startsWith(PREFIX_DEFLATE);
        if (!packed && !s.startsWith(PREFIX_RAW)) throw new Exception("Not a Lucifer AstraX backup QR");
        String body = s.substring(packed ? PREFIX_DEFLATE.length() : PREFIX_RAW.length());
        byte[] bytes = Base64.decode(body, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        String json = new String(packed ? inflate(bytes) : bytes, StandardCharsets.UTF_8);
        JSONObject obj = new JSONObject(json);
        if (!SyncMapper.SCHEMA.equals(obj.optString("schema", ""))) throw new Exception("Unsupported backup QR");
        return obj;
    }

    public static Bitmap qrBitmap(String code, int sizePx) throws Exception {
        Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
        hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.L);
        hints.put(EncodeHintType.MARGIN, 1);
        BitMatrix matrix = new QRCodeWriter().encode(code, BarcodeFormat.QR_CODE, sizePx, sizePx, hints);
        int w = matrix.getWidth(), h = matrix.getHeight();
        int[] pixels = new int[w * h];
        for (int y = 0; y < h; y++) {
            int off = y * w;
            for (int x = 0; x < w; x++) pixels[off + x] = matrix.get(x, y) ? Color.BLACK : Color.WHITE;
        }
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        bmp.setPixels(pixels, 0, w, 0, 0, w, h);
        return bmp;
    }

    private static byte[] deflate(byte[] input) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        try (DeflaterOutputStream out = new DeflaterOutputStream(bos, new Deflater(Deflater.BEST_COMPRESSION))) {
            out.write(input);
        }
        return bos.toByteArray();
    }

    private static byte[] inflate(byte[] input) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        try (InflaterOutputStream out = new InflaterOutputStream(bos, new Inflater())) {
            out.write(input);
        }
        return bos.toByteArray();
    }
}
