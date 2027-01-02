package com.aura.tv;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.SurfaceTexture;
import android.opengl.GLES11Ext;
import android.opengl.GLES30;
import android.opengl.GLSurfaceView;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import android.util.Log;
import android.view.Choreographer;
import android.view.Surface;
import android.view.View;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * Everything behind the interface: a living photograph, birds and petals, and the glass that
 * refracts them. Runs on its own thread, so animation never waits for the interface.
 */
final class Scene extends GLSurfaceView implements GLSurfaceView.Renderer {
    interface OnPhoto {
        void onPhoto(Photos.Photo photo);
    }

    /** Receives a surface for video, again if the graphics context had to be rebuilt. */
    interface OnSurface {
        void onSurface(Surface surface);
    }

    /** How the backdrop should look; the scene eases towards it. */
    static final class Look {
        /** 0: the bare photograph, 1: lights down behind a stage. */
        float depth;
        float parallax;
        /** 1 shows the live picture in place of the photograph. */
        float live;
        int tint;
        float tintStrength;
        float clockAlpha, clockX, clockY;

        void copy(Look l) {
            depth = l.depth;
            parallax = l.parallax;
            live = l.live;
            tint = l.tint;
            tintStrength = l.tintStrength;
            clockAlpha = l.clockAlpha;
            clockX = l.clockX;
            clockY = l.clockY;
        }
    }

    private static final String TAG = "AuraScene";
    private static final int MAX_GLASS = 64;
    private static final long SHOW_MS = 45_000;
    private static final float FADE_S = 2.6f;
    /** When the viewer asked for the next photograph, waiting would feel like a fault. */
    private static final float QUICK_FADE_S = 0.9f;
    private static final int LIVE_W = 1280, LIVE_H = 720;
    private static final int ROWS_PER_FRAME = 72;

    /** What the interface wants drawn; written by the main thread, copied by the render thread. */
    private final Object lock = new Object();
    private final Glass[] wanted = glassPool();
    private int wantedCount;
    private final Glass wantedFocus = new Glass();
    private int wantedFocusId;
    private final Look wantedLook = new Look(), look = new Look();

    private final Glass[] glass = glassPool();
    private int glassCount;
    private final Glass focus = new Glass();
    private int focusId;
    private float focusLeft, focusTop;
    private final Spring left = new Spring(), right = new Spring(), top = new Spring(), bottom = new Spring();
    private final Spring depth = new Spring(), parallax = new Spring(), focusAlpha = new Spring();
    private final Spring focusRadius = new Spring();
    private final float[] tint = new float[4];
    private float live;

    private final List<Photos.Photo> photos;
    private final ExecutorService loader = Executors.newSingleThreadExecutor();
    private final OnPhoto onPhoto;
    private final Random random = new Random();
    private final Map<String, Integer> uniforms = new HashMap<>();

    private int photoProgram, glassProgram, gullProgram, petalProgram, vao;
    private int noise;
    private int viewW = 1920, viewH = 1080;
    private long lastFrame, started;

    /** A photograph on the GPU and how the camera drifts over it. */
    private static final class Slide {
        Photos.Photo photo;
        int sharp, soft;
        long since;
        float fromX, fromY, toX, toY, fromScale, toScale;
    }

    private Slide current, next;
    private float mix;
    private boolean loading;
    private volatile int skip;
    private float fadeSeconds = FADE_S;
    private int index;
    private Bitmap uploading, uploadingSoft;
    private ByteBuffer pixels;
    private int uploadedRows;

    /** The digits of the clock as distance fields: the time shown and the time it is turning into. */
    private ClockFace face, turning;
    private int faceTexture, turningTexture;
    private float morph;
    private int digitsProgram;

    private OnSurface onSurface;
    private int liveProgram, softenProgram, videoTexture;
    private SurfaceTexture video;
    private final AtomicInteger freshFrames = new AtomicInteger();
    private final int[] liveTextures = new int[2], liveTargets = new int[2];
    private final float[] turn = new float[16];
    private int surfaceW, surfaceH;

    private final Random shapes = new Random(7);
    private final float[][] gulls = new float[7][];
    private final float[][] petals = new float[16][];
    private float gullAlpha, petalAlpha;

    private final HandlerThread clock = new HandlerThread("AuraClock", android.os.Process.THREAD_PRIORITY_DISPLAY);
    private final Handler clockHandler;
    private volatile boolean ticking;
    private final Choreographer.FrameCallback tick = new Choreographer.FrameCallback() {
        @Override
        public void doFrame(long time) {
            if (!ticking) return;
            requestRender();
            Choreographer.getInstance().postFrameCallback(this);
        }
    };

    private int slowFrames, countedFrames;
    private int quality;

    Scene(Context c, int firstPhoto, OnPhoto onPhoto) {
        super(c);
        this.onPhoto = onPhoto;
        photos = Photos.list(c);
        index = Math.floorMod(firstPhoto, photos.size());
        for (int i = 0; i < gulls.length; i++) {
            gulls[i] = new float[]{shapes.nextFloat(), shapes.nextFloat(), shapes.nextFloat(), shapes.nextFloat()};
        }
        for (int i = 0; i < petals.length; i++) {
            petals[i] = new float[]{shapes.nextFloat(), shapes.nextFloat(), shapes.nextFloat(), shapes.nextFloat()};
        }
        setEGLContextClientVersion(3);
        setEGLConfigChooser(8, 8, 8, 0, 0, 0);
        setPreserveEGLContextOnPause(true);
        setRenderer(this);
        // Left to itself the view queues frames ahead, and the glass would trail the text on it
        // while scrolling. One frame per screen refresh keeps the two together.
        setRenderMode(RENDERMODE_WHEN_DIRTY);
        clock.start();
        clockHandler = new Handler(clock.getLooper());
        setFocusable(false);
        setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    private static Glass[] glassPool() {
        Glass[] g = new Glass[MAX_GLASS];
        for (int i = 0; i < g.length; i++) g[i] = new Glass();
        return g;
    }

    // ---- called from the main thread ---------------------------------------------------------

    /** @param focusId identifies the focused view, so that scrolling moves the lens without lag. */
    void show(Glass[] panels, int count, Glass focused, int focusId, Look look) {
        synchronized (lock) {
            wantedCount = Math.min(count, MAX_GLASS);
            for (int i = 0; i < wantedCount; i++) wanted[i].copy(panels[i]);
            wantedFocus.copy(focused);
            wantedFocusId = focusId;
            wantedLook.copy(look);
        }
    }

    /** @param step 1 for the next photograph, -1 for the one before. */
    void turnPhoto(int step) {
        skip = step;
    }

    /** Shows this time; the digits on screen melt into it. */
    void setClock(ClockFace next) {
        queueEvent(() -> {
            if (face == null) {
                face = next;
                if (glassProgram != 0) faceTexture = upload(next, faceTexture);
            } else {
                if (turning != null) finishTurning();
                turning = next;
                turningTexture = upload(next, turningTexture);
                morph = 0;
            }
        });
    }

    /** Opens a surface for live pictures. The answer arrives on the main thread. */
    void openLive(OnSurface listener) {
        queueEvent(() -> {
            onSurface = listener;
            if (glassProgram != 0) createLive();
        });
    }

    int photoIndex() {
        return index;
    }

    @Override
    public void onResume() {
        super.onResume();
        if (ticking) return;
        ticking = true;
        clockHandler.post(() -> {
            Choreographer.getInstance().removeFrameCallback(tick);
            Choreographer.getInstance().postFrameCallback(tick);
        });
    }

    @Override
    public void onPause() {
        ticking = false;
        super.onPause();
    }

    void release() {
        ticking = false;
        clock.quitSafely();
        loader.shutdownNow();
    }

    // ---- render thread -----------------------------------------------------------------------

    @Override
    public void onSurfaceCreated(GL10 unused, EGLConfig config) {
        uniforms.clear();
        String scene = shader("scene.glsl");
        photoProgram = program(shader("photo.vert"), scene + shader("photo.frag"));
        glassProgram = program(shader("glass.vert"), scene + shader("glass.frag"));
        gullProgram = program(shader("gull.vert"), shader("gull.frag"));
        petalProgram = program(shader("petal.vert"), shader("petal.frag"));
        int[] id = new int[1];
        GLES30.glGenVertexArrays(1, id, 0);
        vao = id[0];
        digitsProgram = program(shader("glass.vert"), scene + shader("digits.frag"));
        liveProgram = program(shader("photo.vert"), shader("live.frag"));
        softenProgram = program(shader("photo.vert"), shader("soften.frag"));
        noise = noiseTexture();
        faceTexture = turningTexture = 0;
        if (turning != null) {
            face = turning;
            turning = null;
        }
        if (face != null) faceTexture = upload(face, 0);
        live = 0;
        createLive();
        // A new context has lost every texture, so start over from the same photograph.
        current = next = null;
        mix = 0;
        uploading = null;
        loading = false;
        started = lastFrame = SystemClock.elapsedRealtime();
    }

    @Override
    public void onSurfaceChanged(GL10 unused, int w, int h) {
        surfaceW = w;
        surfaceH = h;
        GLES30.glViewport(0, 0, w, h);
        viewW = Math.max(1, getWidth());
        viewH = Math.max(1, getHeight());
    }

    @Override
    public void onDrawFrame(GL10 unused) {
        long now = SystemClock.elapsedRealtime();
        float dt = Math.max(0.001f, (now - lastFrame) / 1000f);
        lastFrame = now;
        // A TV sleeps without closing anything, so this runs for weeks, and a float then grows too
        // coarse for smooth motion. Start over while hidden, or failing that every few hours.
        if (now - started > (dt > 1 ? 10 : 180) * 60_000L) started = now;
        watchSpeed(dt);
        takeWishes(dt);
        advancePhotos(now, dt);
        takeLiveFrame();

        GLES30.glClearColor(0.03f, 0.04f, 0.07f, 1);
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT);
        if (current == null) return;
        GLES30.glBindVertexArray(vao);
        float time = (now - started) / 1000f;

        GLES30.glDisable(GLES30.GL_BLEND);
        useScene(photoProgram, now, time);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);

        GLES30.glEnable(GLES30.GL_BLEND);
        GLES30.glBlendFunc(GLES30.GL_SRC_ALPHA, GLES30.GL_ONE_MINUS_SRC_ALPHA);
        drawPetals(time);
        drawGulls(time);

        drawClock(now, time, dt);
        useScene(glassProgram, now, time);
        for (int i = 0; i < glassCount; i++) drawGlass(glass[i]);
        if (focusAlpha.value > 0.01f) drawGlass(focus);
    }

    /** Lowers the resolution of the backdrop, never of the interface, if the TV cannot keep up. */
    private void watchSpeed(float dt) {
        if (dt > 0.25f || quality >= 2 || lastFrame - started < 4000) return;
        countedFrames++;
        if (dt > 0.0215f) slowFrames++;
        if (countedFrames < 240) return;
        boolean slow = slowFrames > countedFrames / 3;
        countedFrames = slowFrames = 0;
        if (!slow) return;
        quality++;
        int h = quality == 1 ? 810 : 720;
        int w = Math.round(h * (float) viewW / viewH);
        Log.i(TAG, "Backdrop resolution lowered to " + w + "x" + h);
        post(() -> getHolder().setFixedSize(w, h));
    }

    private void takeWishes(float dt) {
        boolean jumped;
        float dx = 0, dy = 0;
        synchronized (lock) {
            glassCount = wantedCount;
            for (int i = 0; i < glassCount; i++) glass[i].copy(wanted[i]);
            Glass f = wantedFocus;
            jumped = wantedFocusId != focusId;
            float l = f.cx - f.halfW, t = f.cy - f.halfH;
            if (!jumped) {
                dx = l - focusLeft;
                dy = t - focusTop;
            }
            boolean first = focusId == 0;
            focusId = wantedFocusId;
            focusLeft = l;
            focusTop = t;
            left.target = l;
            right.target = f.cx + f.halfW;
            top.target = t;
            bottom.target = f.cy + f.halfH;
            focusRadius.target = f.radius;
            focusAlpha.target = f.alpha;
            focus.lens = f.lens;
            focus.glow = f.glow;
            if (first) {
                left.snap(left.target);
                right.snap(right.target);
                top.snap(top.target);
                bottom.snap(bottom.target);
                focusRadius.snap(focusRadius.target);
            }
            look.copy(wantedLook);
            depth.target = look.depth;
            parallax.target = look.parallax;
        }
        // The focused tile is scrolling: carry the lens along with it exactly.
        left.value += dx;
        right.value += dx;
        top.value += dy;
        bottom.value += dy;
        // The leading edge runs ahead of the trailing one, so the drop stretches as it travels.
        boolean goingRight = right.target + left.target > right.value + left.value;
        boolean goingDown = top.target + bottom.target > top.value + bottom.value;
        left.step(dt, goingRight ? 210 : 420, 0.84f);
        right.step(dt, goingRight ? 420 : 210, 0.84f);
        top.step(dt, goingDown ? 210 : 420, 0.84f);
        bottom.step(dt, goingDown ? 420 : 210, 0.84f);
        focusRadius.step(dt, 300, 1);
        focusAlpha.step(dt, 160, 1);
        depth.step(dt, 46, 1);
        parallax.step(dt, 22, 1);
        // A picture appears gently and leaves at once, before the next channel can be mixed up with it.
        live = look.live > live ? Math.min(look.live, live + dt / 0.9f) : Math.max(look.live, live - dt / 0.3f);
        float ease = Math.min(1, dt * 3.5f);
        for (int i = 0; i < 3; i++) tint[i] += ((look.tint >> (16 - 8 * i) & 255) / 255f - tint[i]) * ease;
        tint[3] += (look.tintStrength - tint[3]) * ease;
        focus.cx = (left.value + right.value) / 2;
        focus.cy = (top.value + bottom.value) / 2;
        focus.halfW = Math.max(4, (right.value - left.value) / 2);
        focus.halfH = Math.max(4, (bottom.value - top.value) / 2);
        focus.radius = Math.min(focusRadius.value, Math.min(focus.halfW, focus.halfH));
        focus.alpha = Math.max(0, Math.min(1, focusAlpha.value));
    }

    // ---- photographs -------------------------------------------------------------------------

    private void advancePhotos(long now, float dt) {
        if (current == null && !loading && uploading == null) load(index);
        if (uploading != null) uploadSome(now);
        if (current == null) return;
        if (mix > 0) {
            mix = Math.min(1, mix + dt / fadeSeconds);
            if (mix >= 1) {
                GLES30.glDeleteTextures(2, new int[]{current.sharp, current.soft}, 0);
                current = next;
                next = null;
                mix = 0;
            }
            return;
        }
        if (next != null) {
            next.since = now;
            mix = 0.0001f;
            Photos.Photo p = next.photo;
            post(() -> onPhoto.onPhoto(p));
        } else if (!loading && uploading == null && photos.size() > 1
                && (skip != 0 || now - current.since > SHOW_MS)) {
            fadeSeconds = skip != 0 ? QUICK_FADE_S : FADE_S;
            index = Math.floorMod(index + (skip < 0 ? -1 : 1), photos.size());
            skip = 0;
            load(index);
        }
    }

    private void load(int i) {
        loading = true;
        Photos.Photo p = photos.get(i);
        loader.execute(() -> {
            try {
                Bitmap full = Photos.load(getContext(), p);
                Bitmap soft = Photos.soften(full);
                ByteBuffer buffer = ByteBuffer.allocateDirect(full.getByteCount());
                full.copyPixelsToBuffer(buffer);
                queueEvent(() -> {
                    uploading = full;
                    uploadingSoft = soft;
                    pixels = buffer;
                    uploadedRows = 0;
                    loading = false;
                });
            } catch (IOException | OutOfMemoryError e) {
                Log.e(TAG, "Cannot load " + p.file, e);
                queueEvent(() -> {
                    loading = false;
                    index = (index + 1) % photos.size();
                });
            }
        });
    }

    private int pendingTexture;

    /** Feeds the photograph to the GPU a strip at a time, so that no single frame is held up. */
    private void uploadSome(long now) {
        int w = uploading.getWidth(), h = uploading.getHeight();
        if (uploadedRows == 0) {
            pendingTexture = texture(GLES30.GL_CLAMP_TO_EDGE);
            GLES30.glTexStorage2D(GLES30.GL_TEXTURE_2D, 1, GLES30.GL_RGBA8, w, h);
        } else {
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, pendingTexture);
        }
        int rows = Math.min(current == null ? h : ROWS_PER_FRAME, h - uploadedRows);
        pixels.position(uploadedRows * w * 4);
        GLES30.glTexSubImage2D(GLES30.GL_TEXTURE_2D, 0, 0, uploadedRows, w, rows,
                GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, pixels);
        uploadedRows += rows;
        if (uploadedRows < h) return;

        Slide s = new Slide();
        s.photo = photos.get(index);
        s.sharp = pendingTexture;
        s.soft = texture(GLES30.GL_CLAMP_TO_EDGE);
        android.opengl.GLUtils.texImage2D(GLES30.GL_TEXTURE_2D, 0, uploadingSoft, 0);
        s.since = now;
        boolean in = random.nextBoolean();
        s.fromScale = in ? 0.95f : 0.87f;
        s.toScale = in ? 0.87f : 0.95f;
        s.fromX = random.nextFloat();
        s.toX = 1 - s.fromX;
        s.fromY = 0.35f + random.nextFloat() * 0.3f;
        s.toY = 1 - s.fromY;
        uploading.recycle();
        uploadingSoft.recycle();
        uploading = uploadingSoft = null;
        pixels = null;
        if (current == null) {
            current = s;
            post(() -> onPhoto.onPhoto(s.photo));
        } else {
            next = s;
        }
    }

    private void view(int program, String name, Slide s, long now) {
        // Clamped: after a long film the clock has run far past this slide, and the camera
        // must not wander off the edge of the photograph while the next one loads.
        float t = Math.min(1, (now - s.since) / (SHOW_MS + 6000f));
        float scale = s.fromScale + (s.toScale - s.fromScale) * t;
        float room = 1 - scale;
        float x = (s.fromX + (s.toX - s.fromX) * t) * 0.7f + 0.15f + parallax.value * 0.12f;
        float y = s.fromY + (s.toY - s.fromY) * t + depth.value * 0.18f;
        GLES30.glUniform4f(at(program, name), room * Math.max(0, Math.min(1, x)),
                room * Math.max(0, Math.min(1, y)), scale, scale);
    }

    private void useScene(int program, long now, float time) {
        GLES30.glUseProgram(program);
        Slide b = next != null && mix > 0 ? next : current;
        bind(program, "uPhotoA", 0, current.sharp);
        bind(program, "uSoftA", 1, current.soft);
        bind(program, "uPhotoB", 2, b.sharp);
        bind(program, "uSoftB", 3, b.soft);
        bind(program, "uNoise", 4, noise);
        view(program, "uViewA", current, now);
        view(program, "uViewB", b, now);
        GLES30.glUniform2f(at(program, "uWaterA"), current.photo.waterline, current.photo.water);
        GLES30.glUniform2f(at(program, "uWaterB"), b.photo.waterline, b.photo.water);
        GLES30.glUniform2f(at(program, "uMistA"), current.photo.mistHeight, current.photo.mist);
        GLES30.glUniform2f(at(program, "uMistB"), b.photo.mistHeight, b.photo.mist);
        GLES30.glUniform1f(at(program, "uMix"), mix * mix * (3 - 2 * mix));
        GLES30.glUniform1f(at(program, "uTime"), time);
        GLES30.glUniform1f(at(program, "uDepth"), Math.max(0, Math.min(1, depth.value)));
        GLES30.glUniform2f(at(program, "uSize"), viewW, viewH);
        bind(program, "uLivePic", 5, liveTextures[0]);
        bind(program, "uLiveSoft", 6, liveTextures[1]);
        GLES30.glUniform1f(at(program, "uLive"), live * live * (3 - 2 * live));
        GLES30.glUniform4f(at(program, "uTint"), tint[0], tint[1], tint[2], tint[3]);
    }

    // ---- the clock ---------------------------------------------------------------------------

    private static int upload(ClockFace f, int texture) {
        if (texture == 0) texture = texture(GLES30.GL_CLAMP_TO_EDGE);
        else GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture);
        GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RG16F, f.width, f.height, 0,
                GLES30.GL_RG, GLES30.GL_FLOAT, f.distances);
        return texture;
    }

    private void finishTurning() {
        int spare = faceTexture;
        face = turning;
        faceTexture = turningTexture;
        turning = null;
        turningTexture = spare;
        morph = 0;
    }

    private void drawClock(long now, float time, float dt) {
        if (face == null) return;
        if (turning != null) {
            morph += dt / 1.3f;
            if (morph >= 1) finishTurning();
        }
        if (look.clockAlpha < 0.01f) return;
        useScene(digitsProgram, now, time);
        bind(digitsProgram, "uFaceA", 7, faceTexture);
        bind(digitsProgram, "uFaceB", 8, turning != null ? turningTexture : faceTexture);
        GLES30.glUniform1f(at(digitsProgram, "uMorph"), morph * morph * (3 - 2 * morph));
        GLES30.glUniform1f(at(digitsProgram, "uAlpha"), look.clockAlpha);
        GLES30.glUniform1f(at(digitsProgram, "uLens"), face.lens);
        GLES30.glUniform1f(at(digitsProgram, "uMargin"), 0);
        GLES30.glUniform4f(at(digitsProgram, "uRect"), look.clockX, look.clockY, face.halfW, face.halfH);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
    }

    // ---- live pictures -----------------------------------------------------------------------

    private void createLive() {
        if (onSurface == null) return;
        if (video != null) video.release();
        videoTexture = externalTexture();
        for (int i = 0; i < 2; i++) {
            int w = i == 0 ? LIVE_W : LIVE_W / 8, h = i == 0 ? LIVE_H : LIVE_H / 8;
            liveTextures[i] = texture(GLES30.GL_CLAMP_TO_EDGE);
            GLES30.glTexStorage2D(GLES30.GL_TEXTURE_2D, 1, GLES30.GL_RGBA8, w, h);
            int[] id = new int[1];
            GLES30.glGenFramebuffers(1, id, 0);
            liveTargets[i] = id[0];
            GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, id[0]);
            GLES30.glFramebufferTexture2D(GLES30.GL_FRAMEBUFFER, GLES30.GL_COLOR_ATTACHMENT0,
                    GLES30.GL_TEXTURE_2D, liveTextures[i], 0);
        }
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0);
        video = new SurfaceTexture(videoTexture);
        video.setDefaultBufferSize(LIVE_W, LIVE_H);
        freshFrames.set(0);
        video.setOnFrameAvailableListener(t -> freshFrames.incrementAndGet());
        Surface surface = new Surface(video);
        OnSurface listener = onSurface;
        post(() -> listener.onSurface(surface));
    }

    /** Copies the newest video frame, and a blurred miniature of it, to where the glass can read it. */
    private void takeLiveFrame() {
        if (video == null || freshFrames.getAndSet(0) == 0) return;
        video.updateTexImage();
        video.getTransformMatrix(turn);
        GLES30.glDisable(GLES30.GL_BLEND);
        GLES30.glBindVertexArray(vao);
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, liveTargets[0]);
        GLES30.glViewport(0, 0, LIVE_W, LIVE_H);
        GLES30.glUseProgram(liveProgram);
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0);
        GLES30.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, videoTexture);
        GLES30.glUniform1i(at(liveProgram, "uVideo"), 0);
        GLES30.glUniformMatrix4fv(at(liveProgram, "uTurn"), 1, false, turn, 0);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, liveTargets[1]);
        GLES30.glViewport(0, 0, LIVE_W / 8, LIVE_H / 8);
        GLES30.glUseProgram(softenProgram);
        bind(softenProgram, "uVideo", 0, liveTextures[0]);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0);
        GLES30.glViewport(0, 0, surfaceW, surfaceH);
    }

    private static int externalTexture() {
        int[] id = new int[1];
        GLES30.glGenTextures(1, id, 0);
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0);
        GLES30.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, id[0]);
        for (int[] p : new int[][]{{GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR},
                {GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR},
                {GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE},
                {GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE}}) {
            GLES30.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, p[0], p[1]);
        }
        return id[0];
    }

    // ---- glass, birds, petals ----------------------------------------------------------------

    private void drawGlass(Glass g) {
        // Small drops cast small shadows, and there may be dozens of them.
        float margin = Math.max(44, Math.min(110, g.halfH * 0.8f));
        if (g.alpha <= 0.01f || g.cy + g.halfH + margin < 0 || g.cy - g.halfH - margin > viewH
                || g.cx + g.halfW + margin < 0 || g.cx - g.halfW - margin > viewW) return;
        GLES30.glUniform4f(at(glassProgram, "uRect"), g.cx, g.cy, g.halfW, g.halfH);
        GLES30.glUniform4f(at(glassProgram, "uGlass"), g.radius, g.glow, g.alpha, g.lens);
        GLES30.glUniform1f(at(glassProgram, "uMargin"), margin);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
    }

    private static float towards(float value, float target) {
        return value + (target - value) * 0.02f;
    }

    private void drawGulls(float time) {
        int count = (next != null ? next : current).photo.gulls;
        gullAlpha = towards(gullAlpha, count > 0 ? 1 : 0);
        float alpha = gullAlpha * (1 - depth.value) * (1 - live);
        if (alpha < 0.01f) return;
        GLES30.glUseProgram(gullProgram);
        GLES30.glUniform2f(at(gullProgram, "uSize"), viewW, viewH);
        for (int i = 0; i < Math.min(gulls.length, Math.max(count, 3)); i++) {
            float[] g = gulls[i];
            float size = viewH * (0.020f + 0.050f * g[2] * g[2]);
            float speed = 0.010f + size / viewH * 0.24f;
            float way = g[3] > 0.35f ? 1 : -1;
            float x = (g[0] + time * speed) % 1.3f - 0.15f;
            if (way < 0) x = 1 - x;
            float y = 0.10f + 0.30f * g[1] + 0.022f * (float) Math.sin(time * (0.35f + g[0] * 0.3f) + i * 2.1f);
            // Gulls beat their wings in bursts and glide in between.
            float beat = Math.max(0, Math.min(1, 0.5f + 1.6f * (float) Math.sin(time * 0.55f + g[1] * 20)));
            float wing = 0.34f + beat * 0.80f * (float) Math.sin(time * (7.2f - 3f * g[2]) + i * 1.7f);
            float bank = way * -0.06f + 0.10f * (float) Math.sin(time * 0.4f + g[0] * 9);
            GLES30.glUniform4f(at(gullProgram, "uBird"), x * viewW, y * viewH, size, way);
            GLES30.glUniform2f(at(gullProgram, "uFlap"), wing, bank);
            GLES30.glUniform4f(at(gullProgram, "uTint"), 0.96f, 0.97f, 1f, alpha * (0.62f + 0.36f * g[2]));
            GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 34);
        }
    }

    private void drawPetals(float time) {
        int count = (next != null ? next : current).photo.petals;
        petalAlpha = towards(petalAlpha, count > 0 ? 1 : 0);
        float alpha = petalAlpha * (1 - 0.6f * depth.value) * (1 - live);
        if (alpha < 0.01f) return;
        GLES30.glUseProgram(petalProgram);
        GLES30.glUniform2f(at(petalProgram, "uSize"), viewW, viewH);
        for (int i = 0; i < petals.length; i++) {
            float[] p = petals[i];
            float near = p[2];
            float fall = (p[1] + time * (0.016f + 0.030f * near)) % 1.25f - 0.12f;
            float x = p[0] * 1.2f - 0.1f + 0.055f * (float) Math.sin(time * (0.30f + 0.25f * p[3]) + i) + fall * 0.16f;
            GLES30.glUniform4f(at(petalProgram, "uPetal"), x * viewW, fall * viewH,
                    viewH * (0.007f + 0.012f * near), time * (0.25f + 0.5f * p[3]) + i);
            GLES30.glUniform2f(at(petalProgram, "uTumble"),
                    0.35f + 0.65f * Math.abs((float) Math.sin(time * (0.5f + p[3]) + i * 0.7f)), 0);
            float warm = p[3];
            GLES30.glUniform4f(at(petalProgram, "uTint"), 0.90f + 0.08f * warm, 0.16f + 0.42f * warm,
                    0.24f + 0.34f * warm, alpha * (0.45f + 0.45f * near));
            GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
        }
    }

    // ---- GL helpers --------------------------------------------------------------------------

    private String shader(String name) {
        return Assets.text(getContext(), "shaders/" + name);
    }

    private static int program(String vertex, String fragment) {
        int p = GLES30.glCreateProgram();
        GLES30.glAttachShader(p, compile(GLES30.GL_VERTEX_SHADER, vertex));
        GLES30.glAttachShader(p, compile(GLES30.GL_FRAGMENT_SHADER, fragment));
        GLES30.glLinkProgram(p);
        int[] ok = new int[1];
        GLES30.glGetProgramiv(p, GLES30.GL_LINK_STATUS, ok, 0);
        if (ok[0] == 0) throw new IllegalStateException(GLES30.glGetProgramInfoLog(p));
        return p;
    }

    private static int compile(int type, String source) {
        int s = GLES30.glCreateShader(type);
        GLES30.glShaderSource(s, source);
        GLES30.glCompileShader(s);
        int[] ok = new int[1];
        GLES30.glGetShaderiv(s, GLES30.GL_COMPILE_STATUS, ok, 0);
        if (ok[0] == 0) throw new IllegalStateException(GLES30.glGetShaderInfoLog(s));
        return s;
    }

    private int at(int program, String name) {
        String key = program + name;
        Integer known = uniforms.get(key);
        if (known == null) {
            known = GLES30.glGetUniformLocation(program, name);
            uniforms.put(key, known);
        }
        return known;
    }

    private void bind(int program, String name, int unit, int texture) {
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + unit);
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, texture);
        GLES30.glUniform1i(at(program, name), unit);
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0);
    }

    private static int texture(int wrap) {
        int[] id = new int[1];
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0);
        GLES30.glGenTextures(1, id, 0);
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, id[0]);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, wrap);
        GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, wrap);
        return id[0];
    }

    /** Tileable noise: ripples in red and green, soft clouds in blue. */
    private static int noiseTexture() {
        int n = 256;
        ByteBuffer data = ByteBuffer.allocateDirect(n * n * 4);
        float[][] fields = {clouds(n, 16, 3, 11), clouds(n, 16, 3, 23), clouds(n, 4, 5, 37)};
        for (int i = 0; i < n * n; i++) {
            for (float[] f : fields) data.put((byte) Math.round(f[i] * 255));
            data.put((byte) 255);
        }
        data.position(0);
        int id = texture(GLES30.GL_REPEAT);
        GLES30.glTexImage2D(GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RGBA8, n, n, 0,
                GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, data);
        return id;
    }

    private static float[] clouds(int n, int cells, int octaves, long seed) {
        float[] out = new float[n * n];
        float weight = 1, total = 0;
        Random r = new Random(seed);
        for (int o = 0; o < octaves; o++, cells *= 2, weight *= 0.5f) {
            float[] grid = new float[cells * cells];
            for (int i = 0; i < grid.length; i++) grid[i] = r.nextFloat();
            for (int y = 0; y < n; y++) {
                float gy = (float) y * cells / n;
                int y0 = (int) gy, y1 = (y0 + 1) % cells;
                float fy = gy - y0;
                fy = fy * fy * (3 - 2 * fy);
                for (int x = 0; x < n; x++) {
                    float gx = (float) x * cells / n;
                    int x0 = (int) gx, x1 = (x0 + 1) % cells;
                    float fx = gx - x0;
                    fx = fx * fx * (3 - 2 * fx);
                    float a = grid[y0 * cells + x0] + (grid[y0 * cells + x1] - grid[y0 * cells + x0]) * fx;
                    float b = grid[y1 * cells + x0] + (grid[y1 * cells + x1] - grid[y1 * cells + x0]) * fx;
                    out[y * n + x] += (a + (b - a) * fy) * weight;
                }
            }
            total += weight;
        }
        for (int i = 0; i < out.length; i++) out[i] /= total;
        return out;
    }
}
