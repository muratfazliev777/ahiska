package com.aura.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;

/** Television as a radio dial: turning it brings each channel in behind the glass. */
final class TunerWorld extends World {
    enum Signal { NONE, SEEKING, ON_AIR, LOST }

    private static final float TOP = 334, HEIGHT = 92, HALF = 424, RADIUS = 400, ANGLE = 0.40f;
    private static final int TICKS = 6;

    private final Spring turn = new Spring();
    private final Ink name, group, label;
    private final Paint tick = new Paint(Paint.ANTI_ALIAS_FLAG), needle = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint lamp = new Paint(Paint.ANTI_ALIAS_FLAG);
    private Signal signal = Signal.NONE;

    TunerWorld(Context c, Host host) {
        super(c, host);
        name = new Ink(c, R.font.inter_display, 50, 0.45f);
        group = new Ink(c, R.font.inter_semibold, 14, 0.5f);
        label = new Ink(c, R.font.inter_semibold, 18, 0).align(Paint.Align.CENTER);
        tick.setColor(Color.WHITE);
        tick.setStrokeCap(Paint.Cap.ROUND);
        needle.setShader(new LinearGradient(0, dp(TOP - 6), 0, dp(TOP + HEIGHT), 0xFFFF5A3C, 0x66FF5A3C, Shader.TileMode.CLAMP));
        needle.setStrokeWidth(dp(2.6f));
        needle.setStrokeCap(Paint.Cap.ROUND);
    }

    void signal(Signal s) {
        signal = s;
        invalidate();
        host.wake();
    }

    /** Until the picture comes the photograph stays in view: this stage is mostly a window. */
    @Override
    float depth() {
        return 0.35f;
    }

    boolean onAir() {
        return signal == Signal.ON_AIR;
    }

    @Override
    void settle() {
        turn.snap(index);
    }

    @Override
    boolean move(int direction) {
        if (items.isEmpty() || direction == DOWN) return false;
        if (direction == UP) choose(Groups.next(items, index));
        else choose(Math.floorMod(index + direction, items.size()));
        return true;
    }

    @Override
    boolean step(float dt) {
        boolean busy = super.step(dt);
        turn.target = index;
        turn.step(dt, 110, 0.80f);
        if (turn.resting(0.001f)) turn.snap(turn.target);
        else busy = true;
        if (busy) invalidate();
        return busy;
    }

    @Override
    protected void onDraw(Canvas c) {
        if (items.isEmpty() || getWidth() == 0) return;
        float cx = getWidth() / 2f;
        Entry e = current();
        // The name itself changes at once: the dial below is what moves.
        name.draw(c, e.title, dp(960 / 2f - HALF) + dp(2), dp(TOP - 26), 1, dp(820));
        group.draw(c, e.group, dp(960 / 2f - HALF) + dp(4), dp(TOP - 78), 0.85f);
        status(c);

        c.save();
        c.clipRect(cx - dp(HALF - 10), dp(TOP - 10), cx + dp(HALF - 10), dp(TOP + HEIGHT));
        int near = Math.round(turn.value);
        for (int i = near - 5; i <= near + 5; i++) {
            for (int k = 0; k < TICKS; k++) {
                float at = i + k / (float) TICKS - turn.value, angle = at * ANGLE;
                if (Math.abs(angle) > 1.45f) continue;
                boolean inside = i >= 0 && i < items.size() && (k == 0 || i < items.size() - 1);
                float turned = (float) Math.cos(angle), x = cx + dp(RADIUS) * (float) Math.sin(angle);
                float close = Math.max(0, 1 - Math.abs(at) * 1.6f);
                float length = k == 0 ? 17 + 5 * close : k == TICKS / 2 ? 11 : 7;
                tick.setStrokeWidth(dp(k == 0 ? 2 : 1.3f) * (0.45f + 0.55f * turned));
                tick.setAlpha(Math.round(255 * turned * turned * (k == 0 ? 0.95f : 0.45f) * (inside ? 1 : 0.35f)));
                c.drawLine(x, dp(TOP + 15), x, dp(TOP + 15 + length), tick);
            }
            if (i < 0 || i >= items.size()) continue;
            float angle = (i - turn.value) * ANGLE;
            if (Math.abs(angle) > 1.45f) continue;
            float turned = (float) Math.cos(angle), close = Math.max(0, 1 - Math.abs(i - turn.value));
            float grow = 1 + 0.22f * close;
            c.save();
            c.translate(cx + dp(RADIUS) * (float) Math.sin(angle), dp(TOP + 70));
            c.scale(turned * grow, grow);
            label.draw(c, items.get(i).title, 0, 0, turned * turned * (0.68f + 0.32f * close), dp(138));
            c.restore();
        }
        c.restore();
        c.drawLine(cx, dp(TOP - 5), cx, dp(TOP + 44), needle);
        lamp.setColor(0xFFFF5A3C);
        c.drawCircle(cx, dp(TOP - 5), dp(4.2f), lamp);
        spot.set(cx - dp(150), dp(TOP), cx + dp(150), dp(TOP + HEIGHT));
    }

    private String status() {
        return signal == Signal.SEEKING ? getContext().getString(R.string.tuning)
                : signal == Signal.ON_AIR ? getContext().getString(R.string.on_air)
                : signal == Signal.LOST ? getContext().getString(R.string.no_signal) : null;
    }

    private void status(Canvas c) {
        String text = status();
        if (text == null) return;
        float right = dp(960 / 2f + HALF - 16), y = dp(TOP - 26);
        float w = group.paint.measureText(text);
        lamp.setColor(signal == Signal.ON_AIR ? 0xFFFF453A : signal == Signal.SEEKING ? 0xFFFFC53D : 0x99FFFFFF);
        c.drawCircle(right - w - dp(12), y - dp(5), dp(4), lamp);
        group.draw(c, text, right - w, y, 0.95f);
    }

    @Override
    void glass(Panes p) {
        if (items.isEmpty()) return;
        p.add(screenX(getWidth() / 2f), screenY(dp(TOP + HEIGHT / 2)), dp(HALF) * getScaleX(), dp(HEIGHT / 2) * getScaleY(),
                dp(30), dp(22), 0.25f * lit.value, getAlpha());
        String text = status();
        if (text != null) {
            float half = (group.paint.measureText(text) + dp(44)) / 2;
            p.add(screenX(dp(960 / 2f + HALF) - half), screenY(dp(TOP - 31)), half, dp(15),
                    dp(15), dp(8), 0, getAlpha());
        }
    }
}
