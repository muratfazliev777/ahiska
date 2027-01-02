package com.aura.tv;

import android.app.Activity;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Point;
import android.util.DisplayMetrics;
import android.view.WindowManager;

/** The layout is drawn for a screen 960 dp wide, which is what nearly every TV reports. */
final class Screen {
    private static final int WIDTH_DP = 960;

    private Screen() {
    }

    /** Makes it so on the others. Call from attachBaseContext, before anything asks for a size. */
    static void fit(Activity activity, Context base) {
        Point size = new Point();
        ((WindowManager) base.getSystemService(Context.WINDOW_SERVICE)).getDefaultDisplay().getRealSize(size);
        int dpi = Math.round(Math.max(size.x, size.y) * (float) DisplayMetrics.DENSITY_DEFAULT / WIDTH_DP);
        if (dpi <= 0 || dpi == base.getResources().getConfiguration().densityDpi) return;
        Configuration c = new Configuration();
        c.densityDpi = dpi;
        activity.applyOverrideConfiguration(c);
    }
}
