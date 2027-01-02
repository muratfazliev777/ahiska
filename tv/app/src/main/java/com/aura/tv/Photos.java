package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/** The bundled photographs of Turkey, with a description of what moves in each of them. */
final class Photos {
    static final class Photo {
        final String file, city, place, credit;
        /** Waterline and mist height run from 0 (top) to 1 (bottom); strength 0 switches them off. */
        final float waterline, water, mistHeight, mist;
        final int gulls, petals;

        Photo(JSONObject o) throws JSONException {
            file = o.getString("file");
            city = o.getString("city");
            place = o.getString("place");
            credit = o.getString("credit");
            waterline = (float) o.optDouble("waterline", 1);
            water = (float) o.optDouble("water", 0);
            mistHeight = (float) o.optDouble("mistHeight", 0.5);
            mist = (float) o.optDouble("mist", 0);
            gulls = o.optInt("gulls", 0);
            petals = o.optInt("petals", 0);
        }
    }

    private Photos() {}

    static List<Photo> list(Context c) {
        List<Photo> result = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(Assets.text(c, "photos/photos.json"));
            for (int i = 0; i < a.length(); i++) result.add(new Photo(a.getJSONObject(i)));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        return result;
    }

    static Bitmap load(Context c, Photo p) throws IOException {
        try (InputStream in = c.getAssets().open("photos/" + p.file)) {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inPreferredConfig = Bitmap.Config.ARGB_8888;
            return BitmapFactory.decodeStream(in, null, o);
        }
    }

    /** A heavily blurred miniature: cheap to sample and smooth when stretched over the screen. */
    static Bitmap soften(Bitmap full) {
        int w = 192, h = 108;
        Bitmap half = Bitmap.createScaledBitmap(full, w * 4, h * 4, true);
        Bitmap small = Bitmap.createScaledBitmap(half, w, h, true).copy(Bitmap.Config.ARGB_8888, true);
        int[] from = new int[w * h];
        int[] to = new int[w * h];
        small.getPixels(from, 0, w, 0, 0, w, h);
        for (int pass = 0; pass < 3; pass++) {
            blur(from, to, w, h, 4);
            blur(to, from, h, w, 4);
        }
        small.setPixels(from, 0, w, 0, 0, w, h);
        return small;
    }

    /** One box blur along the rows that also transposes, so calling it twice covers both axes. */
    private static void blur(int[] in, int[] out, int w, int h, int radius) {
        int span = radius * 2 + 1;
        for (int y = 0; y < h; y++) {
            int r = 0, g = 0, b = 0;
            for (int i = -radius; i <= radius; i++) {
                int c = in[y * w + Math.max(0, Math.min(w - 1, i))];
                r += c >> 16 & 255;
                g += c >> 8 & 255;
                b += c & 255;
            }
            for (int x = 0; x < w; x++) {
                out[x * h + y] = 0xFF000000 | r / span << 16 | g / span << 8 | b / span;
                int add = in[y * w + Math.min(w - 1, x + radius + 1)];
                int sub = in[y * w + Math.max(0, x - radius)];
                r += (add >> 16 & 255) - (sub >> 16 & 255);
                g += (add >> 8 & 255) - (sub >> 8 & 255);
                b += (add & 255) - (sub & 255);
            }
        }
    }
}
