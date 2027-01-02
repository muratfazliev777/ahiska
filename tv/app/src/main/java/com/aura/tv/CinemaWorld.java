package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;

/** Posters standing in a half circle on a polished floor; the remote turns the circle. */
final class CinemaWorld extends World {
    private static final float TOP = 58, EYE = 1000;
    private static final int SIDES = 5;

    private final Spring turn = new Spring();
    private final Matrix matrix = new Matrix();
    private final float[] from = new float[8], to = new float[8];
    private final Paint picture = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint shadow = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint light = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Shader beam;
    private final Ink title, note, group;
    private final RectF box = new RectF();

    CinemaWorld(Context c, Host host) {
        super(c, host);
        title = new Ink(c, R.font.inter_display, 29, 0.5f).align(Paint.Align.CENTER);
        note = new Ink(c, R.font.inter_regular, 14, 0.4f).align(Paint.Align.CENTER);
        group = new Ink(c, R.font.inter_semibold, 13, 0.4f).align(Paint.Align.CENTER);
        beam = new LinearGradient(0, 0, dp(150), dp(60), new int[]{0, 0x3DFFFFFF, 0}, null, Shader.TileMode.CLAMP);
        light.setShader(beam);
    }

    @Override
    void settle() {
        turn.snap(index);
    }

    @Override
    boolean move(int direction) {
        if (items.isEmpty() || direction == DOWN) return false;
        if (direction == UP) {
            choose(Groups.next(items, index));
            return true;
        }
        int next = index + direction;
        if (next < 0 || next >= items.size()) return true;
        choose(next);
        return true;
    }

    @Override
    boolean step(float dt) {
        boolean busy = super.step(dt);
        turn.target = index;
        turn.step(dt, 95, 0.92f);
        if (turn.resting(0.0008f)) turn.snap(turn.target);
        else busy = true;
        if (busy) invalidate();
        return busy;
    }

    @Override
    int tint() {
        Entry e = current();
        return e == null ? 0 : host.pictures().accent(e);
    }

    @Override
    protected void onDraw(Canvas c) {
        if (items.isEmpty() || getWidth() == 0) return;
        int near = Math.round(turn.value);
        // Farthest first, so that nearer posters cover them.
        for (int k = SIDES; k >= 0; k--) {
            card(c, near - k);
            if (k > 0) card(c, near + k);
        }
        float cx = getWidth() / 2f;
        for (int i = near - 1; i <= near + 1; i++) {
            if (i < 0 || i >= items.size()) continue;
            float o = i - turn.value, a = Math.max(0, 1 - Math.abs(o) * 2.2f);
            Entry e = items.get(i);
            title.draw(c, e.title, cx + dp(90) * o, dp(410), a, dp(820));
            note.draw(c, e.note, cx + dp(60) * o, dp(432), a * 0.78f);
        }
        Entry e = current();
        group.draw(c, e.group, cx, dp(28), 0.85f);
    }

    private void card(Canvas c, int i) {
        if (i < 0 || i >= items.size()) return;
        float o = i - turn.value, far = Math.abs(o), side = Math.signum(o);
        float fade = Math.max(0, Math.min(1, SIDES + 0.4f - far));
        if (fade <= 0) return;
        float a = Math.min(1, far), more = Math.max(0, far - 1);
        float ease = a * a * (3 - 2 * a);
        float yaw = ease * 0.98f;
        float x = side * (ease * 212 + more * 84 + Math.min(1, more) * 6);
        float z = ease * 170 + more * 26 - (1 - ease) * 14 * lit.value;
        float halfW = Art.POSTER_W / 2f, halfH = Art.POSTER_H / 2f;
        float middle = TOP + halfH;
        Entry e = items.get(i);
        Bitmap b = host.pictures().get(e);
        float edge = Art.EDGE / density;
        float foot = halfH + Art.MIRROR_GAP + Art.MIRROR;
        float w = b != null ? b.getWidth() : dp(Art.POSTER_W) + 2 * Art.EDGE;
        float h = b != null ? b.getHeight() : dp(Art.POSTER_H + Art.MIRROR + Art.MIRROR_GAP) + 2 * Art.EDGE;
        float cos = (float) Math.cos(yaw), sin = (float) Math.sin(yaw);
        for (int k = 0; k < 4; k++) {
            boolean right = k == 1 || k == 2, low = k >= 2;
            from[k * 2] = right ? w : 0;
            from[k * 2 + 1] = low ? h : 0;
            float u = right ? halfW + edge : -halfW - edge, v = low ? foot + edge : -halfH - edge;
            // Side posters face the middle: the outer edge comes towards the viewer.
            float deep = z - side * u * sin;
            float s = EYE / (EYE + deep);
            to[k * 2] = getWidth() / 2f + dp((x + u * cos) * s);
            to[k * 2 + 1] = dp(middle + 24 + (v - 24) * s);
        }
        matrix.setPolyToPoly(from, 0, to, 0, 4);
        float bright = (1 - 0.50f * ease) * (float) Math.pow(0.84, more);
        c.save();
        c.concat(matrix);
        box.set(Art.EDGE, Art.EDGE, w - Art.EDGE, Art.EDGE + dp(Art.POSTER_H));
        if (b != null) {
            int m = Math.round(255 * bright);
            picture.setColorFilter(m >= 254 ? null : new android.graphics.LightingColorFilter(Color.rgb(m, m, m), 0));
            float split = Art.EDGE + dp(Art.POSTER_H) + dp(Art.MIRROR_GAP) / 2f;
            // The reflection gives way to the title in the middle.
            for (int part = 0; part < 2; part++) {
                picture.setAlpha(Math.round(255 * fade * (part == 0 ? 1 : ease)));
                if (picture.getAlpha() == 0) continue;
                c.save();
                c.clipRect(0, part == 0 ? 0 : split, w, part == 0 ? split : h);
                c.drawBitmap(b, 0, 0, picture);
                c.restore();
            }
        } else {
            shadow.setColor(Color.argb(Math.round(255 * fade), Math.round(44 * bright), Math.round(50 * bright), Math.round(64 * bright)));
            c.drawRoundRect(box, dp(15), dp(15), shadow);
        }
        // A beam of light slides across as the poster turns.
        if (far < 1.4f && a > 0.01f) {
            matrix.setTranslate(w * (0.9f - o * 1.5f) - dp(75), 0);
            beam.setLocalMatrix(matrix);
            light.setShader(beam);
            light.setAlpha(Math.round(255 * Math.min(1, a * 4) * (1.4f - far) / 1.4f));
            c.drawRoundRect(box, dp(15), dp(15), light);
        }
        c.restore();
        if (i == index) {
            spot.set(getWidth() / 2f - dp(halfW), dp(TOP), getWidth() / 2f + dp(halfW), dp(TOP + Art.POSTER_H));
        }
    }

    /** The chosen poster stands in a thin glass frame. */
    @Override
    void glass(Panes p) {
        if (items.isEmpty() || lit.value < 0.02f) return;
        float still = Math.max(0, 1 - Math.abs(turn.value - turn.target) * 3);
        float grow = 9 + 2 * lit.value, s = EYE / (EYE - 14 * lit.value) * getScaleX();
        p.add(screenX(getWidth() / 2f), screenY(dp(TOP + Art.POSTER_H / 2f)),
                dp(Art.POSTER_W / 2f * s + grow), dp(Art.POSTER_H / 2f * s + grow), dp(15 + grow), dp(12), 1,
                still * lit.value * getAlpha());
    }
}
