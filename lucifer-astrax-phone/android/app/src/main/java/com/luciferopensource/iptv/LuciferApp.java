package com.luciferopensource.iptv;

import android.app.Activity;
import android.app.Application;
import android.os.Bundle;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.luciferopensource.iptv.data.CatalogRepository;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.JioRepository;
import com.luciferopensource.iptv.data.Prefs;

public final class LuciferApp extends Application {
    private Prefs prefs;
    private CatalogRepository repo;
    private int startedActivities = 0;
    private boolean initialForeground = true;

    @Override
    public void onCreate() {
        super.onCreate();
        prefs = new Prefs(this);
        repo = new CatalogRepository(this, prefs);
        EpgRepository.init(this);
        // Always fetch fresh StreamBox/playlist links when the app process starts
        // (install, reinstall, cold open) - no manual Settings -> Refresh click.
        repo.refreshAll(null);
        // A signed-in Jio account keeps its channel list/plan check for up to six hours on disk.
        JioRepository.get(this).refreshIfNeeded();
        registerActivityLifecycleCallbacks(new SimpleLifecycle() {
            @Override
            public void onActivityStarted(@NonNull Activity activity) {
                startedActivities++;
                if (startedActivities == 1) {
                    if (initialForeground) {
                        // Cold start already kicked off in onCreate() above.
                        initialForeground = false;
                    } else {
                        // Returning from the background: refresh again automatically.
                        if (!repo.isLoading()) repo.refreshAll(null);
                        JioRepository.get(LuciferApp.this).refreshIfNeeded();
                    }
                }
            }

            @Override
            public void onActivityStopped(@NonNull Activity activity) {
                if (startedActivities > 0) startedActivities--;
            }
        });
    }

    /** ActivityLifecycleCallbacks with no-op defaults so only start/stop are overridden. */
    private abstract static class SimpleLifecycle implements ActivityLifecycleCallbacks {
        @Override public void onActivityCreated(@NonNull Activity a, @Nullable Bundle b) { }
        @Override public void onActivityStarted(@NonNull Activity a) { }
        @Override public void onActivityResumed(@NonNull Activity a) { }
        @Override public void onActivityPaused(@NonNull Activity a) { }
        @Override public void onActivityStopped(@NonNull Activity a) { }
        @Override public void onActivitySaveInstanceState(@NonNull Activity a, @NonNull Bundle b) { }
        @Override public void onActivityDestroyed(@NonNull Activity a) { }
    }

    public Prefs prefs() { return prefs; }

    public CatalogRepository repo() { return repo; }
}
