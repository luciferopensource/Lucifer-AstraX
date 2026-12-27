package com.luciferopensource.iptv;

import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.widget.NestedScrollView;

import com.luciferopensource.iptv.data.JioApi;
import com.luciferopensource.iptv.data.JioRepository;
import com.luciferopensource.iptv.ui.Ui;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Sign in to Jio with a mobile number and a one-time code (or keep using the free channels).
 * Same flow, API and wording as the desktop client's login screen.
 */
public class LoginActivity extends BaseActivity {
    private static final String STEP_PHONE = "phone";
    private static final String STEP_SENDING = "sending";
    private static final String STEP_OTP = "otp";
    private static final String STEP_VERIFYING = "verifying";
    private static final String STEP_LIMIT = "limit";
    private static final String STEP_EXPIRING = "expiring";
    private static final String STEP_DONE = "done";

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler handler = new Handler(Looper.getMainLooper());

    private LinearLayout content;
    private String step = STEP_PHONE;
    private String phone = "";
    private String otp = "";
    private String error = "";
    private int resendIn = 0;
    private TextView resendBtn;
    private boolean timerRunning = false;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!timerRunning) return;
            if (resendIn > 0) resendIn--;
            if (resendIn <= 0) {
                timerRunning = false;
                resendIn = 0;
                updateResend();
            } else {
                updateResend();
                handler.postDelayed(this, 1000);
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            step = savedInstanceState.getString("step", STEP_PHONE);
            phone = savedInstanceState.getString("phone", "");
            otp = savedInstanceState.getString("otp", "");
            error = savedInstanceState.getString("error", "");
        }
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ui.bg);
        root.addView(header());

        NestedScrollView scroll = new NestedScrollView(this);
        scroll.setFillViewport(true);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(Ui.dp(this, 18), Ui.dp(this, 6), Ui.dp(this, 18), Ui.dp(this, 28));
        scroll.addView(content, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        Ui.applySystemBars(this);
        render();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("step", step);
        out.putString("phone", phone);
        out.putString("otp", otp);
        out.putString("error", error);
    }

    @Override
    protected void onDestroy() {
        timerRunning = false;
        handler.removeCallbacksAndMessages(null);
        io.shutdownNow();
        super.onDestroy();
    }

    private View header() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        bar.setBackgroundColor(ui.bg);
        android.widget.ImageView back = Ui.icon(this, R.drawable.ic_back, ui.text, 24);
        back.setPadding(Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10), Ui.dp(this, 10));
        back.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        back.setOnClickListener(v -> handleBack());
        bar.addView(back);

        LinearLayout texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(Ui.dp(this, 6), 0, 0, 0);
        TextView title = Ui.text(this, "Sign in to Jio", 20, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        TextView sub = Ui.text(this, "Add your Jio channels, guide and HD", 11, ui.muted);
        texts.addView(title);
        texts.addView(sub);
        bar.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        return bar;
    }

    private void handleBack() {
        if (STEP_OTP.equals(step)) { changeNumber(); return; }
        if (STEP_LIMIT.equals(step)) { cancelLimit(); return; }
        if (STEP_EXPIRING.equals(step) || STEP_VERIFYING.equals(step) || STEP_SENDING.equals(step)) return;
        finish();
    }

    @Override
    public void onBackPressed() {
        if (STEP_OTP.equals(step)) { changeNumber(); return; }
        if (STEP_LIMIT.equals(step)) { cancelLimit(); return; }
        if (STEP_EXPIRING.equals(step) || STEP_VERIFYING.equals(step) || STEP_SENDING.equals(step)) return;
        super.onBackPressed();
    }

    // ------------------------------------------------------------------ rendering

    private void render() {
        if (content == null) return;
        content.removeAllViews();
        resendBtn = null;

        boolean onPhone = STEP_PHONE.equals(step) || STEP_SENDING.equals(step);
        boolean onOtp = STEP_OTP.equals(step) || STEP_VERIFYING.equals(step);
        boolean onLimit = STEP_LIMIT.equals(step) || STEP_EXPIRING.equals(step);
        boolean busy = STEP_SENDING.equals(step) || STEP_VERIFYING.equals(step) || STEP_EXPIRING.equals(step);

        TextView stepLabel = Ui.text(this,
                STEP_DONE.equals(step) ? "ALL SET" : onLimit ? "DEVICE LIMIT" : onPhone ? "STEP 1 OF 2" : "STEP 2 OF 2",
                10, ui.accent);
        stepLabel.setLetterSpacing(0.12f);
        stepLabel.setTypeface(stepLabel.getTypeface(), Typeface.BOLD);
        content.addView(stepLabel);

        TextView headline = Ui.text(this,
                onPhone ? "Sign in with your mobile" : onOtp ? "Enter your code" : onLimit ? "Too many devices" : "You're signed in",
                26, ui.text);
        headline.setTypeface(headline.getTypeface(), Typeface.BOLD);
        headline.setPadding(0, Ui.dp(this, 8), 0, 0);
        content.addView(headline);

        TextView lead = Ui.text(this,
                onPhone ? "Use the number linked to your Jio subscription. We'll text you a one-time code."
                        : onOtp ? "Check your phone for a 6-digit code. It expires in 10 minutes."
                        : onLimit ? "Your Jio account is already signed in on the maximum number of devices."
                        : "Your channels, guide and favourites are ready.",
                14, ui.text2);
        lead.setLineSpacing(0, 1.1f);
        lead.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 6));
        content.addView(lead);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(Ui.dp(this, 16), Ui.dp(this, 16), Ui.dp(this, 16), Ui.dp(this, 16));
        card.setBackground(Ui.panelSurface(this, Ui.dp(this, 20)));
        Ui.bindGlass(card);
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.topMargin = Ui.dp(this, 12);
        content.addView(card, clp);

        if (onPhone) buildPhoneStep(card, busy);
        else if (onOtp) buildOtpStep(card, busy);
        else if (onLimit) buildLimitStep(card, busy);
        else buildDoneStep(card);

        Ui.applyTypography(content);
    }

    private void buildPhoneStep(LinearLayout card, boolean busy) {
        card.addView(fieldLabel("MOBILE NUMBER"));
        final EditText input = numberInput("98765 43210", 10);
        input.setText(phone);
        input.setSelection(input.getText().length());
        card.addView(input);

        final TextView help = Ui.text(this, error.isEmpty() ? (phone.length() == 10 ? "Looks good. Tap Send OTP to get your code." : (10 - phone.length()) + " digits to go") : error,
                12, error.isEmpty() ? ui.muted : ui.live);
        help.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 10));
        card.addView(help);

        final TextView send = primaryButton(busy ? "Sending code…" : "Send OTP", false, this::sendOtp);
        card.addView(send);
        final Runnable ready = () -> {
            if (busy) return;
            boolean ok = phone.length() == 10;
            send.setAlpha(ok ? 1f : 0.45f);
            send.setEnabled(ok);
            if (error.isEmpty()) help.setText(phone.length() == 10 ? "Looks good. Tap Send OTP to get your code." : (10 - phone.length()) + " digits to go");
        };
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable e) {
                phone = digitsOnly(e.toString(), 10);
                if (!phone.equals(e.toString())) { input.setText(phone); input.setSelection(phone.length()); return; }
                if (!error.isEmpty()) { error = ""; help.setTextColor(ui.muted); }
                ready.run();
            }
        });
        ready.run();

        TextView free = secondaryButton("Continue with free channels", () -> finish());
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 48));
        flp.topMargin = Ui.dp(this, 10);
        card.addView(free, flp);

        TextView foot = Ui.text(this, "Standard SMS rates may apply. We never share your number.", 11, ui.muted);
        foot.setGravity(Gravity.CENTER);
        foot.setPadding(0, Ui.dp(this, 12), 0, 0);
        card.addView(foot);
    }

    private void buildOtpStep(LinearLayout card, boolean busy) {
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView lbl = fieldLabel("CODE SENT TO +91 " + formatPhone(phone));
        lbl.setPadding(0, 0, 0, 0);
        head.addView(lbl, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView change = action("Change", () -> changeNumber());
        head.addView(change);
        card.addView(head);

        final EditText input = numberInput("6-digit code", 6);
        input.setText(otp);
        input.setSelection(input.getText().length());
        input.setLetterSpacing(0.35f);
        input.setImeOptions(EditorInfo.IME_ACTION_DONE);
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ilp.topMargin = Ui.dp(this, 8);
        card.addView(input, ilp);

        final TextView help = Ui.text(this, error.isEmpty() ? (otp.length() == 6 ? "Looks good. Tap Log in to sign in." : "Didn't get it? Check the number above.") : error,
                12, error.isEmpty() ? ui.muted : ui.live);
        help.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 4));
        card.addView(help);

        LinearLayout resendRow = new LinearLayout(this);
        resendRow.setOrientation(LinearLayout.HORIZONTAL);
        resendRow.setGravity(Gravity.CENTER_VERTICAL);
        resendBtn = action("", this::resend);
        resendRow.addView(resendBtn);
        card.addView(resendRow);

        final TextView login = primaryButton(busy ? "Verifying…" : "Log in", false, this::verify);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 50));
        lp.topMargin = Ui.dp(this, 8);
        card.addView(login, lp);
        final Runnable ready = () -> {
            if (busy) return;
            boolean ok = otp.length() == 6;
            login.setAlpha(ok ? 1f : 0.45f);
            login.setEnabled(ok);
            if (error.isEmpty()) help.setText(otp.length() == 6 ? "Looks good. Tap Log in to sign in." : "Didn't get it? Check the number above.");
        };
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable e) {
                otp = digitsOnly(e.toString(), 6);
                if (!otp.equals(e.toString())) { input.setText(otp); input.setSelection(otp.length()); return; }
                if (!error.isEmpty()) { error = ""; help.setTextColor(ui.muted); }
                ready.run();
            }
        });
        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_DONE) { if (otp.length() == 6 && !busy) verify(); return true; }
            return false;
        });
        ready.run();
        updateResend();
        if (!busy) {
            input.requestFocus();
            input.postDelayed(() -> {
                try {
                    android.view.inputmethod.InputMethodManager imm = (android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                    if (imm != null) imm.showSoftInput(input, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);
                } catch (Exception ignored) { }
            }, 180);
        }

        TextView foot = Ui.text(this, "Signing in on this phone keeps you signed in until you sign out in Settings.", 11, ui.muted);
        foot.setGravity(Gravity.CENTER);
        foot.setPadding(0, Ui.dp(this, 12), 0, 0);
        card.addView(foot);
    }

    private void buildLimitStep(LinearLayout card, boolean busy) {
        TextView title = Ui.text(this, "Device limit reached", 19, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        card.addView(title);

        TextView msg = Ui.text(this, error.isEmpty()
                ? "Log out the other devices to sign in here. They will need to sign in again; your plan and favourites are not affected."
                : error, 13, error.isEmpty() ? ui.text2 : ui.live);
        msg.setLineSpacing(0, 1.1f);
        msg.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 6));
        card.addView(msg);

        TextView go = primaryButton(busy ? "Logging out…" : "Log out other devices and sign in", !busy, this::logOutOthers);
        card.addView(go);

        TextView cancel = secondaryButton("Cancel", () -> { if (!busy) cancelLimit(); });
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 48));
        clp.topMargin = Ui.dp(this, 10);
        card.addView(cancel, clp);

        TextView foot = Ui.text(this, "Uses your Jio account's own \"log out all devices\" option, then signs this phone in.", 11, ui.muted);
        foot.setGravity(Gravity.CENTER);
        foot.setPadding(0, Ui.dp(this, 12), 0, 0);
        card.addView(foot);
    }

    private void buildDoneStep(LinearLayout card) {
        TextView title = Ui.text(this, "You're signed in", 19, ui.text);
        title.setTypeface(title.getTypeface(), Typeface.BOLD);
        card.addView(title);

        TextView msg = Ui.text(this, "+91 " + formatPhone(phone) + " \u00b7 this phone stays signed in", 13, ui.text2);
        msg.setPadding(0, Ui.dp(this, 8), 0, Ui.dp(this, 6));
        card.addView(msg);

        TextView go = primaryButton("Start watching", true, () -> {
            JioRepository.get(this).onSignedIn();
            Ui.toast(this, "Signed in to Jio TV");
            setResult(RESULT_OK);
            finish();
        });
        card.addView(go);

        TextView note = Ui.text(this, "Your plan's channels, Home, Search and Guide now include Jio TV. Sign out any time from Settings, Account.", 11, ui.muted);
        note.setGravity(Gravity.CENTER);
        note.setPadding(0, Ui.dp(this, 12), 0, 0);
        note.setLineSpacing(0, 1.1f);
        card.addView(note);
    }

    // ------------------------------------------------------------------ actions

    private void sendOtp() {
        if (!STEP_PHONE.equals(step) && !STEP_SENDING.equals(step)) return;
        if (phone.length() != 10) return;
        if ("6789".indexOf(phone.charAt(0)) < 0) {
            error = "Indian mobile numbers start with 6, 7, 8 or 9";
            render();
            return;
        }
        step = STEP_SENDING;
        error = "";
        render();
        io.execute(() -> {
            final String err = JioApi.sendOtpSync(getApplicationContext(), phone);
            handler.post(() -> {
                if (isFinishing() || isDestroyed()) return;
                if (err != null) {
                    step = STEP_PHONE;
                    error = err;
                } else {
                    step = STEP_OTP;
                    otp = "";
                    error = "";
                    startTimer();
                }
                render();
            });
        });
    }

    private void verify() {
        if (!STEP_OTP.equals(step) && !STEP_VERIFYING.equals(step)) return;
        if (otp.length() != 6) return;
        step = STEP_VERIFYING;
        error = "";
        render();
        io.execute(() -> {
            final String err = JioApi.verifyOtpSync(getApplicationContext(), phone, otp);
            handler.post(() -> {
                if (isFinishing() || isDestroyed()) return;
                if (JioApi.DEVICE_LIMIT.equals(err)) {
                    step = STEP_LIMIT;
                    error = "";
                    otp = "";
                    stopTimer();
                } else if (err != null) {
                    step = STEP_OTP;
                    error = err;
                    otp = "";
                } else {
                    step = STEP_DONE;
                    stopTimer();
                }
                render();
            });
        });
    }

    private void logOutOthers() {
        if (!STEP_LIMIT.equals(step) && !STEP_EXPIRING.equals(step)) return;
        step = STEP_EXPIRING;
        error = "";
        render();
        io.execute(() -> {
            final String err = JioApi.expireAllUsersSync(getApplicationContext());
            handler.post(() -> {
                if (isFinishing() || isDestroyed()) return;
                if (err != null) {
                    error = err;
                    step = STEP_LIMIT;
                } else {
                    step = STEP_DONE;
                    stopTimer();
                }
                render();
            });
        });
    }

    private void resend() {
        if (!STEP_OTP.equals(step) || resendIn > 0) return;
        error = "";
        otp = "";
        startTimer();
        render();
        io.execute(() -> JioApi.sendOtpSync(getApplicationContext(), phone));
    }

    private void changeNumber() {
        stopTimer();
        step = STEP_PHONE;
        otp = "";
        error = "";
        render();
    }

    private void cancelLimit() {
        stopTimer();
        step = STEP_PHONE;
        otp = "";
        error = "";
        render();
    }

    private void startTimer() {
        resendIn = 30;
        timerRunning = true;
        handler.removeCallbacks(tick);
        handler.postDelayed(tick, 1000);
        updateResend();
    }

    private void stopTimer() {
        timerRunning = false;
        resendIn = 0;
        handler.removeCallbacks(tick);
    }

    private void updateResend() {
        if (resendBtn == null) return;
        if (resendIn > 0) {
            resendBtn.setText("Resend code in 0:" + String.format(java.util.Locale.US, "%02d", resendIn));
            resendBtn.setAlpha(0.55f);
            resendBtn.setEnabled(false);
        } else {
            resendBtn.setText("Resend code");
            resendBtn.setAlpha(1f);
            resendBtn.setEnabled(true);
        }
    }

    // ------------------------------------------------------------------ views

    private TextView fieldLabel(String text) {
        TextView t = Ui.text(this, text, 10, ui.muted);
        t.setLetterSpacing(0.08f);
        t.setPadding(0, 0, 0, Ui.dp(this, 6));
        return t;
    }

    private EditText numberInput(String hint, int maxLen) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setTextColor(ui.text);
        e.setHintTextColor(ui.muted);
        e.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 18);
        e.setSingleLine(true);
        e.setInputType(InputType.TYPE_CLASS_NUMBER);
        e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(maxLen)});
        e.setImeOptions(EditorInfo.IME_ACTION_DONE);
        e.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 12));
        e.setBackground(Ui.rounded(ui.surface2, Ui.dp(this, 12)));
        return e;
    }

    private TextView primaryButton(String label, boolean enabled, Runnable click) {
        TextView b = Ui.text(this, label, 15, Color.WHITE);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setSingleLine(true);
        b.setEllipsize(android.text.TextUtils.TruncateAt.END);
        float r = Ui.dp(this, 14);
        b.setBackground(Ui.tap(this, Ui.rounded(ui.accent, r), r));
        b.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 14), 0);
        b.setMinHeight(Ui.dp(this, 50));
        b.setAlpha(enabled ? 1f : 0.45f);
        b.setEnabled(enabled);
        b.setClickable(true);
        b.setFocusable(true);
        b.setOnClickListener(v -> { if (b.isEnabled() && click != null) click.run(); });
        return b;
    }

    private TextView secondaryButton(String label, Runnable click) {
        TextView b = Ui.text(this, label, 14, ui.text);
        b.setTypeface(b.getTypeface(), Typeface.BOLD);
        b.setGravity(Gravity.CENTER);
        b.setSingleLine(true);
        float r = Ui.dp(this, 14);
        b.setBackground(Ui.tap(this, Ui.rounded(ui.surface2, r), r));
        b.setClickable(true);
        b.setFocusable(true);
        b.setOnClickListener(v -> { if (click != null) click.run(); });
        return b;
    }

    private TextView action(String label, Runnable click) {
        TextView t = Ui.text(this, label, 12, ui.accent);
        t.setTypeface(t.getTypeface(), Typeface.BOLD);
        t.setPadding(Ui.dp(this, 10), Ui.dp(this, 8), Ui.dp(this, 10), Ui.dp(this, 8));
        t.setBackground(Ui.selectable(this));
        t.setClickable(true);
        t.setFocusable(true);
        t.setOnClickListener(v -> { if (click != null) click.run(); });
        return t;
    }

    private static String digitsOnly(String raw, int max) {
        String d = raw == null ? "" : raw.replaceAll("[^0-9]", "");
        return d.length() > max ? d.substring(0, max) : d;
    }

    private static String formatPhone(String p) {
        if (p == null) return "";
        return p.length() > 5 ? p.substring(0, 5) + " " + p.substring(5) : p;
    }
}
