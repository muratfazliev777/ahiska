#version 300 es
precision highp float;
uniform sampler2D uVideo;
in vec2 vUv;
out vec4 color;
void main() {
    vec3 c = vec3(0.0);
    for (int y = -3; y <= 3; y++)
        for (int x = -3; x <= 3; x++) c += texture(uVideo, vec2(vUv.x, 1.0 - vUv.y) + vec2(x, y) * vec2(0.011, 0.019)).rgb;
    color = vec4(c / 49.0, 1.0);
}
