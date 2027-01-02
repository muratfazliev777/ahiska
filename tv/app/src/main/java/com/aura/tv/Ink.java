package com.aura.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.text.TextPaint;
import android.text.TextUtils;

/** Text drawn straight onto a stage. */
final class Ink {
    final TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
    private final float shade;

    /** @param shade strength of the soft shadow that keeps white text readable on a photograph */
    Ink(Context c, int font, float dp, float shade) {
        float density = c.getResources().getDisplayMetrics().density;
        paint.setTypeface(c.getResources().getFont(font));
        paint.setTextSize(dp * density);
        paint.setColor(Color.WHITE);
        paint.setLetterSpacing(dp > 24 ? -0.03f : dp > 15 ? -0.015f : 0);
        this.shade = shade;
        if (shade > 0) paint.setShadowLayer(dp * density * 0.35f, 0, density, Color.argb((int) (shade * 255), 0, 0, 0));
    }

    Ink align(Paint.Align a) {
        paint.setTextAlign(a);
        return this;
    }

    void draw(Canvas c, String text, float x, float y, float alpha) {
        draw(c, text, x, y, alpha, Float.MAX_VALUE);
    }

    void draw(Canvas c, String text, float x, float y, float alpha, float maxWidth) {
        if (text == null || text.isEmpty() || alpha < 0.01f) return;
        int a = Math.round(255 * Math.min(1, alpha));
        paint.setAlpha(a);
        if (shade > 0) {
            paint.setShadowLayer(paint.getTextSize() * 0.35f, 0, 2, Color.argb(Math.round(shade * a), 0, 0, 0));
        }
        CharSequence fit = maxWidth == Float.MAX_VALUE ? text
                : TextUtils.ellipsize(text, paint, maxWidth, TextUtils.TruncateAt.END);
        c.drawText(fit, 0, fit.length(), x, y, paint);
    }
}
