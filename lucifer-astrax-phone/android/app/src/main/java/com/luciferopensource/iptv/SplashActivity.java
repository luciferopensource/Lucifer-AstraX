package com.luciferopensource.iptv;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.luciferopensource.iptv.data.Prefs;

public class SplashActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(
                getWindow(), getWindow().getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);

        Prefs prefs = ((LuciferApp) getApplication()).prefs();
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#07080A"));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_splash_mark);
        int size = (int) (getResources().getDisplayMetrics().density * 132);
        root.addView(logo, new LinearLayout.LayoutParams(size, size));

        TextView title = new TextView(this);
        title.setText("LUCIFER ASTRAX");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
        title.setTypeface(title.getTypeface(), android.graphics.Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setLetterSpacing(0.12f);
        title.setPadding(0, (int) (getResources().getDisplayMetrics().density * 18), 0, 0);
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("OPEN SOURCE IPTV");
        sub.setTextColor(Color.parseColor("#A1A1AA"));
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        sub.setLetterSpacing(0.18f);
        sub.setGravity(Gravity.CENTER);
        root.addView(sub);

        setContentView(root, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            Intent next = new Intent(this, MainActivity.class);
            if (prefs.disclaimerAccepted()) {
                String start = prefs.startup();
                boolean jio = com.luciferopensource.iptv.data.JioRepository.get(this).loggedIn();
                if ("jiotv".equals(start) && jio) {
                    next = new Intent(this, BrowseActivity.class).putExtra(BrowseActivity.EXTRA_SHORTCUT, "jio");
                } else if ("freetv".equals(start)) {
                    next = new Intent(this, BrowseActivity.class).putExtra(BrowseActivity.EXTRA_SHORTCUT, "free");
                } else if ("hd".equals(start)) {
                    next = new Intent(this, BrowseActivity.class).putExtra(BrowseActivity.EXTRA_SHORTCUT, "hd");
                } else if ("guide".equals(start)) {
                    next = new Intent(this, EpgActivity.class);
                } else if ("favourites".equals(start)) {
                    next = new Intent(this, FavouritesActivity.class);
                } else if ("browse".equals(start)) {
                    next = new Intent(this, BrowseActivity.class);
                }
            }
            startActivity(next);
            finish();
        }, 900);
    }
}
