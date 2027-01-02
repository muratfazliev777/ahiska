in vec2 vUv;
out vec4 color;
void main() {
    vec3 c = photo(vUv, uDepth * 0.92 * (1.0 - uLive));
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    color = vec4(c + grain / 255.0, 1.0);
}
