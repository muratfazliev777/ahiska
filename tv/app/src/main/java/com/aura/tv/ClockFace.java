package com.aura.tv;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;

/**
 * The time as a distance field: for every point, how far it is from the edge of the digits. Glass
 * needs that to know where its surface curves, and two such fields blend like liquid.
 */
final class ClockFace {
    /** Digits are traced at full resolution and kept at half of it; the field stays smooth when enlarged. */
    private static final int STEP = 2;

    final int width, height;
    /** Half the area covered, in screen pixels. */
    final float halfW, halfH;
    /** How far from the edge the glass is curved. */
    final float lens;
    /** Two values per point: the distance itself and a smoothed one that shapes the surface. */
    final FloatBuffer distances;

    ClockFace(String time, Typeface font, float textSize) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTypeface(font);
        p.setTextSize(textSize);
        p.setFontFeatureSettings("tnum");
        p.setLetterSpacing(-0.045f);
        p.setColor(Color.WHITE);
        p.setTextAlign(Paint.Align.CENTER);
        float pad = 56;
        // Every time of day gets the same frame, so that one can turn into another.
        width = Math.round(p.measureText("00:00") + pad * 2) / STEP;
        height = Math.round(textSize * 0.76f + pad * 2) / STEP;
        int w = width * STEP, h = height * STEP;
        halfW = w / 2f;
        halfH = h / 2f;
        lens = textSize * 0.072f;
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        // A colon sits on the baseline by default; between digits it belongs in the middle.
        float base = h - pad - textSize * 0.015f, digit = p.measureText("0"), colon = p.measureText(":");
        float x = (w - digit * 4 - colon) / 2f;
        for (int i = 0; i < time.length(); i++) {
            char ch = time.charAt(i);
            float advance = ch == ':' ? colon : digit;
            c.drawText(String.valueOf(ch), x + advance / 2, ch == ':' ? base - textSize * 0.09f : base, p);
            x += advance;
        }
        int[] pixels = new int[w * h];
        b.getPixels(pixels, 0, w, 0, 0, w, h);
        b.recycle();
        float[] outside = new float[pixels.length], inside = new float[pixels.length];
        for (int i = 0; i < pixels.length; i++) {
            float a = Color.alpha(pixels[i]) / 255f;
            // Partly covered pixels place the edge between pixel centres.
            outside[i] = a >= 1 ? 0 : a <= 0 ? 1e9f : sq(Math.max(0, 0.5f - a));
            inside[i] = a >= 1 ? 1e9f : a <= 0 ? 0 : sq(Math.max(0, a - 0.5f));
        }
        float[] field = signed(outside, inside, w, h);
        // Round every outer corner: shrink the digits, then let them grow back from what is left.
        float round = textSize * 0.040f;
        for (int i = 0; i < field.length; i++) {
            float d = field[i] + round;
            outside[i] = d <= 0 ? 0 : d < 1 ? d * d : 1e9f;
            inside[i] = d >= 0 ? 0 : d > -1 ? d * d : 1e9f;
        }
        field = signed(outside, inside, w, h);
        // A light blur takes out the facets that single pixels leave along curves.
        float[] exact = blurred(field, w, h, 3, 2);
        // The bulge of the glass follows a much smoother field, or its ridges would show as creases.
        float[] bulge = blurred(exact, w, h, 8, 3);
        distances = ByteBuffer.allocateDirect(width * height * 8).order(ByteOrder.nativeOrder()).asFloatBuffer();
        for (int y = 0; y < height; y++) {
            for (int i = 0; i < width; i++) {
                int at = y * STEP * w + i * STEP;
                // The centre of a texel lies between its four pixels.
                distances.put((y * width + i) * 2, (exact[at] + exact[at + 1] + exact[at + w] + exact[at + w + 1]) / 4 - round);
                distances.put((y * width + i) * 2 + 1, (bulge[at] + bulge[at + 1] + bulge[at + w] + bulge[at + w + 1]) / 4 - round);
            }
        }
    }

    private static float[] blurred(float[] field, int w, int h, int r, int passes) {
        float[] a = field.clone(), b = new float[field.length];
        for (int pass = 0; pass < passes; pass++) {
            blur(a, b, w, h, r);
            blur(b, a, h, w, r);
        }
        return a;
    }

    private static float[] signed(float[] outside, float[] inside, int width, int height) {
        transform(outside, width, height);
        transform(inside, width, height);
        float[] d = new float[outside.length];
        for (int i = 0; i < d.length; i++) d[i] = (float) (Math.sqrt(outside[i]) - Math.sqrt(inside[i]));
        return d;
    }

    /** Blurs along rows and transposes; twice covers both axes. */
    private static void blur(float[] in, float[] out, int w, int h, int r) {
        for (int y = 0; y < h; y++) {
            float sum = 0;
            for (int i = -r; i <= r; i++) sum += in[y * w + Math.max(0, Math.min(w - 1, i))];
            for (int x = 0; x < w; x++) {
                out[x * h + y] = sum / (r * 2 + 1);
                sum += in[y * w + Math.min(w - 1, x + r + 1)] - in[y * w + Math.max(0, x - r)];
            }
        }
    }

    private static float sq(float v) {
        return v * v;
    }

    /** Exact squared distances in linear time (Felzenszwalb and Huttenlocher), columns then rows. */
    private static void transform(float[] grid, int w, int h) {
        int n = Math.max(w, h);
        float[] f = new float[n], z = new float[n + 1];
        int[] v = new int[n];
        for (int x = 0; x < w; x++) line(grid, x, w, h, f, v, z);
        for (int y = 0; y < h; y++) line(grid, y * w, 1, w, f, v, z);
    }

    private static void line(float[] grid, int offset, int stride, int n, float[] f, int[] v, float[] z) {
        for (int i = 0; i < n; i++) f[i] = grid[offset + i * stride];
        int k = 0;
        v[0] = 0;
        z[0] = -1e20f;
        z[1] = 1e20f;
        for (int q = 1; q < n; q++) {
            float s;
            while (true) {
                int r = v[k];
                s = (f[q] - f[r] + (float) q * q - (float) r * r) / (2f * (q - r));
                if (s > z[k] || k == 0) break;
                k--;
            }
            if (s > z[k]) k++;
            v[k] = q;
            z[k] = k == 0 ? -1e20f : s;
            z[k + 1] = 1e20f;
        }
        k = 0;
        for (int q = 0; q < n; q++) {
            while (z[k + 1] < q) k++;
            float d = q - v[k];
            grid[offset + q * stride] = d * d + f[v[k]];
        }
    }
}
