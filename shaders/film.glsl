// Singularity, the film. The same valley as the home page (see world.glsl for where the
// terrain and sky come from: Shader Skills by gokayfem, MIT), with the extra controls a film
// needs. Every frame is a pure function of these uniforms, which film.js keys to the clock.
//
//   uCam      camera offset in km (x, lift, z); uPitch tilts it
//   uLit      fraction of the valley lights that are on
//   uWorld    0 black, 1 the world
//   uSpark    the first light, before there is a world; uBeat its heartbeat
//   uScan     how far (km) the scan has reached; uMachine 1 shows scanned ground as the machine sees it
//   uCold     drains the colour
//   uHole     xy centre (screen, y-normalised), z radius, w glow
//   uStars    star brightness
//   uSparkAt  xy: where the single light sits (screen, y-normalised), z: its size

uniform vec3 uSunDir;
uniform float uHeading;
uniform int uView;
uniform vec3 uCam;
uniform float uPitch;
uniform float uLit;
uniform float uWorld;
uniform float uSpark;
uniform float uBeat;
uniform float uScan;
uniform float uMachine;
uniform float uCold;
uniform vec4 uHole;
uniform float uStars;
uniform vec3 uSparkAt;   // xy: where the single light sits on screen, z: its size

// ---- art controls ----
const float SUN_INTENSITY = 20.0;
const float TERRAIN_SCALE = 0.32;    // horizontal frequency: smaller = broader mountains
const float TERRAIN_HEIGHT = 2.0;    // vertical scale in km
const float SNOW_LINE = 1.05;        // km
const float EXPOSURE = 1.4;
const vec2  CAMERA_XZ = vec2(-3.0, 4.0);
const float VALLEY = 0.30;           // km: lights live below this
const float LIGHT_GRID = 26.0;       // possible lights per km
const float LIGHT_SIZE = 0.0035;     // km
const vec3  LIGHT_COLOR = vec3(1.0, 0.56, 0.22);

vec3 SUN_DIR;
float FOCAL;
float ADAPT;                         // exposure gain for the current light level
float NIGHT;                         // 0 by day, 1 once the sun is well down

float terrainHeight(vec2 xz) { return TERRAIN_HEIGHT * erodedFbm(xz * TERRAIN_SCALE, 9); }

vec2 map(vec3 p) {
    // p.y - h(xz) is not a distance on slopes. Scaling by 0.45 keeps the march safe for slopes up to about 63 degrees.
    return vec2(0.45 * (p.y - terrainHeight(p.xz)), 1.0);
}

// Transmittance from a point at heightKm toward dir, through the atmosphere (colors the sunlight).
vec3 sunTransmittance(float heightKm, vec3 dir) {
    vec3 ro = vec3(0.0, ATMOSPHERE_GROUND_KM + heightKm, 0.0);
    if (iSphere(ro, dir, vec3(0.0), ATMOSPHERE_GROUND_KM).x > 0.0) return vec3(0.0);
    float tl = iSphere(ro, dir, vec3(0.0), ATMOSPHERE_TOP_KM).y;
    vec3 depth = vec3(0.0);
    for (int i = 0; i < 12; i++) {
        vec3 q = ro + dir * ((float(i) + 0.5) * tl / 12.0);
        depth += atmosphereExtinction(atmosphereDensity(length(q) - ATMOSPHERE_GROUND_KM)) * tl / 12.0;
    }
    return exp(-depth);
}


// Slow, soft noise for weather. Roughly -1..1.
float drift(vec2 p) {
    float a = 0.5, sum = 0.0;
    for (int i = 0; i < 4; i++) { sum += a * gradientNoise(p); p = p * 2.03 + 17.0; a *= 0.5; }
    return sum;
}

// High, thin cloud drifting across the sky. Returns cover 0..1.
float cloudCover(vec3 rd) {
    vec2 q = rd.xz / (rd.y + 0.12) * 0.9 + vec2(0.012, 0.004) * iTime;
    float c = smoothstep(0.05, 0.55, drift(q) + 0.12 * drift(q * 3.1));
    return c * smoothstep(0.015, 0.22, rd.y) * 0.75;
}

// Sky radiance, with a faint airglow so the night is dark blue instead of black.
vec3 skyColor(vec3 rd, float heightKm) {
    vec3 sky = atmosphereSky(rd, SUN_DIR, heightKm, SUN_INTENSITY);
    float low = pow(1.0 - clamp(rd.y, 0.0, 1.0), 5.0);
    return sky + NIGHT * vec3(0.00030, 0.00058, 0.0013) * (1.0 + 2.5 * low);
}

float stars(vec3 rd) {
    vec2 sp = rd.xz / (abs(rd.y) + 0.4) * 70.0;
    vec2 cell = floor(sp);
    vec2 off = fract(sp) - 0.5 - 0.6 * (hash22(cell) - 0.5);
    return step(0.93, hash12(cell + 17.0)) * exp(-dot(off, off) * 260.0) * (0.3 + 0.7 * hash12(cell + 5.0));
}

// Lights on the valley floor. Returns (brightness, id of the brightest light).
vec2 valleyLights(vec3 p, vec3 n, float footprint, float reach) {
    float settled = smoothstep(0.70, 0.90, n.y) * (1.0 - smoothstep(VALLEY - 0.08, VALLEY + 0.08, p.y));
    if (settled <= 0.0) return vec2(0.0);
    vec2 g = p.xz * LIGHT_GRID;
    float r = max(LIGHT_SIZE, footprint * reach);
    float sum = 0.0, best = 0.0, id = 0.0;
    for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
        vec2 c = floor(g) + vec2(float(i), float(j));
        // villages: most of the valley is empty, some blocks are busy
        float village = hash12(floor(c / 7.0) + 40.0);
        if (hash12(c + 3.1) > 0.05 + 0.6 * village * village * village) continue;
        if (hash12(c + 55.0) > uLit) continue;
        vec2 lp = c + 0.2 + 0.6 * hash22(c);
        float d = length(g - lp) / LIGHT_GRID;
        float b = exp(-d * d / (r * r)) * (LIGHT_SIZE / r) * (0.45 + 0.55 * hash12(c + 9.0));
        sum += b;
        if (b > best) { best = b; id = hash12(c + 21.0); }
    }
    return vec2(sum * settled, id);
}

vec4 render(vec2 fragCoord) {
    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;
    SUN_DIR = normalize(uSunDir);
    FOCAL = iResolution.x < iResolution.y ? 1.15 : 1.7;
    float el = asin(clamp(SUN_DIR.y, -1.0, 1.0));
    ADAPT = mix(30.0, 0.78, pow(smoothstep(-0.15, 0.05, el), 0.6));
    NIGHT = 1.0 - smoothstep(-0.20, -0.04, el);

    vec3 ro = vec3(CAMERA_XZ.x + uCam.x, 0.0, CAMERA_XZ.y + uCam.z);
    ro.y = terrainHeight(CAMERA_XZ) + uCam.y;
    vec3 ta = ro + vec3(sin(uHeading), uPitch, -cos(uHeading));
    mat3 cam = cameraMatrix(ro, ta, 0.0);
    vec3 rd = cameraRay(cam, uv, FOCAL);

    vec3 sunColor = SUN_INTENSITY * 0.12 * sunTransmittance(ro.y, SUN_DIR);
    vec3 hit = raymarch(ro, rd, 0.01, 40.0, 1.0);
    if (hit.x < 0.0) {
        if (uView == 9) return vec4(0.0);
        vec3 sky = skyColor(rd, ro.y) + sunColor * 40.0 * sunDisk(rd, SUN_DIR, 0.012, 2.0 / (iResolution.y * FOCAL));
        float dark = 1.0 - smoothstep(-0.13, 0.0, el);
        float cover = cloudCover(rd);
        float toSun = pow(max(dot(rd, SUN_DIR), 0.0), 6.0);
        vec3 cloud = skyColor(vec3(rd.x, 0.9, rd.z), ro.y) * 1.35 + sunColor * (0.05 + 0.55 * toSun);
        sky = mix(sky, cloud, cover);
        dark *= 1.0 - cover;
        sky += vec3(0.85, 0.92, 1.0) * stars(rd) * uStars * dark * smoothstep(0.0, 0.25, rd.y) * 0.9 / (EXPOSURE * ADAPT);
        sky *= 1.0 - 0.75 * uMachine * smoothstep(24.0, 36.0, uScan);
        return vec4(sky, 1.0);
    }

    float t = hit.x;
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p, 0.001 * t);
    // Project a pixel cone onto the local surface, stretching it at grazing incidence.
    float footprint = (2.0 * t / (iResolution.y * FOCAL)) / max(abs(dot(n, rd)), 0.05);

    if (uView == 9) {
        vec2 l = valleyLights(p, n, footprint, 6.0);
        float near = l.x * max(LIGHT_SIZE, footprint * 6.0) / LIGHT_SIZE;   // undo the dimming with distance
        return vec4(l.y, step(0.3, near), 0.0, 1.0);
    }

    // material masks: rock on steep slopes, grass on flats, snow on high upward-facing ground
    float flatness = smoothstep(0.72, 0.88, n.y);
    float snow = smoothstep(SNOW_LINE - 0.15, SNOW_LINE + 0.1, p.y + 0.25 * fbmLod(p.xz * 6.0, 3, footprint * 6.0))
               * smoothstep(0.55, 0.8, n.y);
    float grain = 0.5 + 0.5 * fbmLod(p.xz * 40.0, 4, footprint * 40.0);
    vec3 rock = mix(vec3(0.10, 0.085, 0.07), vec3(0.20, 0.17, 0.14), grain);
    vec3 grass = mix(vec3(0.06, 0.08, 0.03), vec3(0.11, 0.12, 0.05), grain);
    vec3 albedo = mix(rock, grass, flatness * (1.0 - smoothstep(0.6, 1.0, p.y)));
    albedo = mix(albedo, vec3(0.85, 0.88, 0.92), snow);

    float sha = softShadow(p + n * 0.01, SUN_DIR, 0.02, 20.0, 16.0);
    float NoL = clamp(dot(n, SUN_DIR), 0.0, 1.0);
    vec3 skyAmbient = skyColor(vec3(0.0, 1.0, 0.0), p.y);
    vec3 key = albedo * sunColor * NoL * sha;
    vec3 fill = albedo * skyAmbient * (0.5 + 0.5 * n.y) * 2.0;
    vec3 bounce = albedo * sunColor * 0.08 * clamp(dot(n, normalize(vec3(-SUN_DIR.x, 0.0, -SUN_DIR.z))), 0.0, 1.0);
    vec3 col = key + fill + bounce;

    // people switch their lights on as it gets dark
    float on = 1.0 - smoothstep(-0.02, 0.10, el);
    vec2 l = valleyLights(p, n, footprint, 1.3);
    vec2 halo = valleyLights(p, n, footprint, 5.0);
    float twinkle = 0.86 + 0.14 * sin(iTime * 2.3 + l.y * 60.0);
    vec3 lights = LIGHT_COLOR * on * twinkle * (0.034 * l.x + 0.004 * halo.x);

    // what the scan has passed over is shown the way a machine would keep it: contours and points
    float seen = uMachine * smoothstep(uScan, uScan - 0.8, t);
    float expo = 1.0 / (EXPOSURE * ADAPT);
    if (seen > 0.0) {
        // contour lines about a pixel wide whatever the slope: width follows how fast height changes on screen
        float f = p.y * 16.0;
        float slope = sqrt(max(1.0 - n.y * n.y, 0.0)) / max(n.y, 0.08);
        float w = 16.0 * footprint * (slope + 0.02) * 0.9 + 0.003;
        float line = (1.0 - smoothstep(w, 2.0 * w, abs(fract(f) - 0.5))) * (1.0 - smoothstep(0.10, 0.22, w));
        vec3 machine = (vec3(0.0006, 0.002, 0.005) * (0.3 + 0.7 * n.y) + vec3(0.003, 0.018, 0.034) * line) * expo;
        col = mix(col, machine, seen);
        lights = mix(lights, vec3(0.25, 0.8, 1.0) * dot(lights, vec3(0.5)) * 1.6, seen);
    }
    col += lights;
    float front = exp(-pow((t - uScan) / (0.05 + 0.012 * t), 2.0)) * step(0.01, uScan) * (1.0 - smoothstep(30.0, 38.0, uScan));
    col += vec3(0.35, 0.85, 1.0) * 0.9 * front * expo;

    // mist lying in the valleys, drifting slowly
    float mist = (1.0 - exp(-t * 0.16)) * (1.0 - smoothstep(0.12, 0.62, p.y))
               * smoothstep(-0.35, 0.45, drift(p.xz * 0.55 + vec2(0.02, -0.011) * iTime)) * 0.55 * (1.0 - seen);
    col = mix(col, skyColor(vec3(rd.x, 0.25, rd.z), ro.y) * 0.9, mist);

    // aerial perspective: attenuate by the air between camera and hit and fill with sky color. Use the sky at the
    // horizon-clamped direction: below the planet's horizon the sky integral jumps, which would print a seam.
    vec3 fogColor = skyColor(normalize(vec3(rd.x, max(rd.y, 0.02), rd.z)), ro.y);
    vec3 airT = exp(-t * atmosphereExtinction(atmosphereDensity(0.5 * (ro.y + p.y))) * 2.0);
    return vec4(col * airT + fogColor * (1.0 - airT) * (1.0 - 0.8 * seen), 1.0);
}

// ---- the same valley, drawn in stages ----
// The mountains never move, so tracing them again for every frame is wasted work. With PASS
// set, this file compiles to one stage of a split version: the mountains are traced once and
// kept (1), the sky is worked out once per sun position into a small map (2), each frame only
// lights, mist, cloud and air are redone from what was kept (3), and the sun's shadows are
// refreshed a sixteenth of the picture at a time (4). PASS 0 is the whole thing in one go.
#ifndef PASS
#define PASS 0
#endif

void viewRay(vec2 fragCoord, out vec3 ro, out vec3 rd) {
    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;
    FOCAL = iResolution.x < iResolution.y ? 1.15 : 1.7;
    ro = vec3(CAMERA_XZ.x + uCam.x, 0.0, CAMERA_XZ.y + uCam.z);
    ro.y = terrainHeight(CAMERA_XZ) + uCam.y;
    vec3 ta = ro + vec3(sin(uHeading), uPitch, -cos(uHeading));
    rd = cameraRay(cameraMatrix(ro, ta, 0.0), uv, FOCAL);
}
float sunLevels() {
    SUN_DIR = normalize(uSunDir);
    float el = asin(clamp(SUN_DIR.y, -1.0, 1.0));
    ADAPT = mix(30.0, 0.78, pow(smoothstep(-0.15, 0.05, el), 0.6));
    NIGHT = 1.0 - smoothstep(-0.20, -0.04, el);
    return el;
}

#if PASS == 1
// What is kept for each pixel: the ground's colour, its slope, and how far away it is.
// Distance is split in two so half-precision storage keeps it to a fraction of a metre.
void keepPass(vec2 fragCoord, out vec4 a, out vec4 b) {
    vec3 ro, rd;
    viewRay(fragCoord, ro, rd);
    vec3 hit = raymarch(ro, rd, 0.01, 40.0, 1.0);
    if (hit.x < 0.0) { a = vec4(0.0); b = vec4(0.0); return; }
    float t = hit.x;
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p, 0.001 * t);
    float footprint = (2.0 * t / (iResolution.y * FOCAL)) / max(abs(dot(n, rd)), 0.05);
    float flatness = smoothstep(0.72, 0.88, n.y);
    float snow = smoothstep(SNOW_LINE - 0.15, SNOW_LINE + 0.1, p.y + 0.25 * fbmLod(p.xz * 6.0, 3, footprint * 6.0))
               * smoothstep(0.55, 0.8, n.y);
    float grain = 0.5 + 0.5 * fbmLod(p.xz * 40.0, 4, footprint * 40.0);
    vec3 rock = mix(vec3(0.10, 0.085, 0.07), vec3(0.20, 0.17, 0.14), grain);
    vec3 grass = mix(vec3(0.06, 0.08, 0.03), vec3(0.11, 0.12, 0.05), grain);
    vec3 albedo = mix(rock, grass, flatness * (1.0 - smoothstep(0.6, 1.0, p.y)));
    albedo = mix(albedo, vec3(0.85, 0.88, 0.92), snow);
    float coarse = floor(t * 4.0) / 4.0;
    a = vec4(albedo, coarse);
    b = vec4(n.x, n.z, t - coarse, 1.0);
}
#endif

// The sky map: every direction, for the sun where it is now. More rows near the horizon.
vec3 skyMapDir(vec2 uv) {
    float y = uv.y * uv.y * 1.2 - 0.2, a = (uv.x - 0.5) * 6.2831853, c = sqrt(max(1.0 - y * y, 0.0));
    return vec3(c * cos(a), y, c * sin(a));
}
#if PASS == 2
vec4 skyMapPass(vec2 fragCoord) {
    sunLevels();
    float h = terrainHeight(CAMERA_XZ) + uCam.y;
    return vec4(skyColor(skyMapDir(fragCoord / iResolution.xy), h) * EXPOSURE * ADAPT, 1.0);
}
#endif

#if PASS >= 3
uniform highp sampler2D uKeepA, uKeepB;
uniform highp sampler2D uSkyMap;
uniform highp sampler2D uShadow;
uniform ivec2 uPhase;

// read back a kept pixel: distance (negative for sky), slope, colour
float kept(vec2 fragCoord, out vec3 n, out vec3 albedo) {
    vec4 a = texelFetch(uKeepA, ivec2(fragCoord), 0), b = texelFetch(uKeepB, ivec2(fragCoord), 0);
    albedo = a.rgb;
    n = vec3(b.x, sqrt(max(1.0 - b.x * b.x - b.y * b.y, 0.0)), b.y);
    return b.w < 0.5 ? -1.0 : a.w + b.z;
}
vec3 skyFromMap(vec3 d) {
    float len = length(d);
    d /= len;
    vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt(clamp((d.y + 0.2) / 1.2, 0.0, 1.0)));
    return texture(uSkyMap, uv).rgb / (EXPOSURE * ADAPT * len);
}
#endif

#if PASS == 4
float shadowPass(vec2 fragCoord) {
    ivec2 px = ivec2(fragCoord);
    if ((px.x & 3) != uPhase.x || (px.y & 3) != uPhase.y) discard;
    sunLevels();
    vec3 ro, rd, n, albedo;
    viewRay(fragCoord, ro, rd);
    float t = kept(fragCoord, n, albedo);
    if (t < 0.0) return 1.0;
    vec3 p = ro + rd * t;
    return softShadow(p + n * 0.01, SUN_DIR, 0.02, 20.0, 16.0);
}
#endif

#if PASS == 3
// One frame of the valley from what was kept. The same picture as render(), line for line,
// with the tracing, the shadow march and the sky integrals read back instead of redone.
vec4 framePass(vec2 fragCoord) {
    float el = sunLevels();
    vec3 ro, rd, n, albedo;
    viewRay(fragCoord, ro, rd);
    vec3 sunColor = SUN_INTENSITY * 0.12 * sunTransmittance(ro.y, SUN_DIR);
    float t = kept(fragCoord, n, albedo);
    vec3 lin;
    if (t < 0.0) {
        vec3 sky = skyFromMap(rd) + sunColor * 40.0 * sunDisk(rd, SUN_DIR, 0.012, 2.0 / (iResolution.y * FOCAL));
        float dark = 1.0 - smoothstep(-0.13, 0.0, el);
        float cover = cloudCover(rd);
        float toSun = pow(max(dot(rd, SUN_DIR), 0.0), 6.0);
        vec3 cloud = skyFromMap(vec3(rd.x, 0.9, rd.z)) * 1.35 + sunColor * (0.05 + 0.55 * toSun);
        sky = mix(sky, cloud, cover);
        dark *= 1.0 - cover;
        sky += vec3(0.85, 0.92, 1.0) * stars(rd) * uStars * dark * smoothstep(0.0, 0.25, rd.y) * 0.9 / (EXPOSURE * ADAPT);
        sky *= 1.0 - 0.75 * uMachine * smoothstep(24.0, 36.0, uScan);
        lin = sky;
    } else {
        vec3 p = ro + rd * t;
        float footprint = (2.0 * t / (iResolution.y * FOCAL)) / max(abs(dot(n, rd)), 0.05);
        float sha = texelFetch(uShadow, ivec2(fragCoord), 0).r;
        float NoL = clamp(dot(n, SUN_DIR), 0.0, 1.0);
        vec3 skyAmbient = skyFromMap(vec3(0.0, 1.0, 0.0));
        vec3 key = albedo * sunColor * NoL * sha;
        vec3 fill = albedo * skyAmbient * (0.5 + 0.5 * n.y) * 2.0;
        vec3 bounce = albedo * sunColor * 0.08 * clamp(dot(n, normalize(vec3(-SUN_DIR.x, 0.0, -SUN_DIR.z))), 0.0, 1.0);
        vec3 col = key + fill + bounce;

        float on = 1.0 - smoothstep(-0.02, 0.10, el);
        vec2 l = valleyLights(p, n, footprint, 1.3);
        vec2 halo = valleyLights(p, n, footprint, 5.0);
        float twinkle = 0.86 + 0.14 * sin(iTime * 2.3 + l.y * 60.0);
        vec3 lights = LIGHT_COLOR * on * twinkle * (0.034 * l.x + 0.004 * halo.x);

        float seen = uMachine * smoothstep(uScan, uScan - 0.8, t);
        float expo = 1.0 / (EXPOSURE * ADAPT);
        if (seen > 0.0) {
            float f = p.y * 16.0;
            float slope = sqrt(max(1.0 - n.y * n.y, 0.0)) / max(n.y, 0.08);
            float w = 16.0 * footprint * (slope + 0.02) * 0.9 + 0.003;
            float line = (1.0 - smoothstep(w, 2.0 * w, abs(fract(f) - 0.5))) * (1.0 - smoothstep(0.10, 0.22, w));
            vec3 machine = (vec3(0.0006, 0.002, 0.005) * (0.3 + 0.7 * n.y) + vec3(0.003, 0.018, 0.034) * line) * expo;
            col = mix(col, machine, seen);
            lights = mix(lights, vec3(0.25, 0.8, 1.0) * dot(lights, vec3(0.5)) * 1.6, seen);
        }
        col += lights;
        float front = exp(-pow((t - uScan) / (0.05 + 0.012 * t), 2.0)) * step(0.01, uScan) * (1.0 - smoothstep(30.0, 38.0, uScan));
        col += vec3(0.35, 0.85, 1.0) * 0.9 * front * expo;

        float mist = (1.0 - exp(-t * 0.16)) * (1.0 - smoothstep(0.12, 0.62, p.y))
                   * smoothstep(-0.35, 0.45, drift(p.xz * 0.55 + vec2(0.02, -0.011) * iTime)) * 0.55 * (1.0 - seen);
        col = mix(col, skyFromMap(vec3(rd.x, 0.25, rd.z)) * 0.9, mist);

        vec3 fogColor = skyFromMap(normalize(vec3(rd.x, max(rd.y, 0.02), rd.z)));
        vec3 airT = exp(-t * atmosphereExtinction(atmosphereDensity(0.5 * (ro.y + p.y))) * 2.0);
        lin = col * airT + fogColor * (1.0 - airT) * (1.0 - 0.8 * seen);
    }
    vec3 col = linearToSrgb(tonemapAgX(lin * EXPOSURE * ADAPT));
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(lum) * vec3(0.80, 0.90, 1.06), 0.85 * uCold);
    col *= uWorld;
    col += ditherTPDF(fragCoord, iFrame);
    return vec4(col, 1.0);
}
#endif

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = (2.0 * fragCoord - iResolution.xy) / iResolution.y;
    vec2 dv = uv - uHole.xy;
    float d = length(dv);
    float r = uHole.z;

    vec3 col = vec3(0.0);
    if (uWorld > 0.0) {
        // light bends around the hole: look a little further out than where the pixel is
        vec2 q = fragCoord;
        if (r > 0.0) q += 0.5 * iResolution.y * dv * (0.55 * r * r) / (d * d + 0.002);
        vec4 c = render(q);
        if (uView == 9) { fragColor = c; return; }
        col = linearToSrgb(tonemapAgX(c.rgb * EXPOSURE * ADAPT));
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col, vec3(lum) * vec3(0.80, 0.90, 1.06), 0.85 * uCold);
        col *= uWorld;
    }

    if (r > 0.0) {
        col *= smoothstep(r * 0.985, r * 1.02, d);
        float ring = exp(-pow((d - r * 1.05) / (r * 0.05 + 0.003), 2.0));
        float halo = r / (d + 0.03) * smoothstep(r, r * 1.3, d);
        col += vec3(1.0, 0.74, 0.46) * uHole.w * (0.9 * ring + 0.10 * halo);
    }

    if (uSpark > 0.0) {
        float sd = length(uv - uSparkAt.xy) / uSparkAt.z;
        float core = 0.00042 * (1.0 + 0.9 * uBeat) / (sd * sd + 0.00016);
        float aura = 0.05 * (1.0 + 1.4 * uBeat) * exp(-sd * 5.0);
        col += vec3(1.0, 0.70, 0.40) * uSpark * min(core + aura, 2.0);
    }

    col += ditherTPDF(fragCoord, iFrame);
    fragColor = vec4(col, 1.0);
}
