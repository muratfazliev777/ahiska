package com.aura.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.RectF;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

/**
 * One place of the home screen, filling all of it. Only one is on stage at a time; each has a
 * layout of its own. Everything is placed afresh on every frame from a few springs.
 */
abstract class World extends View {
    static final int LEFT = -1, RIGHT = 1, UP = -2, DOWN = 2;

    interface Host {
        Pictures pictures();

        /** Something is about to move: frames are needed. */
        void wake();

        void onChosen(World w);
    }

    final Host host;
    final float density;
    final List<Entry> items = new ArrayList<>();
    int index;
    /** Until the viewer has picked something, whatever comes first is the choice. */
    private boolean touched;
    /** 1 while on stage, 0 when gone; negative or positive side it leaves to is {@link #side}. */
    final Spring shown = new Spring();
    /** 1 while the remote steers this world rather than the dock. */
    final Spring lit = new Spring();
    private float side;
    /** Where the chosen item is, in pixels; apps open out of it. */
    final RectF spot = new RectF();

    World(Context c, Host host) {
        super(c);
        this.host = host;
        density = getResources().getDisplayMetrics().density;
        setVisibility(INVISIBLE);
    }

    float dp(float v) {
        return v * density;
    }

    Entry current() {
        return index < items.size() ? items.get(index) : null;
    }

    /** Replaces the contents, staying with the chosen item if it is still there. */
    void set(List<Entry> next) {
        String id = current() == null || !touched ? null : current().id;
        items.clear();
        items.addAll(next);
        int found = -1;
        for (int i = 0; i < next.size() && id != null; i++) if (next.get(i).id.equals(id)) found = i;
        index = found >= 0 ? found : !touched ? 0 : Math.max(0, Math.min(index, next.size() - 1));
        settle();
        invalidate();
        host.wake();
    }

    /** Jumps to the chosen item without animation. */
    void settle() {}

    /** @return false if there is nothing in that direction */
    abstract boolean move(int direction);

    final void choose(int i) {
        index = i;
        touched = true;
        host.onChosen(this);
        host.wake();
    }

    void show(boolean on, float side) {
        shown.target = on ? 1 : 0;
        this.side = side;
        if (on) setVisibility(VISIBLE);
        host.wake();
    }

    /** @return whether anything is still moving */
    boolean step(float dt) {
        shown.step(dt, 120, 1);
        lit.step(dt, 170, 1);
        boolean busy = !shown.resting(0.002f) || !lit.resting(0.002f);
        if (!busy) {
            shown.snap(shown.target);
            lit.snap(lit.target);
        }
        if (shown.value < 0.004f && shown.target == 0) {
            setVisibility(INVISIBLE);
            return busy;
        }
        // Worlds lie side by side in depth: one comes up from behind while the other passes the viewer.
        float away = 1 - shown.value;
        float scale = shown.target > 0 ? 1 - 0.10f * away : 1 + 0.14f * away;
        setAlpha(Math.max(0, Math.min(1, shown.value)));
        setScaleX(scale);
        setScaleY(scale);
        setTranslationX(dp(46) * away * side);
        return busy;
    }

    /** Converts a point drawn by this world to the screen, including the entrance animation. */
    final float screenX(float x) {
        return getTranslationX() + getWidth() / 2f + (x - getWidth() / 2f) * getScaleX();
    }

    final float screenY(float y) {
        return getHeight() / 2f + (y - getHeight() / 2f) * getScaleY();
    }

    void glass(Panes p) {}

    /** How dark the photograph behind should be. */
    float depth() {
        return 0.9f;
    }

    int tint() {
        return 0;
    }

    @Override
    protected abstract void onDraw(Canvas c);
}
