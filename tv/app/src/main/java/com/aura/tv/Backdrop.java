package com.aura.tv;

import android.animation.ArgbEvaluator;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.view.View;

/** Full-screen glow that drifts to the colour of whatever is focused. */
final class Backdrop extends View {
    private final Paint glow = new Paint(Paint.DITHER_FLAG);
    private final Paint base = new Paint(Paint.DITHER_FLAG);
    private final ArgbEvaluator mix = new ArgbEvaluator();
    private ValueAnimator animator;
    private int color = 0xFF3A3F63;

    Backdrop(Context c) {
        super(c);
    }

    void setColor(int target) {
        if (animator != null) animator.cancel();
        int from = color;
        animator = ValueAnimator.ofFloat(0, 1).setDuration(420);
        animator.addUpdateListener(a -> {
            color = (int) mix.evaluate(a.getAnimatedFraction(), from, target);
            rebuild();
        });
        animator.start();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        rebuild();
    }

    private void rebuild() {
        int w = getWidth(), h = getHeight();
        if (w == 0 || h == 0) return;
        base.setShader(new LinearGradient(0, 0, 0, h,
                Art.shade(color, 0.42f), 0xFF08080C, Shader.TileMode.CLAMP));
        glow.setShader(new RadialGradient(w * 0.78f, h * 0.08f, w * 0.62f,
                color, color & 0x00FFFFFF, Shader.TileMode.CLAMP));
        invalidate();
    }

    @Override
    protected void onDraw(Canvas c) {
        c.drawPaint(base);
        c.drawPaint(glow);
    }

    @Override
    public boolean hasOverlappingRendering() {
        return false;
    }
}
