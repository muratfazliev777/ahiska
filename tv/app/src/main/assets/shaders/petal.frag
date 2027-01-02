#version 300 es
precision mediump float;
uniform vec4 uTint;
in vec2 vP;
out vec4 color;
void main() {
    // A tulip petal: round at the base, drawn to a point at the tip.
    float y = vP.y * 0.5 + 0.5;
    float half_ = 0.62 * sqrt(max(y, 0.0)) * pow(max(1.0 - y, 0.0), 0.38) * 1.55;
    float d = half_ - abs(vP.x);
    float a = smoothstep(0.0, 0.16, d);
    vec3 c = mix(uTint.rgb * 0.62, min(uTint.rgb * 1.30, 1.0), y * 0.7 + 0.3 * (1.0 - abs(vP.x)));
    color = vec4(c, a * uTint.a);
}
