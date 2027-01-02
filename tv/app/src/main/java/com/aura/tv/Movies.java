package com.aura.tv;

import android.content.Context;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Finds video files on internal storage and USB drives. */
final class Movies {
    private static final Set<String> EXTENSIONS = new HashSet<>(Arrays.asList(
            "mkv", "mp4", "m4v", "avi", "mov", "ts", "m2ts", "webm", "mpg", "mpeg"));
    private static final long MIN_BYTES = 20L * 1024 * 1024;
    private static final int MAX_DEPTH = 5;
    private static final int MAX_FILES = 60;

    private Movies() {}

    static List<File> scan(Context context) {
        List<File> found = new ArrayList<>();
        for (File dir : context.getExternalFilesDirs(null)) {
            if (dir == null) continue;
            int cut = dir.getPath().indexOf("/Android/");
            if (cut > 0) walk(new File(dir.getPath().substring(0, cut)), 0, found);
        }
        found.sort((a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        return found.size() > MAX_FILES ? new ArrayList<>(found.subList(0, MAX_FILES)) : found;
    }

    private static void walk(File dir, int depth, List<File> out) {
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            String name = f.getName();
            if (name.startsWith(".")) continue;
            if (f.isDirectory()) {
                if (depth < MAX_DEPTH && !name.equals("Android")) walk(f, depth + 1, out);
            } else if (EXTENSIONS.contains(name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT))
                    && f.length() >= MIN_BYTES) {
                out.add(f);
            }
        }
    }

    static String title(File f) {
        String name = f.getName();
        int dot = name.lastIndexOf('.');
        return (dot > 0 ? name.substring(0, dot) : name).replaceAll("[._]+", " ").trim();
    }
}
