import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@fontsource-variable/geist-mono';
import './film.css';
import valleySrc from './film.bundled.glsl?raw';
import { createSound } from './film-sound.js';
import { MEMORIES } from './memories.js';

// Singularity. A montage: each line of the film gets its own picture, and each picture is a
// small shader. Most are studies from GLSL Studies by Gökay Aydoğan (MIT, /studies/LICENSE.txt),
// fetched from /studies; the valley of lights is this site's own (shaders/film.glsl).
// Everything on screen is a function of the film's time, so it can be played, paused and scrubbed.

const STORY = 151;                             // length of the story the times below are written in
const TURN = 93, PACE = 1.242;                 // after the collapse the story runs this much faster,
const DURATION = TURN + (STORY - TURN) / PACE; // so the last act ends where the music does
const story = (t) => (t <= TURN ? t : TURN + (t - TURN) * PACE);
const clockOf = (s) => (s <= TURN ? s : TURN + (s - TURN) / PACE);   // and back again
const H = 3.55;                               // the home page's view of the valley

const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const ease = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// ---- keyframes: [time, value] pairs, eased between
const key = (...pts) => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (t < pts[i][0]) {
      const [t0, v0] = pts[i - 1], [t1, v1] = pts[i];
      const k = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * k * k * (3 - 2 * k);
    }
  }
  return pts[pts.length - 1][1];
};

// the valley's own controls
const track = {
  el: key([0, -0.32], [133, -0.32], [136.2, -0.12], [141, 0.03], [146, 0.05], [151, 0.06]),
  az: key([0, H - 0.55], [100, H - 0.55], [134, H - 0.42], [151, H - 0.36]),
  heading: key([0, H], [151, H + 0.01]),
  pitch: key([0, -0.1], [151, -0.09]),
  world: key([0, 1], [142, 1], [146, 0.72]),
  lit: key([0, 0.1], [18.6, 0.1], [23.6, 1], [85, 1], [88.2, 0.03], [100, 0], [134, 0.5], [140, 1]),
  scan: key([0, 0], [69.4, 0], [73.5, 38]),
  machine: key([0, 0], [69.3, 0], [69.4, 1], [79.9, 1], [80, 0]),
  cold: key([0, 0], [84.9, 0], [85, 0.2], [88.3, 0.75], [100, 0]),
  stars: key([0, 1], [133, 1], [136.2, 0.6], [151, 0.3]),
  tokens: key([0, 0], [62.6, 0], [68.2, 1]),
};

// ---- the cut. Each shot: which picture, when (story seconds), and how it is played.
//   t     the study's own clock (they are 3-second loops) as a function of story time
//   open  the study's second state, 0..1 (the bowl's shards apart, the embers fanned)
//   light 1 shows the study as plain grey form: how the machine sees it
//   zoom  [from, to] a slow push in
//   sat, gain, cold  grade; gain may be a function of story time
//   still the picture does not move: it is drawn once, sharp, at this moment of the study's clock
//   x     seconds of dissolve from the shot before
const lin = (t0, t1, a, b) => (s) => a + (b - a) * clamp((s - t0) / (t1 - t0), 0, 1);
const SHOTS = [
  { key: 'cell', from: 0, to: 8.2, t: (s) => 1.5 * ease(2.8, 7.9, s), zoom: [1.0, 1.1] },
  { key: 'blood', from: 8.2, to: 18.6, t: (s) => (s - 8.2) * 0.45, zoom: [1.0, 1.08], x: 1.2, gain: (s) => 1 + 0.14 * beatAt(s) },
  { key: 'valley', from: 18.6, to: 24.6, x: 1.4 },
  { key: 'web', from: 24.6, to: 30.3, t: (s) => (s - 24.6) * 0.45, zoom: [1.0, 1.1], x: 1.0 },
  { key: 'boat', from: 30.3, to: 35.4, t: (s) => (s - 30.3) * 0.6, zoom: [1.0, 1.1], x: 0.5 },
  { key: 'hand', from: 35.4, to: 40.2, t: lin(35.4, 40.2, 0.3, 1.2), zoom: [1.0, 1.08], sat: 0.12, tint: [1.2, 0.8, 0.5], gain: 0.9 },
  { key: 'foot', from: 40.2, to: 43.6, still: 0.6, zoom: [1.0, 1.12], sat: 0, gain: 0.74 },
  { key: 'earth', from: 43.6, to: 47.0, t: (s) => (s - 43.6) * 0.5, zoom: [1.0, 1.06], x: 0.9 },
  { key: 'candle', from: 47.0, to: 50.6, t: (s) => (s - 47.0) * 0.7, zoom: [1.0, 1.08] },
  { key: 'trace', from: 50.6, to: 53.6, t: (s) => (s - 50.6) * 0.8, zoom: [1.0, 1.06] },
  // broken, then mended: two stills, one dissolving into the other
  { key: 'bowl', from: 53.6, to: 55.2, still: 1.2, open: () => 0.75, zoom: [1.0, 1.03] },
  { key: 'bowl', from: 55.2, to: 57.0, still: 1.2, zoom: [1.03, 1.06], x: 1.5 },
  { key: 'wafer', from: 57.0, to: 61.6, t: (s) => (s - 57.0) * 0.5, zoom: [1.0, 1.12], x: 0.9 },
  // what it learned from: the same pictures, as plain data
  { key: 'hand', from: 61.6, to: 63.6, t: lin(61.6, 63.6, 0.55, 0.95), light: 1, cold: 0.7, x: 0.15 },
  { key: 'candle', from: 63.6, to: 65.5, t: (s) => (s - 63.6) * 0.7, light: 1, cold: 0.7, x: 0.15 },
  { key: 'bowl', from: 65.5, to: 67.4, still: 1.2, light: 1, cold: 0.7, x: 0.15 },
  { key: 'cell', from: 67.4, to: 69.4, t: lin(67.4, 69.4, 0.5, 0.9), light: 1, cold: 0.7, x: 0.15 },
  { key: 'valley', from: 69.4, to: 80.0, x: 0.5 },
  { key: 'bubble', from: 80.0, to: 85.0, t: lin(80.0, 85.0, 0.45, 2.25), zoom: [1.0, 1.06], x: 0.9 },
  { key: 'valley', from: 85.0, to: 88.4, x: 0.8 },
  { key: 'hole', from: 88.4, to: 93.0, t: (s) => 12 + (s - 88.4), zoom: [1.0, 2.4], x: 1.0, gain: (s) => 1 - ease(92.3, 92.9, s) },
  { key: 'cushion', from: 95.5, to: 106.6, t: lin(96.5, 106.0, 0.35, 2.3), zoom: [1.0, 1.08], sat: 0.2, cold: 0.45, gain: 0.8, x: 2.0 },
  { key: 'carpet', from: 106.6, to: 113.4, t: lin(106.6, 113.4, 0.55, 2.2), zoom: [1.0, 1.06], sat: 0.6, x: 1.2 },
  { key: 'ash', from: 113.4, to: 122.6, still: 0.6, zoom: [1.0, 1.12], x: 1.2, gain: (s) => 1 - 0.93 * ease(116, 122.3, s) },
  { key: 'shoot', from: 124.4, to: 131.0, t: lin(124.4, 131.0, 0.1, 1.5), zoom: [1.0, 1.06], x: 1.6 },
  { key: 'flock', from: 131.0, to: 136.2, t: (s) => (s - 131.0) * 0.6, zoom: [1.0, 1.06], x: 0.8 },
  { key: 'valley', from: 136.2, to: 1e9, x: 1.6 },
];
SHOTS.forEach((sh) => { sh.x = sh.x ?? 0.5; });
SHOTS.forEach((sh, i) => {
  const next = SHOTS[i + 1];
  sh.out = next && next.from === sh.to ? next.x : 0.9;     // dissolve into the next shot, or fade to black
  sh.joined = !!(next && next.from === sh.to);
});
function weight(sh, s) {
  const up = sh.from === 0 ? 1 : ease(sh.from - sh.x / 2, sh.from + sh.x / 2, s);
  const down = sh.joined ? ease(sh.to - sh.out / 2, sh.to + sh.out / 2, s) : ease(sh.to - sh.out, sh.to, s);
  return up * (1 - down);
}

// Most of these pictures cost too much to compute sharp at a screen's own resolution thirty
// times a second. So the viewer's browser draws them ahead of time instead: every frame of every
// moving shot, at full resolution, from the same shader code, and keeps the frames (compressed,
// in memory) to play back in step with the film. Nothing is downloaded but the code. The valley
// is cheap enough to draw live, and a shot whose frames are not ready yet is drawn live too,
// at whatever size this machine can manage.
const REEL_FPS = 24, GOP = 12, AFTER = 19;    // AFTER: seconds of nightfall after the last card

// captions: [id, in, out], in story seconds; each comes in on a phrase of the music
const LINES = [
  ['a0', 2.0, 7.2], ['a', 8.8, 17.8], ['b', 19.4, 24.3], ['b2', 25.0, 29.9],
  ['c', 30.6, 35.1], ['c3', 35.7, 39.9], ['c4', 40.5, 46.7], ['c2', 47.2, 50.3], ['v', 50.7, 53.5], ['fg', 53.9, 56.9],
  ['d', 57.3, 61.3], ['t', 62.0, 69.2], ['e', 69.8, 79.4], ['f', 80.4, 87.6], ['sing', 88.9, 92.5],
  ['g', 97.0, 106.2], ['h', 107.2, 113.0], ['j', 114.2, 121.6],
  ['k', 125.0, 130.6], ['l', 131.5, 136.0], ['l2', 136.8, 141.6], ['card', 142.2, 999],
];
// a heartbeat under the blood
const BEAT0 = 9.2, BEAT = 1.05;
const beatAt = (t) => {
  if (t < BEAT0 || t > 18.6) return 0;
  const p = (t - BEAT0) % BEAT;
  return Math.exp(-p * 9) + (p > 0.28 ? 0.6 * Math.exp(-(p - 0.28) * 11) : 0);
};

const sound = createSound();

// ---- the sentence that gets learned
const SENTENCE = [['I', '40'], ['kept', '8104'], ['her', '607'], ['voicemail', '13750·3122'], ['for', '369'], ['six', '4848'], ['years.', '1935·13']];
const tokenEl = document.querySelector('[data-line="t"]');
const wordEls = SENTENCE.map(([w]) => { const s = document.createElement('span'); s.className = 'w'; s.textContent = w; tokenEl.appendChild(s); return s; });
let tokenized = -1;
function setTokens(amount) {
  const n = Math.round(amount * SENTENCE.length);
  if (n === tokenized) return;
  tokenized = n;
  wordEls.forEach((el, i) => { const on = i < n; el.textContent = SENTENCE[i][on ? 1 : 0]; el.classList.toggle('tok', on); });
}

// ---- drawing
const canvas = document.getElementById('film');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
const VERT = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const VALLEY = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform int iFrame;
uniform float uStride;
out vec4 outColor;
${valleySrc}
void main() { vec4 c; mainImage(c, gl_FragCoord.xy * uStride); outColor = c; }`;
// Puts up to two shots on screen: each in its own rectangle, graded, weighted, and added.
const COMPOSE = `#version 300 es
precision highp float;
uniform sampler2D uA, uB;
uniform vec4 uRa, uRb;   // where the shot sits on screen: x0, y0, x1, y1
uniform vec4 uGa, uGb;   // weight, saturation, gain, cold
uniform vec2 uZa, uZb;   // zoom, feathered top and bottom edge
uniform vec3 uTa, uTb;   // tint
uniform vec4 uCa, uCb;   // the part of the picture used, for video of another shape: scale, offset
uniform vec2 uRes;
out vec4 o;
vec3 shot(sampler2D t, vec4 r, vec4 g, vec2 z, vec3 tint, vec4 crop, vec2 uv) {
  if (g.x <= 0.0) return vec3(0.0);
  vec2 q = (uv - r.xy) / (r.zw - r.xy);
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return vec3(0.0);
  vec3 c = texture(t, (q - 0.5) / z.x * crop.xy + 0.5 + crop.zw).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, g.y) * tint;
  c = mix(c, l * vec3(0.78, 0.90, 1.08), g.w) * g.z;
  float f = z.y > 0.0 ? smoothstep(0.0, z.y, q.y) * smoothstep(0.0, z.y, 1.0 - q.y) : 1.0;
  return c * f * g.x;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  o = vec4(shot(uA, uRa, uGa, uZa, uTa, uCa, uv) + shot(uB, uRb, uGb, uZb, uTb, uCb, uv), 1.0);
}`;

// the valley in stages (see the end of shaders/film.glsl): 1 keep, 2 sky map, 3 frame, 4 shadows
const staged = (pass) => `#version 300 es
#define PASS ${pass}
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform int iFrame;
${pass === 1 ? 'layout(location = 0) out vec4 outA;\nlayout(location = 1) out vec4 outB;' : 'out vec4 outColor;'}
${valleySrc}
void main() {
  ${['', 'keepPass(gl_FragCoord.xy, outA, outB);', 'outColor = skyMapPass(gl_FragCoord.xy);', 'outColor = framePass(gl_FragCoord.xy);', 'outColor = vec4(shadowPass(gl_FragCoord.xy));'][pass]}
}`;

let t = 0, playing = false, started = false, dirty = true;
const ready = [];                 // studies compiled so far
let draw = () => {};
let reelWork = () => false;          // draw some more of the film's frames, for this many milliseconds
let reelState = () => null;       // { done, total, ready } or null where the browser cannot keep frames
let findLights = () => [];      // valley lights on screen right now: [{ id, x, y }], x and y 0..1 from the top left
if (gl) {
  // Where the browser can compile shaders off the main thread, wait for it there, so a study
  // being prepared never makes the film stutter.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const build = (frag) => {
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, frag);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    return { prog, fs };
  };
  const finish = ({ prog, fs }) => {
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
    const U = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(prog, i).name.replace(/\[0\]$/, ''); U[name] = gl.getUniformLocation(prog, name); }
    return { prog, U };
  };
  const compile = (frag) => finish(build(frag));
  const compileLater = async (frag) => {
    const b = build(frag);
    if (parallel) while (!gl.getProgramParameter(b.prog, parallel.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 16));
    else await new Promise((r) => setTimeout(r, 30));
    return finish(b);
  };
  gl.bindVertexArray(gl.createVertexArray());
  const programs = { valley: compile(VALLEY) };
  const composer = compile(COMPOSE);

  // the studies are fetched and compiled one at a time, in the order the film needs them,
  // so the page never stalls on all of them at once
  const order = [...new Set(SHOTS.map((sh) => sh.key))].filter((k) => k !== 'valley');
  const srcSize = {};
  (async () => {
    for (const k of order) {
      try {
        const src = await (await fetch(`/studies/${k}.glsl`)).text();
        const made = await compileLater(src);
        srcSize[k] = src.length;
        await new Promise((r) => setTimeout(r, 30));
        cost[k] = measure(made, k);
        programs[k] = made;
        ready.push(k);
        dirty = true;
      } catch (e) { console.warn('study', k, e.message); }
    }
  })();

  // two off-screen pictures to dissolve between
  const slots = [0, 1].map(() => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w: 0, h: 0 };
  });
  const size = (slot, w, h) => {
    if (slot.w === w && slot.h === h) return;
    gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    slot.w = w; slot.h = h;
  };

  // Each picture is drawn below screen resolution if this machine cannot keep up with it.
  const scales = {};
  const maxScale = () => Math.min(window.devicePixelRatio || 1, 1.5);
  const cost = {};
  const BUDGET = 10;       // milliseconds of drawing a frame may take
  const scaleOf = (k, w, h) => scales[k] ?? (scales[k] = cost[k] ? clamp(Math.sqrt(BUDGET / (cost[k] * w * h)), k === 'valley' ? 0.45 : 0.3, maxScale()) : 0.6);
  let frame = 0, slow = 0, fast = 0, lastDraw = 0, lastKey = '', last = null;

  let sunEl = 0, sunKey = '';
  function valleyUniforms(clock, wall, w, h, extra, { prog, U } = programs.valley) {
    const t = story(clock);
    gl.useProgram(prog);
    // after the last card the day keeps going: the sun sets and the valley lights up again
    const k = clamp((extra - 3) / 16, 0, 1), dusk = k * k * (3 - 2 * k);
    const el = track.el(t) - 0.4 * dusk, az = track.az(t) + 1.1 * dusk;
    sunEl = el; sunKey = `${el.toFixed(4)},${az.toFixed(4)}`;
    gl.uniform3f(U.iResolution, w, h, 1);
    gl.uniform1f(U.iTime, t + extra);
    gl.uniform1i(U.iFrame, frame);
    gl.uniform3f(U.uSunDir, Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    // the camera holds still, so the mountains can be traced once and kept
    gl.uniform1f(U.uHeading, H + 0.005);
    gl.uniform3f(U.uCam, 0, 0.9, 0);
    gl.uniform1f(U.uPitch, -0.095);
    gl.uniform1f(U.uLit, track.lit(t));
    gl.uniform1f(U.uWorld, Math.min(1, track.world(t) + dusk));
    gl.uniform1f(U.uSpark, 0);
    gl.uniform1f(U.uBeat, 0);
    gl.uniform1f(U.uScan, track.scan(t));
    gl.uniform1f(U.uMachine, track.machine(t));
    gl.uniform1f(U.uCold, track.cold(t));
    gl.uniform4f(U.uHole, 0.5, 0.42, 0, 0);
    gl.uniform1f(U.uStars, track.stars(t));
    gl.uniform3f(U.uSparkAt, 0, 0.06, 1);
    return U;
  }

  function studyUniforms(U, sh, s, w, h) {
    const t = sh.still ?? (sh.t ? sh.t(s) : s - sh.from);
    if (U.uResolution) gl.uniform2f(U.uResolution, w, h);
    if (U.uTime) gl.uniform1f(U.uTime, t);
    if (U.uOpen) gl.uniform1f(U.uOpen, sh.open ? sh.open(s) : 0);
    if (U.uLightMode) gl.uniform1i(U.uLightMode, sh.light || 0);
    if (U.uCamMode) gl.uniform1i(U.uCamMode, 0);
    if (U.iResolution) gl.uniform3f(U.iResolution, w, h, 1);
    if (U.iTime) gl.uniform1f(U.iTime, t);
    if (U.iFrame) gl.uniform1i(U.iFrame, frame);
  }

  // How long one pixel of this picture takes on this machine, in milliseconds: draw it small,
  // off screen, and wait for the graphics card to finish. The film then draws each picture at
  // the size this machine can hold at full speed, from its first frame.
  const BW = 256, BH = 144, px1 = new Uint8Array(4);
  let bench = null;
  function measure(made, k) {
    if (!bench) { bench = { tex: gl.createTexture(), fbo: gl.createFramebuffer() }; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, bench.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, BW, BH); gl.bindFramebuffer(gl.FRAMEBUFFER, bench.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bench.tex, 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, bench.fbo);
    gl.viewport(0, 0, BW, BH);
    const sh = SHOTS.find((x) => x.key === k);
    const once = () => {
      if (k === 'valley') { const U = valleyUniforms(22, 0, BW, BH, 0); gl.uniform1f(U.uStride, 1); gl.uniform1i(U.uView, 0); }
      else { gl.useProgram(made.prog); studyUniforms(made.U, sh, (sh.from + Math.min(sh.to, sh.from + 6)) / 2, BW, BH); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1);
    };
    once();                                   // the first draw also pays for setting the shader up
    const t0 = performance.now();
    once(); once();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return (performance.now() - t0) / 2 / (BW * BH);
  }

  // Stills. A picture that does not move is drawn once at full sharpness, a few rows per frame
  // so the film never waits for it, and kept. Until it is finished the shot is drawn live.
  const stills = SHOTS.filter((sh) => sh.still != null).map((sh) => ({ sh, tex: null, fbo: null, w: 0, h: 0, row: 0 }));
  function bake(W, Hh, s, ms) {
    const rect = studyRect(W, Hh), q = maxScale();
    const w = Math.max(2, Math.round(W * (rect[2] - rect[0]) * q)), h = Math.max(2, Math.round(Hh * (rect[3] - rect[1]) * q));
    // the next one the film will need comes first
    const todo = stills.filter((b) => programs[b.sh.key] && (b.w !== w || b.h !== h || b.row < h))
      .sort((a, b) => (a.sh.to < s ? a.sh.to + 1e4 : a.sh.to) - (b.sh.to < s ? b.sh.to + 1e4 : b.sh.to))[0];
    if (!todo) return;
    if (todo.w !== w || todo.h !== h) {
      if (todo.tex) { gl.deleteTexture(todo.tex); gl.deleteFramebuffer(todo.fbo); }
      todo.tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, todo.tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      todo.fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, todo.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, todo.tex, 0);
      todo.w = w; todo.h = h; todo.row = 0;
    }
    const rows = clamp(Math.floor(ms / ((cost[todo.sh.key] || 1e-4) * w)), 1, h - todo.row);
    const { prog, U } = programs[todo.sh.key];
    gl.bindFramebuffer(gl.FRAMEBUFFER, todo.fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, todo.row, w, rows);
    gl.useProgram(prog);
    studyUniforms(U, todo.sh, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    todo.row += rows;
    dirty = true;          // keep frames coming until every still is done
  }

  // where a study sits: the whole screen when it is wide, a square picture above the caption on a phone
  function studyRect(W, H) {
    if (W >= H) return [0, 0, 1, 1];
    const hh = Math.min(1, W / H), top = 0.11;
    return [0, 1 - top - hh, 1, 1 - top];
  }

  // ---- the valley in stages
  const floats = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const V = { progs: null, w: 0, h: 0, row: 0, mapKey: '', turn: 0 };
  if (floats) (async () => {
    try {
      const made = [];
      for (const pass of [1, 2, 3, 4]) made.push(await compileLater(staged(pass)));
      V.progs = { keep: made[0], sky: made[1], frame: made[2], shadow: made[3] };
      dirty = true;
    } catch (e) { console.warn('staged valley', e.message); }
  })();
  const MAP_W = 512, MAP_H = 128;
  const ORDER = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12];   // which sixteenth of the shadows is refreshed next
  const target = (format, w, h, filter, wrapS) => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  };
  const fboOf = (...texs) => {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    texs.forEach((tex, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0));
    gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return fbo;
  };
  // the valley at the screen's own pixels, up to about four million of them
  const valleySize = (W, Hh) => {
    let q = Math.min(window.devicePixelRatio || 1, 2);
    const n = W * Hh * q * q;
    if (n > 4.2e6) q *= Math.sqrt(4.2e6 / n);
    return [Math.max(2, Math.round(W * q)), Math.max(2, Math.round(Hh * q))];
  };
  // Trace the mountains, a few rows a frame. True once they are all kept for this screen size.
  function keepValley(W, Hh, ms) {
    if (!V.progs) return false;
    const [w, h] = valleySize(W, Hh);
    if (V.w !== w || V.h !== h) {
      for (const k of ['a', 'b', 'shadow', 'map']) if (V[k]) gl.deleteTexture(V[k]);
      for (const k of ['keepFbo', 'shadowFbo', 'mapFbo']) if (V[k]) gl.deleteFramebuffer(V[k]);
      const linearFloats = gl.getExtension('OES_texture_float_linear') || true;   // half floats filter without it
      V.a = target(gl.RGBA16F, w, h, gl.NEAREST, gl.CLAMP_TO_EDGE);
      V.b = target(gl.RGBA16F, w, h, gl.NEAREST, gl.CLAMP_TO_EDGE);
      V.shadow = target(gl.R8, w, h, gl.NEAREST, gl.CLAMP_TO_EDGE);
      V.map = target(gl.RGBA16F, MAP_W, MAP_H, linearFloats ? gl.LINEAR : gl.NEAREST, gl.REPEAT);
      V.keepFbo = fboOf(V.a, V.b);
      V.mapFbo = fboOf(V.map);
      V.shadowFbo = fboOf(V.shadow);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { V.progs = null; return false; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, V.keepFbo);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { V.progs = null; return false; }
      V.w = w; V.h = h; V.row = 0; V.mapKey = '';
    }
    if (V.row >= h) return true;
    const rows = clamp(Math.floor(ms / ((cost.valley || 1e-4) * w)), 2, h - V.row);
    gl.bindFramebuffer(gl.FRAMEBUFFER, V.keepFbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, V.row, w, rows);
    valleyUniforms(0, 0, w, h, 0, V.progs.keep);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    V.row += rows;
    dirty = true;
    return V.row >= h;
  }
  // One frame of the valley from what was kept, into the given framebuffer (which is V.w by V.h).
  function valleyFrame(fbo, clock, wall, extra) {
    const { w, h } = V;
    const bindKept = (U) => {
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, V.a); gl.uniform1i(U.uKeepA, 4);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, V.b); gl.uniform1i(U.uKeepB, 5);
    };
    let U = valleyUniforms(clock, wall, MAP_W, MAP_H, extra, V.progs.sky);
    if (sunKey !== V.mapKey) {             // the sky only changes when the sun moves
      gl.bindFramebuffer(gl.FRAMEBUFFER, V.mapFbo);
      gl.viewport(0, 0, MAP_W, MAP_H);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      V.mapKey = sunKey;
    }
    if (sunEl > -0.06) {                   // shadows only matter once the sun is about to show
      U = valleyUniforms(clock, wall, w, h, extra, V.progs.shadow);
      bindKept(U);
      gl.bindFramebuffer(gl.FRAMEBUFFER, V.shadowFbo);
      gl.viewport(0, 0, w, h);
      const o = ORDER[V.turn++ & 15];
      gl.uniform2i(U.uPhase, o & 3, o >> 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    U = valleyUniforms(clock, wall, w, h, extra, V.progs.frame);
    bindKept(U);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, V.map); gl.uniform1i(U.uSkyMap, 6);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, V.shadow); gl.uniform1i(U.uShadow, 7);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  // ---- the reel: frames drawn ahead of time
  const even = (x) => Math.max(2, Math.round(x / 2) * 2);
  function reelSize(W, Hh) {
    const rect = studyRect(W, Hh);
    let q = Math.min(window.devicePixelRatio || 1, 2);
    const n = W * (rect[2] - rect[0]) * Hh * (rect[3] - rect[1]) * q * q;
    if (n > 4.2e6) q *= Math.sqrt(4.2e6 / n);
    return [even(W * (rect[2] - rect[0]) * q), even(Hh * (rect[3] - rect[1]) * q)];
  }
  const reel = {
    ok: typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function' && typeof VideoFrame === 'function',
    jobs: [], by: new Map(), key: '', want: '', since: 0, gen: 0, codec: null, probing: false,
    w: 0, h: 0, row: 0, px: null, tex: gl.createTexture(), fbo: gl.createFramebuffer(), factor: 1, now: null, spent: 0, raw: 0,
  };
  const CODECS = ['avc1.640034', 'avc1.640033', 'hvc1.1.6.L153.B0', 'vp09.00.51.08', 'av01.0.12M.08'];
  // Kept frames are compressed lightly: about 0.45 bits a pixel holds nearly all the fine detail.
  // Less than that only where the whole film would otherwise pass about 400 MB of memory.
  const KEEP_BYTES = 4e8;
  const encConfig = (codec, w, h, frames = 2400) => {
    const bpp = clamp(KEEP_BYTES * 8 / (frames * w * h), 0.2, 0.45);
    return { codec, width: w, height: h, framerate: REEL_FPS, bitrate: Math.round(w * h * REEL_FPS * bpp), latencyMode: 'quality' };
  };
  function resetReel(key, w, h) {
    for (const j of reel.jobs) { try { j.enc?.close(); } catch {} }
    for (const p of players) dropPlayer(p);
    reel.gen++; reel.key = key; reel.w = w; reel.h = h; reel.row = 0; reel.codec = null; reel.now = null; reel.spent = 0; reel.raw = 0;
    reel.px = new Uint8Array(w * h * 4);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, reel.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, reel.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, reel.tex, 0);
    gl.activeTexture(gl.TEXTURE0);
    // one job for each moving shot: the frames it is on screen for, on a grid shared by all
    reel.jobs = []; reel.by = new Map();
    for (const sh of SHOTS) {
      if (sh.key === 'valley' || sh.still != null) continue;
      const r = sh.rate || REEL_FPS;
      let k0 = -1, k1 = -1;
      for (let k = Math.max(0, Math.floor((sh.from - 1.5) * r)); k <= Math.ceil((Math.min(sh.to, STORY) + 1.5) * r); k++) {
        if (weight(sh, k / r) > 0.002) { if (k0 < 0) k0 = k; k1 = k; }
      }
      if (k0 < 0) continue;
      const job = { sh, r, k0, count: k1 - k0 + 1, made: 0, chunks: [], cfg: null, enc: null, done: false, looked: false, looking: null, kept: false };
      reel.jobs.push(job); reel.by.set(sh, job);
    }
    reel.jobs.sort((a, b) => a.k0 / a.r - b.k0 / b.r);
    // the first codec this browser can both write and read at this size
    const gen = reel.gen;
    (async () => {
      for (const codec of CODECS) {
        try {
          const a = await VideoEncoder.isConfigSupported(encConfig(codec, w, h));
          const b = a.supported && await VideoDecoder.isConfigSupported({ codec, codedWidth: w, codedHeight: h });
          if (gen !== reel.gen) return;
          if (b && b.supported) { reel.codec = codec; return; }
        } catch {}
      }
      if (gen === reel.gen) reel.ok = false;
    })();
  }
  // what a frame of this shot should cost by the benchmark, and what frames have really cost
  const rawMs = (job) => (cost[job.sh.key] || 2e-5) * reel.w * reel.h;
  const jobMs = (job) => rawMs(job) * reel.factor;
  // Frames already drawn are kept on this device, so the film is only ever drawn once per
  // screen size: a later visit finds them and starts at once.
  const REEL_VERSION = 1;       // raise when a shot's look changes in a way its source size does not show
  const shelf = typeof indexedDB === 'undefined' ? null : new Promise((res) => {
    try {
      const rq = indexedDB.open('singularity-reel', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('shots');
      rq.onsuccess = () => res(rq.result);
      rq.onerror = rq.onblocked = () => res(null);
    } catch { res(null); }
  });
  const shelfKey = (job) => [REEL_VERSION, reel.key, reel.codec, job.sh.key, srcSize[job.sh.key], job.k0, job.count, job.r, job.sh.light || 0].join(':');
  async function fromShelf(job, gen) {
    job.looked = true;
    const db = shelf && await shelf;
    if (!db) return;
    const got = await new Promise((res) => {
      try { const rq = db.transaction('shots').objectStore('shots').get(shelfKey(job)); rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); } catch { res(null); }
    });
    if (gen !== reel.gen || !got || job.made > 0 || got.chunks.length !== job.count) return;
    job.cfg = got.cfg; job.chunks = got.chunks; job.made = job.count; job.done = true; job.kept = true;
    dirty = true;
  }
  async function toShelf(job) {
    const db = shelf && await shelf;
    if (!db) return;
    try { db.transaction('shots', 'readwrite').objectStore('shots').put({ cfg: job.cfg, chunks: job.chunks }, shelfKey(job)); } catch {}
  }
  const realMs = (job) => rawMs(job) * (reel.raw > 200 ? reel.spent / reel.raw : 1);
  reelWork = (ms) => {
    if (!reel.ok) return false;
    const W = canvas.clientWidth, Hh = canvas.clientHeight;
    if (W < 2 || Hh < 2) return false;
    const [w, h] = reelSize(W, Hh), key = `${w}x${h}`, now = performance.now();
    if (key !== reel.key) {       // a new window size: once it has settled, start again at that size
      const near = reel.key && Math.abs(w / h - reel.w / reel.h) < 0.02 && Math.abs(w / reel.w - 1) < 0.12;
      if (key !== reel.want) { reel.want = key; reel.since = now; }
      if (!near && (now - reel.since > 500 || !reel.key)) resetReel(key, w, h);
      if (!near) return true;
    } else reel.want = key;
    if (!reel.codec) return reel.ok;
    const job = reel.jobs.find((j) => j.made < j.count);
    if (!job) { reel.now = null; return false; }
    if (!programs[job.sh.key]) return true;
    if (!job.looked) { job.looking = fromShelf(job, reel.gen).finally(() => { job.looking = null; }); return true; }
    if (job.looking) return true;
    const gen = reel.gen;
    if (!job.enc) {
      job.enc = new VideoEncoder({
        output: (chunk, meta) => {
          if (gen !== reel.gen) return;
          if (meta?.decoderConfig) { const c = meta.decoderConfig; job.cfg = { codec: c.codec, codedWidth: c.codedWidth, codedHeight: c.codedHeight, ...(c.description ? { description: c.description } : {}) }; }
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          job.chunks.push({ type: chunk.type, ts: chunk.timestamp, data });
          dirty = true;
        },
        error: (e) => { if (gen === reel.gen) { console.warn('reel', e.message); reel.ok = false; } },
      });
      job.enc.configure(encConfig(reel.codec, reel.w, reel.h, reel.jobs.reduce((n, j) => n + j.count, 0)));
    }
    if (job.enc.encodeQueueSize > 2) return true;
    reel.now = job;
    const { prog, U } = programs[job.sh.key];
    gl.bindFramebuffer(gl.FRAMEBUFFER, reel.fbo);
    gl.viewport(0, 0, reel.w, reel.h);
    gl.useProgram(prog);
    studyUniforms(U, job.sh, (job.k0 + job.made) / job.r, reel.w, reel.h);
    gl.enable(gl.SCISSOR_TEST);
    for (;;) {
      const left = ms - (performance.now() - now);
      const rows = clamp(Math.floor(Math.max(left, 3) / (jobMs(job) / reel.h)), 2, reel.h - reel.row);
      const t0 = performance.now();
      gl.scissor(0, reel.row, reel.w, rows);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, reel.row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1);     // waits for the graphics card
      const took = performance.now() - t0, guess = jobMs(job) * rows / reel.h;
      if (rows > 8) reel.factor = clamp(reel.factor * (0.8 + 0.2 * clamp(took / guess, 0.25, 4)), 0.05, 40);
      reel.row += rows;
      reel.raw += rawMs(job) * rows / reel.h;
      if (reel.row >= reel.h || performance.now() - now >= ms) break;
    }
    gl.disable(gl.SCISSOR_TEST);
    if (reel.row >= reel.h) {
      // rows come out bottom first; they go in as they are and are read back the same way up
      gl.readPixels(0, 0, reel.w, reel.h, gl.RGBA, gl.UNSIGNED_BYTE, reel.px);
      const vf = new VideoFrame(reel.px, { format: 'RGBA', codedWidth: reel.w, codedHeight: reel.h, timestamp: Math.round(job.made * 1e6 / job.r) });
      job.enc.encode(vf, { keyFrame: job.made % GOP === 0 });
      vf.close();
      reel.row = 0;
      if (++job.made === job.count) job.enc.flush().then(() => { if (gen === reel.gen) { job.done = true; job.enc.close(); dirty = true; toShelf(job); } }).catch(() => {});
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    reel.spent += performance.now() - now;
    return true;
  };
  // How far along, and whether the film can start: drawing carries on while it plays, at about
  // half speed, and must reach every shot before the film does.
  reelState = () => {
    if (!reel.ok) return null;
    if (!reel.codec || ready.length < order.length) return { done: 0, total: 1, until: 0 };
    // until: the film's clock up to which every frame is drawn. The valley and the stills in
    // between need no drawing ahead, so it runs on to the first frame that is still missing.
    let done = 0, total = 0, until = Infinity;
    for (const j of reel.jobs) {
      const each = realMs(j);
      done += each * j.made; total += each * j.count;
      if (until === Infinity && j.chunks.length < j.count) until = clockOf((j.k0 + j.chunks.length) / j.r);
    }
    return { done, total, until };
  };

  // reading frames back: one decoder for each of the two pictures that can be on screen
  const players = [0, 1].map(() => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    return { tex, job: null, dec: null, fed: 0, idx: -1, has: false, frames: new Map(), gen: 0, used: 0 };
  });
  function dropPlayer(p) {
    p.gen++;
    try { p.dec?.close(); } catch {}
    for (const f of p.frames.values()) f.close();
    p.frames.clear();
    p.dec = null; p.job = null; p.has = false; p.idx = -1;
  }
  // The texture holding this shot's frame for story time s, or null if it is not drawn yet.
  function reelFrame(job, s, busy) {
    if (!job.cfg) return null;
    const i = clamp(Math.round(s * job.r) - job.k0, 0, job.count - 1);
    let p = players.find((q) => q.job === job);
    if (!p && job.chunks.length <= i) return null;
    if (!p) { p = players.find((q) => !q.job || !busy.includes(q.job)); if (!p) return null; dropPlayer(p); p.job = job; }
    p.used = frame;
    if (!p.dec || i < p.idx || i >= p.fed + GOP) {      // a new shot, or the film jumped: start from the nearest whole frame
      const gen = ++p.gen;
      try { p.dec?.close(); } catch {}
      for (const f of p.frames.values()) f.close();
      p.frames.clear();
      p.dec = new VideoDecoder({
        output: (f) => { if (gen !== p.gen) { f.close(); return; } p.frames.set(Math.round(f.timestamp * job.r / 1e6), f); dirty = true; },
        error: (e) => console.warn('reel', e.message),
      });
      p.dec.configure({ ...job.cfg, optimizeForLatency: true });
      p.fed = Math.floor(Math.min(i, job.chunks.length - 1) / GOP) * GOP;
      p.idx = -1;
    }
    while (p.fed <= Math.min(i + 3, job.chunks.length - 1) && p.dec.decodeQueueSize < 8) {
      const c = job.chunks[p.fed++];
      p.dec.decode(new EncodedVideoChunk({ type: c.type, timestamp: c.ts, data: c.data }));
    }
    let best = -1;
    for (const k of p.frames.keys()) if (k <= i && k > best) best = k;
    if (best > p.idx) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.frames.get(best));
      gl.activeTexture(gl.TEXTURE0);
      p.idx = best; p.has = true;
    }
    for (const [k, f] of p.frames) if (k <= best) { f.close(); p.frames.delete(k); }
    if (p.idx < Math.min(i, job.chunks.length - 1)) dirty = true;
    return p.has ? p.tex : null;
  }

  draw = (clock, wall, extra = 0, still = false) => {
    const W = canvas.clientWidth, Hh = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);     // the screen's own pixels, so kept frames and stills are not softened
    const cw = Math.max(2, Math.round(W * dpr)), ch = Math.max(2, Math.round(Hh * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const s = story(clock);
    const titled = clock === 0 && !started;

    let active = SHOTS.map((sh) => ({ sh, w: weight(sh, s) })).filter((a) => a.w > 0.002 && programs[a.sh.key]);
    active.sort((a, b) => b.w - a.w);
    active = active.slice(0, 2);

    const params = [];
    const valleyKept = keepValley(W, Hh, playing ? 4 : 10);
    let sawValley = false, staged_ = false, reeled = false;
    if (valleyKept || !V.progs) bake(W, Hh, s, playing ? 4 : 10);
    // before the film starts, the title sits over whatever is being drawn for it right now
    if (titled && reel.now) {
      const sh = reel.now.sh;
      params.push({ tex: reel.tex, rect: studyRect(W, Hh), g: [1, sh.sat ?? 1, 0.42, sh.cold ?? 0], tint: sh.tint || [1, 1, 1], z: [1, Hh > W ? 0.07 : 0] });
      active = [];
    }
    const busy = active.map((a) => reel.by.get(a.sh));
    active.forEach(({ sh, w }, i) => {
      const slot = slots[i];
      const isValley = sh.key === 'valley';
      const rect = isValley ? [0, 0, 1, 1] : studyRect(W, Hh);
      const baked = stills.find((b) => b.sh === sh && b.row >= b.h && b.h > 0);
      const k = clamp((s - sh.from) / Math.max(Math.min(sh.to, STORY) - sh.from, 1e-3), 0, 1);
      const gain = (typeof sh.gain === 'function' ? sh.gain(s) : sh.gain ?? 1) * (titled ? 0.5 + 0.06 * Math.sin(wall * 1.3) : 1);
      params.push({
        tex: baked ? baked.tex : slot.tex, rect, g: [w, sh.sat ?? 1, gain, sh.cold ?? 0],
        tint: sh.tint || [1, 1, 1],
        z: [sh.zoom ? sh.zoom[0] + (sh.zoom[1] - sh.zoom[0]) * k : 1, rect[3] - rect[1] < 0.999 ? 0.07 : 0],
      });
      if (baked) return;
      const me = params[params.length - 1];
      if (isValley && valleyKept) {
        size(slot, V.w, V.h);
        valleyFrame(slot.fbo, clock, wall, extra);
        sawValley = true; staged_ = true;
        last = { clock, wall, extra, w: V.w, h: V.h };
        return;
      }
      const job = !isValley && reel.ok && reel.by.get(sh);
      const kept = job && reelFrame(job, s, busy);
      if (kept) { me.tex = kept; if (i === 0) reeled = true; return; }
      let sc = scaleOf(sh.key, W * (rect[2] - rect[0]), Hh * (rect[3] - rect[1]));
      if (still) sc = Math.max(sc, Math.min(maxScale(), 0.8));
      const pw = Math.max(2, Math.round(W * (rect[2] - rect[0]) * sc)), ph = Math.max(2, Math.round(Hh * (rect[3] - rect[1]) * sc));
      size(slot, pw, ph);
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.fbo);
      gl.viewport(0, 0, pw, ph);
      if (isValley) {
        sawValley = true;
        const U = valleyUniforms(clock, wall, pw, ph, extra);
        gl.uniform1f(U.uStride, 1);
        gl.uniform1i(U.uView, 0);
        last = { clock, wall, extra, w: pw, h: ph };
      } else {
        const { prog, U } = programs[sh.key];
        gl.useProgram(prog);
        studyUniforms(U, sh, s, pw, ph);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    frame++;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    const C = composer.U;
    gl.useProgram(composer.prog);
    gl.uniform2f(C.uRes, cw, ch);
    ['a', 'b'].forEach((n, i) => {
      const p = params[i] || { rect: [0, 0, 1, 1], g: [0, 1, 1, 0], z: [1, 0], tint: [1, 1, 1] };
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, p.tex || slots[i].tex);
      gl.uniform1i(C[`u${n.toUpperCase()}`], i);
      gl.uniform4f(C[`uR${n}`], ...p.rect);
      gl.uniform4f(C[`uG${n}`], ...p.g);
      gl.uniform2f(C[`uZ${n}`], ...p.z);
      gl.uniform3f(C[`uT${n}`], ...p.tint);
      gl.uniform4f(C[`uC${n}`], ...(p.crop || [1, 1, 0, 0]));
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // follow the frame rate, judging only the picture that is mostly on screen
    const main = active[0]?.sh.key || '';
    if (!still && main && main === lastKey && lastDraw && !reeled && !(staged_ && main === 'valley')) {
      const ms = wall * 1000 - lastDraw;
      if (ms > 40) { slow += ms > 90 ? 3 : 1; fast = 0; } else if (ms < 22) { fast++; slow = 0; } else { slow = 0; fast = 0; }
      if (slow > 6 && scales[main] > 0.22) { scales[main] *= ms > 90 ? 0.7 : 0.85; slow = 0; }
      if (fast > 90 && scales[main] < maxScale()) { scales[main] = Math.min(maxScale(), scales[main] * 1.12); fast = 0; }
    } else { slow = 0; fast = 0; }
    lastKey = main;
    lastDraw = wall * 1000;
    if (!sawValley) last = null;
  };

  cost.valley = measure(programs.valley, 'valley');

}

// ---- labels that sit on lights: a memory, or the number the machine gave it
const stage = document.querySelector('.stage');
const WINDOWS = [
  { from: 20.2, to: 24.5, kind: 'mem', count: 3, gap: 0.9 },
  { from: 70.6, to: 79.8, kind: 'num', count: 9, gap: 0.6 },
  { from: 85.2, to: 88.6, kind: 'mem', count: 5, gap: 0.25 },
];
const labels = Array.from({ length: 9 }, () => { const el = document.createElement('p'); el.className = 'tag'; stage.appendChild(el); return { el, id: -1, missed: 0 }; });
let activeWindow = -1, lastProbe = 0, memoryCursor = 0;

function chooseLights(win) {
  const portrait = window.innerHeight > window.innerWidth;
  const aspect = window.innerWidth / window.innerHeight;
  const mem = win.kind === 'mem';
  const spread = mem ? 0.3 : 0.2;
  const top = portrait ? 0.4 : 0.4, bottom = mem ? (portrait ? 0.68 : 0.62) : 0.86;
  const found = findLights().filter((l) => l.x > (mem ? (portrait ? 0.27 : 0.14) : 0.06) && l.x < (mem ? (portrait ? 0.73 : 0.86) : 0.94) && l.y > top && l.y < bottom
    && !(portrait ? l.y > 0.7 && l.y < 0.9 : l.y > 0.6 && l.y < 0.88 && l.x > 0.22 && l.x < 0.78));   // keep clear of the caption
  found.sort((a, b) => ((a.id * 131) % 97) - ((b.id * 131) % 97));   // stable shuffle
  const picked = [];
  for (const l of found) {
    if (picked.length >= win.count) break;
    if (picked.every((p) => Math.hypot((p.x - l.x) * Math.max(aspect, 1), (p.y - l.y) / Math.min(aspect, 1)) > spread)) picked.push(l);
  }
  return picked;
}

function updateLabels(s, wall) {
  const wi = WINDOWS.findIndex((w) => s >= w.from && s < w.to);
  if (wi !== activeWindow) {
    activeWindow = wi;
    labels.forEach((l) => { l.id = -1; l.el.classList.remove('on'); });
    if (wi >= 0) {
      const win = WINDOWS[wi];
      chooseLights(win).forEach((light, i) => {
        const l = labels[i];
        l.id = light.id; l.missed = 0; l.order = i;
        l.el.className = `tag ${win.kind}`;
        l.el.textContent = win.kind === 'mem' ? MEMORIES[(wi * 11 + i * 5 + light.id) % MEMORIES.length] : String(((light.id + 1) * 7919) % 90000 + 10000);
        l.x = light.x; l.y = light.y;        // a label stays where its light was found
        l.el.style.left = `${light.x * 100}%`; l.el.style.top = `${light.y * 100}%`;
      });
      lastProbe = wall;
    }
    return;
  }
  if (wi < 0) return;
  const win = WINDOWS[wi];
  let now = null;
  if (wall - lastProbe > 0.35) { now = findLights(); lastProbe = wall; }
  for (const l of labels) {
    if (l.id < 0) continue;
    if (now) {
      // is its light still lit? look only right where it was
      if (now.some((h) => h.id === l.id && Math.abs(h.x - l.x) < 0.03 && Math.abs(h.y - l.y) < 0.03)) l.missed = 0;
      else l.missed++;
    }
    // a label leaves when its light goes out
    l.el.classList.toggle('on', l.missed < 2 && s >= win.from + l.order * win.gap && s < win.to - 0.6);
  }
}

// ---- the clock, captions and controls
const lineEls = Object.fromEntries([...document.querySelectorAll('[data-line]')].map((el) => [el.dataset.line, el]));
const playBtn = document.querySelector('.play');
const soundBtn = document.querySelector('.sound');
const beginBtn = document.querySelector('.begin');
const trackEl = document.querySelector('.track');
const bar = document.querySelector('.bar');
const afterEl = document.querySelector('.after');
const touchEl = document.querySelector('.touched');


let rolling = false, baseT = 0, baseClock = 0;   // rolling: sound is loaded and the clock is running
let lastStill = 0;
let endedAt = 0;                                  // wall time the film finished, 0 while it has not

function captions() {
  const s = story(t);
  const over = endedAt > 0;
  const since = over ? performance.now() / 1000 - endedAt : 0;
  const lingering = since > 3.5;
  lineEls.intro.classList.toggle('on', !started);
  for (const [id, a, b] of LINES) lineEls[id].classList.toggle('on', started && s >= a && s < b && !(id === 'card' && lingering));
  afterEl.classList.toggle('on', since > 14);
  setTokens(track.tokens(s));
  trackEl.querySelector('.fill').style.setProperty('--p', `${(t / DURATION) * 100}%`);
  trackEl.setAttribute('aria-valuenow', Math.round(t));
  trackEl.setAttribute('aria-valuemax', Math.round(DURATION));
  playBtn.textContent = playing ? 'pause' : t >= DURATION ? 'again' : 'play';
  playBtn.setAttribute('aria-label', playing ? 'Pause the film' : 'Play the film');
  soundBtn.textContent = sound.muted ? 'sound off' : 'sound on';
}

// The film starts as soon as a few seconds of it are drawn, and drawing carries on ahead of it.
// If the film catches up with the drawing it waits, like a stream buffering, then goes on.
const LEAD = 3, RESUME = 6;     // seconds that must be drawn ahead before it starts, and before it goes on after waiting
const waitEl = document.querySelector('.buffering');
let stalled = false;
function buffer() {
  const st = reelState();
  if (!st || !playing) { if (stalled) { stalled = false; waitEl.classList.remove('on'); } return; }
  const gap = st.until - t;
  if (!stalled && rolling && gap < 0.2 && gap > -1) {       // (further behind than that is a jump into undrawn film: draw it live)
    stalled = true; rolling = false;
    sound.pause();
    waitEl.classList.add('on');
  } else if (stalled && (gap >= RESUME || gap <= -1)) {
    stalled = false;
    waitEl.classList.remove('on');
    sound.play(t).then(() => { if (playing && !stalled) { baseT = t; baseClock = sound.now(); rolling = true; } });
  }
}

// the title says how far the drawing has got
const noteEl = document.querySelector('.rendering');
const meterEl = document.querySelector('.meter');
let canStart = false;
function rendering() {
  const st = reelState();
  canStart = !st || st.until - t >= LEAD;
  beginBtn.disabled = !canStart;
  const pct = st ? Math.floor(100 * st.done / Math.max(st.total, 1e-9)) : 100;
  const preparing = st && !canStart && st.total <= 1;       // shaders are still being compiled
  beginBtn.textContent = canStart ? 'Play the film' : 'Loading';
  beginBtn.classList.toggle('busy', !canStart);
  meterEl.classList.toggle('on', !!st && pct < 100);
  meterEl.classList.toggle('wait', !canStart);
  meterEl.firstElementChild.style.width = `${pct}%`;
  meterEl.setAttribute('aria-valuenow', pct);
  noteEl.textContent = !st ? 'drawn live in your browser, from code' : pct >= 100 ? 'every frame drawn in your browser, from code' : `every frame is drawn in your browser, from code · ${pct}%`;
}

async function play() {
  if (playing) return;
  if (!started && !canStart) return;
  if (t >= DURATION) t = 0;
  endedAt = 0;
  started = true;
  playing = true;
  captions();
  playBtn.textContent = 'loading';
  await sound.play(t);
  if (!playing) { sound.pause(); return; }   // paused while it was loading
  baseT = t; baseClock = sound.now(); rolling = true;
  captions();
}
function pause() {
  if (!playing) return;
  playing = false;
  stalled = false; waitEl.classList.remove('on');
  rolling = false;
  sound.pause();
  captions();
}
function seek(to) {
  t = Math.min(Math.max(to, 0), DURATION - 0.01);
  endedAt = 0;
  started = true;
  dirty = true;
  if (playing) { sound.seek(t); baseT = t; baseClock = sound.now(); } else sound.stop();
  captions();
}

function loop(now) {
  requestAnimationFrame(loop);
  const wall = now / 1000;
  if (playing && rolling) {
    t = baseT + (sound.now() - baseClock);
    if (t >= DURATION) { t = DURATION; playing = false; rolling = false; sound.stop(); endedAt = wall; }
    captions();
  }
  // once it is over the valley stays alive: mist drifts, lights flicker, and they can be touched
  if (endedAt) {
    const settled = wall - endedAt > 19;   // night has fallen; from here a few frames a second is plenty
    if (!settled || wall - lastStill > 0.1) { draw(t, wall, wall - endedAt, settled); lastStill = wall; }
    captions();
    return;
  }
  if (playing || dirty || !started) { dirty = false; draw(t, wall); updateLabels(story(t), wall); }
}
requestAnimationFrame(loop);

// Drawing the film ahead does not wait for the screen's refresh: it runs flat out in short
// turns, handing control back between them so the page stays responsive. While the film is
// playing it takes about half of each frame's time and leaves the rest for the picture.
const pump = new MessageChannel();
pump.port1.onmessage = () => {
  const busy = reelWork(playing && !stalled ? 13 : 28);
  if (!started) rendering();
  buffer();
  if (!busy) setTimeout(() => pump.port2.postMessage(0), 400);
  else if (playing && !stalled) setTimeout(() => pump.port2.postMessage(0), 4);
  else pump.port2.postMessage(0);
};
pump.port2.postMessage(0);

// after the film: touch a light, read what it was
let touchFade = 0;
function touch(e) {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const aspect = r.width / r.height;
  let best = null, bestD = 0.05;
  for (const l of findLights()) {
    const d = Math.hypot((l.x - x) * Math.max(aspect, 1), (l.y - y) / Math.min(aspect, 1));
    if (d < bestD) { best = l; bestD = d; }
  }
  if (!best) return;
  touchEl.textContent = MEMORIES[(best.id * 7) % MEMORIES.length];
  touchEl.style.left = `${Math.min(Math.max(best.x * 100, 22), 78)}%`;
  touchEl.style.top = `${best.y * 100}%`;
  touchEl.classList.add('on');
  clearTimeout(touchFade);
  touchFade = setTimeout(() => touchEl.classList.remove('on'), 5200);
}

const toggle = () => (playing ? pause() : play());
beginBtn.addEventListener('click', play);
playBtn.addEventListener('click', toggle);
soundBtn.addEventListener('click', () => { sound.setMuted(!sound.muted); captions(); });
canvas.addEventListener('click', (e) => { if (endedAt) touch(e); else if (started) toggle(); });
trackEl.addEventListener('pointerdown', (e) => {
  const r = trackEl.getBoundingClientRect();
  const at = (x) => seek(((x - r.left) / r.width) * DURATION);
  at(e.clientX);
  trackEl.setPointerCapture(e.pointerId);
  const move = (m) => at(m.clientX);
  trackEl.addEventListener('pointermove', move);
  trackEl.addEventListener('pointerup', () => trackEl.removeEventListener('pointermove', move), { once: true });
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  if (e.code === 'ArrowRight') seek(t + 5);
  if (e.code === 'ArrowLeft') seek(t - 5);
});
window.addEventListener('resize', () => { dirty = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

let idle = 0;
const wake = () => { bar.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => playing && bar.classList.add('idle'), 2600); };
['pointermove', 'pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, wake, { passive: true }));

const fromHash = () => { if (/^#t=[\d.]+$/.test(location.hash)) seek(parseFloat(location.hash.slice(3))); };
window.addEventListener('hashchange', fromHash);
fromHash();
captions();
window.__film = { seek, play, pause, findLights, ready, get t() { return t; }, sound, reel: () => reelState() };
