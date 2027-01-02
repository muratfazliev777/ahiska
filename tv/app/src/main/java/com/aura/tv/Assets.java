package com.aura.tv;

import android.content.Context;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

final class Assets {
    private Assets() {}

    static String text(Context c, String path) {
        try (InputStream in = c.getAssets().open(path)) {
            return text(in);
        } catch (IOException e) {
            throw new IllegalStateException("Missing asset " + path, e);
        }
    }

    static String text(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        for (int n; (n = in.read(chunk)) > 0; ) out.write(chunk, 0, n);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
}
