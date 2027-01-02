uniform vec4 uRect;
uniform vec4 uGlass; // radius, glow (focus), opacity, lens width
uniform float uMargin;
in vec2 vLocal;
in vec2 vPixel;
out vec4 color;

float box(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
    float r = uGlass.x, glow = uGlass.y, lens = uGlass.w;
    float d = box(vLocal, uRect.zw, r);
    float inside = clamp(0.5 - d, 0.0, 1.0);
    float drop = box(vLocal - vec2(0.0, 10.0 + 8.0 * glow), uRect.zw, r);
    float shadow = exp(-max(drop, 0.0) / (16.0 + 12.0 * glow)) * (0.26 + 0.20 * glow);
    // Gone before the edge of the quad, which would otherwise show as a straight line.
    shadow *= 1.0 - smoothstep(0.35, 1.0, max(d, 0.0) / uMargin);
    if (inside <= 0.0) {
        color = vec4(0.0, 0.0, 0.0, shadow * uGlass.z);
        return;
    }
    vec2 e = vec2(1.0, 0.0);
    vec2 n = normalize(vec2(box(vLocal + e.xy, uRect.zw, r) - box(vLocal - e.xy, uRect.zw, r),
                            box(vLocal + e.yx, uRect.zw, r) - box(vLocal - e.yx, uRect.zw, r)) + 1e-5);
    // A convex rim: light bends hardest right at the edge and not at all in the middle.
    float t = clamp(1.0 + d / lens, 0.0, 1.0);
    float bend = 1.0 - sqrt(max(1.0 - t * t, 0.0));
    vec2 shift = -n * bend * lens * 1.9;
    float blur = mix(0.92, 0.55, t * t) * (1.0 - 0.55 * glow);
    vec2 uv = vPixel / uSize;
    vec3 c;
    if (t > 0.0) {
        c = vec3(photo(uv + shift * 0.90 / uSize, blur).r,
                 photo(uv + shift / uSize, blur).g,
                 photo(uv + shift * 1.10 / uSize, blur).b);
    } else {
        c = photo(uv, blur);
    }
    float grey = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(grey), c, 1.35);
    // A broadcast can be as bright as it likes; the names on the dial still have to read.
    c *= 1.0 - 0.34 * uLive;
    c = c * (0.78 + 0.28 * glow) + 0.050 + 0.055 * glow;

    // Two soft highlights that wander slowly round the rim, as if the light were moving.
    float a = uTime * 0.22 + vPixel.x / uSize.x * 1.2;
    float facing = dot(n, normalize(vec2(-0.62 + 0.25 * sin(a), -0.78)));
    float rim = smoothstep(-2.6, -0.6, d);
    float spec = pow(max(facing, 0.0), 2.5) + 0.55 * pow(max(-facing, 0.0), 3.5);
    c += rim * (0.10 + spec * (0.55 + 0.30 * glow));
    c += smoothstep(-lens, 0.0, d) * spec * 0.10;
    c += 0.07 * (1.0 - smoothstep(-1.0, 0.2, vLocal.y / uRect.w));
    color = mix(vec4(0.0, 0.0, 0.0, shadow), vec4(c, 1.0), inside);
    color.a *= uGlass.z;
}
