#version 300 es
uniform vec4 uBird; // centre (pixels), wingspan (pixels), heading
uniform vec2 uFlap; // wing angle, bank
uniform vec2 uSize;
out float vEdge;
out float vSpan;
void main() {
    // A ribbon from wing tip to wing tip, two vertices per step.
    float s = float(gl_VertexID >> 1) / 16.0 * 2.0 - 1.0;
    float side = float(gl_VertexID & 1) * 2.0 - 1.0;
    float a = abs(s);
    float lift = uFlap.x * (sin(a * 2.1) * 0.42 - a * a * 0.16);
    float thick = mix(0.075, 0.006, pow(a, 0.85)) + 0.040 * exp(-a * a * 130.0);
    vec2 p = vec2(s * (1.0 - 0.12 * abs(uFlap.x)), -lift + side * thick - a * 0.05 + 0.06 * smoothstep(0.45, 1.0, a));
    float c = cos(uFlap.y), q = sin(uFlap.y);
    p = vec2(c * p.x - q * p.y, q * p.x + c * p.y);
    p.x *= uBird.w;
    vec2 px = uBird.xy + p * uBird.z * 0.5;
    vEdge = side;
    vSpan = a;
    gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, 0.0, 1.0);
}
