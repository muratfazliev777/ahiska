package com.aura.tv;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.ResolveInfo;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.accessibility.AccessibilityEvent;

import java.util.HashSet;
import java.util.Set;

/**
 * Brings Aura TV up when the firmware opens its own home screen. The stock launcher stays
 * installed and enabled, so the TV always has a working screen to fall back to.
 */
public class GuardService extends AccessibilityService {
    private static final int MAX_LAUNCHES = 6;
    private static final long WINDOW_MS = 10_000;
    private static final long BOOT_MS = 3 * 60_000;

    /** Set while the user has deliberately opened the stock home screen. */
    static volatile boolean allowStock;

    private final Set<String> stockHomes = new HashSet<>();
    private long windowStart;
    private int launches;
    private boolean homeTaken;

    @Override
    protected void onServiceConnected() {
        for (ResolveInfo r : Apps.otherHomes(this)) {
            ActivityInfo a = r.activityInfo;
            stockHomes.add(new ComponentName(a.packageName, a.name).flattenToString());
            if (a.targetActivity != null) {
                stockHomes.add(new ComponentName(a.packageName, a.targetActivity).flattenToString());
            }
        }
        // While the TV starts, its own home screen comes up before this service is there to see it.
        if (SystemClock.elapsedRealtime() < BOOT_MS) openHome();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (allowStock || e.getPackageName() == null || e.getClassName() == null) return;
        String shown = new ComponentName(e.getPackageName().toString(), e.getClassName().toString())
                .flattenToString();
        if (stockHomes.contains(shown)) openHome();
    }

    @Override
    protected boolean onKeyEvent(KeyEvent e) {
        if (e.getKeyCode() != KeyEvent.KEYCODE_HOME) return false;
        if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) {
            allowStock = false;
            // If we have stopped launching, the whole press belongs to the firmware.
            homeTaken = openHome();
        }
        return homeTaken;
    }

    /** Gives up for a while if it keeps firing, so it can never fight the firmware in a loop. */
    private boolean openHome() {
        long now = SystemClock.elapsedRealtime();
        if (now - windowStart > WINDOW_MS) {
            windowStart = now;
            launches = 0;
        }
        if (++launches > MAX_LAUNCHES) return false;
        startActivity(new Intent(this, HomeActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_HOME)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION));
        return true;
    }

    @Override
    public void onInterrupt() {}
}
