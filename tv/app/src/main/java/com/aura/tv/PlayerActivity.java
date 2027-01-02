package com.aura.tv;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Toast;

import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;

/** Full-screen player that remembers where each film was stopped. */
@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends Activity {
    private static final long STEP_MS = 10_000;
    private static final long END_MS = 60_000;

    private PlayerView view;
    private ExoPlayer player;
    private Uri uri;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        uri = getIntent().getData();
        if (uri == null) {
            finish();
            return;
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        view = new PlayerView(this);
        view.setBackgroundColor(Color.BLACK);
        view.setShowSubtitleButton(true);
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        view.setControllerShowTimeoutMs(3500);
        view.setControllerAutoShow(false);
        view.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN);
        setContentView(view);
    }

    private SharedPreferences positions() {
        return getSharedPreferences("positions", MODE_PRIVATE);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (uri == null) return;
        player = new ExoPlayer.Builder(this)
                .setSeekBackIncrementMs(STEP_MS)
                .setSeekForwardIncrementMs(STEP_MS)
                .build();
        player.addListener(new Player.Listener() {
            @Override
            public void onPlayerError(PlaybackException e) {
                Toast.makeText(PlayerActivity.this,
                        getString(R.string.cannot_play, e.getErrorCodeName()), Toast.LENGTH_LONG).show();
                finish();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_ENDED) finish();
            }
        });
        view.setPlayer(player);
        player.setMediaItem(MediaItem.fromUri(uri), positions().getLong(uri.toString(), 0));
        player.prepare();
        player.play();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player == null) return;
        long position = player.getCurrentPosition();
        long duration = player.getDuration();
        boolean finished = player.getPlaybackState() == Player.STATE_ENDED
                || (duration != C.TIME_UNSET && duration - position < END_MS);
        SharedPreferences.Editor edit = positions().edit();
        if (finished) edit.remove(uri.toString());
        else edit.putLong(uri.toString(), position);
        edit.apply();
        view.setPlayer(null);
        player.release();
        player = null;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (player == null || view.isControllerFullyVisible()) return super.dispatchKeyEvent(e);
        int key = e.getKeyCode();
        boolean ours = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT
                || key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER;
        if (!ours) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            if (key == KeyEvent.KEYCODE_DPAD_LEFT) {
                player.seekBack();
            } else if (key == KeyEvent.KEYCODE_DPAD_RIGHT) {
                player.seekForward();
            } else if (e.getRepeatCount() == 0) {
                if (player.isPlaying()) {
                    player.pause();
                    view.showController();
                } else {
                    player.play();
                }
            }
        }
        return true;
    }
}
