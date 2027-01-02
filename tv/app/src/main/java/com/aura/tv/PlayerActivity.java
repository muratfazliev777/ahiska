package com.aura.tv;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;

import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.PlayerView;

import java.util.List;

/** Plays a film, remembering where it was stopped, or live channels that up and down switch between. */
@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends Activity {
    static final String LAST_CHANNEL = "last_channel";
    private static final String TITLES = "titles";
    private static final String URLS = "urls";
    private static final String INDEX = "index";
    private static final long STEP_MS = 10_000;
    private static final long END_MS = 60_000;
    private static final int RETRIES = 4;

    private PlayerView view;
    private TextView banner;
    private ExoPlayer player;
    private Uri uri;
    private String[] titles, urls;
    private int index, failures;
    private final Runnable hideBanner = () -> banner.animate().alpha(0).translationY(-20).setDuration(500);

    static Intent film(Context c, Uri uri, String title) {
        return new Intent(c, PlayerActivity.class).setData(uri).putExtra(Intent.EXTRA_TITLE, title);
    }

    static Intent channels(Context c, List<Catalog.Item> items, int index) {
        String[] titles = new String[items.size()], urls = new String[items.size()];
        for (int i = 0; i < titles.length; i++) {
            titles[i] = items.get(i).name;
            urls[i] = items.get(i).url;
        }
        return new Intent(c, PlayerActivity.class).setData(Uri.parse(urls[index]))
                .putExtra(TITLES, titles).putExtra(URLS, urls).putExtra(INDEX, index);
    }

    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        Screen.fit(this, base);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        uri = getIntent().getData();
        if (uri == null) {
            finish();
            return;
        }
        titles = getIntent().getStringArrayExtra(TITLES);
        urls = getIntent().getStringArrayExtra(URLS);
        index = state != null ? state.getInt(INDEX) : getIntent().getIntExtra(INDEX, 0);
        if (live()) uri = Uri.parse(urls[index]);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout root = new FrameLayout(this);
        view = new PlayerView(this);
        view.setBackgroundColor(Color.BLACK);
        view.setShowSubtitleButton(true);
        view.setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING);
        view.setControllerShowTimeoutMs(3500);
        view.setControllerAutoShow(false);
        view.setUseController(!live());
        view.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN);
        root.addView(view);

        banner = new TextView(this);
        banner.setTextColor(Color.WHITE);
        banner.setTypeface(getResources().getFont(R.font.inter_semibold));
        banner.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 20);
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(0xA6202228);
        pill.setCornerRadius(dp(26));
        pill.setStroke(dp(1), 0x40FFFFFF);
        banner.setBackground(pill);
        banner.setPadding(dp(24), dp(12), dp(24), dp(13));
        banner.setAlpha(0);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.START);
        lp.setMargins(dp(48), dp(36), dp(48), 0);
        root.addView(banner, lp);
        setContentView(root);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putInt(INDEX, index);
    }

    private boolean live() {
        return urls != null;
    }

    private String title() {
        return live() ? titles[index] : getIntent().getStringExtra(Intent.EXTRA_TITLE);
    }

    private SharedPreferences positions() {
        return getSharedPreferences("positions", MODE_PRIVATE);
    }

    private void announce(String text, boolean stay) {
        banner.removeCallbacks(hideBanner);
        if (text == null) return;
        banner.setText(text);
        banner.setTranslationY(-20);
        banner.animate().alpha(1).translationY(0).setDuration(300);
        if (!stay) banner.postDelayed(hideBanner, 3500);
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (uri == null) return;
        player = new ExoPlayer.Builder(this,
                // If the chip refuses a file, fall back to another decoder instead of giving up.
                new DefaultRenderersFactory(this).setEnableDecoderFallback(true))
                .setSeekBackIncrementMs(STEP_MS)
                .setSeekForwardIncrementMs(STEP_MS)
                // Start as soon as there is a second of video, then read well ahead.
                .setLoadControl(new DefaultLoadControl.Builder()
                        .setBufferDurationsMs(30_000, 90_000, 1000, 2500)
                        .setPrioritizeTimeOverSizeThresholds(false).build())
                .build();
        player.addListener(new Player.Listener() {
            @Override
            public void onPlayerError(PlaybackException e) {
                failed(e);
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_READY) failures = 0;
                if (playbackState == Player.STATE_ENDED && !live()) finish();
            }
        });
        view.setPlayer(player);
        play();
    }

    private void play() {
        failures = 0;
        view.removeCallbacks(retry);
        announce(title(), false);
        if (live()) getSharedPreferences("home", MODE_PRIVATE).edit().putString(LAST_CHANNEL, urls[index]).apply();
        player.setMediaItem(MediaItem.fromUri(uri), live() ? C.TIME_UNSET : positions().getLong(uri.toString(), 0));
        player.prepare();
        player.play();
    }

    private final Runnable retry = () -> {
        if (player == null || player.getPlaybackState() != Player.STATE_IDLE) return;
        if (live()) player.seekToDefaultPosition();
        player.prepare();
    };

    private void failed(PlaybackException e) {
        boolean network = e.errorCode >= 2000 && e.errorCode < 3000;
        boolean behind = e.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW;
        if ((network || behind) && failures++ < RETRIES) {
            // Give a Wi-Fi hiccup a few seconds to pass instead of burning every try at once.
            view.postDelayed(retry, behind ? 0 : failures * 1000L);
            return;
        }
        announce(live() ? getString(R.string.channel_down, title())
                : getString(R.string.cannot_play, e.getErrorCodeName()), true);
    }

    private void zap(int step) {
        index = Math.floorMod(index + step, urls.length);
        uri = Uri.parse(urls[index]);
        play();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player == null) return;
        int state = player.getPlaybackState();
        // After an error the position is not meaningful: keep the one saved earlier.
        if (!live() && state != Player.STATE_IDLE) {
            long position = player.getCurrentPosition();
            long duration = player.getDuration();
            boolean finished = state == Player.STATE_ENDED
                    || (duration != C.TIME_UNSET && duration - position < END_MS);
            SharedPreferences.Editor edit = positions().edit();
            if (finished) edit.remove(uri.toString());
            else edit.putLong(uri.toString(), position);
            edit.apply();
        }
        view.removeCallbacks(retry);
        view.setPlayer(null);
        player.release();
        player = null;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (player == null) return super.dispatchKeyEvent(e);
        int key = e.getKeyCode();
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        if (live()) {
            int step = key == KeyEvent.KEYCODE_DPAD_UP || key == KeyEvent.KEYCODE_CHANNEL_UP ? 1
                    : key == KeyEvent.KEYCODE_DPAD_DOWN || key == KeyEvent.KEYCODE_CHANNEL_DOWN ? -1 : 0;
            if (step != 0) {
                if (down && e.getRepeatCount() == 0) zap(step);
                return true;
            }
            if (key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER) {
                if (down && e.getRepeatCount() == 0) {
                    if (player.getPlaybackState() == Player.STATE_IDLE) play();
                    else announce(title(), false);
                }
                return true;
            }
            return super.dispatchKeyEvent(e);
        }
        if (view.isControllerFullyVisible()) return super.dispatchKeyEvent(e);
        boolean ours = key == KeyEvent.KEYCODE_DPAD_LEFT || key == KeyEvent.KEYCODE_DPAD_RIGHT
                || key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER;
        if (!ours) return super.dispatchKeyEvent(e);
        if (down) {
            if (player.getPlaybackState() == Player.STATE_IDLE) {
                play();
            } else if (key == KeyEvent.KEYCODE_DPAD_LEFT) {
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

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
