package com.aura.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;

/** The way home: an open view of Turkey and the time in glass. Left and right travel on. */
final class HomeWorld extends World {
    static final float CLOCK_Y = 176;

    interface Traveller {
        void travel(int step);
    }

    private final Traveller traveller;
    private final Ink date, city, place, credit;
    private String today = "", weather = "";
    private Photos.Photo photo, next;
    private float change = 1;

    HomeWorld(Context c, Host host, Traveller traveller) {
        super(c, host);
        this.traveller = traveller;
        date = new Ink(c, R.font.inter_semibold, 20, 0.5f).align(Paint.Align.CENTER);
        city = new Ink(c, R.font.inter_display, 30, 0.6f);
        place = new Ink(c, R.font.inter_regular, 14, 0.7f);
        credit = new Ink(c, R.font.inter_regular, 8.5f, 0.7f);
    }

    void date(String text) {
        today = text;
        invalidate();
    }

    void weather(String text) {
        weather = text;
        invalidate();
    }

    void photo(Photos.Photo p) {
        next = p;
        change = photo == null ? 0.5f : 0;
        if (photo == null) photo = p;
        host.wake();
    }

    @Override
    float depth() {
        return 0;
    }

    @Override
    boolean move(int direction) {
        if (direction == DOWN) return false;
        if (direction != UP) traveller.travel(direction);
        return true;
    }

    @Override
    boolean step(float dt) {
        boolean busy = super.step(dt);
        if (change < 1) {
            change = Math.min(1, change + dt / 1.1f);
            if (change >= 0.5f) photo = next;
            busy = true;
        }
        if (busy) invalidate();
        return busy;
    }

    @Override
    protected void onDraw(Canvas c) {
        float cx = getWidth() / 2f;
        String line = today + (weather.isEmpty() ? "" : "   ·   " + weather);
        date.draw(c, line, cx, dp(70), 0.96f);
        if (photo == null) return;
        // Words leave to the left and the new ones settle in from the right.
        float t = change < 0.5f ? 1 - change * 2 : (change - 0.5f) * 2;
        float ease = change < 0.5f ? t : 1 - (1 - t) * (1 - t) * (1 - t);
        float x = dp(50) + dp(18) * (1 - ease) * (change < 0.5f ? -1 : 1);
        String arrows = lit.value > 0.5f ? "‹  " + photo.city + "  ›" : photo.city;
        city.draw(c, arrows, x, dp(410), ease);
        place.draw(c, photo.place, x, dp(432), ease * 0.92f, dp(380));
        credit.draw(c, getContext().getString(R.string.photo_credit, photo.credit), x, dp(448), ease * 0.62f, dp(380));
    }
}
