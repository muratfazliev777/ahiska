package com.aura.tv;

/** One piece of glass for a single frame, in screen pixels. */
final class Glass {
    float cx, cy, halfW, halfH, radius, lens, glow, alpha;

    void set(float cx, float cy, float halfW, float halfH, float radius, float lens, float glow, float alpha) {
        this.cx = cx;
        this.cy = cy;
        this.halfW = halfW;
        this.halfH = halfH;
        this.radius = radius;
        this.lens = lens;
        this.glow = glow;
        this.alpha = alpha;
    }

    void copy(Glass g) {
        set(g.cx, g.cy, g.halfW, g.halfH, g.radius, g.lens, g.glow, g.alpha);
    }
}
