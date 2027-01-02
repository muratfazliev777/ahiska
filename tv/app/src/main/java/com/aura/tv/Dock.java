package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

/** A small glass shelf that is always within reach. Items swell as the remote passes over them. */
final class Dock extends View {
    private static final float ITEM = 40, GAP = 13, PAD = 15, BOTTOM = 522, HEIGHT = 58, DIVIDER = 15;

    final List<Entry> items = new ArrayList<>();
    /** Items before this one are favourite apps; from here on they are worlds. */
    private int apps;
    int index;
    /** The world on stage, marked with a dot. */
    private int lit;
    private final Spring at = new Spring();
    /** 1 while the remote is here. */
    final Spring active = new Spring();
    final Spring shown = new Spring();
    private float[] x = new float[0], size = new float[0];
    private float left, right;
    private final World.Host host;
    private final float density;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Ink label;
    private final RectF box = new RectF();
    final RectF spot = new RectF();

    Dock(Context c, World.Host host) {
        super(c);
        this.host = host;
        density = getResources().getDisplayMetrics().density;
        label = new Ink(c, R.font.inter_semibold, 13.5f, 0.6f).align(Paint.Align.CENTER);
        line.setColor(Color.WHITE);
        active.snap(1);
    }

    private float dp(float v) {
        return v * density;
    }

    /** @param firstWorld how many of the items are apps, which stand before the worlds */
    void set(List<Entry> next, int firstWorld) {
        String id = index < items.size() ? items.get(index).id : null;
        boolean first = items.isEmpty();
        items.clear();
        items.addAll(next);
        apps = firstWorld;
        int found = -1;
        for (int i = 0; i < next.size(); i++) if (next.get(i).id.equals(id)) found = i;
        index = first ? firstWorld : found >= 0 ? found : Math.max(0, Math.min(index, next.size() - 1));
        x = new float[next.size()];
        size = new float[next.size()];
        at.snap(index);
        invalidate();
        host.wake();
    }

    Entry current() {
        return items.get(index);
    }

    /** -1 if an app is chosen, otherwise the number of the world. */
    int world() {
        return index - apps < 0 ? -1 : index - apps;
    }

    void chooseWorld(int world) {
        index = apps + world;
        host.wake();
    }

    void mark(int world) {
        lit = world;
        invalidate();
    }

    void move(int direction) {
        if (items.isEmpty()) return;
        int next = Math.floorMod(index + direction, items.size());
        // Round the corner the swelling must not race across the whole shelf.
        if (Math.abs(next - index) > 1) at.snap(next);
        index = next;
        host.wake();
    }

    boolean step(float dt) {
        at.target = index;
        at.step(dt, 260, 0.9f);
        active.step(dt, 150, 1);
        shown.step(dt, 60, 0.9f);
        boolean busy = !at.resting(0.002f) || !active.resting(0.002f) || !shown.resting(0.002f);
        if (!busy) {
            at.snap(at.target);
            active.snap(active.target);
            shown.snap(shown.target);
        } else {
            invalidate();
        }
        arrange();
        return busy;
    }

    private float scale() {
        return 0.84f + 0.16f * active.value;
    }

    private void arrange() {
        float total = PAD * 2 + DIVIDER * (apps > 0 ? 1 : 0), s = scale();
        for (int i = 0; i < size.length; i++) {
            float d = i - at.value;
            size[i] = ITEM * (1 + 0.52f * active.value * (float) Math.exp(-d * d / 1.25f));
            total += size[i] + (i > 0 ? GAP : 0);
        }
        left = 480 - total / 2 * s;
        right = 480 + total / 2 * s;
        float p = left + PAD * s;
        for (int i = 0; i < size.length; i++) {
            if (i == apps && apps > 0) p += DIVIDER * s;
            x[i] = p + size[i] / 2 * s;
            size[i] *= s;
            p += size[i] + GAP * s;
        }
    }

    /** The shelf rises from below the screen when the home screen first appears. */
    private float lift() {
        return (1 - shown.value) * 110 + (1 - active.value) * 4;
    }

    private float floor() {
        return BOTTOM - (HEIGHT - ITEM) / 2 * scale() + lift();
    }

    @Override
    protected void onDraw(Canvas c) {
        if (size.length != items.size()) return;
        float alpha = 0.62f + 0.38f * active.value, floor = floor();
        for (int i = 0; i < items.size(); i++) {
            Entry e = items.get(i);
            float half = size[i] / 2, cy = floor - half;
            box.set(dp(x[i] - half), dp(cy - half), dp(x[i] + half), dp(cy + half));
            if (i == index) spot.set(box);
            Bitmap b = host.pictures().get(e);
            if (b != null) {
                paint.setAlpha(Math.round(255 * alpha));
                c.drawBitmap(b, null, box, paint);
            }
            if (i == apps + lit) {
                line.setAlpha(Math.round(230 * alpha));
                c.drawCircle(dp(x[i]), dp(floor + 4.6f * scale()), dp(1.7f), line);
            }
            float near = Math.max(0, 1 - Math.abs(i - at.value) * 1.8f) * active.value * shown.value;
            label.draw(c, e.title, dp(x[i]), dp(floor - ITEM * 1.52f - 11), near, dp(200));
        }
        if (apps > 0 && apps < items.size()) {
            float mid = (x[apps - 1] + size[apps - 1] / 2 + x[apps] - size[apps] / 2) / 2, h = HEIGHT * scale() * 0.27f;
            line.setAlpha(Math.round(85 * alpha));
            line.setStrokeWidth(dp(1));
            float cy = BOTTOM - HEIGHT * scale() / 2 + lift();
            c.drawLine(dp(mid), dp(cy - h), dp(mid), dp(cy + h), line);
        }
    }

    void glass(Panes p) {
        if (items.isEmpty() || shown.value < 0.01f) return;
        float h = HEIGHT * scale() / 2, cy = BOTTOM - h + lift(), alpha = (0.70f + 0.30f * active.value) * getAlpha();
        p.add(dp(480), dp(cy), dp((right - left) / 2), dp(h), dp(h), dp(17), 0, alpha);
        if (active.value < 0.02f) return;
        float half = size[index] / 2;
        p.focus(items.get(index).id, dp(x[index]), dp(floor() - half), dp(half + 4), dp(half + 4), dp(half + 4), dp(9),
                active.value * getAlpha());
    }
}
