// A small mountain range under a physically based sky, lit by wherever the sun really is.
//
// Built on the "terrain" template from Shader Skills by gokayfem (MIT),
// github.com/gokayfem/shader-skills, and its GLSL library, inlined by `npm run shader`:
// derivative-damped fBm terrain, heightfield marching, slope and altitude material masks,
// soft terrain shadows, single-scattering atmosphere, aerial perspective, AgX.
// Units are kilometers so the atmosphere constants apply directly.
//
// Added here: the sun direction and the view heading are uniforms, exposure adapts to the
// light level the way an eye does, there is a night sky, and the valley floors carry small
// lights that come on after dark. Each light has an id so a tap can be traced back to it.
//
//   uSunDir   unit vector toward the sun (x east, y up, z south)
//   uHeading  where the camera looks, radians clockwise from north
//   uView     0 picture | 9 light id under the pixel (for picking)

uniform vec3 uSunDir;
uniform float uHeading;
uniform int uView;

// ---- art controls ----
const float SUN_INTENSITY = 20.0;
const float TERRAIN_SCALE = 0.32;    // horizontal frequency: smaller = broader mountains
const float TERRAIN_HEIGHT = 2.0;    // vertical scale in km
const float SNOW_LINE = 1.05;        // km
const float EXPOSURE = 1.4;
const vec2  CAMERA_XZ = vec2(-3.0, 4.0);
const float CAMERA_LIFT = 0.9;       // km above the ground under the camera
const float CAMERA_PITCH = -0.10;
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

    vec3 ro = vec3(CAMERA_XZ.x, 0.0, CAMERA_XZ.y);
    ro.y = terrainHeight(ro.xz) + CAMERA_LIFT;
    vec3 ta = ro + vec3(sin(uHeading), CAMERA_PITCH, -cos(uHeading));
    mat3 cam = cameraMatrix(ro, ta, 0.0);
    vec3 rd = cameraRay(cam, uv, FOCAL);

    vec3 sunColor = SUN_INTENSITY * 0.12 * sunTransmittance(ro.y, SUN_DIR);
    vec3 hit = raymarch(ro, rd, 0.01, 40.0, 1.0);
    if (hit.x < 0.0) {
        if (uView == 9) return vec4(0.0);
        vec3 sky = skyColor(rd, ro.y) + sunColor * 40.0 * sunDisk(rd, SUN_DIR, 0.012, 2.0 / (iResolution.y * FOCAL));
        float dark = 1.0 - smoothstep(-0.13, 0.0, el);
        sky += vec3(0.85, 0.92, 1.0) * stars(rd) * dark * smoothstep(0.0, 0.25, rd.y) * 0.9 / (EXPOSURE * ADAPT);
        return vec4(sky, 1.0);
    }

    float t = hit.x;
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p, 0.001 * t);
    // Project a pixel cone onto the local surface, stretching it at grazing incidence.
    float footprint = (2.0 * t / (iResolution.y * FOCAL)) / max(abs(dot(n, rd)), 0.05);

    if (uView == 9) {
        vec2 l = valleyLights(p, n, footprint, 9.0);
        return vec4(l.y, step(0.12, l.x), 0.0, 1.0);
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
    col += LIGHT_COLOR * on * (0.034 * l.x + 0.004 * halo.x);

    // aerial perspective: attenuate by the air between camera and hit and fill with sky color. Use the sky at the
    // horizon-clamped direction: below the planet's horizon the sky integral jumps, which would print a seam.
    vec3 fogColor = skyColor(normalize(vec3(rd.x, max(rd.y, 0.02), rd.z)), ro.y);
    vec3 airT = exp(-t * atmosphereExtinction(atmosphereDensity(0.5 * (ro.y + p.y))) * 2.0);
    return vec4(col * airT + fogColor * (1.0 - airT), 1.0);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec4 c = render(fragCoord);
    if (uView == 9) { fragColor = c; return; }
    vec3 col = linearToSrgb(tonemapAgX(c.rgb * EXPOSURE * ADAPT)) + ditherTPDF(fragCoord, iFrame);
    fragColor = vec4(col, 1.0);
}
