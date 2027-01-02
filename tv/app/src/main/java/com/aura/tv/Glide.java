package com.aura.tv;

import android.content.Context;
import android.view.Choreographer;
import android.view.KeyEvent;
import android.graphics.Rect;
import android.widget.HorizontalScrollView;
import android.widget.ScrollView;

/**
 * Scrolling driven by a spring. The stock containers start a new fixed-length animation on every
 * key press, which stutters when a direction is held; a spring simply keeps following its target.
 */
final class Glide implements Choreographer.FrameCallback {
    private interface Position {
        void set(int value);
    }

    private static final float STIFFNESS = 120;
    private final Spring spring = new Spring();
    private final Position position;
    private boolean running;
    private long last;

    private Glide(Position position) {
        this.position = position;
    }

    private void to(int from, int target, boolean now) {
        if (now) {
            spring.snap(target);
            position.set(target);
            return;
        }
        if (!running) {
            spring.snap(from);
            running = true;
            last = System.nanoTime();
            Choreographer.getInstance().postFrameCallback(this);
        }
        spring.target = target;
    }

    @Override
    public void doFrame(long time) {
        spring.step(Math.max(0, (time - last) / 1e9f), STIFFNESS, 1);
        last = time;
        if (spring.resting(0.5f)) {
            spring.snap(spring.target);
            running = false;
        } else {
            Choreographer.getInstance().postFrameCallback(this);
        }
        position.set(Math.round(spring.value));
    }

    static final class Page extends ScrollView {
        private final Glide glide = new Glide(v -> scrollTo(0, v));

        Page(Context c) {
            super(c);
            setVerticalScrollBarEnabled(false);
            setFocusable(false);
            setClipChildren(false);
            setOverScrollMode(OVER_SCROLL_NEVER);
        }

        void glideTo(int y, boolean now) {
            int max = getChildCount() == 0 ? 0 : Math.max(0, getChildAt(0).getHeight() - getHeight());
            glide.to(getScrollY(), Math.max(0, Math.min(max, y)), now);
        }

        @Override
        protected int computeScrollDeltaToGetChildRectOnScreen(Rect rect) {
            return 0;
        }

        @Override
        public boolean executeKeyEvent(KeyEvent event) {
            return false;
        }
    }

    static final class Row extends HorizontalScrollView {
        private final Glide glide = new Glide(v -> scrollTo(v, 0));

        Row(Context c) {
            super(c);
            setHorizontalScrollBarEnabled(false);
            setFocusable(false);
            setClipChildren(false);
            setClipToPadding(false);
            setOverScrollMode(OVER_SCROLL_NEVER);
        }

        void glideTo(int x, boolean now) {
            int max = getChildCount() == 0 ? 0 : Math.max(0, getChildAt(0).getWidth() - getWidth());
            glide.to(getScrollX(), Math.max(0, Math.min(max, x)), now);
        }

        @Override
        protected int computeScrollDeltaToGetChildRectOnScreen(Rect rect) {
            return 0;
        }

        @Override
        public boolean executeKeyEvent(KeyEvent event) {
            return false;
        }
    }
}
