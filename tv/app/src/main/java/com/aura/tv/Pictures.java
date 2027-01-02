package com.aura.tv;

import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.LruCache;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingDeque;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** Paints artwork in the background and keeps what was painted. Used from the main thread only. */
final class Pictures {
    interface Source {
        Bitmap paint() throws Exception;
    }

    private static final long RETRY_MS = 60_000;

    /** Survives the screen being rebuilt, so that coming home never flashes. */
    private static final LruCache<String, Bitmap> KEPT = new LruCache<String, Bitmap>(
            (int) Math.min(96 * 1024, Runtime.getRuntime().maxMemory() / 1024 / 2)) {
        @Override
        protected int sizeOf(String key, Bitmap value) {
            return value.getByteCount() / 1024;
        }
    };
    private static final Map<String, Integer> ACCENTS = new HashMap<>();

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Set<String> busy = new HashSet<>();
    private final Map<String, Long> failed = new HashMap<>();
    private final Runnable onChange;
    /** Last asked, first served: what is on screen now matters more than what scrolled past. */
    private final ExecutorService painters = pool(3), fetchers = pool(4);

    private static ExecutorService pool(int threads) {
        return new ThreadPoolExecutor(threads, threads, 1, TimeUnit.SECONDS, new LinkedBlockingDeque<Runnable>() {
            @Override
            public boolean offer(Runnable r) {
                return super.offerFirst(r);
            }
        });
    }

    Pictures(Runnable onChange) {
        this.onChange = onChange;
    }

    /** The picture if it is ready; otherwise null, and it is on its way. */
    Bitmap get(Entry e) {
        Bitmap b = KEPT.get(e.id);
        if (b != null || e.art == null || busy.contains(e.id)) return b;
        Long at = failed.get(e.id);
        if (at != null && System.currentTimeMillis() - at < RETRY_MS) return null;
        busy.add(e.id);
        // A slow connection must not hold up what is already on the TV.
        (e.remote ? fetchers : painters).execute(() -> {
            Bitmap painted = null;
            int accent = 0;
            try {
                painted = e.art.paint();
                accent = Art.accent(painted);
            } catch (Exception | OutOfMemoryError x) {
                Log.i("AuraArt", "No art for " + e.id + ": " + x);
            }
            Bitmap result = painted;
            int colour = accent;
            main.post(() -> {
                busy.remove(e.id);
                if (result == null) {
                    failed.put(e.id, System.currentTimeMillis());
                    return;
                }
                KEPT.put(e.id, result);
                ACCENTS.put(e.id, colour);
                onChange.run();
            });
        });
        return null;
    }

    int accent(Entry e) {
        Integer c = ACCENTS.get(e.id);
        return c == null ? 0xFF3A4A66 : c;
    }

    /** The network is back, or an app has changed: ask again. */
    void retry() {
        failed.clear();
        onChange.run();
    }

    void forget(String id) {
        KEPT.remove(id);
    }

    void close() {
        painters.shutdownNow();
        fetchers.shutdownNow();
    }
}
