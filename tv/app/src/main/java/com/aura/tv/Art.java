package com.aura.tv;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;

/** Small colour and bitmap helpers. */
final class Art {
    private Art() {}

    static Bitmap render(Drawable d, int w, int h) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        d.setBounds(0, 0, w, h);
        d.draw(new Canvas(b));
        return b;
    }

    /** Average colour weighted towards saturated pixels, kept dark enough for white text. */
    static int accent(Bitmap source) {
        Bitmap small = Bitmap.createScaledBitmap(source, 16, 16, true);
        float r = 0, g = 0, b = 0, total = 0;
        float[] hsv = new float[3];
        for (int y = 0; y < 16; y++) {
            for (int x = 0; x < 16; x++) {
                int c = small.getPixel(x, y);
                if (Color.alpha(c) < 128) continue;
                Color.colorToHSV(c, hsv);
                float w = 0.02f + hsv[1] * hsv[2];
                r += Color.red(c) * w;
                g += Color.green(c) * w;
                b += Color.blue(c) * w;
                total += w;
            }
        }
        if (total == 0) return 0xFF3A3F63;
        Color.RGBToHSV((int) (r / total), (int) (g / total), (int) (b / total), hsv);
        hsv[1] = Math.min(hsv[1], 0.75f);
        hsv[2] = Math.max(0.28f, Math.min(hsv[2], 0.62f));
        return Color.HSVToColor(hsv);
    }

    static int shade(int c, float f) {
        return Color.rgb(Math.min(255, (int) (Color.red(c) * f)),
                Math.min(255, (int) (Color.green(c) * f)),
                Math.min(255, (int) (Color.blue(c) * f)));
    }
}
