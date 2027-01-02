package com.aura.tv;

/** Collects, for one frame, every piece of glass on screen and the lens over the chosen item. */
final class Panes {
    final Glass[] panes = new Glass[64];
    int count;
    final Glass lens = new Glass();
    /** Changes when the lens belongs to another item, which is when it should flow rather than jump. */
    int lensOwner;

    Panes() {
        for (int i = 0; i < panes.length; i++) panes[i] = new Glass();
    }

    void clear() {
        count = 0;
        lens.alpha = 0;
    }

    void add(float cx, float cy, float halfW, float halfH, float radius, float rim, float glow, float alpha) {
        if (count == panes.length || alpha < 0.01f) return;
        panes[count++].set(cx, cy, halfW, halfH, radius, rim, glow, alpha);
    }

    void focus(Object owner, float cx, float cy, float halfW, float halfH, float radius, float rim, float alpha) {
        lensOwner = System.identityHashCode(owner) | 1;
        lens.set(cx, cy, halfW, halfH, radius, rim, 1, alpha);
    }
}
