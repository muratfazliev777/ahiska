uniform vec4 uRect;
uniform sampler2D uFaceA, uFaceB; // distances to the edge in pixels, negative inside: exact and smoothed
uniform float uMorph, uAlpha, uLens;
in vec2 vLocal;
in vec2 vPixel;
out vec4 color;

// Blending two distance fields makes one shape flow into the other like a liquid.
vec2 face(vec2 p) {
    vec2 q = p / uRect.zw * 0.5 + 0.5;
    return mix(texture(uFaceA, q).rg, texture(uFaceB, q).rg, uMorph);
}

void main() {
    vec2 f = face(vLocal);
    float d = f.x;
    float inside = clamp(0.5 - d, 0.0, 1.0);
    float drop = face(vLocal - vec2(0.0, 9.0)).x;
    float shadow = exp(-max(drop, 0.0) / 20.0) * 0.40;
    shadow *= 1.0 - smoothstep(0.80, 1.0, max(abs(vLocal.x) / uRect.z, abs(vLocal.y) / uRect.w));
    if (inside <= 0.0) {
        color = vec4(0.0, 0.0, 0.0, shadow * uAlpha);
        return;
    }
    vec2 e = vec2(2.5, 0.0);
    vec2 n = vec2(face(vLocal + e.xy).y - face(vLocal - e.xy).y, face(vLocal + e.yx).y - face(vLocal - e.yx).y) / 5.0;
    // Along the middle of a stroke the surface is flat and bends nothing.
    float slope = min(length(n), 1.0);
    n /= max(length(n), 0.35);
    float t = clamp(1.0 + min(d, f.y * 0.5 + d * 0.5) / uLens, 0.0, 1.0) * slope;
    float bend = 1.0 - sqrt(max(1.0 - t * t, 0.0));
    vec2 shift = -n * bend * uLens * 2.6;
    vec2 uv = vPixel / uSize;
    float blur = 0.30 * (1.0 - t);
    vec3 c = vec3(photo(uv + shift * 0.86 / uSize, blur).r,
                  photo(uv + shift / uSize, blur).g,
                  photo(uv + shift * 1.14 / uSize, blur).b);
    float grey = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(grey), c, 1.25);
    // Milky in the body so that the time reads across a room, clear towards the rim.
    // Against a bright sky it holds back instead, or glass would turn into white paint.
    float glare = smoothstep(0.45, 0.90, grey);
    c = mix(c * (1.0 - 0.26 * glare), vec3(1.0), (0.42 - 0.24 * t) * (1.0 - 0.72 * glare)) + 0.05 * (1.0 - glare);
    float a = uTime * 0.22 + vPixel.x / uSize.x * 1.6;
    float facing = dot(n, normalize(vec2(-0.55 + 0.35 * sin(a), -0.80)));
    float rim = smoothstep(-3.4, -0.6, d);
    float spec = pow(max(facing, 0.0), 2.0) + 0.60 * pow(max(-facing, 0.0), 3.0);
    c += rim * (0.12 + spec * 0.85) + smoothstep(-uLens, 0.0, d) * spec * 0.20;
    color = mix(vec4(0.0, 0.0, 0.0, shadow), vec4(c, 1.0), inside);
    color.a *= uAlpha;
}
