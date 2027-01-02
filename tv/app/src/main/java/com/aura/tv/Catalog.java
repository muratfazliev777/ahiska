package com.aura.tv;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Free TV streamed by the broadcasters themselves, and films that are free to share. */
final class Catalog {
    static final class Item {
        final String group, name, note, url, poster, art;
        /** Whether the bundled picture is a frame of the film rather than a finished poster. */
        final boolean still;

        Item(JSONObject o) throws JSONException {
            group = o.optString("group");
            name = o.getString("name");
            note = o.optString("note");
            url = o.getString("url");
            poster = o.optString("poster");
            art = o.optString("art");
            still = o.optBoolean("still");
        }
    }

    private static final long FRESH_MS = 3 * 3600_000L;
    private static final String DEAD = "dead";
    private static final String CHECKED = "checked";

    final List<Item> channels, films;
    private final SharedPreferences prefs;

    Catalog(Context c) {
        channels = read(c, "channels.json");
        films = read(c, "films.json");
        prefs = c.getSharedPreferences("catalog", Context.MODE_PRIVATE);
    }

    private static List<Item> read(Context c, String file) {
        List<Item> items = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(Assets.text(c, file));
            for (int i = 0; i < a.length(); i++) items.add(new Item(a.getJSONObject(i)));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        return items;
    }

    /** Channels that answered last time; all of them until they have been checked once. */
    List<Item> workingChannels() {
        Set<String> dead = prefs.getStringSet(DEAD, new HashSet<>());
        List<Item> result = new ArrayList<>();
        for (Item i : channels) if (!dead.contains(i.url)) result.add(i);
        return result;
    }

    boolean stale() {
        long age = System.currentTimeMillis() - prefs.getLong(CHECKED, 0);
        return age < 0 || age > FRESH_MS;
    }

    /**
     * Streams move and some are closed to certain countries, so ask each one. Blocks for up to
     * half a minute. If nothing answers, the fault is the connection, and the list is left alone.
     *
     * @return whether the list of working channels has changed
     */
    boolean check() throws InterruptedException {
        Set<String> dead = java.util.Collections.synchronizedSet(new HashSet<>());
        ExecutorService pool = Executors.newFixedThreadPool(8);
        for (Item i : channels) {
            pool.execute(() -> {
                if (!answers(i.url)) dead.add(i.url);
            });
        }
        pool.shutdown();
        if (!pool.awaitTermination(45, TimeUnit.SECONDS)) {
            pool.shutdownNow();
            return false;
        }
        if (dead.size() == channels.size()) return false;
        boolean changed = !dead.equals(prefs.getStringSet(DEAD, new HashSet<>()));
        prefs.edit().putStringSet(DEAD, new HashSet<>(dead))
                .putLong(CHECKED, System.currentTimeMillis()).apply();
        return changed;
    }

    private static boolean answers(String url) {
        try {
            return Net.text(url, 512, 8000).trim().startsWith("#EXTM3U");
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }
}
