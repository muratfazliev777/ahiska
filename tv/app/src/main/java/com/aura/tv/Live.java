package com.aura.tv;

import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Surface;

import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;

/** Plays the channel under the needle behind the home screen. Used from the main thread only. */
@OptIn(markerClass = UnstableApi.class)
final class Live {
    interface Listener {
        void onSignal(TunerWorld.Signal signal);
    }

    /** Long enough to turn past a channel without calling at it. */
    private static final long SETTLE_MS = 550;
    private static final long RETRY_MS = 8000;

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable start = this::start;
    private ExoPlayer player;
    private Surface surface;
    private String url;
    private boolean sound;

    Live(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
    }

    void surface(Surface s) {
        surface = s;
        if (player != null) player.setVideoSurface(s);
    }

    void tune(String to) {
        if (to.equals(url)) return;
        url = to;
        main.removeCallbacks(start);
        if (player != null) player.stop();
        listener.onSignal(TunerWorld.Signal.SEEKING);
        main.postDelayed(start, SETTLE_MS);
    }

    /** Sound belongs to a channel that was picked, not to one that merely shows behind the dock. */
    void sound(boolean on) {
        sound = on;
        if (player != null) player.setVolume(on ? 1 : 0);
    }

    void stop() {
        main.removeCallbacks(start);
        url = null;
        if (player == null) return;
        player.release();
        player = null;
        listener.onSignal(TunerWorld.Signal.NONE);
    }

    private void start() {
        if (player == null) {
            player = new ExoPlayer.Builder(context,
                    new DefaultRenderersFactory(context).setEnableDecoderFallback(true))
                    .setLoadControl(new DefaultLoadControl.Builder()
                            .setBufferDurationsMs(12_000, 30_000, 800, 2000)
                            .setPrioritizeTimeOverSizeThresholds(false).build())
                    .build();
            // It is seen through glass and under text: full resolution would only slow the tuning.
            player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                    .setMaxVideoSize(1280, 720).build());
            player.setVideoScalingMode(C.VIDEO_SCALING_MODE_SCALE_TO_FIT_WITH_CROPPING);
            player.addListener(new Player.Listener() {
                @Override
                public void onRenderedFirstFrame() {
                    if (url != null) listener.onSignal(TunerWorld.Signal.ON_AIR);
                }

                @Override
                public void onPlayerError(PlaybackException e) {
                    if (url == null) return;
                    listener.onSignal(TunerWorld.Signal.LOST);
                    // Streams drop out and come back; keep trying while the channel is chosen.
                    main.removeCallbacks(start);
                    main.postDelayed(start, RETRY_MS);
                }
            });
            if (surface != null) player.setVideoSurface(surface);
        }
        player.setVolume(sound ? 1 : 0);
        player.setMediaItem(MediaItem.fromUri(Uri.parse(url)));
        player.prepare();
        player.play();
    }
}
