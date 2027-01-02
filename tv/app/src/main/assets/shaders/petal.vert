#version 300 es
uniform vec4 uPetal; // centre (pixels), size, turn
uniform vec2 uTumble; // apparent width, unused
uniform vec2 uSize;
out vec2 vP;
void main() {
    vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
    vec2 p = vP * vec2(uTumble.x, 1.0) * uPetal.z;
    float c = cos(uPetal.w), s = sin(uPetal.w);
    vec2 px = uPetal.xy + vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, 0.0, 1.0);
}
