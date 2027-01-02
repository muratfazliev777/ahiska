#version 300 es
#extension GL_OES_EGL_image_external_essl3 : require
precision highp float;
uniform samplerExternalOES uVideo;
uniform mat4 uTurn;
in vec2 vUv;
out vec4 color;
void main() {
    // vUv counts from the top; the picture is stored top row first, like the photographs.
    color = vec4(texture(uVideo, (uTurn * vec4(vUv.x, vUv.y, 0.0, 1.0)).xy).rgb, 1.0);
}
