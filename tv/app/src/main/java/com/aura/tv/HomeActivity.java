package com.aura.tv;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityOptions;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.media.ThumbnailUtils;
import android.media.tv.TvContract;
import android.media.tv.TvInputInfo;
import android.media.tv.TvInputManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Log;
import android.util.Size;
import android.util.TypedValue;
import android.view.Choreographer;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.Interpolator;
import android.view.animation.PathInterpolator;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The home screen: a few worlds, one on stage at a time, above a small dock. Left and right browse,
 * Down and Back return to the dock, OK opens. Everything is drawn by the worlds themselves, so the
 * remote is handled here rather than by the system's focus.
 */
public class HomeActivity extends Activity implements World.Host {
    private static final String TAG = "AuraHome";
    private static final TimeZone ZONE = TimeZone.getTimeZone("Asia/Bishkek");
    private static final long WEATHER_MS = 30 * 60_000L;
    /** Holding a key moves at a pace the eye can follow. */
    private static final long REPEAT_MS = 95;
    private static final Interpolator SETTLE = new PathInterpolator(0.16f, 1f, 0.3f, 1f);
    private static final int HOME = 0, CINEMA = 1, TUNER = 2, APPS = 3, SYSTEM = 4;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newFixedThreadPool(3);
    private final ExecutorService scanner = Executors.newSingleThreadExecutor();
    private Apps apps;
    private Catalog catalog;
    private Pictures pictures;
    private SharedPreferences prefs;
    private float density;

    private FrameLayout root, stage, overlay;
    private Scene scene;
    private HomeWorld home;
    private TunerWorld tuner;
    private TextView corner;
    private View menuPanel;
    final List<World> worlds = new ArrayList<>();
    Dock dock;
    Live live;
    int onStage = HOME;
    /** Whether the remote steers the dock or the world above it. */
    boolean inDock = true;

    private List<Apps.App> installed = new ArrayList<>();
    private List<File> movieFiles = new ArrayList<>();
    private long weatherAt, lastRepeat;
    private volatile boolean checking;
    private boolean connected, resumed;
    private String clockText = "";

    private final Panes panes = new Panes();
    private final Scene.Look look = new Scene.Look();
    private final int[] spot = new int[2];

    private boolean ticking;
    private long lastFrame;
    private final Choreographer.FrameCallback frame = this::frame;

    private final BroadcastReceiver packages = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (i.getData() != null) pictures.forget("app:" + i.getData().getSchemeSpecificPart());
            loadApps();
        }
    };
    private final BroadcastReceiver storage = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            loadMovies();
        }
    };
    private final BroadcastReceiver ticks = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            showTime();
            refreshOnline();
        }
    };
    private final ConnectivityManager.NetworkCallback network = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onAvailable(Network network) {
            // After power-on the screen is built long before Wi-Fi is up.
            onMain(() -> {
                connected = true;
                refreshOnline();
                pictures.retry();
                if (onStage == TUNER && resumed) {
                    live.stop();
                    tuneIn();
                }
            });
        }

        @Override
        public void onLost(Network network) {
            onMain(() -> connected = false);
        }
    };

    // ---- life cycle --------------------------------------------------------------------------

    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        Screen.fit(this, base);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        density = getResources().getDisplayMetrics().density;
        apps = new Apps(this);
        catalog = new Catalog(this);
        prefs = getSharedPreferences("home", MODE_PRIVATE);
        pictures = new Pictures(this::repaint);
        live = new Live(this, s -> {
            tuner.signal(s);
            wake();
        });
        build();

        IntentFilter p = new IntentFilter(Intent.ACTION_PACKAGE_ADDED);
        p.addAction(Intent.ACTION_PACKAGE_REMOVED);
        p.addAction(Intent.ACTION_PACKAGE_CHANGED);
        p.addDataScheme("package");
        registerReceiver(packages, p);
        IntentFilter s = new IntentFilter(Intent.ACTION_MEDIA_MOUNTED);
        s.addAction(Intent.ACTION_MEDIA_UNMOUNTED);
        s.addAction(Intent.ACTION_MEDIA_EJECT);
        s.addDataScheme("file");
        registerReceiver(storage, s);
        IntentFilter t = new IntentFilter(Intent.ACTION_TIME_TICK);
        t.addAction(Intent.ACTION_TIME_CHANGED);
        t.addAction(Intent.ACTION_TIMEZONE_CHANGED);
        registerReceiver(ticks, t);

        fillCinema();
        fillTuner();
        fillSystem();
        fillDock();
        loadApps();
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
        if (!canReadFiles()) requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE}, 1);
    }

    private boolean canReadFiles() {
        return checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) loadMovies();
    }

    /** Copied files send no broadcast, so look for new films every time the screen comes back. */
    @Override
    protected void onStart() {
        super.onStart();
        if (canReadFiles()) loadMovies();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        GuardService.allowStock = false;
        scene.onResume();
        showTime();
        refreshOnline();
        if (onStage == TUNER) {
            returnToChannel();
            tuneIn();
        }
        wake();
    }

    @Override
    protected void onPause() {
        super.onPause();
        resumed = false;
        // The TV may have a single video decoder, and the next app will want it.
        live.stop();
        scene.onPause();
        prefs.edit().putInt("photo", scene.photoIndex()).apply();
    }

    /** The Home button always leads to the same place. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        closeMenu();
        goHome();
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(packages);
        unregisterReceiver(storage);
        unregisterReceiver(ticks);
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        Choreographer.getInstance().removeFrameCallback(frame);
        live.stop();
        pictures.close();
        io.shutdownNow();
        scanner.shutdownNow();
        scene.release();
        super.onDestroy();
    }

    /** Background results may arrive after the screen is gone. */
    private void onMain(Runnable r) {
        main.post(() -> {
            if (!isDestroyed()) r.run();
        });
    }

    // ---- layout ------------------------------------------------------------------------------

    private void build() {
        root = new FrameLayout(this);
        scene = new Scene(this, prefs.getInt("photo", 0), p -> home.photo(p));
        root.addView(scene, match());
        stage = new FrameLayout(this);
        stage.setClipChildren(false);
        root.addView(stage, match());
        home = new HomeWorld(this, this, step -> scene.turnPhoto(step));
        tuner = new TunerWorld(this, this);
        worlds.add(home);
        worlds.add(new CinemaWorld(this, this));
        worlds.add(tuner);
        worlds.add(new BubbleWorld(this, this, false));
        worlds.add(new BubbleWorld(this, this, true));
        for (World w : worlds) stage.addView(w, match());
        dock = new Dock(this, this);
        stage.addView(dock, match());
        corner = text("", 19, R.font.inter_semibold, 1);
        corner.setFontFeatureSettings("tnum");
        corner.setShadowLayer(px(6), 0, px(1), 0x66000000);
        FrameLayout.LayoutParams cp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
        cp.setMargins(0, px(20), px(48), 0);
        stage.addView(corner, cp);
        overlay = new FrameLayout(this);
        overlay.setClipChildren(false);
        root.addView(overlay, match());
        setContentView(root);
        root.getViewTreeObserver().addOnPreDrawListener(() -> {
            describe();
            return true;
        });
        scene.openLive(s -> live.surface(s));
        home.show(true, 0);
        dock.shown.target = 1;
        showTime();
    }

    // ---- motion ------------------------------------------------------------------------------

    @Override
    public Pictures pictures() {
        return pictures;
    }

    @Override
    public void wake() {
        if (ticking) return;
        ticking = true;
        lastFrame = 0;
        Choreographer.getInstance().postFrameCallback(frame);
    }

    private void frame(long now) {
        float dt = lastFrame == 0 ? 1 / 60f : Math.min(0.1f, (now - lastFrame) / 1e9f);
        lastFrame = now;
        boolean busy = dock.step(dt);
        for (World w : worlds) busy |= w.step(dt);
        corner.setAlpha(1 - Math.min(1, home.shown.value));
        // The glass is described before a frame is drawn, so make sure that one is.
        root.invalidate();
        ticking = busy;
        if (busy) Choreographer.getInstance().postFrameCallback(frame);
    }

    private void repaint() {
        if (isDestroyed()) return;
        worlds.get(onStage).invalidate();
        dock.invalidate();
        wake();
    }

    /** Tells the scene, before each frame of the interface, where its glass is and how to light it. */
    private void describe() {
        panes.clear();
        float visible = stage.getAlpha();
        if (visible > 0.01f && menuPanel == null) {
            for (World w : worlds) if (w.getVisibility() == View.VISIBLE) w.glass(panes);
            dock.glass(panes);
        }
        if (menuPanel != null) {
            menuPanel.getLocationInWindow(spot);
            panes.add(spot[0] + menuPanel.getWidth() / 2f, spot[1] + menuPanel.getHeight() / 2f,
                    menuPanel.getWidth() / 2f, menuPanel.getHeight() / 2f, 30 * density, 26 * density, 0, menuPanel.getAlpha());
            View chosen = overlay.findFocus();
            if (chosen != null) {
                chosen.getLocationInWindow(spot);
                panes.focus(chosen, spot[0] + chosen.getWidth() / 2f, spot[1] + chosen.getHeight() / 2f,
                        chosen.getWidth() / 2f, chosen.getHeight() / 2f, 20 * density, 13 * density, menuPanel.getAlpha());
            }
        }
        World w = worlds.get(onStage);
        look.depth = menuPanel != null ? 1 : w.depth();
        look.live = onStage == TUNER && tuner.onAir() && menuPanel == null ? 1 : 0;
        look.tint = w.tint();
        look.tintStrength = look.tint == 0 || menuPanel != null ? 0 : 0.34f;
        look.parallax = onStage == HOME ? 0 : (onStage - 2.5f) / 1.5f;
        look.clockAlpha = Math.max(0, Math.min(1, home.shown.value)) * visible;
        look.clockX = home.screenX(root.getWidth() / 2f);
        look.clockY = home.screenY(HomeWorld.CLOCK_Y * density);
        scene.show(panes.panes, panes.count, panes.lens, panes.lensOwner, look);
    }

    // ---- the remote --------------------------------------------------------------------------

    void goTo(int world) {
        if (world == onStage) return;
        float side = Math.signum(world - onStage);
        worlds.get(onStage).show(false, -side);
        worlds.get(world).show(true, side);
        if (onStage == TUNER) live.stop();
        onStage = world;
        dock.mark(world);
        if (world == TUNER) tuneIn();
        wake();
    }

    private void goHome() {
        enter(false);
        dock.chooseWorld(HOME);
        goTo(HOME);
    }

    /** Hands the remote to the world on stage, or back to the dock. */
    void enter(boolean world) {
        inDock = !world;
        dock.active.target = world ? 0 : 1;
        for (World w : worlds) w.lit.target = world && w == worlds.get(onStage) ? 1 : 0;
        if (!world && dock.world() != onStage) dock.chooseWorld(onStage);
        live.sound(world && onStage == TUNER);
        wake();
    }

    private void tuneIn() {
        Entry e = tuner.current();
        if (e == null || !resumed) return;
        live.sound(!inDock);
        live.tune(e.id.substring(3));
    }

    /** Channels may have been switched in the player meanwhile. */
    private void returnToChannel() {
        String last = prefs.getString(PlayerActivity.LAST_CHANNEL, null);
        for (int i = 0; i < tuner.items.size(); i++) {
            if (tuner.items.get(i).id.equals("tv:" + last)) tuner.index = i;
        }
        tuner.settle();
    }

    @Override
    public void onChosen(World w) {
        Entry e = w.current();
        if (e != null) root.announceForAccessibility(e.title);
        if (w == tuner && onStage == TUNER) tuneIn();
    }

    @Override
    public boolean onKeyDown(int key, KeyEvent e) {
        if (menuPanel != null) return super.onKeyDown(key, e);
        int direction = key == KeyEvent.KEYCODE_DPAD_LEFT ? World.LEFT : key == KeyEvent.KEYCODE_DPAD_RIGHT ? World.RIGHT
                : key == KeyEvent.KEYCODE_DPAD_UP ? World.UP : key == KeyEvent.KEYCODE_DPAD_DOWN ? World.DOWN : 0;
        if (direction != 0) {
            if (e.getRepeatCount() > 0) {
                if (e.getEventTime() - lastRepeat < REPEAT_MS) return true;
                // A held key runs along a row but does not run out of it.
                if (direction == World.UP || inDock && direction == World.DOWN) return true;
            }
            lastRepeat = e.getEventTime();
            steer(direction);
            return true;
        }
        switch (key) {
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
                // Opening waits for the release, because holding the key means something else.
                e.startTracking();
                return true;
            case KeyEvent.KEYCODE_MENU:
                openMenu();
                return true;
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
                dock.chooseWorld(TUNER);
                goTo(TUNER);
                enter(true);
                tuner.move(key == KeyEvent.KEYCODE_CHANNEL_UP ? World.RIGHT : World.LEFT);
                return true;
            default:
                return super.onKeyDown(key, e);
        }
    }

    private void steer(int direction) {
        if (inDock) {
            if (direction == World.UP) {
                if (dock.world() >= 0) enter(true);
                return;
            }
            if (direction == World.DOWN) return;
            dock.move(direction);
            goTo(Math.max(HOME, dock.world()));
            root.announceForAccessibility(dock.current().title);
        } else if (!worlds.get(onStage).move(direction) && direction == World.DOWN) {
            enter(false);
        }
    }

    @Override
    public boolean onKeyLongPress(int key, KeyEvent e) {
        return openMenu();
    }

    @Override
    public boolean onKeyUp(int key, KeyEvent e) {
        boolean ok = key == KeyEvent.KEYCODE_DPAD_CENTER || key == KeyEvent.KEYCODE_ENTER
                || key == KeyEvent.KEYCODE_NUMPAD_ENTER;
        if (!ok || menuPanel != null) return super.onKeyUp(key, e);
        if (e.isTracking() && !e.isCanceled()) press();
        return true;
    }

    private void press() {
        if (inDock && dock.world() >= 0) {
            enter(true);
            return;
        }
        Entry e = inDock ? dock.current() : worlds.get(onStage).current();
        if (e != null) e.open.run();
    }

    private boolean openMenu() {
        Entry e = inDock ? dock.current() : worlds.get(onStage).current();
        if (e == null || e.menu == null) return false;
        e.menu.run();
        return true;
    }

    /** A home screen has nowhere to go back to: Back closes the menu, then leads to the dock, then home. */
    @Override
    public void onBackPressed() {
        if (menuPanel != null) closeMenu();
        else if (!inDock) enter(false);
        else goHome();
    }

    // ---- time, weather, channels -------------------------------------------------------------

    /** Always Kant time and always Russian, whatever the TV is set to. */
    private void showTime() {
        Date now = new Date();
        SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.ROOT);
        f.setTimeZone(ZONE);
        String time = f.format(now);
        if (!time.equals(clockText)) {
            clockText = time;
            corner.setText(time);
            io.execute(() -> scene.setClock(new ClockFace(time, getResources().getFont(R.font.inter_display), 212 * density)));
        }
        SimpleDateFormat d = new SimpleDateFormat("EEEE, d MMMM", new Locale("ru"));
        d.setTimeZone(ZONE);
        String date = d.format(now);
        home.date(date.substring(0, 1).toUpperCase(new Locale("ru")) + date.substring(1));
    }

    private void refreshOnline() {
        if (!connected || isDestroyed()) return;
        long now = System.currentTimeMillis();
        if (Math.abs(now - weatherAt) > WEATHER_MS) {
            weatherAt = now;
            io.execute(() -> {
                try {
                    String text = Weather.now();
                    onMain(() -> home.weather(getString(R.string.town) + "  " + text));
                } catch (Exception e) {
                    Log.i(TAG, "No weather: " + e);
                    // Try again in five minutes rather than on every tick.
                    onMain(() -> weatherAt = now - WEATHER_MS + 5 * 60_000L);
                }
            });
        }
        if (!checking && catalog.stale()) {
            checking = true;
            io.execute(() -> {
                try {
                    if (catalog.check()) onMain(this::fillTuner);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } finally {
                    main.postDelayed(() -> checking = false, 5 * 60_000L);
                }
            });
        }
    }

    // ---- what the worlds hold ----------------------------------------------------------------

    private void loadApps() {
        if (isDestroyed()) return;
        io.execute(() -> {
            List<Apps.App> list = apps.load();
            onMain(() -> {
                installed = list;
                fillApps();
            });
        });
    }

    private void loadMovies() {
        if (isDestroyed()) return;
        scanner.execute(() -> {
            List<File> list = Movies.scan(this);
            onMain(() -> {
                if (list.equals(movieFiles)) return;
                movieFiles = list;
                fillCinema();
            });
        });
    }

    private void fillCinema() {
        List<Entry> list = new ArrayList<>();
        for (File f : movieFiles) {
            String title = Movies.title(f);
            list.add(new Entry("file:" + f.getPath() + f.lastModified(), title, size(f), getString(R.string.movies), () -> {
                Bitmap b = null;
                try {
                    b = ThumbnailUtils.createVideoThumbnail(f, new Size(px(Art.POSTER_W * 1.6f), px(Art.POSTER_W)), null);
                    if (b.getConfig() == Bitmap.Config.HARDWARE) b = b.copy(Bitmap.Config.ARGB_8888, false);
                } catch (IOException e) {
                    Log.i(TAG, "No frame from " + f + ": " + e);
                }
                return Art.poster(this, title, null, b, 0xFF35507A);
            }, () -> open(PlayerActivity.film(this, Uri.fromFile(f), title), worlds.get(CINEMA).spot), null));
        }
        for (Catalog.Item f : catalog.films) {
            Entry e = new Entry("film:" + f.url, f.name, f.note, getString(R.string.films), () -> filmPoster(f),
                    () -> open(PlayerActivity.film(this, Uri.parse(f.url), f.name), worlds.get(CINEMA).spot), null);
            e.remote = f.art.isEmpty();
            list.add(e);
        }
        String search = "https://www.youtube.com/results?search_query=";
        Object[][] sites = {
                {"Мосфильм", "https://www.youtube.com/user/mosfilm/videos", 0xFF9C2F36},
                {"Ленфильм", search + Uri.encode("Киностудия Ленфильм официальный канал фильм полностью"), 0xFF2C5F8F},
                {"Кыргызфильм", search + Uri.encode("Кыргызфильм кино толугу менен"), 0xFFB0762B},
                {"TRT на русском", search + Uri.encode("TRT на русском официальный канал"), 0xFF1F7A8C},
                {"Смотрим", "https://smotrim.ru/movies", 0xFF5B4BA8},
                {"YouTube", "https://www.youtube.com/", 0xFFB3262B},
        };
        for (Object[] s : sites) {
            String name = (String) s[0], url = (String) s[1];
            String note = getString(url.contains("youtube") ? R.string.free_youtube : R.string.free_site);
            list.add(new Entry("web:" + name, name, note, getString(R.string.online),
                    () -> Art.poster(this, name, null, null, (int) s[2]), () -> openSite(url), null));
        }
        worlds.get(CINEMA).set(list);
        prepare(list);
    }

    /** Draws the first pictures of a world before anybody gets there. */
    private void prepare(List<Entry> list) {
        for (int i = Math.min(7, list.size()) - 1; i >= 0; i--) pictures.get(list.get(i));
    }

    private String size(File f) {
        return android.text.format.Formatter.formatShortFileSize(this, f.length());
    }

    /** The original poster if it came with the app, otherwise one made from a picture of the film. */
    private Bitmap filmPoster(Catalog.Item f) throws IOException {
        if (!f.art.isEmpty()) {
            try (InputStream in = getAssets().open("posters/" + f.art)) {
                Bitmap b = BitmapFactory.decodeStream(in);
                return f.still ? Art.poster(this, f.name, f.note, b, 0) : Art.poster(this, b);
            }
        }
        File saved = new File(getCacheDir(), "poster-" + Integer.toHexString(f.poster.hashCode()));
        Bitmap b = saved.exists() ? BitmapFactory.decodeFile(saved.getPath()) : null;
        if (b == null) {
            byte[] data = Net.get(f.poster, 2_000_000, 15_000);
            b = BitmapFactory.decodeByteArray(data, 0, data.length);
            if (b == null) throw new IOException("Not a picture: " + f.poster);
            Files.write(saved.toPath(), data);
        }
        return Art.poster(this, f.name, f.note, b, 0);
    }

    private void fillTuner() {
        List<Catalog.Item> working = catalog.workingChannels();
        List<Entry> list = new ArrayList<>();
        for (int i = 0; i < working.size(); i++) {
            Catalog.Item item = working.get(i);
            int at = i;
            list.add(new Entry("tv:" + item.url, item.name, "", item.group, null,
                    () -> open(PlayerActivity.channels(this, working, at), null), null));
        }
        boolean first = tuner.items.isEmpty();
        tuner.set(list);
        if (first) returnToChannel();
        if (onStage == TUNER) tuneIn();
    }

    private void fillApps() {
        Set<String> hidden = apps.hidden();
        List<String> favorites = apps.favorites(installed);
        List<Entry> list = new ArrayList<>();
        // Favourites take the middle of the swarm.
        for (int pass = 0; pass < 2; pass++) {
            for (Apps.App a : installed) {
                if (hidden.contains(a.pkg) || favorites.contains(a.pkg) != (pass == 0)) continue;
                list.add(appEntry(a, () -> worlds.get(APPS).spot));
            }
        }
        worlds.get(APPS).set(list);
        prepare(list);
        fillDock();
    }

    private interface Place {
        RectF where();
    }

    private Entry appEntry(Apps.App a, Place from) {
        return new Entry("app:" + a.pkg, a.label, "", "",
                () -> Art.bubble(a.info.loadIcon(getPackageManager()), px(124)),
                () -> open(a.intent(), from.where()), () -> appMenu(a));
    }

    private void fillDock() {
        Map<String, Apps.App> byPkg = new HashMap<>();
        for (Apps.App a : installed) byPkg.put(a.pkg, a);
        List<Entry> list = new ArrayList<>();
        // The first favourite stands right next to the way home, one press away.
        for (String pkg : apps.favorites(installed)) {
            Apps.App a = byPkg.get(pkg);
            if (a != null) list.add(0, appEntry(a, () -> dock.spot));
        }
        int count = list.size();
        int[][] places = {{R.string.home, R.drawable.ic_home}, {R.string.cinema, R.drawable.ic_film},
                {R.string.tuner, R.drawable.ic_tv}, {R.string.apps, R.drawable.ic_apps}, {R.string.system, R.drawable.ic_settings}};
        for (int[] p : places) {
            String name = getString(p[0]);
            list.add(new Entry("world:" + p[1], name, "", "", () -> Art.symbol(getDrawable(p[1]), px(64)), null, null));
        }
        dock.set(list, count);
    }

    private void fillSystem() {
        List<Entry> list = new ArrayList<>();
        TvInputManager inputs = (TvInputManager) getSystemService(TV_INPUT_SERVICE);
        if (inputs != null) {
            for (TvInputInfo i : inputs.getTvInputList()) {
                if (i.getType() != TvInputInfo.TYPE_HDMI || !i.isPassthroughInput()) continue;
                Intent view = new Intent(Intent.ACTION_VIEW, TvContract.buildChannelUriForPassthroughInput(i.getId()));
                list.add(systemEntry(String.valueOf(i.loadLabel(this)), R.string.input_note, R.drawable.ic_input,
                        "input:" + i.getId(), () -> open(view, worlds.get(SYSTEM).spot)));
            }
        }
        list.add(systemEntry(getString(R.string.settings), R.string.settings_note, R.drawable.ic_settings, "settings",
                () -> open(new Intent(Settings.ACTION_SETTINGS), worlds.get(SYSTEM).spot)));
        List<ResolveInfo> homes = Apps.otherHomes(this);
        if (!homes.isEmpty()) {
            ResolveInfo stock = homes.get(0);
            list.add(systemEntry(getString(R.string.stock_home), R.string.stock_note, R.drawable.ic_home, "stock", () -> {
                GuardService.allowStock = true;
                open(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                        .setClassName(stock.activityInfo.packageName, stock.activityInfo.name), worlds.get(SYSTEM).spot);
            }));
        }
        if (!apps.hidden().isEmpty()) {
            list.add(systemEntry(getString(R.string.show_hidden), R.string.hidden_note, R.drawable.ic_show, "hidden", () -> {
                apps.setHidden(new HashSet<>());
                fillApps();
                fillSystem();
            }));
        }
        worlds.get(SYSTEM).set(list);
    }

    private Entry systemEntry(String title, int note, int icon, String id, Runnable action) {
        return new Entry("system:" + id, title, getString(note), "", () -> Art.symbol(getDrawable(icon), px(160)), action, null);
    }

    // ---- actions -----------------------------------------------------------------------------

    /** @param from where on screen the new window should grow out of, or null */
    private void open(Intent i, RectF from) {
        try {
            startActivity(i, from == null || from.isEmpty() ? null : ActivityOptions.makeScaleUpAnimation(root,
                    (int) from.left, (int) from.top, (int) from.width(), (int) from.height()).toBundle());
        } catch (RuntimeException e) {
            GuardService.allowStock = false;
            Toast.makeText(this, R.string.cannot_open, Toast.LENGTH_SHORT).show();
        }
    }

    private void openSite(String url) {
        RectF from = worlds.get(CINEMA).spot;
        Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        // A YouTube app, if there is one, is far handier with a remote than a web page.
        if (url.contains("youtube.com")) {
            for (ResolveInfo r : getPackageManager().queryIntentActivities(view, 0)) {
                String pkg = r.activityInfo.packageName.toLowerCase(Locale.ROOT);
                if (pkg.contains("youtube") || pkg.contains("smarttube")) {
                    open(view.setClassName(r.activityInfo.packageName, r.activityInfo.name), from);
                    return;
                }
            }
        }
        open(new Intent(this, WebActivity.class).setData(Uri.parse(url)), from);
    }

    private void appMenu(Apps.App a) {
        List<String> favorites = apps.favorites(installed);
        boolean favorite = favorites.contains(a.pkg);
        LinkedHashMap<String, Runnable> items = new LinkedHashMap<>();
        items.put(getString(R.string.open), () -> open(a.intent(), null));
        items.put(getString(favorite ? R.string.remove_favorite : R.string.add_favorite), () -> {
            if (!favorites.remove(a.pkg)) favorites.add(a.pkg);
            apps.setFavorites(favorites);
            fillApps();
        });
        if (favorite && favorites.indexOf(a.pkg) > 0) {
            items.put(getString(R.string.move_first), () -> {
                favorites.remove(a.pkg);
                favorites.add(0, a.pkg);
                apps.setFavorites(favorites);
                fillApps();
            });
        }
        items.put(getString(R.string.hide), () -> {
            Set<String> hidden = apps.hidden();
            hidden.add(a.pkg);
            favorites.remove(a.pkg);
            apps.setFavorites(favorites);
            apps.setHidden(hidden);
            fillApps();
            fillSystem();
        });
        Uri uri = Uri.fromParts("package", a.pkg, null);
        items.put(getString(R.string.app_info),
                () -> open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri), null));
        if (!a.system) {
            items.put(getString(R.string.uninstall), () -> open(new Intent(Intent.ACTION_DELETE, uri), null));
        }
        openMenu(a.label, items);
    }

    private void openMenu(String title, LinkedHashMap<String, Runnable> items) {
        if (menuPanel != null) return;
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setPadding(px(12), px(20), px(12), px(12));
        TextView heading = text(title, 17, R.font.inter_semibold, 1);
        heading.setGravity(Gravity.CENTER);
        heading.setSingleLine(true);
        heading.setEllipsize(TextUtils.TruncateAt.END);
        heading.setPadding(px(12), 0, px(12), px(14));
        list.addView(heading, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        View first = null;
        for (Map.Entry<String, Runnable> e : items.entrySet()) {
            TextView item = text(e.getKey(), 15, R.font.inter_regular, 1);
            item.setGravity(Gravity.CENTER);
            item.setFocusable(true);
            item.setDefaultFocusHighlightEnabled(false);
            item.setOnClickListener(v -> {
                closeMenu();
                e.getValue().run();
            });
            list.addView(item, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, px(44)));
            if (first == null) first = item;
        }
        overlay.addView(list, new FrameLayout.LayoutParams(px(320), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        menuPanel = list;
        list.setAlpha(0);
        list.setScaleX(0.94f);
        list.setScaleY(0.94f);
        list.animate().alpha(1).scaleX(1).scaleY(1).setDuration(420).setInterpolator(SETTLE);
        stage.animate().alpha(0).setDuration(220);
        first.requestFocus();
    }

    private void closeMenu() {
        if (menuPanel == null) return;
        menuPanel = null;
        overlay.removeAllViews();
        stage.animate().alpha(1).setDuration(320);
        wake();
    }

    // ---- helpers -----------------------------------------------------------------------------

    private TextView text(String s, float size, int font, float alpha) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(Color.WHITE);
        t.setAlpha(alpha);
        t.setTextSize(TypedValue.COMPLEX_UNIT_DIP, size);
        t.setTypeface(getResources().getFont(font));
        return t;
    }

    private static FrameLayout.LayoutParams match() {
        return new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private int px(float dp) {
        return Math.round(dp * density);
    }
}
