package com.luciferopensource.iptv.remote;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.widget.NestedScrollView;

import com.luciferopensource.iptv.BaseActivity;
import com.luciferopensource.iptv.R;
import com.luciferopensource.iptv.SettingsActivity;
import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Prefs;
import com.luciferopensource.iptv.data.SourceConfig;
import com.luciferopensource.iptv.ui.Ui;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Phone side of LUCIFER Phone Remote & Sync: scan the TV QR or enter the TV
 * address + 6-digit code, then use the phone as a remote, type/send StreamBox
 * links without TV OSK, and sync sources / favourites / settings.
 */
public class RemoteActivity extends BaseActivity {
    private static final int REQ_SCAN = 901;
    private static final int REQ_EXPORT = 902;
    private static final int REQ_IMPORT = 903;
    private static final int REQ_SCAN_BACKUP = 904;
    private static final int REQ_VOICE_REMOTE = 905;
    private static final int REQ_VOICE_COPILOT = 906;
    private static final int REQ_CAST_PICK = 907;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private RemoteStore store;
    private RemoteDevice current;
    private LinearLayout content;
    private TextView statusLine;
    private EditText hostInput, codeInput;
    private EditText searchInput, linkInput, nameInput, playLinkInput;
    private NestedScrollView rootScroll;
    private TextView modeBtn, castStatus, castStopBtn;
    private LanCastServer castServer;
    private boolean addMode = false;
    private boolean busy = false;
    private boolean voiceCopilot = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        store = new RemoteStore(this);
        current = store.active();
        buildRoot();
        render();
        if (current != null) verifySaved(current);
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    private void buildRoot() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.VERTICAL);
        header.setPadding(dp(16), dp(14), dp(16), dp(8));
        TextView title = Ui.text(this, "Phone remote & sync", 26, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Scan QR to pair, remote, play links, continue on TV & cast", 12, ui.muted);
        header.addView(title);
        header.addView(sub);
        root.addView(header);

        NestedScrollView scroll = new NestedScrollView(this);
        rootScroll = scroll;
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(12), 0, dp(12), dp(84));
        scroll.addView(content, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        addBottom(root, SettingsActivity.class);
        setContentView(root);
    }

    private int dp(int v) { return Ui.dp(this, v); }

    private void render() {
        if (content == null) return;
        content.removeAllViews();
        hostInput = codeInput = searchInput = linkInput = nameInput = playLinkInput = null;
        modeBtn = null;
        castStatus = null;
        castStopBtn = null;
        if (current == null) renderPairing();
        else renderRemote();
        Ui.applyTypography(content);
    }

    private LinearLayout card() {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setPadding(dp(16), dp(14), dp(16), dp(14));
        c.setBackground(Ui.surface(this, dp(18)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, dp(6), 0, dp(10));
        c.setLayoutParams(lp);
        return c;
    }

    private TextView heading(String text) {
        TextView t = Ui.text(this, text, 17, ui.text);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        return t;
    }

    private TextView desc(String text) {
        TextView t = Ui.text(this, text, 12, ui.muted);
        t.setLineSpacing(0, 1.12f);
        t.setPadding(0, dp(4), 0, dp(8));
        return t;
    }

    private TextView button(String label, boolean primary, View.OnClickListener click) {
        TextView t = new TextView(this);
        t.setText(label);
        t.setTextSize(15);
        t.setGravity(Gravity.CENTER);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setTextColor(primary ? 0xFFFFFFFF : ui.text);
        t.setPadding(dp(12), dp(12), dp(12), dp(12));
        t.setBackground(primary ? Ui.rounded(ui.accent, dp(14)) : Ui.surface(this, dp(14)));
        t.setClickable(true);
        t.setFocusable(true);
        t.setMinHeight(dp(46));
        t.setContentDescription(label);
        t.setOnClickListener(v -> { Ui.haptic(v); if (click != null) click.onClick(v); });
        return t;
    }

    private EditText field(String hint, String value, int inputType) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setText(value == null ? "" : value);
        e.setTextSize(15);
        e.setTextColor(ui.text);
        e.setHintTextColor(ui.muted);
        e.setInputType(inputType);
        e.setSingleLine(true);
        e.setPadding(dp(12), dp(4), dp(12), dp(4));
        e.setBackground(Ui.surface(this, dp(12)));
        return e;
    }

    private LinearLayout.LayoutParams rowLp() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, dp(6), 0, 0);
        return lp;
    }

    private LinearLayout row() {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setGravity(Gravity.CENTER_VERTICAL);
        return r;
    }

    private void addRowButton(LinearLayout row, TextView btn, int leftMarginDp) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        if (leftMarginDp > 0) lp.leftMargin = dp(leftMarginDp);
        row.addView(btn, lp);
    }

    /* ------------------------------------------------------------------ pairing */

    private void renderPairing() {
        LinearLayout c = card();
        c.addView(heading("Pair with your TV"));
        c.addView(desc("On the TV tap the cast icon in the header (or Settings → Phone Remote & Sync) to show the QR, then scan it with this phone. Both devices must be on the same Wi-Fi. Pairs in about 2 seconds — no IP typing."));
        TextView scan = button("Scan TV QR", true, v -> startActivityForResult(new Intent(this, QrScanActivity.class), REQ_SCAN));
        c.addView(scan, rowLp());
        content.addView(c);
        addRemoteLegend();
        // Don't auto-open the soft keyboard on entering this screen; keep the
        // primary Scan button focused until the user taps a text field.
        scan.setFocusableInTouchMode(true);
        scan.requestFocus();

        LinearLayout m = card();
        m.addView(heading("Enter TV code manually"));
        m.addView(desc("Use this if the camera is unavailable. The TV shows the address (IP:port) and 6-digit pairing code."));
        hostInput = field("TV address (IP or IP:port)", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        codeInput = field("6-digit pairing code", "", InputType.TYPE_CLASS_NUMBER);
        m.addView(hostInput, rowLp());
        m.addView(codeInput, rowLp());
        TextView connect = button("Connect", false, v -> connectManual());
        m.addView(connect, rowLp());
        content.addView(m);

        List<RemoteDevice> devices = store.devices();
        if (!devices.isEmpty()) {
            LinearLayout s = card();
            s.addView(heading("Saved TVs"));
            s.addView(desc("Tap a TV to reconnect. Remove it if you no longer use that TV."));
            for (final RemoteDevice d : devices) {
                LinearLayout r = row();
                LinearLayout texts = new LinearLayout(this);
                texts.setOrientation(LinearLayout.VERTICAL);
                TextView n = Ui.text(this, d.tvName + "  ·  " + d.address(), 14, ui.text);
                n.setTypeface(n.getTypeface(), Typeface.BOLD);
                TextView sub = Ui.text(this, (d.platform.isEmpty() ? "Lucifer AstraX TV" : d.platform) + (d.version.isEmpty() ? "" : "  ·  " + d.version), 11, ui.muted);
                texts.addView(n);
                texts.addView(sub);
                texts.setPadding(dp(8), dp(6), dp(4), dp(6));
                texts.setOnClickListener(v -> selectDevice(d));
                r.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
                TextView rm = button("Remove", false, v -> {
                    store.forgetDevice(d.key());
                    render();
                    Ui.toast(this, "Saved TV removed");
                });
                LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                r.addView(rm, rlp);
                LinearLayout.LayoutParams wrap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                wrap.setMargins(0, dp(6), 0, 0);
                s.addView(r, wrap);
            }
            content.addView(s);
        }
    }

    private void connectManual() {
        if (busy) return;
        String raw = hostInput == null ? "" : hostInput.getText().toString().trim();
        String code = codeInput == null ? "" : codeInput.getText().toString().replaceAll("\\D", "");
        if (raw.isEmpty()) { Ui.toast(this, "Enter the TV address shown on the TV"); return; }
        if (code.length() != 6) { Ui.toast(this, "Enter the 6-digit pairing code from the TV"); return; }
        String[] hp = RemoteTvClient.normalizeAddress(raw, 47831);
        if (hp == null) { Ui.toast(this, "That TV address does not look right"); return; }
        pairWith(hp[0], Integer.parseInt(hp[1]), code);
    }

    private void pairWith(final String host, final int port, final String code) {
        if (busy) return;
        busy = true;
        setStatus("Pairing with TV…");
        final String phoneName = phoneName();
        io.execute(() -> {
            try {
                final RemoteDevice d = RemoteTvClient.pair(host, port, code, phoneName);
                main.post(() -> {
                    busy = false;
                    store.saveDevice(d);
                    current = d;
                    render();
                    if (rootScroll != null) rootScroll.scrollTo(0, 0);
                    Ui.toast(RemoteActivity.this, "Paired with " + d.tvName);
                });
            } catch (final Exception e) {
                main.post(() -> {
                    busy = false;
                    Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Pairing failed" : e.getMessage());
                });
            }
        });
    }

    private String phoneName() {
        String m = ((Build.MANUFACTURER == null ? "" : Build.MANUFACTURER) + " " + (Build.MODEL == null ? "" : Build.MODEL)).replaceAll("\\s+", " ").trim();
        if (m.isEmpty()) m = "Android phone";
        return "Lucifer AstraX on " + m;
    }

    /** Parses a TV QR payload: http://IP:PORT/pair?c=CODE or lucifer://pair?host=...&port=...&code=... */
    public static String[] parsePairQr(String text) {
        if (text == null) return null;
        String s = text.trim();
        try {
            if (s.toLowerCase(Locale.ROOT).startsWith("http://") || s.toLowerCase(Locale.ROOT).startsWith("https://")) {
                Uri u = Uri.parse(s);
                String host = u.getHost();
                int port = u.getPort();
                if (port <= 0 || port > 65535) port = 47831;
                String code = u.getQueryParameter("c");
                if (code == null) code = u.getQueryParameter("code");
                if (host != null && code != null) {
                    code = code.replaceAll("\\D", "");
                    if (code.length() == 6) return new String[]{host, String.valueOf(port), code};
                }
            }
            if (s.toLowerCase(Locale.ROOT).startsWith("lucifer://")) {
                Uri u = Uri.parse(s);
                String host = u.getQueryParameter("host");
                String port = u.getQueryParameter("port");
                String code = u.getQueryParameter("code");
                if (code == null) code = u.getQueryParameter("c");
                if (host != null && code != null) {
                    int p = 47831;
                    try { if (port != null) p = Integer.parseInt(port); } catch (Exception ignored) { }
                    code = code.replaceAll("\\D", "");
                    if (code.length() == 6 && p > 0 && p < 65536) return new String[]{host, String.valueOf(p), code};
                }
            }
        } catch (Exception ignored) { }
        return null;
    }

    private void selectDevice(final RemoteDevice d) {
        current = d;
        store.setActive(d.key());
        render();
        verifySaved(d);
    }

    private void verifySaved(final RemoteDevice d) {
        io.execute(() -> {
            try {
                JSONObject j = RemoteTvClient.state(d);
                JSONObject tv = j.optJSONObject("tv");
                final RemoteDevice updated = tv == null ? d : new RemoteDevice(d.host, d.port, d.token,
                        tv.optString("name", d.tvName), tv.optString("platform", d.platform), tv.optString("version", d.version));
                main.post(() -> {
                    if (current != null && current.key().equals(d.key())) {
                        current = updated;
                        store.saveDevice(updated);
                        setStatus("Connected");
                    }
                });
            } catch (RemoteTvClient.AuthException ae) {
                main.post(() -> {
                    store.forgetDevice(d.key());
                    if (current != null && current.key().equals(d.key())) {
                        current = null;
                        render();
                        Ui.toast(RemoteActivity.this, "Pairing expired. Scan the TV QR again.");
                    }
                });
            } catch (Exception e) {
                main.post(() -> setStatus("TV unreachable - check both devices are on the same Wi-Fi"));
            }
        });
    }

    /* ------------------------------------------------------------------ connected */

    private void renderRemote() {
        final RemoteDevice d = current;

        LinearLayout top = card();
        LinearLayout tr = row();
        TextView dot = Ui.text(this, "●", 18, 0xFF34D399);
        tr.addView(dot);
        LinearLayout tt = new LinearLayout(this);
        tt.setOrientation(LinearLayout.VERTICAL);
        tt.setPadding(dp(8), 0, 0, 0);
        TextView name = heading(d.tvName);
        String subText = (d.platform.isEmpty() ? "Lucifer AstraX TV" : d.platform) + (d.version.isEmpty() ? "" : "  ·  v" + d.version) + "  ·  " + d.address();
        TextView sub = Ui.text(this, subText, 12, ui.muted);
        tt.addView(name);
        tt.addView(sub);
        tr.addView(tt, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        top.addView(tr);
        statusLine = Ui.text(this, "Connected", 12, ui.accent2);
        statusLine.setPadding(0, dp(6), 0, 0);
        top.addView(statusLine);
        TextView switchBtn = button("Switch TV / Pair new", false, v -> { current = null; store.setActive(""); render(); });
        top.addView(switchBtn, rowLp());
        content.addView(top);

        // Continue on TV (phone -> TV handoff)
        LinearLayout hand = card();
        hand.addView(heading("Continue on TV"));
        JSONObject lastJ = null;
        try { String lps = prefs.lastPlayed(); if (lps != null && !lps.isEmpty()) lastJ = new JSONObject(lps); } catch (Exception ignored) { }
        if (lastJ != null && System.currentTimeMillis() - lastJ.optLong("at", 0L) < 48L * 3600L * 1000L) {
            final JSONObject last = lastJ;
            String nm = last.optString("name", "Last channel");
            boolean live = last.optBoolean("live", true);
            long posMs = last.optLong("pos", 0L);
            hand.addView(desc("Phone par chal raha tha: " + nm + (live || posMs < 5000L ? "" : "  ·  " + fmtPos(posMs)) + "\nTV par usi channel" + (live ? "" : " aur position") + " se continue karo."));
            TextView cont = button("\u25B6 Continue on TV — " + nm, true, v -> sendHandoff(last));
            cont.setContentDescription("Continue on TV: " + nm);
            hand.addView(cont, rowLp());
        } else {
            hand.addView(desc("Play a channel or video on this phone, then come back here and tap Continue on TV — the TV resumes the same channel/position."));
        }
        content.addView(hand);

        // D-pad
        LinearLayout padCard = card();
        padCard.addView(heading("Remote"));
        GridLayout pad = new GridLayout(this);
        pad.setColumnCount(3);
        pad.setAlignmentMode(GridLayout.ALIGN_BOUNDS);
        addPad(pad, "", null);
        addPad(pad, "▲", "up");
        addPad(pad, "", null);
        addPad(pad, "◀", "left");
        addPad(pad, "OK", "ok", true);
        addPad(pad, "▶", "right");
        addPad(pad, "", null);
        addPad(pad, "▼", "down");
        addPad(pad, "", null);
        padCard.addView(pad, rowLp());
        LinearLayout r1 = row();
        addRowButton(r1, button("Back", false, v -> sendKey("back")), 0);
        addRowButton(r1, button("Home", false, v -> sendKey("home")), 8);
        addRowButton(r1, button("Menu", false, v -> sendKey("menu")), 8);
        padCard.addView(r1, rowLp());
        LinearLayout r2 = row();
        addRowButton(r2, button("CH −", false, v -> sendKey("chdown")), 0);
        addRowButton(r2, button("CH +", false, v -> sendKey("chup")), 8);
        padCard.addView(r2, rowLp());
        content.addView(padCard);

        // Volume
        LinearLayout vol = card();
        vol.addView(heading("Volume"));
        LinearLayout vr = row();
        addRowButton(vr, button("Vol −", false, v -> sendKey("voldown")), 0);
        addRowButton(vr, button("Mute", false, v -> sendKey("mute")), 8);
        addRowButton(vr, button("Vol +", false, v -> sendKey("volup")), 8);
        vol.addView(vr, rowLp());
        content.addView(vol);

        // Search
        LinearLayout search = card();
        search.addView(heading("Search on TV"));
        search.addView(desc("Type here and send — no TV keyboard needed. Letters, numbers and spaces work on the TV search screen."));
        searchInput = field("Channel or show name", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS);
        searchInput.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        searchInput.setOnEditorActionListener((v, actionId, event) -> { sendSearch(); return true; });
        search.addView(searchInput, rowLp());
        LinearLayout searchBtns = row();
        addRowButton(searchBtns, button("\uD83C\uDFA4 Speak (phone mic)", false, v -> startVoiceRemote()), 0);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        slp.leftMargin = dp(8);
        TextView sendBtn = button("Search on TV", true, v -> sendSearch());
        sendBtn.setContentDescription("Send the search to the TV");
        searchBtns.addView(sendBtn, slp);
        search.addView(searchBtns, rowLp());
        LinearLayout copilotBtns = row();
        addRowButton(copilotBtns, button("\u2726 Ask Copilot on TV", false, v -> sendCopilot()), 0);
        addRowButton(copilotBtns, button("\uD83C\uDFA4 Copilot voice", true, v -> startVoiceRemote(true)), 8);
        search.addView(copilotBtns, rowLp());
        TextView voiceHint = Ui.text(this, "Tap Speak and talk \u2014 the phone mic turns your voice into a search and sends it to the TV search screen. Copilot buttons above ask the TV Copilot in natural language (e.g. \u201ccricket lagao\u201d, \u201caaj raat 9 baje movie\u201d) \u2014 free and on-device.", 11, ui.muted);
        voiceHint.setPadding(0, dp(8), 0, 0);
        search.addView(voiceHint);
        content.addView(search);

        addRemoteLegend();

        // Play a link on TV
        LinearLayout pl = card();
        pl.addView(heading("Play a link on TV"));
        pl.addView(desc("Paste any direct video or stream link (mp4, m3u8, webm, mp3…) — the TV starts playing it immediately."));
        playLinkInput = field("https://… video or stream link", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        pl.addView(playLinkInput, rowLp());
        TextView playBtn = button("\u25B6 Play on TV", true, v -> sendPlayLink());
        playBtn.setContentDescription("Play the pasted link on TV");
        pl.addView(playBtn, rowLp());
        content.addView(pl);

        // Cast phone audio / video over Wi-Fi
        LinearLayout cast = card();
        cast.addView(heading("Cast phone audio / video"));
        cast.addView(desc("Pick a video or song on this phone — it streams over your Wi-Fi to the TV. Keep this screen open (you can switch apps) while casting."));
        TextView pickCast = button("\uD83D\uDCFA Choose video / audio to cast", true, v -> pickCastMedia());
        pickCast.setContentDescription("Choose phone audio or video to cast to TV");
        cast.addView(pickCast, rowLp());
        castStatus = Ui.text(this, "", 12, ui.muted);
        castStatus.setPadding(0, dp(8), 0, 0);
        cast.addView(castStatus);
        if (castServer != null && castServer.isRunning()) {
            castStopBtn = button("Stop casting", false, v -> stopCasting());
            cast.addView(castStopBtn, rowLp());
        } else castStopBtn = null;
        updateCastUi();
        content.addView(cast);

        // StreamBox send
        LinearLayout sb = card();
        sb.addView(heading("Send StreamBox ID / link to TV"));
        sb.addView(desc("Type or paste the new StreamBox ID, token or streambox://open/ link here. TV updates immediately without its on-screen keyboard."));
        linkInput = field("streambox://open/… or 32-character token", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        sb.addView(linkInput, rowLp());
        nameInput = field("Title (optional, e.g. JioTv Plus)", "", InputType.TYPE_CLASS_TEXT);
        sb.addView(nameInput, rowLp());
        modeBtn = button("Mode: Replace Main StreamBox source", false, v -> { addMode = !addMode; updateModeLabel(); });
        updateModeLabel();
        sb.addView(modeBtn, rowLp());
        sb.addView(button("Send to TV", true, v -> sendStreamBox()), rowLp());
        content.addView(sb);

        // Sync
        LinearLayout sync = card();
        sync.addView(heading("Sync & backup"));
        sync.addView(desc("Sources, favourites and appearance move between this phone and the TV. Favourites match by channel name; TV-only settings are carried when hopping between TVs. Export/import a JSON backup file or a backup QR."));
        sync.addView(button("Pull from TV → Phone", false, v -> pullSync()), rowLp());
        sync.addView(button("Push Phone → TV", false, v -> pushSync()), rowLp());
        LinearLayout br = row();
        addRowButton(br, button("Export backup file", false, v -> exportBackup()), 0);
        addRowButton(br, button("Import backup file", false, v -> importBackup()), 8);
        sync.addView(br, rowLp());
        LinearLayout qrRow = row();
        addRowButton(qrRow, button("Export backup QR", false, v -> exportBackupQr()), 0);
        addRowButton(qrRow, button("Import backup QR", false, v -> importBackupQr()), 8);
        sync.addView(qrRow, rowLp());
        content.addView(sync);

        statusLine.setText("Connected");
    }


    /** Phase 4: remote key legend (shown with and without a paired TV; also good for TalkBack users). */
    private void addRemoteLegend() {
        LinearLayout legend = card();
        legend.addView(heading("TV remote key legend"));
        legend.addView(desc("What the physical TV remote buttons do inside Lucifer AstraX:"));
        String[][] keys = {
                {"D-pad \u25B2\u25BC\u25C0\u25B6", "Move focus between tabs, cards and guide rows"},
                {"OK / Enter", "Open the focused channel or programme, or play / pause a video"},
                {"Back", "Close a dialog or sheet; then leave the player"},
                {"Home", "Go to the TV home screen"},
                {"Menu", "Open the Lucifer player menu or source list"},
                {"CH + / CH \u2212", "Next / previous channel in the current list"},
                {"Vol + / \u2212, Mute", "TV volume; use the in-app volume bar for app volume"},
                {"\uD83C\uDFA4 Mic / Voice", "Voice search: speak a channel, movie or show name"},
                {"0 \u2013 9", "Type a channel number in the player, then OK to tune"}
        };
        for (String[] kv : keys) {
            LinearLayout kr = new LinearLayout(this);
            kr.setOrientation(LinearLayout.HORIZONTAL);
            kr.setGravity(Gravity.CENTER_VERTICAL);
            kr.setPadding(0, dp(8), 0, dp(2));
            TextView k = Ui.text(this, kv[0], 12, ui.accent2);
            k.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
            kr.addView(k, new LinearLayout.LayoutParams(dp(112), ViewGroup.LayoutParams.WRAP_CONTENT));
            TextView descT = Ui.text(this, kv[1], 12, ui.text2);
            kr.addView(descT, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            kr.setContentDescription(kv[0] + ": " + kv[1]);
            legend.addView(kr);
        }
        content.addView(legend);
    }

    private void addPad(GridLayout pad, String label, final String key) {
        addPad(pad, label, key, false);
    }

    private void addPad(GridLayout pad, String label, final String key, boolean primary) {
        int cell = (getResources().getDisplayMetrics().widthPixels - dp(12 + 16 + 62)) / 3;
        if (label == null || label.isEmpty() || key == null) {
            View spacer = new View(this);
            GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
            lp.width = cell; lp.height = dp(52);
            lp.setMargins(dp(2), dp(2), dp(2), dp(2));
            spacer.setLayoutParams(lp);
            pad.addView(spacer);
            return;
        }
        TextView b = button(label, primary, v -> sendKey(key));
        if (primary) b.setTextSize(18);
        String cd = "up".equals(key) ? "Up" : "down".equals(key) ? "Down" : "left".equals(key) ? "Left" : "right".equals(key) ? "Right" : "ok".equals(key) ? "OK" : label;
        b.setContentDescription(cd);
        GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
        lp.width = cell; lp.height = dp(52);
        lp.setMargins(dp(2), dp(2), dp(2), dp(2));
        b.setLayoutParams(lp);
        pad.addView(b);
    }

    // ---- Play link, Continue on TV handoff and LAN casting ----
    private static String titleFromUrl(String url) {
        try {
            String p = Uri.parse(url).getPath();
            if (p == null) return "Phone link";
            int slash = p.lastIndexOf('/');
            String last = slash >= 0 ? p.substring(slash + 1) : p;
            last = URLDecoder.decode(last, "UTF-8").replace('_', ' ').trim();
            if (last.length() > 60) last = last.substring(0, 60);
            return last.isEmpty() ? "Phone link" : last;
        } catch (Exception e) { return "Phone link"; }
    }

    private static String fmtPos(long ms) {
        long s = Math.max(0, ms / 1000L);
        long h = s / 3600, m = (s % 3600) / 60, sec = s % 60;
        return (h > 0 ? h + ":" + String.format(Locale.ROOT, "%02d", m) : String.valueOf(m)) + ":" + String.format(Locale.ROOT, "%02d", sec);
    }

    private void sendPlayLink() {
        final RemoteDevice d = current;
        if (d == null || busy) return;
        final String url = playLinkInput == null ? "" : playLinkInput.getText().toString().trim();
        if (!(url.startsWith("http://") || url.startsWith("https://")) || url.length() > 2048 || url.contains(" ")) {
            Ui.toast(this, "Paste a valid http(s) video or stream link");
            return;
        }
        final String title = titleFromUrl(url);
        busy = true;
        setStatus("Sending link to TV…");
        io.execute(() -> {
            try {
                RemoteTvClient.playLink(d, url, title, 0);
                main.post(() -> {
                    busy = false;
                    setStatus("Playing on TV: " + title);
                    Ui.toast(RemoteActivity.this, "\u25B6 Playing on TV: " + title);
                });
            } catch (RemoteTvClient.AuthException ae) {
                busy = false;
                authLost();
            } catch (final Exception e) {
                main.post(() -> {
                    busy = false;
                    setStatus("Send failed");
                    Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not send link" : e.getMessage());
                });
            }
        });
    }

    private void sendHandoff(final JSONObject last) {
        final RemoteDevice d = current;
        if (d == null || busy || last == null) return;
        final JSONObject p = new JSONObject();
        try {
            p.put("channelId", last.optString("id", ""));
            p.put("name", last.optString("name", ""));
            p.put("url", last.optString("url", ""));
            p.put("logo", last.optString("logo", ""));
            p.put("positionSec", last.optLong("pos", 0L) / 1000.0);
            p.put("durationSec", last.optLong("dur", 0L) / 1000.0);
            p.put("live", last.optBoolean("live", true));
        } catch (Exception ignored) { }
        busy = true;
        setStatus("Continuing on TV…");
        io.execute(() -> {
            try {
                RemoteTvClient.handoff(d, p);
                main.post(() -> {
                    busy = false;
                    setStatus("Continued on TV");
                    Ui.toast(RemoteActivity.this, "\u25B6 Continued on " + d.tvName + ": " + last.optString("name", ""));
                });
            } catch (RemoteTvClient.AuthException ae) {
                busy = false;
                authLost();
            } catch (final Exception e) {
                main.post(() -> {
                    busy = false;
                    setStatus("Handoff failed");
                    Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not continue on TV" : e.getMessage());
                });
            }
        });
    }

    private void pickCastMedia() {
        if (current == null) { Ui.toast(this, "Pair a TV first"); return; }
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"video/*", "audio/*"});
        try { startActivityForResult(i, REQ_CAST_PICK); }
        catch (Exception e) { Ui.toast(this, "No file picker available on this phone"); }
    }

    private void startCast(final Uri uri) {
        final RemoteDevice d = current;
        if (d == null || uri == null) return;
        final String name = LanCastServer.displayName(this, uri);
        final String title = name == null || name.isEmpty() ? "Phone media" : name;
        String mt = null;
        try { mt = getContentResolver().getType(uri); } catch (Exception ignored) { }
        final String mime = LanCastServer.guessMime(title, mt);
        setStatus("Starting cast…");
        io.execute(() -> {
            try {
                if (castServer != null) { try { castServer.stop(); } catch (Exception ignored) { } }
                final LanCastServer srv = new LanCastServer(RemoteActivity.this, uri, mime, title);
                final String url = srv.start();
                castServer = srv;
                RemoteTvClient.cast(d, url, title, mime);
                main.post(() -> {
                    setStatus("Casting: " + title);
                    Ui.toast(RemoteActivity.this, "Casting to " + d.tvName + ": " + title);
                    if (current != null) render();
                });
            } catch (RemoteTvClient.AuthException ae) {
                main.post(this::authLost);
            } catch (final Exception e) {
                main.post(() -> {
                    setStatus("Cast failed");
                    Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not start casting" : e.getMessage());
                    if (current != null) render();
                });
            }
        });
    }

    private void stopCasting() {
        final RemoteDevice d = current;
        final LanCastServer srv = castServer;
        castServer = null;
        if (srv != null) { try { srv.stop(); } catch (Exception ignored) { } }
        if (d != null) io.execute(() -> { try { RemoteTvClient.stopCast(d); } catch (Exception ignored) { } });
        Ui.toast(this, "Casting stopped");
        setStatus("Casting stopped");
        render();
    }

    private void updateCastUi() {
        if (castStatus == null) return;
        if (castServer != null && castServer.isRunning()) castStatus.setText("Casting: " + castServer.title() + "  ·  " + castServer.url());
        else castStatus.setText("Not casting");
    }

    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        try {
            if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
            String type = intent.getType() == null ? "" : intent.getType();
            if (!(type.startsWith("audio/") || type.startsWith("video/"))) return;
            Uri stream = null;
            try { stream = intent.getParcelableExtra(Intent.EXTRA_STREAM); } catch (Exception ignored) { }
            if (stream == null) stream = intent.getData();
            if (stream == null) return;
            if (current == null) { Ui.toast(this, "Pair a TV first, then share the video/song again"); return; }
            startCast(stream);
        } catch (Exception ignored) { }
    }

    private void updateModeLabel() {
        if (modeBtn == null) return;
        modeBtn.setText(addMode ? "Mode: Add as a new StreamBox source" : "Mode: Replace Main StreamBox source");
        modeBtn.setBackground(addMode ? Ui.rounded(ui.accent, dp(14)) : Ui.surface(this, dp(14)));
        modeBtn.setTextColor(addMode ? 0xFFFFFFFF : ui.text);
    }

    private void setStatus(String text) {
        if (statusLine != null) statusLine.setText(text);
    }

    private void authLost() {
        main.post(() -> {
            if (current != null) {
                store.forgetDevice(current.key());
                current = null;
                render();
            }
            Ui.toast(this, "Pairing expired. Scan the TV QR again.");
        });
    }

    private void startVoiceRemote() { startVoiceRemote(false); }

    private void startVoiceRemote(boolean copilot) {
        voiceCopilot = copilot;
        try {
            Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, copilot ? "Speak to TV Copilot - e.g. cricket lagao, aaj raat 9 baje movie" : "Speak a channel, movie or show name for the TV");
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
            startActivityForResult(i, REQ_VOICE_REMOTE);
        } catch (Exception e) {
            voiceCopilot = false;
            Ui.toast(this, "Voice input is not available on this phone \u2014 type the name instead");
        }
    }

    private void sendKey(final String key) {
        final RemoteDevice d = current;
        if (d == null || busy) return;
        io.execute(() -> {
            try {
                RemoteTvClient.key(d, key);
                main.post(() -> setStatus("Sent: " + key));
            } catch (RemoteTvClient.AuthException ae) {
                authLost();
            } catch (final Exception e) {
                main.post(() -> setStatus("TV not reachable: " + (e.getMessage() == null ? "network error" : e.getMessage())));
            }
        });
    }

    private void sendSearch() {
        final RemoteDevice d = current;
        if (d == null) return;
        final String q = searchInput == null ? "" : searchInput.getText().toString().trim();
        io.execute(() -> {
            try {
                RemoteTvClient.search(d, q);
                main.post(() -> {
                    Ui.toast(RemoteActivity.this, q.isEmpty() ? "Search opened on TV" : "Search sent to TV");
                    setStatus("Search sent");
                });
            } catch (RemoteTvClient.AuthException ae) {
                authLost();
            } catch (final Exception e) {
                main.post(() -> Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not send search" : e.getMessage()));
            }
        });
    }

    private void sendCopilot() {
        final RemoteDevice d = current;
        if (d == null) return;
        final String q = searchInput == null ? "" : searchInput.getText().toString().trim();
        io.execute(() -> {
            try {
                RemoteTvClient.copilot(d, q);
                main.post(() -> {
                    Ui.toast(RemoteActivity.this, q.isEmpty() ? "Copilot opened on TV" : "Copilot sent to TV: " + q);
                    setStatus("Copilot sent");
                });
            } catch (RemoteTvClient.AuthException ae) {
                authLost();
            } catch (final Exception e) {
                main.post(() -> Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not send to Copilot" : e.getMessage()));
            }
        });
    }

    private void sendStreamBox() {
        final RemoteDevice d = current;
        if (d == null || busy) return;
        final String raw = linkInput == null ? "" : linkInput.getText().toString().trim();
        final String uri = SourceConfig.normalizeUri(raw);
        if (uri.isEmpty()) {
            Ui.toast(this, "Enter an http(s) playlist URL, a streambox://open/ link or a 32-character token");
            return;
        }
        final String name = nameInput == null ? "" : nameInput.getText().toString().trim();
        busy = true;
        setStatus("Sending playlist / StreamBox link…");
        io.execute(() -> {
            try {
                RemoteTvClient.sendStreamBox(d, uri, name, addMode ? "add" : "replace-main");
                main.post(() -> {
                    busy = false;
                    setStatus("Playlist / StreamBox link sent to TV");
                    Ui.toast(RemoteActivity.this, "Sent to TV" + (addMode ? " as new source" : " (Main source updated)"));
                });
            } catch (RemoteTvClient.AuthException ae) {
                busy = false;
                authLost();
            } catch (final Exception e) {
                main.post(() -> {
                    busy = false;
                    setStatus("Send failed");
                    Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not send StreamBox link" : e.getMessage());
                });
            }
        });
    }

    private void pullSync() {
        final RemoteDevice d = current;
        if (d == null || busy) return;
        busy = true;
        setStatus("Pulling sources, favourites and settings from TV…");
        io.execute(() -> {
            try {
                JSONObject j = RemoteTvClient.exportSync(d);
                JSONObject sync = j.optJSONObject("sync");
                if (sync == null) throw new Exception("TV did not share sync data");
                store.setLastSync(sync.toString());
                final SyncMapper.ApplyResult res = SyncMapper.applyToPhone(prefs, repo(), store, sync);
                main.post(() -> {
                    busy = false;
                    setStatus(res.summary);
                    Ui.toast(RemoteActivity.this, res.summary);
                    try { repo().refreshAll(null); } catch (Exception ignored) { }
                    if (res.appearanceChanged) main.postDelayed(() -> { try { recreate(); } catch (Exception ignored) { } }, 350);
                });
            } catch (RemoteTvClient.AuthException ae) {
                busy = false;
                authLost();
            } catch (final Exception e) {
                main.post(() -> {
                    busy = false;
                    setStatus("Pull failed");
                    Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not pull from TV" : e.getMessage());
                });
            }
        });
    }

    private void pushSync() {
        final RemoteDevice d = current;
        if (d == null || busy) return;
        busy = true;
        setStatus("Sending phone data to TV…");
        io.execute(() -> {
            try {
                final JSONObject sync = SyncMapper.exportPhone(prefs, repo(), store);
                RemoteTvClient.importSync(d, sync);
                main.post(() -> {
                    busy = false;
                    setStatus("Phone data sent to TV");
                    Ui.toast(RemoteActivity.this, "Phone data sent - TV applies it now");
                });
            } catch (RemoteTvClient.AuthException ae) {
                busy = false;
                authLost();
            } catch (final Exception e) {
                main.post(() -> {
                    busy = false;
                    setStatus("Push failed");
                    Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not send to TV" : e.getMessage());
                });
            }
        });
    }

    /* ------------------------------------------------------------------ backup files */

    private void exportBackup() {
        try {
            JSONObject snapshot = SyncMapper.exportPhone(prefs, repo(), store);
            String json = snapshot.toString(2);
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("application/json");
            String name = "lucifer-sync-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmm", Locale.US).format(new java.util.Date()) + ".json";
            i.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(i, REQ_EXPORT);
        } catch (Exception e) {
            Ui.toast(this, "Could not prepare backup");
        }
    }

    private void exportBackupQr() {
        try {
            JSONObject snapshot = SyncMapper.exportPhone(prefs, repo(), store);
            String code = BackupQr.encode(snapshot);
            Bitmap bmp = BackupQr.qrBitmap(code, 900);
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER_HORIZONTAL);
            box.setPadding(dp(20), dp(16), dp(20), dp(8));
            ImageView iv = new ImageView(this);
            iv.setImageBitmap(bmp);
            iv.setBackgroundColor(Color.WHITE);
            iv.setPadding(dp(10), dp(10), dp(10), dp(10));
            int size = Math.min(dp(230), getResources().getDisplayMetrics().widthPixels - dp(96));
            box.addView(iv, new LinearLayout.LayoutParams(size, size));
            TextView t = Ui.text(this, "Scan with Lucifer AstraX on the other phone:\nPhone remote & sync → Import backup QR.", 12, ui.text2);
            t.setGravity(Gravity.CENTER);
            t.setPadding(dp(4), dp(10), dp(4), dp(2));
            box.addView(t);
            TextView tiny = Ui.text(this, "Includes sources, favourites, appearance and settings · " + code.length() + " chars", 10, ui.muted);
            tiny.setGravity(Gravity.CENTER);
            tiny.setPadding(dp(4), dp(4), dp(4), 0);
            box.addView(tiny);
            new com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
                    .setTitle("Export backup QR")
                    .setView(box)
                    .setPositiveButton("Close", null)
                    .show();
        } catch (Exception e) {
            Ui.toast(this, e.getMessage() == null ? "Could not create backup QR" : e.getMessage());
        }
    }

    private void importBackupQr() {
        Intent i = new Intent(this, QrScanActivity.class);
        i.putExtra(QrScanActivity.EXTRA_MODE, "backup");
        startActivityForResult(i, REQ_SCAN_BACKUP);
    }

    private void applyBackupSync(JSONObject sync) {
        try {
            store.setLastSync(sync.toString());
            final SyncMapper.ApplyResult res = SyncMapper.applyToPhone(prefs, repo(), store, sync);
            setStatus(res.summary);
            Ui.toast(this, res.summary);
            try { repo().refreshAll(null); } catch (Exception ignored) { }
            if (res.appearanceChanged) main.postDelayed(() -> { try { recreate(); } catch (Exception ignored) { } }, 350);
        } catch (Exception e) {
            Ui.toast(this, e.getMessage() == null ? "Could not apply backup" : e.getMessage());
        }
    }

    private void importBackup() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain"});
        startActivityForResult(i, REQ_IMPORT);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_VOICE_REMOTE) {
            if (resultCode == RESULT_OK && data != null) {
                java.util.ArrayList<String> results = data.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS);
                if (results != null && !results.isEmpty() && searchInput != null) {
                    String text = results.get(0) == null ? "" : results.get(0).trim();
                    if (!text.isEmpty()) {
                        searchInput.setText(text);
                        searchInput.setSelection(searchInput.getText().length());
                        boolean cop = voiceCopilot; voiceCopilot = false;
                        setStatus("Voice: " + text);
                        Ui.toast(this, "Voice: " + text + (cop ? " \u00b7 asking TV Copilot" : " \u00b7 searching on TV"));
                        if (cop) sendCopilot(); else sendSearch();
                    }
                }
            }
            return;
        }
        if (requestCode == REQ_SCAN_BACKUP && resultCode == RESULT_OK && data != null) {
            final String text = data.getStringExtra(QrScanActivity.EXTRA_RESULT);
            io.execute(() -> {
                try {
                    final JSONObject sync = BackupQr.decode(text);
                    main.post(() -> applyBackupSync(sync));
                } catch (final Exception e) {
                    main.post(() -> {
                        setStatus("Backup QR not recognised");
                        Ui.toast(RemoteActivity.this, e.getMessage() == null ? "That QR is not a Lucifer AstraX backup code" : e.getMessage());
                    });
                }
            });
            return;
        }
        if (requestCode == REQ_SCAN && resultCode == RESULT_OK && data != null) {
            String text = data.getStringExtra(QrScanActivity.EXTRA_RESULT);
            String[] pair = parsePairQr(text);
            if (pair == null) {
                Ui.toast(this, "That QR is not a Lucifer AstraX TV pairing code");
            } else {
                pairWith(pair[0], Integer.parseInt(pair[1]), pair[2]);
            }
            return;
        }
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
        if (requestCode == REQ_CAST_PICK) {
            startCast(data.getData());
            return;
        }
        if (requestCode == REQ_EXPORT) {
            final Uri uri = data.getData();
            io.execute(() -> {
                try {
                    JSONObject snapshot = SyncMapper.exportPhone(prefs, repo(), store);
                    String json = snapshot.toString(2);
                    OutputStream os = getContentResolver().openOutputStream(uri, "w");
                    if (os == null) throw new Exception("Cannot open file");
                    os.write(json.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    os.flush();
                    os.close();
                    main.post(() -> { Ui.toast(RemoteActivity.this, "Backup saved"); setStatus("Backup saved"); });
                } catch (final Exception e) {
                    main.post(() -> Ui.toast(RemoteActivity.this, "Could not save backup"));
                }
            });
        } else if (requestCode == REQ_IMPORT) {
            final Uri uri = data.getData();
            io.execute(() -> {
                try {
                    InputStream in = getContentResolver().openInputStream(uri);
                    if (in == null) throw new Exception("Cannot open file");
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n, total = 0;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > 512 * 1024) throw new Exception("Backup file is too large");
                        bos.write(buf, 0, n);
                    }
                    in.close();
                    String raw = new String(bos.toByteArray(), java.nio.charset.StandardCharsets.UTF_8);
                    JSONObject sync = new JSONObject(raw);
                    if (!SyncMapper.SCHEMA.equals(sync.optString("schema", ""))) throw new Exception("Unsupported backup file");
                    store.setLastSync(sync.toString());
                    final SyncMapper.ApplyResult res = SyncMapper.applyToPhone(prefs, repo(), store, sync);
                    main.post(() -> {
                        setStatus(res.summary);
                        Ui.toast(RemoteActivity.this, res.summary);
                        try { repo().refreshAll(null); } catch (Exception ignored) { }
                        if (res.appearanceChanged) main.postDelayed(() -> { try { recreate(); } catch (Exception ignored) { } }, 350);
                    });
                } catch (final Exception e) {
                    main.post(() -> Ui.toast(RemoteActivity.this, e.getMessage() == null ? "Could not import backup" : e.getMessage()));
                }
            });
        }
    }

    @Override
    protected void onDestroy() {
        if (castServer != null && isFinishing()) { try { castServer.stop(); } catch (Exception ignored) { } castServer = null; }
        try { io.shutdownNow(); } catch (Exception ignored) { }
        super.onDestroy();
    }
}
