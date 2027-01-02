#version 300 es
uniform vec4 uRect; // centre, half size, in pixels from the top left
uniform vec2 uSize;
uniform float uMargin;
out vec2 vLocal;
out vec2 vPixel;
void main() {
    vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
    vLocal = c * (uRect.zw + uMargin);
    vPixel = uRect.xy + vLocal;
    gl_Position = vec4(vPixel.x / uSize.x * 2.0 - 1.0, 1.0 - vPixel.y / uSize.y * 2.0, 0.0, 1.0);
}
