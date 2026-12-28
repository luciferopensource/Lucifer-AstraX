package com.luciferopensource.iptv;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognizerIntent;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;

import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.RemindersStore;
import com.luciferopensource.iptv.ui.Ui;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Lucifer Copilot (phone): free on-device Hinglish/English natural-language
 * channel assistant. Voice uses Android's built-in speech recognizer (free,
 * no account); optional deeper AI is strictly bring-your-own (Ollama or own key).
 */
public class CopilotActivity extends BaseActivity {
    private static final int REQ_COPILOT_VOICE = 1211;
    private final List<Channel> allChannels = new ArrayList<>();
    private LinearLayout chatContent;
    private ScrollView chatScroll;
    private EditText input;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean resolving;
    private static final Pattern EPG_HINT = Pattern.compile("(?i)(movie|movies|film|cinema|cartoon|kids|bacch|news|khabar|cricket|sports?|music|bhajan|comedy|next|agla|remind|yaad|abhi|now|baje|aaj|today|tonight|kal|tomorrow|guide|programme|program|show|schedule|abhi)");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        allChannels.addAll(repo().channels());
        EpgRepository.ensureFree(this, () -> { /* engine becomes ready on the main thread */ });

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);

        // ---- top bar
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 6));
        ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setContentDescription("Back");
        back.setOnClickListener(v -> finish());
        bar.addView(back, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 44)));
        LinearLayout titles = new LinearLayout(this);
        titles.setOrientation(LinearLayout.VERTICAL);
        titles.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView title = Ui.text(this, "\u2726 Lucifer Copilot", 19, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        titles.addView(title);
        TextView sub = Ui.text(this, "Free \u00b7 On-device \u00b7 Hinglish + English", 11, ui.accent2);
        titles.addView(sub);
        bar.addView(titles);
        TextView aiBtn = Ui.chip(this, "\u2699 AI", false, v -> openSettings());
        aiBtn.setContentDescription("Copilot brain settings - optional AI");
        bar.addView(aiBtn);
        root.addView(bar);

        // ---- suggestion chips
        HorizontalScrollView chipsScroll = new HorizontalScrollView(this);
        chipsScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout chipsRow = new LinearLayout(this);
        chipsRow.setOrientation(LinearLayout.HORIZONTAL);
        chipsRow.setPadding(Ui.dp(this, 12), Ui.dp(this, 2), Ui.dp(this, 12), Ui.dp(this, 6));
        String[][] chips = {
                {"Cricket lagao", "cricket lagao"},
                {"Aaj raat 9 baje movie", "aaj raat 9 baje kya movie hai"},
                {"Cartoon dikhao", "bacchon ke liye cartoon dikhao"},
                {"Abhi kya chal raha hai?", "abhi kya chal raha hai"},
                {"Next programme", "next programme kya hai"},
                {"Guide kholo", "guide kholo"}
        };
        for (String[] c : chips) {
            TextView chip = Ui.chip(this, c[0], false, v -> sendText(c[1]));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(0, 0, Ui.dp(this, 8), 0);
            chipsRow.addView(chip, lp);
        }
        chipsScroll.addView(chipsRow);
        root.addView(chipsScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // ---- chat
        chatScroll = new ScrollView(this);
        chatScroll.setFillViewport(true);
        chatScroll.setClipToPadding(false);
        chatContent = new LinearLayout(this);
        chatContent.setOrientation(LinearLayout.VERTICAL);
        chatContent.setPadding(Ui.dp(this, 12), Ui.dp(this, 6), Ui.dp(this, 12), Ui.dp(this, 12));
        chatScroll.addView(chatContent, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(chatScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        // ---- compose row
        LinearLayout compose = new LinearLayout(this);
        compose.setOrientation(LinearLayout.HORIZONTAL);
        compose.setGravity(Gravity.CENTER_VERTICAL);
        compose.setPadding(Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 10));
        input = new EditText(this);
        input.setSingleLine(true);
        input.setHint("Ask in Hinglish\u2026 e.g. cricket lagao");
        input.setContentDescription("Ask Lucifer Copilot");
        input.setHintTextColor(ui.muted);
        input.setTextColor(ui.text);
        input.setTextSize(15);
        input.setBackground(Ui.rounded(ui.surface, Ui.dp(this, 14)));
        input.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 14), 0);
        input.setImeOptions(EditorInfo.IME_ACTION_SEND);
        input.setOnEditorActionListener((v, actionId, event) -> {
            boolean enter = event != null && event.getKeyCode() == android.view.KeyEvent.KEYCODE_ENTER && event.getAction() == android.view.KeyEvent.ACTION_DOWN;
            if (actionId == EditorInfo.IME_ACTION_SEND || actionId == EditorInfo.IME_ACTION_DONE || enter) { sendText(input.getText().toString()); return true; }
            return false;
        });
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(0, Ui.dp(this, 48), 1f);
        compose.addView(input, ilp);

        ImageView mic = Ui.icon(this, R.drawable.ic_mic, ui.accent, 24);
        mic.setContentDescription("Voice input - speak a channel, genre or question");
        mic.setBackground(Ui.tap(this, Ui.surface(this, Ui.dp(this, 14)), Ui.dp(this, 14)));
        mic.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        mic.setOnClickListener(v -> { Ui.hapticTap(v); startVoice(); });
        LinearLayout.LayoutParams mlp = new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44));
        mlp.setMargins(Ui.dp(this, 8), 0, Ui.dp(this, 6), 0);
        compose.addView(mic, mlp);

        TextView send = Ui.chip(this, "Ask", true, v -> sendText(input.getText().toString()));
        send.setContentDescription("Ask Copilot");
        compose.addView(send, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, Ui.dp(this, 44)));
        root.addView(compose);

        addBottom(root, SearchActivity.class);
        setContentView(root);
        Ui.applySystemBars(this);
        Ui.applyTypography(root);

        addBotCard("Namaste! Main Lucifer Copilot hoon \u2014 free aur on-device. Hinglish ya English me poochho: \u201ccricket lagao\u201d, \u201caaj raat 9 baje movie\u201d, \u201ccartoon dikhao\u201d, \u201cabhi kya chal raha hai\u201d, \u201cnext programme\u201d.", null, null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        List<Channel> fresh = repo().channels();
        if (!fresh.isEmpty()) { allChannels.clear(); allChannels.addAll(fresh); }
    }

    private void scrollToBottom() {
        try { chatScroll.post(() -> chatScroll.fullScroll(View.FOCUS_DOWN)); } catch (Exception ignored) { }
    }

    private void addUserBubble(String text) {
        TextView tv = Ui.text(this, text, 14, 0xFFFFFFFF);
        tv.setPadding(Ui.dp(this, 14), Ui.dp(this, 10), Ui.dp(this, 14), Ui.dp(this, 10));
        tv.setBackground(Ui.rounded(ui.accent, Ui.dp(this, 16)));
        tv.setTextIsSelectable(true);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.END; lp.leftMargin = Ui.dp(this, 44); lp.setMargins(Ui.dp(this, 44), Ui.dp(this, 4), 0, Ui.dp(this, 6));
        chatContent.addView(tv, lp);
        scrollToBottom();
    }

    /** Adds a bot answer card. Returns the card so a "typing..." placeholder can be removed/replaced. */
    private LinearLayout addBotCard(String say, String detail, List<CopilotEngine.Action> options) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 10));
        card.setBackground(Ui.rounded(ui.surface, Ui.dp(this, 16)));
        TextView main = Ui.text(this, say == null ? "" : say, 14, ui.text);
        main.setLineSpacing(0f, 1.12f);
        card.addView(main);
        if (detail != null && !detail.isEmpty()) {
            TextView d = Ui.text(this, detail, 13, ui.text2);
            d.setPadding(0, Ui.dp(this, 8), 0, 0);
            d.setLineSpacing(0f, 1.12f);
            card.addView(d);
        }
        if (options != null && !options.isEmpty()) {
            for (final CopilotEngine.Action a : options) {
                String label = a.label == null ? "Option" : a.label;
                if ("play".equals(a.type)) label = "\u25B6 " + label;
                else if ("remind".equals(a.type)) label = "\uD83D\uDD14 " + label;
                else if ("ask".equals(a.type)) label = "\u2726 " + label;
                else label = "\u2022 " + label;
                final String baseLabel = label;
                TextView btn = Ui.text(this, a.sub == null || a.sub.isEmpty() ? label : (label + "\n" + a.sub), 14, ui.text);
                btn.setLineSpacing(0f, 1.1f);
                btn.setPadding(Ui.dp(this, 12), Ui.dp(this, 9), Ui.dp(this, 12), Ui.dp(this, 9));
                btn.setBackground(Ui.tap(this, Ui.rounded(ui.surface2, Ui.dp(this, 12)), Ui.dp(this, 12)));
                LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                blp.setMargins(0, Ui.dp(this, 8), 0, 0);
                btn.setOnClickListener(v -> handleAction(a, btn, baseLabel));
                card.addView(btn, blp);
            }
        }
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.START; lp.rightMargin = Ui.dp(this, 28); lp.setMargins(0, Ui.dp(this, 4), Ui.dp(this, 28), Ui.dp(this, 6));
        chatContent.addView(card, lp);
        scrollToBottom();
        return card;
    }

    private void handleAction(CopilotEngine.Action a, TextView btn, String baseLabel) {
        if (a == null) return;
        if ("play".equals(a.type)) {
            Channel ch = findChannel(a.channelId);
            if (ch == null) { Ui.toast(this, "Channel abhi available nahi hai"); return; }
            openChannel(ch);
            return;
        }
        if ("remind".equals(a.type)) {
            Channel ch = findChannel(a.channelId);
            if (ch == null || a.program == null) { Ui.toast(this, "Programme time missing"); return; }
            boolean added = RemindersStore.add(this, ch, a.program);
            if (added) {
                Ui.toast(this, "Reminder set: " + a.program.title + " at " + EpgRepository.fmtTime(a.program.start));
                if (btn != null) { btn.setText("\uD83D\uDD14 Reminder set\n" + (a.sub == null ? "" : a.sub)); btn.setAlpha(0.65f); btn.setClickable(false); }
            } else {
                Ui.toast(this, "Reminder pehle se set hai ya time nikal gaya");
                if (btn != null) { btn.setText("\uD83D\uDD14 Already set\n" + (a.sub == null ? "" : a.sub)); btn.setAlpha(0.65f); btn.setClickable(false); }
            }
            return;
        }
        if ("ask".equals(a.type)) { if (a.ask != null) sendText(a.ask); return; }
        if ("nav".equals(a.type)) { launchNav(a.nav == null ? "" : a.nav); return; }
    }

    private Channel findChannel(String id) {
        if (id == null) return null;
        for (Channel c : allChannels) if (id.equals(c.id)) return c;
        return null;
    }

    private List<Channel> liveList(Channel selected) {
        List<Channel> out = new ArrayList<>();
        if (selected != null) out.add(selected);
        for (Channel c : ChannelMeta.visibleOrdered(allChannels, prefs)) {
            if (ChannelMeta.isVod(c)) continue;
            if (selected != null && c.id.equals(selected.id)) continue;
            out.add(c);
        }
        return out;
    }

    private void openChannel(Channel ch) {
        if (ch == null) return;
        prefs.addRecent(ch.id);
        openPlayer(ch, liveList(ch));
    }

    private void launchNav(String nav) {
        if (nav == null) return;
        try {
            if ("guide".equals(nav)) startActivity(new Intent(this, EpgActivity.class));
            else if ("settings".equals(nav)) startActivity(new Intent(this, SettingsActivity.class));
            else if ("search".equals(nav)) startActivity(new Intent(this, SearchActivity.class));
            else if ("favourites".equals(nav)) startActivity(new Intent(this, FavouritesActivity.class));
            else if ("freetv".equals(nav)) startActivity(new Intent(this, BrowseActivity.class));
            else if ("home".equals(nav)) { Intent i = new Intent(this, MainActivity.class); i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP); startActivity(i); }
        } catch (Exception e) { Ui.toast(this, "Could not open that screen"); }
    }

    private void sendText(String raw) {
        final String text = raw == null ? "" : raw.trim();
        if (text.isEmpty() || resolving) return;
        input.setText("");
        addUserBubble(text);
        resolving = true;
        final LinearLayout typing = addBotCard("Soch raha hoon\u2026", null, null);
        Runnable work = () -> resolveAndRender(text, typing);
        boolean needsEpg = EPG_HINT.matcher(text).find() && !EpgRepository.isFreeEpgLoaded();
        if (needsEpg) EpgRepository.ensureFree(this, () -> handler.postDelayed(work, 120));
        else handler.postDelayed(work, 80);
    }

    private void resolveAndRender(final String text, final LinearLayout typing) {
        if (isFinishing() || isDestroyed()) return;
        try {
            List<Channel> list = new ArrayList<>(allChannels);
            String forceClean = text.replaceFirst("(?i)^ai\\b[\\s:,]*", "").trim();
            boolean forceAi = !forceClean.equals(text) || text.matches("(?i)^ai\\b.*");
            CopilotEngine.Result local = CopilotEngine.resolve(this, list, prefs, forceClean.isEmpty() ? text : forceClean);
            CopilotAi.Config cfg = CopilotAi.load(this);
            if (forceAi || (local != null && local.unknown)) {
                if ("local".equals(cfg.mode)) {
                    removeCard(typing);
                    if (forceAi) {
                        CopilotEngine.Result help = CopilotEngine.help("Optional AI abhi off hai. Upar \u2699 AI settings me local Ollama ya apni API key choose kar sakte ho \u2014 free on-device Copilot bina AI ke bhi kaam karta hai.");
                        renderResult(help);
                    } else renderResult(CopilotEngine.help(null));
                    resolving = false;
                    return;
                }
                typing.findViewById(0); // keep placeholder while optional AI runs
                new Thread(() -> {
                    final CopilotEngine.Result aiRes = CopilotAi.ask(CopilotActivity.this, list, prefs, forceClean.isEmpty() ? text : forceClean);
                    handler.post(() -> {
                        if (isFinishing() || isDestroyed()) return;
                        removeCard(typing);
                        renderResult(aiRes == null ? CopilotEngine.help(null) : aiRes);
                        resolving = false;
                    });
                }, "copilot-ai").start();
                return;
            }
            removeCard(typing);
            renderResult(local == null ? CopilotEngine.help(null) : local);
        } catch (Exception e) {
            removeCard(typing);
            addBotCard("Kuch galat ho gaya: " + (e.getMessage() == null ? "unknown" : e.getMessage()) + ". Phir try karo.", null, null);
        }
        resolving = false;
    }

    private void removeCard(View card) {
        try { if (card != null && card.getParent() == chatContent) chatContent.removeView(card); } catch (Exception ignored) { }
    }

    private void renderResult(final CopilotEngine.Result res) {
        if (res == null) return;
        if (res.unknown) { renderResult(CopilotEngine.help(null)); return; }
        addBotCard(res.say, res.detail, res.options);
        if (res.playChannelId != null) {
            final Channel ch = findChannel(res.playChannelId);
            if (ch != null) handler.postDelayed(() -> { if (!isFinishing()) openChannel(ch); }, 450);
        }
        if (res.nav != null) handler.postDelayed(() -> { if (!isFinishing()) launchNav(res.nav); }, 450);
    }

    private void startVoice() {
        try {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Boliy e \u2014 jaise \u2018cricket lagao\u2019 ya \u2018aaj raat 9 baje movie\u2019");
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
            startActivityForResult(i, REQ_COPILOT_VOICE);
        } catch (ActivityNotFoundException e) {
            Ui.toast(this, "Voice is not available on this device \u2014 type instead");
        } catch (Exception e) {
            Ui.toast(this, "Voice is not available on this device \u2014 type instead");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_COPILOT_VOICE && resultCode == RESULT_OK && data != null) {
            ArrayList<String> results = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (results != null && !results.isEmpty()) {
                String text = results.get(0);
                if (text != null && !text.trim().isEmpty()) {
                    input.setText(text.trim());
                    input.setSelection(input.getText().length());
                    sendText(text.trim());
                }
            }
        }
    }

    private EditText field(String hint, String value, int inputType) {
        EditText e = new EditText(this);
        e.setHint(hint); e.setText(value == null ? "" : value);
        e.setHintTextColor(ui.muted); e.setTextColor(ui.text); e.setTextSize(14);
        e.setInputType(inputType);
        e.setBackground(Ui.rounded(ui.surface2, Ui.dp(this, 10)));
        e.setPadding(Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, Ui.dp(this, 6), 0, 0);
        e.setLayoutParams(lp);
        return e;
    }

    private void openSettings() {
        final CopilotAi.Config cfg = CopilotAi.load(this);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(Ui.dp(this, 18), Ui.dp(this, 8), Ui.dp(this, 18), Ui.dp(this, 8));
        TextView note = Ui.text(this, "Core Copilot 100% free aur on-device hai \u2014 koi account, key ya paisa nahi. Optional deeper AI bring-your-own hai: local Ollama (free) ya apni OpenAI-compatible API key. Ye kabhi required nahi.", 12, ui.muted);
        note.setLineSpacing(0f, 1.12f);
        box.addView(note);
        final RadioGroup rg = new RadioGroup(this);
        rg.setOrientation(RadioGroup.VERTICAL);
        String[][] modes = {{"local", "Local intent engine (free, default \u2014 no key needed)"}, {"ollama", "Ollama on this PC (free, local)"}, {"openai", "OpenAI-compatible API (bring your own key)"}};
        for (String[] m : modes) {
            RadioButton rb = new RadioButton(this);
            rb.setId(View.generateViewId()); rb.setTag(m[0]); rb.setText(m[1]); rb.setTextColor(ui.text); rb.setTextSize(14);
            if (cfg.mode.equals(m[0])) rb.setChecked(true);
            rg.addView(rb);
        }
        box.addView(rg);
        final EditText oUrl = field("Ollama URL", cfg.ollamaUrl, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        final EditText oModel = field("Ollama model", cfg.ollamaModel, InputType.TYPE_CLASS_TEXT);
        final EditText aUrl = field("API URL", cfg.apiUrl, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        final EditText aKey = field("API key (stored only on this device)", cfg.apiKey, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        final EditText aModel = field("API model", cfg.apiModel, InputType.TYPE_CLASS_TEXT);
        box.addView(Ui.text(this, "Ollama (local, free)", 12, ui.accent2));
        box.addView(oUrl); box.addView(oModel);
        box.addView(Ui.text(this, "OpenAI-compatible (BYO key)", 12, ui.accent2));
        box.addView(aUrl); box.addView(aKey); box.addView(aModel);
        ScrollView sv = new ScrollView(this); sv.addView(box);
        new MaterialAlertDialogBuilder(this)
                .setTitle("\u2699 Copilot brain settings")
                .setView(sv)
                .setPositiveButton("Save", (d, w) -> {
                    CopilotAi.Config next = new CopilotAi.Config();
                    int checked = rg.getCheckedRadioButtonId();
                    View rv = rg.findViewById(checked);
                    next.mode = rv != null && rv.getTag() != null ? String.valueOf(rv.getTag()) : "local";
                    next.ollamaUrl = oUrl.getText().toString().trim().isEmpty() ? "http://127.0.0.1:11434" : oUrl.getText().toString().trim();
                    next.ollamaModel = oModel.getText().toString().trim().isEmpty() ? "llama3.2:1b" : oModel.getText().toString().trim();
                    next.apiUrl = aUrl.getText().toString().trim().isEmpty() ? "https://api.openai.com/v1/chat/completions" : aUrl.getText().toString().trim();
                    next.apiKey = aKey.getText().toString().trim();
                    next.apiModel = aModel.getText().toString().trim().isEmpty() ? "gpt-4o-mini" : aModel.getText().toString().trim();
                    CopilotAi.save(CopilotActivity.this, next);
                    Ui.toast(this, "local".equals(next.mode) ? "Copilot brain: Local (free)" : "ollama".equals(next.mode) ? "Copilot brain: Ollama (local)" : "Copilot brain: BYO API");
                })
                .setNegativeButton("Close", null)
                .show();
    }
}
