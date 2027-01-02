#version 300 es
precision highp float;

// Shared by every program: the living photograph everything else floats on.
uniform sampler2D uPhotoA, uPhotoB, uSoftA, uSoftB, uNoise;
uniform vec4 uViewA, uViewB;   // xy = offset, zw = scale of the slow camera move
uniform vec2 uWaterA, uWaterB; // x = waterline (0..1 from the top), y = strength
uniform vec2 uMistA, uMistB;   // x = height where mist gathers, y = strength
uniform float uMix, uTime, uDepth;
uniform vec2 uSize;
uniform sampler2D uLivePic, uLiveSoft; // the channel being tuned to, once it has a picture
uniform float uLive;
uniform vec4 uTint;            // light cast by whatever is on stage: colour, strength

vec3 one(sampler2D sharp, sampler2D soft, vec4 view, vec2 water, vec2 mist, vec2 uv, float blur) {
    vec2 p = uv * view.zw + view.xy;
    float sea = water.y * smoothstep(water.x, water.x + 0.06, p.y);
    if (sea > 0.0) {
        float far = 1.0 - clamp((p.y - water.x) / (1.001 - water.x), 0.0, 1.0);
        vec2 n = texture(uNoise, vec2(p.x * 3.0 + uTime * 0.010, p.y * mix(9.0, 26.0, far) - uTime * 0.030)).rg
               + texture(uNoise, vec2(p.x * 5.0 - uTime * 0.014, p.y * mix(14.0, 38.0, far) - uTime * 0.022)).rg - 1.0;
        p += n * sea * vec2(0.0035, 0.0050) * (1.15 - far * 0.7);
    }
    vec3 c = mix(texture(sharp, p).rgb, texture(soft, p).rgb, blur);
    if (mist.y > 0.0) {
        float a = texture(uNoise, vec2(uv.x * 0.55 + uTime * 0.0045, uv.y * 0.8)).b;
        float b = texture(uNoise, vec2(uv.x * 0.9 - uTime * 0.0030, uv.y * 1.4 + 0.3)).b;
        float band = exp(-pow((uv.y - mist.x) * 3.4, 2.0));
        c = mix(c, vec3(0.90, 0.94, 0.97), smoothstep(0.38, 0.95, a * 0.6 + b * 0.55) * band * mist.y);
    }
    return c;
}

vec3 still(vec2 uv, float blur) {
    vec3 c;
    if (uMix <= 0.0) c = one(uPhotoA, uSoftA, uViewA, uWaterA, uMistA, uv, blur);
    else if (uMix >= 1.0) c = one(uPhotoB, uSoftB, uViewB, uWaterB, uMistB, uv, blur);
    else c = mix(one(uPhotoA, uSoftA, uViewA, uWaterA, uMistA, uv, blur),
                 one(uPhotoB, uSoftB, uViewB, uWaterB, uMistB, uv, blur), uMix);
    // In the open the photograph is left almost as it was taken; behind a stage the lights go down.
    float shade = 1.0 - 0.30 * smoothstep(0.55, 1.0, uv.y);
    c = max(mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.0 + 0.45 * uDepth), 0.0);
    c *= mix(shade, 0.34 - 0.16 * uv.y, uDepth);
    vec2 q = (uv - vec2(0.5, 0.42)) * vec2(1.25, 1.5);
    return c + uTint.rgb * uTint.a * exp(-dot(q, q) * 5.5);
}

vec3 photo(vec2 uv, float blur) {
    if (uLive <= 0.0) return still(uv, blur);
    vec3 v = mix(texture(uLivePic, uv).rgb, texture(uLiveSoft, uv).rgb, blur);
    v *= 1.0 - 0.55 * smoothstep(0.45, 1.0, uv.y);
    return uLive >= 1.0 ? v : mix(still(uv, blur), v, uLive);
}
