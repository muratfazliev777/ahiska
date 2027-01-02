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
import android.util.LruCache;
import android.util.Size;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.Interpolator;
import android.view.animation.PathInterpolator;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class HomeActivity extends Activity implements Tile.Host {
    private static final String TAG = "AuraHome";
    private static final TimeZone ZONE = TimeZone.getTimeZone("Asia/Bishkek");
    private static final long WEATHER_MS = 30 * 60_000L;
    private static final int COLUMNS = 6;
    private static final int GAP = 16;
    private static final int SIDE = 50;
    private static final Interpolator SETTLE = new PathInterpolator(0.16f, 1f, 0.3f, 1f);

    /** A titled block of tiles. Blocks are refilled one by one, so the rest of the page stays put. */
    private static final class Section {
        final LinearLayout box;
        final List<LinearLayout> rows = new ArrayList<>();

        Section(LinearLayout box) {
            this.box = box;
        }
    }

    /** Decoded tile art survives a refill, so returning home never flashes. */
    private static final class Cached {
        final Bitmap bitmap;
        final boolean fill;
        final int accent;

        Cached(Bitmap bitmap, boolean fill, int accent) {
            this.bitmap = bitmap;
            this.fill = fill;
            this.accent = accent;
        }
    }

    private static final LruCache<String, Cached> ART = new LruCache<String, Cached>(40 * 1024) {
        @Override
        protected int sizeOf(String key, Cached value) {
            return value.bitmap.getByteCount() / 1024;
        }
    };

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newFixedThreadPool(3);
    private final ExecutorService scanner = Executors.newSingleThreadExecutor();
    private Apps apps;
    private Catalog catalog;
    private SharedPreferences prefs;
    private float density;

    private FrameLayout root;
    private Scene scene;
    private Glide.Page page;
    private LinearLayout content;
    private FrameLayout overlay;
    private View pill, dockPanel, menuPanel;
    private TextView city, place, credit, date, weather;
    private Section dock, movies, films, online, all, system;
    private final Map<String, Section> channelGroups = new LinkedHashMap<>();
    private final List<Section> sections = new ArrayList<>();

    private List<Apps.App> installed = new ArrayList<>();
    private List<File> movieFiles = new ArrayList<>();
    private long weatherAt;
    private volatile boolean checking;
    private boolean connected;
    private boolean entered;
    /** Whether the viewer has pressed anything since the page was built. */
    private boolean steered;
    private View focusBeforeMenu;

    private final Glass[] panels = new Glass[64];
    private final Glass lens = new Glass();
    private final int[] spot = new int[2];

    private final BroadcastReceiver packages = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (i.getData() != null) ART.remove(i.getData().getSchemeSpecificPart());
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
            showDate();
            refreshOnline();
        }
    };
    private final ConnectivityManager.NetworkCallback network = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onAvailable(Network network) {
            // After power-on the page is built long before Wi-Fi is up.
            onMain(() -> {
                connected = true;
                refreshOnline();
                for (Catalog.Item f : catalog.films) {
                    if (ART.get(f.poster) == null) {
                        fillFilms();
                        break;
                    }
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
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        density = getResources().getDisplayMetrics().density;
        apps = new Apps(this);
        catalog = new Catalog(this);
        prefs = getSharedPreferences("home", MODE_PRIVATE);
        for (int i = 0; i < panels.length; i++) panels[i] = new Glass();
        buildFrame();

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
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);

        fillChannels();
        fillFilms();
        fillOnline();
        fillSystem();
        loadApps();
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
        GuardService.allowStock = false;
        scene.onResume();
        showDate();
        refreshOnline();
    }

    @Override
    protected void onPause() {
        super.onPause();
        scene.onPause();
        prefs.edit().putInt("photo", scene.photoIndex()).apply();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        closeMenu();
        focusFirst();
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(packages);
        unregisterReceiver(storage);
        unregisterReceiver(ticks);
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        io.shutdownNow();
        scanner.shutdownNow();
        scene.release();
        super.onDestroy();
    }

    /** A home screen has nowhere to go back to: Back closes the menu or returns to the top. */
    @Override
    public void onBackPressed() {
        if (menuPanel != null) closeMenu();
        else focusFirst();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        steered = true;
        return super.dispatchKeyEvent(e);
    }

    /** Background results may arrive after the screen is gone. */
    private void onMain(Runnable r) {
        main.post(() -> {
            if (!isDestroyed()) r.run();
        });
    }

    // ---- data --------------------------------------------------------------------------------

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
                List<Tile> tiles = new ArrayList<>();
                for (File f : list) tiles.add(movieTile(f));
                fillRow(movies, tiles);
            });
        });
    }

    private void refreshOnline() {
        if (!connected || isDestroyed()) return;
        long now = System.currentTimeMillis();
        if (Math.abs(now - weatherAt) > WEATHER_MS) {
            weatherAt = now;
            io.execute(() -> {
                try {
                    String text = Weather.now();
                    onMain(() -> showWeather(text));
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
                    if (catalog.check()) onMain(this::fillChannels);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                } finally {
                    main.postDelayed(() -> checking = false, 5 * 60_000L);
                }
            });
        }
    }

    // ---- layout ------------------------------------------------------------------------------

    private void buildFrame() {
        root = new FrameLayout(this);
        root.setClipChildren(false);
        scene = new Scene(this, prefs.getInt("photo", 0), this::showPhoto);
        root.addView(scene, match());

        page = new Glide.Page(this);
        content = column();
        content.setPadding(0, 0, 0, px(60));
        page.addView(content, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(page, match());
        overlay = new FrameLayout(this);
        overlay.setClipChildren(false);
        root.addView(overlay, match());
        setContentView(root);

        content.addView(hero());
        dock = section(null);
        FrameLayout panel = new FrameLayout(this);
        panel.setClipChildren(false);
        panel.setClipToPadding(false);
        panel.setPadding(px(18), px(17), px(18), px(7));
        content.removeView(dock.box);
        panel.addView(dock.box);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(px(SIDE - 18), 0, px(SIDE - 18), 0);
        content.addView(panel, lp);
        dockPanel = panel;
        panel.setVisibility(View.GONE);

        movies = section(getString(R.string.movies));
        for (Catalog.Item i : catalog.channels) {
            if (!channelGroups.containsKey(i.group)) channelGroups.put(i.group, section(i.group));
        }
        films = section(getString(R.string.films));
        online = section(getString(R.string.online));
        all = section(getString(R.string.apps));
        system = section(getString(R.string.system));

        // Nothing shows until the apps are known; then enter() brings it all in together.
        for (int i = 0; i < content.getChildCount(); i++) content.getChildAt(i).setAlpha(0);
        root.getViewTreeObserver().addOnPreDrawListener(() -> {
            describeGlass();
            return true;
        });
    }

    private LinearLayout column() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setClipChildren(false);
        l.setClipToPadding(false);
        return l;
    }

    private Section section(String title) {
        LinearLayout box = column();
        if (title != null) {
            TextView heading = text(title, 18, R.font.inter_semibold, 0.96f);
            heading.setLetterSpacing(-0.015f);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(px(SIDE), px(30), 0, px(14));
            box.addView(heading, lp);
        }
        box.setVisibility(View.GONE);
        content.addView(box);
        Section s = new Section(box);
        sections.add(s);
        return s;
    }

    private View hero() {
        FrameLayout hero = new FrameLayout(this);
        LinearLayout p = new LinearLayout(this);
        p.setGravity(Gravity.CENTER_VERTICAL);
        p.setPadding(px(20), px(10), px(20), px(10));
        LinearLayout words = column();
        words.setGravity(Gravity.END);
        weather = text(getString(R.string.town), 12.5f, R.font.inter_semibold, 1);
        date = text("", 11.5f, R.font.inter_regular, 0.78f);
        words.addView(weather, end());
        words.addView(date, end());
        p.addView(words);
        TextClock clock = new TextClock(this);
        clock.setFormat24Hour("HH:mm");
        clock.setFormat12Hour("HH:mm");
        // TVs sold in China keep Beijing time unless told otherwise.
        clock.setTimeZone(ZONE.getID());
        clock.setTextColor(Color.WHITE);
        clock.setTypeface(getResources().getFont(R.font.inter_light));
        clock.setFontFeatureSettings("tnum");
        clock.setLetterSpacing(-0.03f);
        clock.setIncludeFontPadding(false);
        clock.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 34);
        clock.setPadding(px(16), 0, 0, 0);
        p.addView(clock);
        FrameLayout.LayoutParams cp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, px(62), Gravity.TOP | Gravity.END);
        cp.setMargins(0, px(28), px(SIDE - 18), 0);
        hero.addView(p, cp);
        pill = p;
        showDate();

        LinearLayout names = column();
        city = text("", 54, R.font.inter_display, 1);
        city.setLetterSpacing(-0.035f);
        city.setIncludeFontPadding(false);
        city.setShadowLayer(px(14), 0, px(2), 0x59000000);
        place = text("", 16, R.font.inter_regular, 0.92f);
        place.setShadowLayer(px(6), 0, px(1), 0x73000000);
        credit = text("", 8.5f, R.font.inter_regular, 0.55f);
        credit.setShadowLayer(px(3), 0, px(1), 0x80000000);
        credit.setPadding(0, px(6), 0, 0);
        names.addView(city);
        names.addView(place);
        names.addView(credit);
        FrameLayout.LayoutParams np = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        np.setMargins(px(SIDE), 0, px(SIDE), px(24));
        hero.addView(names, np);
        hero.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, px(338)));
        return hero;
    }

    private static LinearLayout.LayoutParams end() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = Gravity.END;
        return lp;
    }

    private void showPhoto(Photos.Photo p) {
        Runnable write = () -> {
            city.setText(p.city);
            place.setText(p.place);
            credit.setText(getString(R.string.photo_credit, p.credit));
        };
        if (city.length() == 0) {
            write.run();
            return;
        }
        View names = (View) city.getParent();
        names.animate().alpha(0).translationY(px(-10)).setDuration(700).withEndAction(() -> {
            write.run();
            names.setTranslationY(px(14));
            names.animate().alpha(1).translationY(0).setDuration(1100).setInterpolator(SETTLE);
        });
    }

    /** Always Russian, like the rest of the interface, whatever language the TV is set to. */
    private void showDate() {
        SimpleDateFormat f = new SimpleDateFormat("EEEE, d MMMM", new Locale("ru"));
        f.setTimeZone(ZONE);
        date.setText(f.format(new Date()));
    }

    private void showWeather(String text) {
        weather.setText(getString(R.string.town) + "  " + text);
    }

    // ---- sections ----------------------------------------------------------------------------

    private void fillRow(Section s, List<Tile> tiles) {
        fill(s, tiles, false);
    }

    private void fill(Section s, List<Tile> tiles, boolean grid) {
        View focused = root.findFocus();
        boolean inside = focused instanceof Tile && s.rows.contains(focused.getParent());
        Object tag = inside ? focused.getTag() : null;
        int keep = s.box.getChildCount() > 0 && s.box.getChildAt(0) instanceof TextView ? 1 : 0;
        Glide.Row old = s.box.getChildCount() > keep && s.box.getChildAt(keep) instanceof Glide.Row
                ? (Glide.Row) s.box.getChildAt(keep) : null;
        int scrolled = old == null ? 0 : old.getScrollX();
        // Park the focus, or removing the focused tile would throw it to a random place.
        if (inside) {
            root.setFocusable(true);
            root.requestFocus();
        }
        s.box.removeViews(keep, s.box.getChildCount() - keep);
        s.rows.clear();
        int side = s == dock ? 0 : SIDE;
        LinearLayout row = null;
        for (int i = 0; i < tiles.size(); i++) {
            if (row == null || grid && i % COLUMNS == 0) {
                row = new LinearLayout(this);
                row.setClipChildren(false);
                row.setClipToPadding(false);
                row.setPadding(px(side), 0, px(side), 0);
                s.rows.add(row);
                LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, px(tiles.get(i).rowHeight()));
                if (i > 0) rp.topMargin = px(12);
                if (grid) {
                    s.box.addView(row, rp);
                } else {
                    Glide.Row scroller = new Glide.Row(this);
                    scroller.addView(row, new FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT));
                    s.box.addView(scroller, rp);
                    if (scrolled > 0) scroller.post(() -> scroller.glideTo(scrolled, true));
                }
            }
            LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(
                    px(Tile.WIDTH), ViewGroup.LayoutParams.MATCH_PARENT);
            if (row.getChildCount() > 0) tp.leftMargin = px(GAP);
            row.addView(tiles.get(i), tp);
        }
        s.box.setVisibility(tiles.isEmpty() ? View.GONE : View.VISIBLE);
        if (s == dock) dockPanel.setVisibility(s.box.getVisibility());

        if (inside) {
            View again = s.box.findViewWithTag(tag);
            if (again == null || !again.requestFocus()) focusFirst();
            root.setFocusable(false);
        } else if (s == dock && menuPanel == null && (!steered || !(root.findFocus() instanceof Tile))) {
            focusFirst();
        }
        if (s == dock) enter();
    }

    /** The first appearance: blocks float up one after another. */
    private void enter() {
        if (entered) return;
        entered = true;
        for (int i = 0; i < content.getChildCount(); i++) {
            View v = content.getChildAt(i);
            v.setTranslationY(px(46));
            v.animate().alpha(1).translationY(0).setStartDelay(120 + 90L * Math.min(i, 5))
                    .setDuration(1000).setInterpolator(SETTLE);
        }
    }

    private void focusFirst() {
        if (!dock.rows.isEmpty() && dock.rows.get(0).getChildAt(0).requestFocus()) return;
        for (LinearLayout row : rows()) if (row.getChildAt(0).requestFocus()) return;
    }

    private List<LinearLayout> rows() {
        List<LinearLayout> rows = new ArrayList<>();
        for (Section s : sections) if (s.box.getVisibility() == View.VISIBLE) rows.addAll(s.rows);
        return rows;
    }

    // ---- focus -------------------------------------------------------------------------------

    /** Left and right stay within a row; up and down land on the tile nearest to where the eye is. */
    @Override
    public Tile neighbour(Tile from, int direction) {
        ViewGroup row = (ViewGroup) from.getParent();
        if (row == null) return null;
        if (direction == View.FOCUS_LEFT || direction == View.FOCUS_RIGHT) {
            int i = row.indexOfChild(from) + (direction == View.FOCUS_RIGHT ? 1 : -1);
            return i < 0 || i >= row.getChildCount() ? null : (Tile) row.getChildAt(i);
        }
        List<LinearLayout> rows = rows();
        int i = rows.indexOf(row) + (direction == View.FOCUS_DOWN ? 1 : -1);
        if (i < 0 || i >= rows.size()) return null;
        int eye = centreX(from);
        Tile best = null;
        LinearLayout target = rows.get(i);
        for (int k = 0; k < target.getChildCount(); k++) {
            Tile t = (Tile) target.getChildAt(k);
            if (best == null || Math.abs(centreX(t) - eye) < Math.abs(centreX(best) - eye)) best = t;
        }
        return best;
    }

    private int centreX(View v) {
        v.getLocationInWindow(spot);
        return spot[0] + v.getWidth() / 2;
    }

    @Override
    public void onFocused(Tile t) {
        View row = (View) t.getParent();
        if (row == null) return;
        // The system focuses whatever appears first; the page must not run after that.
        if (!entered || row.getWidth() == 0) return;
        if (row.getParent() instanceof Glide.Row) {
            Glide.Row scroller = (Glide.Row) row.getParent();
            int centre = t.getLeft() + t.getWidth() / 2;
            // Keep a tile and a half visible on either side before the row starts to move.
            int margin = px(Tile.WIDTH * 1.5f + GAP + SIDE);
            int x = scroller.getScrollX(), w = scroller.getWidth();
            if (centre - x < margin) scroller.glideTo(centre - margin, false);
            else if (centre - x > w - margin) scroller.glideTo(centre - w + margin, false);
        }
        int top = 0;
        for (View v = row; v != content; v = (View) v.getParent()) top += v.getTop();
        page.glideTo(dock.rows.contains(row) ? 0 : top + row.getHeight() / 2 - Math.round(root.getHeight() * 0.50f),
                false);
    }

    // ---- glass -------------------------------------------------------------------------------

    /** Tells the scene, before each frame of the interface, where its glass is now. */
    private void describeGlass() {
        int n = 0;
        float shown = page.getAlpha();
        if (shown > 0.01f) {
            n = panel(n, pill, 31, 22, shown);
            n = panel(n, dockPanel, 30, 26, shown);
            for (LinearLayout row : rows()) {
                row.getLocationInWindow(spot);
                if (spot[1] > root.getHeight() || spot[1] + row.getHeight() < 0) continue;
                float alpha = shown * sectionAlpha(row);
                for (int i = 0; i < row.getChildCount() && n < panels.length - 2; i++) {
                    Tile t = (Tile) row.getChildAt(i);
                    if (!t.glass) continue;
                    t.getLocationInWindow(spot);
                    if (spot[0] > root.getWidth() || spot[0] + t.getWidth() < 0) continue;
                    place(panels[n++], t.getWidth(), px(Tile.HEIGHT), 0, Tile.RADIUS, 13, alpha);
                }
            }
        }
        if (menuPanel != null) n = panel(n, menuPanel, 30, 26, 1);

        View focused = root.findFocus();
        int id = 0;
        if (focused instanceof Tile) {
            focused.getLocationInWindow(spot);
            place(lens, focused.getWidth(), px(Tile.HEIGHT), 9, Tile.RADIUS + 9, 13,
                    shown * sectionAlpha((View) focused.getParent()));
            id = System.identityHashCode(focused);
        } else if (focused != null && menuPanel != null) {
            focused.getLocationInWindow(spot);
            place(lens, focused.getWidth(), focused.getHeight(), 0, 20, 13, menuPanel.getAlpha());
            id = System.identityHashCode(focused);
        } else {
            lens.alpha = 0;
        }
        lens.glow = 1;
        float depth = menuPanel != null ? 1 : Math.min(1, page.getScrollY() / (root.getHeight() * 0.55f));
        float lean = id == 0 || root.getWidth() == 0 ? 0 : lens.cx / root.getWidth() * 2 - 1;
        scene.show(panels, n, lens, id == 0 ? 1 : id, depth, Math.max(-1, Math.min(1, lean)));
    }

    private float sectionAlpha(View row) {
        float a = 1;
        for (View v = row; v != null && v != content; v = v.getParent() instanceof View ? (View) v.getParent() : null) {
            a *= v.getAlpha();
        }
        return a;
    }

    private int panel(int n, View v, float radius, float lensWidth, float alpha) {
        if (v.getVisibility() != View.VISIBLE || v.getWidth() == 0) return n;
        v.getLocationInWindow(spot);
        float a = alpha * v.getAlpha();
        for (View p = (View) v.getParent(); p != null && p != content && p != root; p = (View) p.getParent()) a *= p.getAlpha();
        place(panels[n], v.getWidth(), v.getHeight(), 0, radius, lensWidth, a);
        return n + 1;
    }

    private void place(Glass g, int w, int h, float grow, float radius, float lensWidth, float alpha) {
        g.set(spot[0] + w / 2f, spot[1] + h / 2f, w / 2f + grow * density, h / 2f + grow * density,
                radius * density, lensWidth * density, 0, alpha);
    }

    // ---- what goes into the sections ---------------------------------------------------------

    private void fillApps() {
        Map<String, Apps.App> byPkg = new HashMap<>();
        for (Apps.App a : installed) byPkg.put(a.pkg, a);
        Set<String> hidden = apps.hidden();
        List<Tile> first = new ArrayList<>();
        for (String pkg : apps.favorites(installed)) {
            Apps.App a = byPkg.get(pkg);
            if (a != null) first.add(appTile(a, "dock:"));
        }
        fillRow(dock, first);
        List<Tile> rest = new ArrayList<>();
        for (Apps.App a : installed) if (!hidden.contains(a.pkg)) rest.add(appTile(a, "app:"));
        fill(all, rest, true);
    }

    private void fillChannels() {
        List<Catalog.Item> working = catalog.workingChannels();
        for (Map.Entry<String, Section> e : channelGroups.entrySet()) {
            List<Tile> tiles = new ArrayList<>();
            for (int i = 0; i < working.size(); i++) {
                Catalog.Item item = working.get(i);
                if (!item.group.equals(e.getKey())) continue;
                int at = i;
                Tile t = new Tile(this, item.name, true, this);
                t.setTag("tv:" + item.url);
                t.setTitleArt();
                t.setOnClickListener(v -> open(PlayerActivity.channels(this, working, at), v));
                tiles.add(t);
            }
            fillRow(e.getValue(), tiles);
        }
    }

    private void fillFilms() {
        List<Tile> tiles = new ArrayList<>();
        for (Catalog.Item f : catalog.films) {
            Tile t = new Tile(this, f.name, true, this);
            t.setTag("film:" + f.url);
            t.setArt(getDrawable(R.drawable.ic_film), false, 0);
            t.setOnClickListener(v -> open(PlayerActivity.film(this, Uri.parse(f.url), f.name), v));
            art(t, f.poster, () -> {
                File saved = new File(getCacheDir(), "poster-" + Integer.toHexString(f.poster.hashCode()));
                Bitmap b = saved.exists() ? BitmapFactory.decodeFile(saved.getPath()) : null;
                if (b == null) {
                    byte[] data = Net.get(f.poster, 2_000_000, 15_000);
                    b = BitmapFactory.decodeByteArray(data, 0, data.length);
                    if (b == null) throw new java.io.IOException("Not a picture: " + f.poster);
                    java.nio.file.Files.write(saved.toPath(), data);
                }
                return new Cached(b, true, Art.accent(b));
            });
            tiles.add(t);
        }
        fillRow(films, tiles);
    }

    private void fillOnline() {
        List<Tile> tiles = new ArrayList<>();
        String search = "https://www.youtube.com/results?search_query=";
        String[][] sites = {
                {"Мосфильм", "https://www.youtube.com/user/mosfilm/videos"},
                {"Ленфильм", search + Uri.encode("Киностудия Ленфильм официальный канал фильм полностью")},
                {"Кыргызфильм", search + Uri.encode("Кыргызфильм кино толугу менен")},
                {"TRT на русском", search + Uri.encode("TRT на русском официальный канал")},
                {"Смотрим", "https://smotrim.ru/movies"},
                {"YouTube", "https://www.youtube.com/"},
        };
        for (String[] s : sites) {
            Tile t = new Tile(this, s[0], true, this);
            t.setTag("web:" + s[0]);
            t.setTitleArt();
            t.setOnClickListener(v -> openSite(s[1], v));
            tiles.add(t);
        }
        fillRow(online, tiles);
    }

    private void openSite(String url, View from) {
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

    private void fillSystem() {
        List<Tile> tiles = new ArrayList<>();
        TvInputManager inputs = (TvInputManager) getSystemService(TV_INPUT_SERVICE);
        if (inputs != null) {
            for (TvInputInfo i : inputs.getTvInputList()) {
                if (i.getType() != TvInputInfo.TYPE_HDMI || !i.isPassthroughInput()) continue;
                Intent view = new Intent(Intent.ACTION_VIEW,
                        TvContract.buildChannelUriForPassthroughInput(i.getId()));
                tiles.add(systemTile(String.valueOf(i.loadLabel(this)), R.drawable.ic_input,
                        "input:" + i.getId(), v -> open(view, v)));
            }
        }
        tiles.add(systemTile(getString(R.string.settings), R.drawable.ic_settings, "settings",
                v -> open(new Intent(Settings.ACTION_SETTINGS), v)));
        tiles.add(systemTile(getString(R.string.next_photo), R.drawable.ic_photo, "photo", v -> {
            scene.nextPhoto();
            focusFirst();
        }));
        List<ResolveInfo> homes = Apps.otherHomes(this);
        if (!homes.isEmpty()) {
            ResolveInfo stock = homes.get(0);
            tiles.add(systemTile(getString(R.string.stock_home), R.drawable.ic_home, "stock", v -> {
                GuardService.allowStock = true;
                open(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                        .setClassName(stock.activityInfo.packageName, stock.activityInfo.name), v);
            }));
        }
        if (!apps.hidden().isEmpty()) {
            tiles.add(systemTile(getString(R.string.show_hidden), R.drawable.ic_show, "hidden", v -> {
                apps.setHidden(new java.util.HashSet<>());
                fillApps();
                fillSystem();
            }));
        }
        fillRow(system, tiles);
    }

    private Tile systemTile(String title, int icon, String tag, View.OnClickListener action) {
        Tile t = new Tile(this, title, true, this);
        t.setTag(tag);
        t.setArt(getDrawable(icon), false, 0);
        t.setOnClickListener(action);
        return t;
    }

    private Tile appTile(Apps.App a, String prefix) {
        Tile t = new Tile(this, a.label, false, this);
        t.setTag(prefix + a.pkg);
        t.setOnClickListener(v -> open(a.intent(), v));
        t.setOnLongClickListener(v -> {
            appMenu(a);
            return true;
        });
        art(t, a.pkg, () -> {
            PackageManager pm = getPackageManager();
            Drawable banner = a.info.activityInfo.loadBanner(pm);
            if (banner != null) {
                Bitmap b = Art.render(banner, px(Tile.WIDTH) * 5 / 4, px(Tile.HEIGHT) * 5 / 4);
                return new Cached(b, true, Art.accent(b));
            }
            int size = px(56);
            Bitmap b = Art.render(a.info.loadIcon(pm), size, size);
            return new Cached(b, false, Art.accent(b));
        });
        return t;
    }

    private Tile movieTile(File f) {
        Tile t = new Tile(this, Movies.title(f), true, this);
        t.setTag("file:" + f.getPath());
        t.setArt(getDrawable(R.drawable.ic_film), false, 0);
        t.setOnClickListener(v -> open(PlayerActivity.film(this, Uri.fromFile(f), Movies.title(f)), v));
        art(t, f.getPath() + f.lastModified(), () -> {
            Bitmap b = ThumbnailUtils.createVideoThumbnail(f, new Size(px(Tile.WIDTH), px(Tile.HEIGHT)), null);
            Bitmap soft = b.getConfig() == Bitmap.Config.HARDWARE ? b.copy(Bitmap.Config.ARGB_8888, false) : b;
            return new Cached(soft, true, Art.accent(soft));
        });
        return t;
    }

    private interface Loader {
        Cached load() throws Exception;
    }

    private void art(Tile t, String key, Loader loader) {
        Cached hit = ART.get(key);
        if (hit != null) {
            t.setArt(hit.bitmap, hit.fill, hit.accent);
            return;
        }
        io.execute(() -> {
            try {
                Cached c = loader.load();
                ART.put(key, c);
                onMain(() -> t.setArt(c.bitmap, c.fill, c.accent));
            } catch (Exception e) {
                // No artwork: the tile keeps its placeholder and title.
                Log.i(TAG, "No art for " + key + ": " + e);
            }
        });
    }

    // ---- actions -----------------------------------------------------------------------------

    private void open(Intent i, View from) {
        try {
            startActivity(i, from == null ? null : ActivityOptions.makeScaleUpAnimation(
                    from, 0, 0, from.getWidth(), px(Tile.HEIGHT)).toBundle());
        } catch (RuntimeException e) {
            GuardService.allowStock = false;
            Toast.makeText(this, R.string.cannot_open, Toast.LENGTH_SHORT).show();
        }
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
        focusBeforeMenu = root.findFocus();
        LinearLayout list = column();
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
        overlay.addView(list, new FrameLayout.LayoutParams(px(320),
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        menuPanel = list;
        list.setAlpha(0);
        list.setScaleX(0.94f);
        list.setScaleY(0.94f);
        list.animate().alpha(1).scaleX(1).scaleY(1).setDuration(420).setInterpolator(SETTLE);
        page.animate().alpha(0).setDuration(220);
        page.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
        first.requestFocus();
    }

    private void closeMenu() {
        if (menuPanel == null) return;
        menuPanel = null;
        page.setDescendantFocusability(ViewGroup.FOCUS_AFTER_DESCENDANTS);
        page.animate().alpha(1).setDuration(320);
        if (focusBeforeMenu == null || !focusBeforeMenu.isAttachedToWindow() || !focusBeforeMenu.requestFocus()) {
            focusFirst();
        }
        focusBeforeMenu = null;
        overlay.removeAllViews();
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
