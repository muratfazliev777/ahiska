package com.aura.tv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Choreographer;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/** A full-screen web page steered with a pointer: arrows move it, OK clicks, the edges scroll. */
public class WebActivity extends Activity implements Choreographer.FrameCallback {
    private static final float START_SPEED = 260, MAX_SPEED = 1100, ACCELERATION = 1100;

    private FrameLayout root;
    private WebView web;
    private Pointer pointer;
    private View fullScreen;
    private WebChromeClient.CustomViewCallback fullScreenDone;
    private int dx, dy;
    private float speed;
    private long last;
    private boolean moving;

    private static final class Pointer extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        float x = -1, y;

        Pointer(Context c) {
            super(c);
        }

        @Override
        protected void onSizeChanged(int w, int h, int oldW, int oldH) {
            if (x < 0) {
                x = w / 2f;
                y = h / 2f;
            }
        }

        @Override
        protected void onDraw(Canvas c) {
            float d = getResources().getDisplayMetrics().density;
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0x66FFFFFF);
            c.drawCircle(x, y, 11 * d, paint);
            paint.setColor(Color.WHITE);
            c.drawCircle(x, y, 3 * d, paint);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(1.5f * d);
            paint.setColor(0x99000000);
            c.drawCircle(x, y, 11.5f * d, paint);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        Screen.fit(this, base);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root = new FrameLayout(this);
        try {
            web = new WebView(this);
        } catch (RuntimeException e) {
            // Some TVs are sold without the system component that shows web pages.
            Toast.makeText(this, R.string.no_browser, Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            /** Stay on web pages: sites like to bounce to an app store or an app that is not there. */
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String scheme = r.getUrl().getScheme();
                return !"https".equals(scheme) && !"http".equals(scheme);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View v, CustomViewCallback done) {
                fullScreen = v;
                fullScreenDone = done;
                v.setBackgroundColor(Color.BLACK);
                root.addView(v, 1);
                pointer.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                if (fullScreen == null) return;
                root.removeView(fullScreen);
                fullScreen = null;
                fullScreenDone = null;
                pointer.setVisibility(View.VISIBLE);
            }
        });
        root.addView(web);
        pointer = new Pointer(this);
        root.addView(pointer);
        setContentView(root);
        Uri uri = getIntent().getData();
        if (state != null) web.restoreState(state);
        else if (uri != null) web.loadUrl(uri.toString());
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        root.removeAllViews();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (fullScreen != null) fullScreenDone.onCustomViewHidden();
        else if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (web == null) return super.dispatchKeyEvent(e);
        int key = e.getKeyCode();
        int x = key == KeyEvent.KEYCODE_DPAD_RIGHT ? 1 : key == KeyEvent.KEYCODE_DPAD_LEFT ? -1 : 0;
        int y = key == KeyEvent.KEYCODE_DPAD_DOWN ? 1 : key == KeyEvent.KEYCODE_DPAD_UP ? -1 : 0;
        boolean ok = key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER;
        if (x == 0 && y == 0 && !ok) return super.dispatchKeyEvent(e);
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        if (ok) {
            if (down && e.getRepeatCount() == 0) click();
            return true;
        }
        if (fullScreen != null) {
            // In full-screen video the arrows belong to the player: left and right rewind.
            return fullScreen.dispatchKeyEvent(e) || web.dispatchKeyEvent(e);
        }
        if (down) {
            dx = x;
            dy = y;
            if (!moving) {
                moving = true;
                speed = START_SPEED;
                last = System.nanoTime();
                Choreographer.getInstance().postFrameCallback(this);
            }
        } else {
            moving = false;
        }
        return true;
    }

    @Override
    public void doFrame(long now) {
        if (!moving) return;
        float dt = Math.min(0.05f, Math.max(0, (now - last) / 1e9f));
        last = now;
        speed = Math.min(MAX_SPEED, speed + ACCELERATION * dt);
        float step = speed * dt * getResources().getDisplayMetrics().density;
        float edge = 40 * getResources().getDisplayMetrics().density;
        pointer.x = Math.max(0, Math.min(root.getWidth() - 1, pointer.x + dx * step));
        pointer.y = pointer.y + dy * step;
        if (pointer.y > root.getHeight() - edge) {
            scroll(pointer.y - (root.getHeight() - edge));
            pointer.y = root.getHeight() - edge;
        } else if (pointer.y < edge) {
            scroll(pointer.y - edge);
            pointer.y = edge;
        }
        pointer.invalidate();
        Choreographer.getInstance().postFrameCallback(this);
    }

    /** A mouse-wheel event also scrolls pages that do their scrolling in an inner element. */
    private void scroll(float by) {
        MotionEvent.PointerProperties[] p = {new MotionEvent.PointerProperties()};
        p[0].toolType = MotionEvent.TOOL_TYPE_MOUSE;
        MotionEvent.PointerCoords[] c = {new MotionEvent.PointerCoords()};
        c[0].x = pointer.x;
        c[0].y = Math.max(0, Math.min(root.getHeight() - 1, pointer.y));
        c[0].setAxisValue(MotionEvent.AXIS_VSCROLL, -by / (64 * getResources().getDisplayMetrics().density));
        long t = SystemClock.uptimeMillis();
        MotionEvent e = MotionEvent.obtain(t, t, MotionEvent.ACTION_SCROLL, 1, p, c, 0, 0, 1, 1, 0, 0,
                InputDevice.SOURCE_MOUSE, 0);
        web.dispatchGenericMotionEvent(e);
        e.recycle();
    }

    private void click() {
        View target = fullScreen != null ? fullScreen : web;
        float x = fullScreen != null ? root.getWidth() / 2f : pointer.x;
        float y = fullScreen != null ? root.getHeight() / 2f : pointer.y;
        long t = SystemClock.uptimeMillis();
        MotionEvent press = MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x, y, 0);
        press.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        target.dispatchTouchEvent(press);
        press.recycle();
        root.postDelayed(() -> {
            MotionEvent release = MotionEvent.obtain(t, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, x, y, 0);
            release.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            target.dispatchTouchEvent(release);
            release.recycle();
        }, 60);
    }
}
