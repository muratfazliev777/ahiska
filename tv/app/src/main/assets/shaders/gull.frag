#version 300 es
precision mediump float;
uniform vec4 uTint;
in float vEdge;
in float vSpan;
out vec4 color;
void main() {
    float soft = 1.0 - smoothstep(0.55, 1.0, abs(vEdge));
    // Sunlit above, shaded below, with the dark wing tips of a Bosphorus gull.
    vec3 c = uTint.rgb * mix(1.0, 0.70, smoothstep(-0.2, 0.9, vEdge));
    c = mix(c, vec3(0.16, 0.17, 0.20), smoothstep(0.82, 0.94, vSpan));
    color = vec4(c, uTint.a * soft);
}
