package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;

import java.util.ArrayList;
import java.util.List;

/**
 * A swarm of round drops. The chosen one floats to the middle and swells; the rest shrink towards
 * the edges, as if the whole swarm lay on a ball.
 */
final class BubbleWorld extends World {
    private static final float CENTRE_X = 480, CENTRE_Y = 208;

    private final float size, gap;
    /** A few large drops side by side rather than a swarm. */
    private final boolean row;
    private final List<float[]> places = new ArrayList<>();
    private float[] swell = new float[0];
    private final Spring panX = new Spring(), panY = new Spring();
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Ink title, note;
    private final RectF box = new RectF();
    private final float[] at = new float[3];

    BubbleWorld(Context c, Host host, boolean row) {
        super(c, host);
        this.row = row;
        size = row ? 128 : 92;
        gap = row ? 164 : 108;
        title = new Ink(c, R.font.inter_display, 29, 0.5f).align(Paint.Align.CENTER);
        note = new Ink(c, R.font.inter_regular, 14, 0.4f).align(Paint.Align.CENTER);
    }

    @Override
    void settle() {
        places.clear();
        int n = items.size();
        if (row) {
            for (int i = 0; i < n; i++) places.add(new float[]{(i - (n - 1) / 2f) * gap, 0});
        } else {
            // Rings of a honeycomb, flattened a little to suit a wide screen: first items in the middle.
            List<float[]> cells = new ArrayList<>();
            int reach = 3 + (int) Math.ceil(Math.sqrt(n));
            for (int r = -reach; r <= reach; r++) {
                for (int q = -reach; q <= reach; q++) {
                    cells.add(new float[]{(q + (r & 1) * 0.5f) * gap, r * gap * 0.88f});
                }
            }
            cells.sort((a, b) -> {
                int d = Float.compare(away(a), away(b));
                return d != 0 ? d : a[1] != b[1] ? Float.compare(a[1], b[1]) : Float.compare(a[0], b[0]);
            });
            places.addAll(cells.subList(0, n));
        }
        float[] old = swell;
        swell = new float[n];
        for (int i = 0; i < n && i < old.length; i++) swell[i] = old[i];
        aim();
        panX.snap(panX.target);
        panY.snap(panY.target);
    }

    /** The colours of the place shine through more than they do in the cinema. */
    @Override
    float depth() {
        return 0.68f;
    }

    private static float away(float[] p) {
        return Math.round(Math.hypot(p[0] * 0.56f, p[1]));
    }

    private void aim() {
        if (index >= places.size()) return;
        float[] p = places.get(index);
        float widest = row ? Math.max(0, (items.size() * gap - 900) / 2) : Float.MAX_VALUE;
        panX.target = Math.max(-widest, Math.min(widest, p[0] * (row ? 1 : 0.94f)));
        panY.target = p[1] * 0.94f;
    }

    /** The nearest drop in that direction; one slightly to the side is fine, a far one is not. */
    @Override
    boolean move(int direction) {
        if (index >= places.size()) return false;
        float[] me = places.get(index);
        float dx = direction == LEFT ? -1 : direction == RIGHT ? 1 : 0, dy = direction == UP ? -1 : direction == DOWN ? 1 : 0;
        int best = -1;
        float least = Float.MAX_VALUE;
        for (int i = 0; i < places.size(); i++) {
            float x = places.get(i)[0] - me[0], y = places.get(i)[1] - me[1];
            float along = x * dx + y * dy, across = Math.abs(x * dy) + Math.abs(y * dx);
            if (along < gap * 0.3f || across > along * 1.3f) continue;
            float cost = along + across * 1.7f;
            if (cost < least) {
                least = cost;
                best = i;
            }
        }
        if (best < 0) return direction != DOWN;
        choose(best);
        return true;
    }

    @Override
    boolean step(float dt) {
        boolean busy = super.step(dt);
        aim();
        panX.step(dt, 110, 0.90f);
        panY.step(dt, 110, 0.90f);
        if (!panX.resting(0.1f) || !panY.resting(0.1f)) busy = true;
        for (int i = 0; i < swell.length; i++) {
            float want = i == index ? 0.35f + 0.65f * lit.target : 0;
            if (Math.abs(want - swell[i]) < 0.002f) {
                swell[i] = want;
                continue;
            }
            swell[i] += (want - swell[i]) * Math.min(1, dt * 11);
            busy = true;
        }
        if (busy) invalidate();
        return busy;
    }

    /** Fills {@link #at} with the centre and diameter, in dp, of a drop as it lies on the ball. */
    private void locate(int i) {
        float x = places.get(i)[0] - panX.value, y = places.get(i)[1] - panY.value;
        float s = 1;
        if (!row) {
            float r = (float) Math.hypot(x * 0.60f, y);
            float t = Math.max(0, Math.min(1, (r - 74) / 190));
            t = t * t * (3 - 2 * t);
            s = 1 - 0.66f * t;
            x *= 1 - 0.20f * t;
            y *= 1 - 0.20f * t;
        } else {
            y += Math.abs(x) * Math.abs(x) * 0.00022f;
        }
        // Neighbours make way for the one that swells.
        for (int k = 0; k < swell.length; k++) {
            if (k == i || swell[k] < 0.01f) continue;
            float ox = x - (places.get(k)[0] - panX.value), oy = y - (places.get(k)[1] - panY.value);
            float d = (float) Math.hypot(ox, oy);
            if (d > 1 && d < gap * 2.2f) {
                float push = 15 * swell[k] * (1 - d / (gap * 2.2f));
                x += ox / d * push;
                y += oy / d * push;
            }
        }
        at[0] = CENTRE_X + x;
        at[1] = CENTRE_Y + y;
        at[2] = size * s * (1 + 0.30f * swell[i]);
    }

    @Override
    protected void onDraw(Canvas c) {
        if (getWidth() == 0) return;
        for (int pass = 0; pass < 2; pass++) {
            for (int i = 0; i < items.size(); i++) {
                // The chosen drop is drawn last, above its neighbours.
                if ((i == index) != (pass == 1)) continue;
                locate(i);
                float half = at[2] / 2;
                if (at[1] < -half || at[1] > 400 || at[0] < -half || at[0] > 960 + half) continue;
                box.set(dp(at[0] - half), dp(at[1] - half), dp(at[0] + half), dp(at[1] + half));
                if (i == index) spot.set(box);
                Bitmap b = host.pictures().get(items.get(i));
                if (b == null) continue;
                // Gone before the words underneath.
                float fade = Math.max(0, Math.min(1, (392 - at[1]) / 40));
                paint.setAlpha(Math.round(255 * fade));
                c.drawBitmap(b, null, box, paint);
            }
        }
        Entry e = current();
        if (e == null) return;
        title.draw(c, e.title, getWidth() / 2f, dp(412), 1, dp(820));
        note.draw(c, e.note, getWidth() / 2f, dp(434), 0.78f);
    }

    @Override
    void glass(Panes p) {
        if (items.isEmpty()) return;
        if (row) {
            for (int i = 0; i < items.size(); i++) {
                locate(i);
                float half = dp(at[2] / 2) * getScaleX();
                p.add(screenX(dp(at[0])), screenY(dp(at[1])), half, half, half, half * 0.55f,
                        0.3f * swell[i], getAlpha());
            }
        }
        if (lit.value < 0.02f || index >= places.size()) return;
        locate(index);
        float half = dp(at[2] / 2 + 8) * getScaleX();
        p.focus(items.get(index).id, screenX(dp(at[0])), screenY(dp(at[1])), half, half, half, dp(row ? 9 : 11),
                lit.value * getAlpha());
    }
}
