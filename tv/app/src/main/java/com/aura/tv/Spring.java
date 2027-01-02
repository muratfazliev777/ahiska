package com.aura.tv;

/** A damped spring, stepped in small slices so that it stays stable on a slow frame. */
final class Spring {
    private static final float SLICE = 1 / 240f;
    float value, target;
    private float velocity;

    void snap(float v) {
        value = target = v;
        velocity = 0;
    }

    /** @param damping 1 settles without overshoot, lower values bounce. */
    void step(float seconds, float stiffness, float damping) {
        float drag = 2 * damping * (float) Math.sqrt(stiffness);
        for (float left = Math.min(seconds, 0.1f); left > 0; left -= SLICE) {
            float dt = Math.min(left, SLICE);
            velocity += ((target - value) * stiffness - velocity * drag) * dt;
            value += velocity * dt;
        }
    }

    boolean resting(float tolerance) {
        return Math.abs(target - value) < tolerance && Math.abs(velocity) < tolerance * 10;
    }
}
