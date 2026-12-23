package com.luciferopensource.iptv;

import android.app.Application;

import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.Prefs;

public final class LuciferApp extends Application {
    private Prefs prefs;
    private CatalogRepository repo;

    @Override
    public void onCreate() {
        super.onCreate();
        prefs = new Prefs(this);
        repo = new CatalogRepository(this, prefs);
    }

    public Prefs prefs() { return prefs; }

    public CatalogRepository repo() { return repo; }
}
