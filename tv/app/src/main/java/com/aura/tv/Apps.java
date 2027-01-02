package com.aura.tv;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.text.TextUtils;

import java.text.Collator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Installed apps plus the user's favourites and hidden list. */
final class Apps {
    static final int DOCK_SIZE = 6;
    private static final String FAVORITES = "favorites";
    private static final String HIDDEN = "hidden";

    static final class App {
        final String pkg;
        final String label;
        final boolean system;
        final ResolveInfo info;

        App(String pkg, String label, boolean system, ResolveInfo info) {
            this.pkg = pkg;
            this.label = label;
            this.system = system;
            this.info = info;
        }

        Intent intent() {
            return new Intent(Intent.ACTION_MAIN)
                    .setClassName(pkg, info.activityInfo.name)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        }
    }

    private final Context context;
    private final SharedPreferences prefs;

    Apps(Context context) {
        this.context = context.getApplicationContext();
        prefs = this.context.getSharedPreferences("home", Context.MODE_PRIVATE);
    }

    /** Apps made for TV come first in the query, so their TV entry point wins over the phone one. */
    List<App> load() {
        PackageManager pm = context.getPackageManager();
        Map<String, App> found = new LinkedHashMap<>();
        for (String category : new String[]{Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER}) {
            Intent query = new Intent(Intent.ACTION_MAIN).addCategory(category);
            for (ResolveInfo r : pm.queryIntentActivities(query, 0)) {
                String pkg = r.activityInfo.packageName;
                if (pkg.equals(context.getPackageName()) || found.containsKey(pkg)) continue;
                boolean system = (r.activityInfo.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                found.put(pkg, new App(pkg, r.loadLabel(pm).toString().trim(), system, r));
            }
        }
        List<App> apps = new ArrayList<>(found.values());
        Collator collator = Collator.getInstance();
        apps.sort((a, b) -> a.system != b.system
                ? Boolean.compare(a.system, b.system)
                : collator.compare(a.label, b.label));
        return apps;
    }

    static List<ResolveInfo> otherHomes(Context c) {
        List<ResolveInfo> result = new ArrayList<>();
        Intent home = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME);
        for (ResolveInfo r : c.getPackageManager().queryIntentActivities(home, 0)) {
            // FallbackHome is an empty placeholder in Settings, never a usable home screen.
            if (r.activityInfo.packageName.equals(c.getPackageName())
                    || r.activityInfo.name.endsWith("FallbackHome")) continue;
            result.add(r);
        }
        return result;
    }

    /** Until the user edits the dock it holds the first installed apps. */
    List<String> favorites(List<App> apps) {
        String saved = prefs.getString(FAVORITES, null);
        List<String> result = new ArrayList<>();
        if (saved != null) {
            if (!saved.isEmpty()) result.addAll(Arrays.asList(saved.split(",")));
            return result;
        }
        for (App a : apps) {
            if (result.size() == DOCK_SIZE) break;
            if (!hidden().contains(a.pkg)) result.add(a.pkg);
        }
        return result;
    }

    void setFavorites(List<String> favorites) {
        prefs.edit().putString(FAVORITES, TextUtils.join(",", favorites)).apply();
    }

    Set<String> hidden() {
        return new HashSet<>(prefs.getStringSet(HIDDEN, new HashSet<>()));
    }

    void setHidden(Set<String> hidden) {
        prefs.edit().putStringSet(HIDDEN, hidden).apply();
    }
}
