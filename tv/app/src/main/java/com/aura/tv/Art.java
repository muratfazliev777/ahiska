package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.AdaptiveIconDrawable;
import android.graphics.drawable.Drawable;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;

/** Paints posters and app bubbles. Runs in the background. */
final class Art {
    /** A poster as drawn, in dp, and the reflection under it that is part of the same picture. */
    static final int POSTER_W = 196, POSTER_H = 290, MIRROR = 74, MIRROR_GAP = 5;
    /** Empty border, in pixels, that lets a tilted edge stay smooth. */
    static final int EDGE = 2;
    private static final int CORNER = 15;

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

    // ---- posters -----------------------------------------------------------------------------

    /** A poster that is already portrait: cropped to shape. */
    static Bitmap poster(Context c, Bitmap picture) {
        float d = c.getResources().getDisplayMetrics().density;
        int w = Math.round(POSTER_W * d), h = Math.round(POSTER_H * d);
        Bitmap face = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        cover(new Canvas(face), picture, new RectF(0, 0, w, h), 1);
        return finish(face, d);
    }

    /** A poster made from a title and, if there is one, a frame of the film. */
    static Bitmap poster(Context c, String title, String note, Bitmap frame, int colour) {
        float d = c.getResources().getDisplayMetrics().density;
        int w = Math.round(POSTER_W * d), h = Math.round(POSTER_H * d);
        Bitmap face = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(face);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        if (frame != null) {
            colour = accent(frame);
            // The frame is wide and the poster tall: fill with a soft copy, keep the frame itself sharp.
            cover(canvas, Photos.soften(frame.copy(Bitmap.Config.ARGB_8888, false)), new RectF(0, 0, w, h), 1);
            canvas.drawColor(0x66000000);
            RectF top = new RectF(0, 0, w, h * 0.60f);
            int layer = canvas.saveLayer(top, null);
            cover(canvas, frame, top, 1);
            Paint fade = new Paint();
            fade.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));
            fade.setShader(new LinearGradient(0, h * 0.34f, 0, h * 0.60f, 0xFF000000, 0, Shader.TileMode.CLAMP));
            canvas.drawRect(top, fade);
            canvas.restoreToCount(layer);
        } else {
            p.setShader(new LinearGradient(0, 0, w * 0.5f, h, shade(colour, 1.35f), shade(colour, 0.42f), Shader.TileMode.CLAMP));
            canvas.drawRect(0, 0, w, h, p);
            // Two large overlapping circles of light keep a plain colour from looking flat.
            for (int i = 0; i < 2; i++) {
                float x = w * (i == 0 ? 0.92f : 0.05f), y = h * (i == 0 ? 0.16f : 0.62f), r = w * (i == 0 ? 0.95f : 0.75f);
                p.setShader(new RadialGradient(x, y, r, new int[]{0x4DFFFFFF, 0x12FFFFFF, 0},
                        new float[]{0, 0.97f, 1}, Shader.TileMode.CLAMP));
                canvas.drawCircle(x, y, r, p);
            }
        }
        p.setShader(new LinearGradient(0, h * 0.45f, 0, h, 0, 0xB3000000, Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, w, h, p);

        TextPaint name = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        name.setColor(Color.WHITE);
        name.setTypeface(c.getResources().getFont(R.font.inter_display));
        name.setLetterSpacing(-0.025f);
        int room = w - Math.round(32 * d);
        StaticLayout words;
        float size = 27;
        // Shrink until no word has to be split and the title takes three lines at most.
        while (true) {
            name.setTextSize(size * d);
            float widest = 0;
            for (String word : title.split("\\s+")) widest = Math.max(widest, name.measureText(word));
            words = StaticLayout.Builder.obtain(title, 0, title.length(), name, room)
                    .setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(0, 0.98f).setMaxLines(4)
                    .setEllipsize(android.text.TextUtils.TruncateAt.END).build();
            if (size <= 13 || widest <= room && words.getLineCount() <= 3) break;
            size -= 1;
        }
        TextPaint small = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        small.setColor(0xC4FFFFFF);
        small.setTypeface(c.getResources().getFont(R.font.inter_regular));
        small.setTextSize(11.5f * d);
        float bottom = h - 18 * d;
        if (note != null && !note.isEmpty()) {
            canvas.drawText(note, 16 * d, bottom, small);
            bottom -= 20 * d;
        }
        canvas.save();
        canvas.translate(16 * d, bottom - words.getHeight());
        words.draw(canvas);
        canvas.restore();
        return finish(face, d);
    }

    private static void cover(Canvas c, Bitmap b, RectF box, float zoom) {
        float s = Math.max(box.width() / b.getWidth(), box.height() / b.getHeight()) * zoom;
        float w = b.getWidth() * s, h = b.getHeight() * s;
        c.save();
        c.clipRect(box);
        c.drawBitmap(b, null, new RectF(box.centerX() - w / 2, box.centerY() - h / 2,
                box.centerX() + w / 2, box.centerY() + h / 2), new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG));
        c.restore();
    }

    /** Rounds the corners, lights the edge and adds the reflection on the floor. */
    private static Bitmap finish(Bitmap face, float d) {
        int w = face.getWidth(), h = face.getHeight(), mirror = Math.round(MIRROR * d), gap = Math.round(MIRROR_GAP * d);
        Bitmap out = Bitmap.createBitmap(w + EDGE * 2, h + gap + mirror + EDGE * 2, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(out);
        c.translate(EDGE, EDGE);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        p.setShader(new BitmapShader(face, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        RectF r = new RectF(0, 0, w, h);
        c.drawRoundRect(r, CORNER * d, CORNER * d, p);
        p.setShader(new LinearGradient(0, 0, w * 0.4f, h, new int[]{0x8CFFFFFF, 0x1AFFFFFF, 0x40FFFFFF}, null, Shader.TileMode.CLAMP));
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(1.1f * d);
        r.inset(0.55f * d, 0.55f * d);
        c.drawRoundRect(r, (CORNER - 0.5f) * d, (CORNER - 0.5f) * d, p);

        // A polished floor softens what it mirrors, so the reflection is drawn from a small copy.
        Bitmap soft = Bitmap.createScaledBitmap(face, w / 7, h / 7, true);
        int layer = c.saveLayer(0, h + gap, w, h + gap + mirror, null);
        BitmapShader upside = new BitmapShader(soft, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        Matrix m = new Matrix();
        m.setScale((float) w / soft.getWidth(), -(float) h / soft.getHeight());
        m.postTranslate(0, h + h + gap);
        upside.setLocalMatrix(m);
        Paint q = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        q.setShader(upside);
        c.drawRoundRect(new RectF(0, h + gap, w, h + gap + mirror * 2), CORNER * d, CORNER * d, q);
        Paint fade = new Paint();
        fade.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));
        fade.setShader(new LinearGradient(0, h + gap, 0, h + gap + mirror, 0x52000000, 0, Shader.TileMode.CLAMP));
        c.drawRect(0, h + gap, w, h + gap + mirror, fade);
        c.restoreToCount(layer);
        return out;
    }

    // ---- bubbles -----------------------------------------------------------------------------

    /** An app as a glossy ball. Icons that bring their own background fill it; others float inside. */
    static Bitmap bubble(Drawable icon, int size) {
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(out);
        float r = size / 2f, edge = 1.5f;
        Bitmap face = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas f = new Canvas(face);
        boolean full = false;
        if (icon instanceof AdaptiveIconDrawable) {
            AdaptiveIconDrawable a = (AdaptiveIconDrawable) icon;
            if (a.getBackground() != null && a.getForeground() != null) {
                // Layers are drawn larger than the visible part, as launchers on phones do.
                int grow = Math.round(size * 0.25f);
                Rect box = new Rect(-grow, -grow, size + grow, size + grow);
                a.getBackground().setBounds(box);
                a.getBackground().draw(f);
                a.getForeground().setBounds(box);
                a.getForeground().draw(f);
                full = true;
            }
        }
        if (!full) {
            Bitmap plain = render(icon, size, size);
            if (fills(plain)) {
                int grow = Math.round(size * 0.06f);
                f.drawBitmap(plain, null, new Rect(-grow, -grow, size + grow, size + grow), new Paint(Paint.FILTER_BITMAP_FLAG));
            } else {
                int a = accent(plain);
                Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
                p.setShader(new LinearGradient(0, 0, 0, size, shade(a, 1.55f), shade(a, 0.62f), Shader.TileMode.CLAMP));
                f.drawRect(0, 0, size, size, p);
                int in = Math.round(size * 0.19f);
                f.drawBitmap(plain, null, new Rect(in, in, size - in, size - in), new Paint(Paint.FILTER_BITMAP_FLAG));
            }
        }
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        p.setShader(new BitmapShader(face, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        c.drawCircle(r, r, r - edge, p);
        gloss(c, r, r - edge);
        return out;
    }

    /** A clear drop with a white symbol in it; the glass itself comes from the scene. */
    static Bitmap symbol(Drawable icon, int size) {
        Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(out);
        int in = Math.round(size * 0.235f);
        icon.setBounds(in, in, size - in, size - in);
        icon.draw(c);
        return out;
    }

    /** Whether an icon covers its corners or sides, and so looks right cut to a circle. */
    private static boolean fills(Bitmap b) {
        int n = b.getWidth(), i = Math.round(n * 0.10f);
        int[][] spots = {{n / 2, i}, {n / 2, n - 1 - i}, {i, n / 2}, {n - 1 - i, n / 2},
                {n / 5, n / 5}, {n - n / 5, n / 5}, {n / 5, n - n / 5}, {n - n / 5, n - n / 5}};
        for (int[] s : spots) if (Color.alpha(b.getPixel(s[0], s[1])) < 230) return false;
        return true;
    }

    private static void gloss(Canvas c, float centre, float r) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        // Darker towards the edge, as a ball is.
        p.setShader(new RadialGradient(centre, centre * 0.86f, r * 1.18f, new int[]{0, 0, 0x52000000},
                new float[]{0, 0.66f, 1}, Shader.TileMode.CLAMP));
        c.drawCircle(centre, centre, r, p);
        p.setShader(new LinearGradient(0, centre - r, 0, centre, 0x66FFFFFF, 0, Shader.TileMode.CLAMP));
        c.drawOval(centre - r * 0.72f, centre - r * 0.96f, centre + r * 0.72f, centre - r * 0.02f, p);
        p.setShader(new LinearGradient(centre - r, centre - r, centre + r, centre + r,
                new int[]{0xD9FFFFFF, 0x14FFFFFF, 0x73FFFFFF}, null, Shader.TileMode.CLAMP));
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(r * 0.022f);
        c.drawCircle(centre, centre, r - r * 0.011f, p);
    }
}
