package com.aura.tv;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.media.ThumbnailUtils;
import android.media.tv.TvContract;
import android.media.tv.TvInputInfo;
import android.media.tv.TvInputManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.LruCache;
import android.util.Size;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class HomeActivity extends Activity {
    private static final int COLUMNS = 6;
    private static final int GAP = 16;
    private static final int SIDE = 50;
    private static final int TILE_ROW_GAP = 14;

    /** Decoded tile art survives a rebuild, so returning home never flashes. */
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

    private static final LruCache<String, Cached> ART = new LruCache<String, Cached>(24 * 1024) {
        @Override
        protected int sizeOf(String key, Cached value) {
            return value.bitmap.getByteCount() / 1024;
        }
    };

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newFixedThreadPool(2);
    private final ExecutorService scanner = Executors.newSingleThreadExecutor();
    private Apps apps;
    private Backdrop backdrop;
    private ScrollView scroll;
    private LinearLayout content;
    private TextView heroTitle;
    private TextView date;
    private List<Apps.App> installed = new ArrayList<>();
    private List<File> movies = new ArrayList<>();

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
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        apps = new Apps(this);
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

        loadApps();
        if (!canReadFiles()) requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE}, 1);
    }

    private boolean canReadFiles() {
        return checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    /** Copied files send no broadcast, so look for new films every time the screen comes back. */
    @Override
    protected void onStart() {
        super.onStart();
        if (canReadFiles()) loadMovies();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) loadMovies();
    }

    @Override
    protected void onResume() {
        super.onResume();
        GuardService.allowStock = false;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        scroll.smoothScrollTo(0, 0);
        focusFirst();
    }

    @Override
    protected void onDestroy() {
        unregisterReceiver(packages);
        unregisterReceiver(storage);
        unregisterReceiver(ticks);
        io.shutdownNow();
        scanner.shutdownNow();
        super.onDestroy();
    }

    /** A home screen has nowhere to go back to: Back returns to the top instead. */
    @Override
    public void onBackPressed() {
        scroll.smoothScrollTo(0, 0);
        focusFirst();
    }

    private void loadApps() {
        io.execute(() -> {
            List<Apps.App> list = apps.load();
            main.post(() -> {
                installed = list;
                rebuild();
            });
        });
    }

    private void loadMovies() {
        scanner.execute(() -> {
            List<File> list = Movies.scan(this);
            main.post(() -> {
                if (list.equals(movies)) return;
                movies = list;
                rebuild();
            });
        });
    }

    // ---- layout ----------------------------------------------------------------------------

    private void buildFrame() {
        FrameLayout root = new FrameLayout(this);
        backdrop = new Backdrop(this);
        root.addView(backdrop, match());

        scroll = new ScrollView(this) {
            /** Keeps breathing room around the focused tile instead of pinning it to the edge. */
            @Override
            protected int computeScrollDeltaToGetChildRectOnScreen(Rect rect) {
                Rect roomy = new Rect(rect);
                roomy.inset(0, -px(32));
                return super.computeScrollDeltaToGetChildRectOnScreen(roomy);
            }
        };
        scroll.setVerticalScrollBarEnabled(false);
        scroll.setClipChildren(false);
        scroll.setFocusable(false);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setClipChildren(false);
        content.setClipToPadding(false);
        content.setPadding(0, 0, 0, px(36));
        scroll.addView(content, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(scroll, match());
        setContentView(root);
    }

    private void rebuild() {
        if (isDestroyed()) return;
        View focused = getCurrentFocus();
        Object focusedTag = focused == null ? null : focused.getTag();
        int y = scroll.getScrollY();
        content.removeAllViews();
        content.addView(hero());

        Map<String, Apps.App> byPkg = new HashMap<>();
        for (Apps.App a : installed) byPkg.put(a.pkg, a);
        List<String> favorites = apps.favorites(installed);
        Set<String> hidden = apps.hidden();

        List<View> dock = new ArrayList<>();
        for (String pkg : favorites) {
            Apps.App a = byPkg.get(pkg);
            if (a != null) dock.add(appTile(a, "dock:"));
        }
        if (!dock.isEmpty()) content.addView(dock(dock));

        List<View> films = new ArrayList<>();
        for (File f : movies) films.add(movieTile(f));
        addSection(R.string.movies, films);

        List<View> all = new ArrayList<>();
        for (Apps.App a : installed) if (!hidden.contains(a.pkg)) all.add(appTile(a, "app:"));
        addSection(R.string.apps, all);

        addSection(R.string.system, systemTiles(!hidden.isEmpty()));

        View again = focusedTag == null ? null : content.findViewWithTag(focusedTag);
        if (again != null) {
            again.requestFocus();
            scroll.post(() -> scroll.scrollTo(0, y));
        } else {
            focusFirst();
        }
    }

    private void focusFirst() {
        View first = content.findViewWithTag("first");
        if (first instanceof ViewGroup && first.requestFocus()) return;
        content.requestFocus();
    }

    private View hero() {
        FrameLayout hero = new FrameLayout(this);
        LinearLayout clock = new LinearLayout(this);
        clock.setOrientation(LinearLayout.VERTICAL);
        clock.setGravity(Gravity.END);
        clock.addView(clock());
        date = text("", 13, "sans-serif", 0.7f);
        date.setGravity(Gravity.END);
        showDate();
        clock.addView(date);
        FrameLayout.LayoutParams cp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
        cp.setMargins(0, px(28), px(SIDE), 0);
        hero.addView(clock, cp);

        LinearLayout names = new LinearLayout(this);
        names.setOrientation(LinearLayout.VERTICAL);
        heroTitle = text("", 42, "sans-serif-medium", 1f);
        heroTitle.setSingleLine(true);
        heroTitle.setEllipsize(TextUtils.TruncateAt.END);
        names.addView(heroTitle);
        names.addView(text(getString(R.string.hint), 13, "sans-serif", 0.6f));
        FrameLayout.LayoutParams np = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        np.setMargins(px(SIDE), 0, px(SIDE), px(30));
        hero.addView(names, np);
        hero.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, px(330)));
        return hero;
    }

    private View clock() {
        TextClock c = new TextClock(this);
        c.setFormat24Hour("HH:mm");
        c.setFormat12Hour("HH:mm");
        c.setGravity(Gravity.END);
        c.setTextColor(Color.WHITE);
        c.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 30);
        c.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        return c;
    }

    /** Always Russian, like the rest of the interface, whatever language the TV is set to. */
    private void showDate() {
        if (date != null) date.setText(new SimpleDateFormat("EEEE, d MMMM", new Locale("ru")).format(new Date()));
    }

    private View dock(List<View> tiles) {
        View grid = grid(tiles, 0);
        grid.setTag("first");
        FrameLayout panel = new FrameLayout(this);
        panel.setClipChildren(false);
        panel.setClipToPadding(false);
        GradientDrawable glass = new GradientDrawable();
        glass.setColor(0x24FFFFFF);
        glass.setCornerRadius(px(24));
        panel.setBackground(glass);
        panel.setPadding(px(18), px(18), px(18), px(6));
        panel.addView(grid);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(px(SIDE - 18), 0, px(SIDE - 18), 0);
        panel.setLayoutParams(lp);
        return panel;
    }

    private void addSection(int title, List<View> tiles) {
        if (tiles.isEmpty()) return;
        TextView heading = text(getString(title), 18, "sans-serif-medium", 0.9f);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(px(SIDE), px(28), 0, px(14));
        content.addView(heading, lp);
        content.addView(grid(tiles, SIDE));
    }

    private LinearLayout grid(List<View> tiles, int side) {
        LinearLayout grid = new LinearLayout(this);
        grid.setOrientation(LinearLayout.VERTICAL);
        grid.setClipChildren(false);
        grid.setClipToPadding(false);
        grid.setPadding(px(side), 0, px(side), 0);
        LinearLayout row = null;
        for (int i = 0; i < tiles.size(); i++) {
            if (i % COLUMNS == 0) {
                row = new LinearLayout(this);
                row.setClipChildren(false);
                LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, px(Tile.totalHeight()));
                if (i > 0) rp.topMargin = px(TILE_ROW_GAP);
                grid.addView(row, rp);
            }
            LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(
                    px(Tile.WIDTH), ViewGroup.LayoutParams.MATCH_PARENT);
            if (i % COLUMNS > 0) tp.leftMargin = px(GAP);
            row.addView(tiles.get(i), tp);
        }
        return grid;
    }

    private void focusedOn(Tile t) {
        heroTitle.setText(t.title);
        backdrop.setColor(t.accent);
    }

    // ---- tiles -----------------------------------------------------------------------------

    private Tile appTile(Apps.App a, String section) {
        Tile t = new Tile(this, a.label, this::focusedOn);
        t.setTag(section + a.pkg);
        t.setOnClickListener(v -> open(a.intent()));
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
        Tile t = new Tile(this, Movies.title(f), this::focusedOn);
        t.setTag("film:" + f.getPath());
        t.setArt(getDrawable(R.drawable.ic_film), false, 0xFF2E3350);
        t.setOnClickListener(v -> open(new Intent(this, PlayerActivity.class).setData(Uri.fromFile(f))));
        art(t, f.getPath(), () -> {
            Bitmap b = ThumbnailUtils.createVideoThumbnail(f, new Size(px(Tile.WIDTH), px(Tile.HEIGHT)), null);
            Bitmap soft = b.getConfig() == Bitmap.Config.HARDWARE ? b.copy(Bitmap.Config.ARGB_8888, false) : b;
            return new Cached(soft, true, Art.accent(soft));
        });
        return t;
    }

    private List<View> systemTiles(boolean anyHidden) {
        List<View> tiles = new ArrayList<>();
        TvInputManager inputs = (TvInputManager) getSystemService(TV_INPUT_SERVICE);
        if (inputs != null) {
            for (TvInputInfo i : inputs.getTvInputList()) {
                if (i.getType() != TvInputInfo.TYPE_HDMI || !i.isPassthroughInput()) continue;
                Intent view = new Intent(Intent.ACTION_VIEW,
                        TvContract.buildChannelUriForPassthroughInput(i.getId()));
                tiles.add(systemTile(String.valueOf(i.loadLabel(this)), R.drawable.ic_input, 0xFF20566B,
                        "input:" + i.getId(), () -> open(view)));
            }
        }
        tiles.add(systemTile(getString(R.string.settings), R.drawable.ic_settings, 0xFF4A4D57,
                "settings", () -> open(new Intent(Settings.ACTION_SETTINGS))));
        List<ResolveInfo> homes = Apps.otherHomes(this);
        if (!homes.isEmpty()) {
            ResolveInfo stock = homes.get(0);
            tiles.add(systemTile(getString(R.string.stock_home), R.drawable.ic_home, 0xFF6B4A20, "stock", () -> {
                GuardService.allowStock = true;
                open(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                        .setClassName(stock.activityInfo.packageName, stock.activityInfo.name));
            }));
        }
        if (anyHidden) {
            tiles.add(systemTile(getString(R.string.show_hidden), R.drawable.ic_home, 0xFF3F4A5E, "hidden", () -> {
                Set<String> none = apps.hidden();
                none.clear();
                apps.setHidden(none);
                rebuild();
            }));
        }
        return tiles;
    }

    private Tile systemTile(String title, int icon, int color, String tag, Runnable action) {
        Tile t = new Tile(this, title, this::focusedOn);
        t.setTag(tag);
        t.setArt(getDrawable(icon), false, color);
        t.setOnClickListener(v -> action.run());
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
                main.post(() -> t.setArt(c.bitmap, c.fill, c.accent));
            } catch (Exception e) {
                // No artwork: the tile keeps its placeholder and title.
            }
        });
    }

    // ---- actions ---------------------------------------------------------------------------

    private void open(Intent i) {
        try {
            startActivity(i);
        } catch (RuntimeException e) {
            GuardService.allowStock = false;
            Toast.makeText(this, R.string.cannot_open, Toast.LENGTH_SHORT).show();
        }
    }

    private void appMenu(Apps.App a) {
        List<String> favorites = apps.favorites(installed);
        boolean favorite = favorites.contains(a.pkg);
        List<String> names = new ArrayList<>();
        List<Runnable> actions = new ArrayList<>();
        add(names, actions, R.string.open, () -> open(a.intent()));
        add(names, actions, favorite ? R.string.remove_favorite : R.string.add_favorite, () -> {
            if (!favorites.remove(a.pkg)) favorites.add(a.pkg);
            apps.setFavorites(favorites);
            rebuild();
        });
        if (favorite && favorites.indexOf(a.pkg) > 0) {
            add(names, actions, R.string.move_first, () -> {
                favorites.remove(a.pkg);
                favorites.add(0, a.pkg);
                apps.setFavorites(favorites);
                rebuild();
            });
        }
        add(names, actions, R.string.hide, () -> {
            Set<String> hidden = apps.hidden();
            hidden.add(a.pkg);
            favorites.remove(a.pkg);
            apps.setFavorites(favorites);
            apps.setHidden(hidden);
            rebuild();
        });
        Uri uri = Uri.fromParts("package", a.pkg, null);
        add(names, actions, R.string.app_info,
                () -> open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri)));
        if (!a.system) {
            add(names, actions, R.string.uninstall, () -> open(new Intent(Intent.ACTION_DELETE, uri)));
        }
        new AlertDialog.Builder(this, R.style.AuraMenu)
                .setTitle(a.label)
                .setItems(names.toArray(new String[0]), (d, which) -> actions.get(which).run())
                .show();
    }

    private void add(List<String> names, List<Runnable> actions, int name, Runnable action) {
        names.add(getString(name));
        actions.add(action);
    }

    @Override
    public boolean onKeyUp(int key, KeyEvent e) {
        View focused = getCurrentFocus();
        if (key == KeyEvent.KEYCODE_MENU && focused != null) return focused.performLongClick();
        return super.onKeyUp(key, e);
    }

    // ---- helpers ---------------------------------------------------------------------------

    private TextView text(String s, int size, String font, float alpha) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(Color.WHITE);
        t.setAlpha(alpha);
        t.setTextSize(TypedValue.COMPLEX_UNIT_DIP, size);
        t.setTypeface(Typeface.create(font, Typeface.NORMAL));
        return t;
    }

    private static FrameLayout.LayoutParams match() {
        return new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private int px(float dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }
}
