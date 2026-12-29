// Draws one frame of the film. Used only by the offline renderer (film/render.mjs), never by the site.
import valleySrc from './valley.glsl?raw';
import { clamp, smooth } from './ease.js';

const studies = import.meta.glob('./studies/*.glsl', { query: '?raw', import: 'default', eager: true });

const VERT = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// A study only knows about pixels. Handing it a different idea of where its pixels are gives it a
// real camera: pushes, pans and tilts are redrawn at full sharpness instead of enlarged.
const CAMERA = `
uniform vec2 kOut, kVirtual, kLook;
uniform float kRoll;
vec4 filmCoord() {
  vec2 d = gl_FragCoord.xy - 0.5 * kOut;
  d = mat2(cos(kRoll), sin(kRoll), -sin(kRoll), cos(kRoll)) * d;
  return vec4(d + 0.5 * kVirtual + kLook * kVirtual.y, 0.0, 1.0);
}
`;
const withCamera = (src) => {
  const s = src.replace(/gl_FragCoord/g, 'filmCoord()');
  const at = s.indexOf('\n', s.lastIndexOf('precision highp')) + 1;
  return s.slice(0, at) + CAMERA + s.slice(at);
};
const VALLEY = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform int iFrame;
out vec4 outColor;
${valleySrc}
void main() { vec4 c; mainImage(c, gl_FragCoord.xy); outColor = c; }`;

const COMPOSE = `#version 300 es
precision highp float;
uniform sampler2D uTex[2];
uniform vec4 uA[2];    // weight, blur (fraction of height), gain, saturation
uniform vec4 uB[2];    // tint rgb, cold
uniform vec4 uC[2];    // slide y (fraction of height), contrast, floor shade, vignette
uniform vec2 uRes;
uniform float uShadow[2]; // how far the shadows turn toward the sky's blue
uniform float uSeam;   // above 0: the second picture sits above a horizon at this height
uniform float uFrame;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 dec(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 tap(int i, vec2 uv, float lod) { return dec((i == 0 ? textureLod(uTex[0], uv, lod) : textureLod(uTex[1], uv, lod)).rgb); }
vec3 layer(int i, vec2 uv) {
  if (uA[i].x <= 0.0) return vec3(0.0);
  vec2 q = uv + vec2(0.0, uC[i].x);
  vec2 texel = 1.0 / vec2(textureSize(uTex[0], 0));
  vec3 c = vec3(0.0);
  float r = uA[i].y;
  if (r < 0.0006) {
    for (int k = 0; k < 4; k++) c += tap(i, q + (vec2(k & 1, k >> 1) - 0.5) * texel, 0.0);
    c *= 0.25;
  } else {
    // a lens out of focus: a disc of samples, with bright points kept bright so they open into circles
    float n = 0.0, lod = max(0.0, log2(r / texel.y * 0.16));
    float turn = 6.2831853 * hash(gl_FragCoord.xy);
    for (int k = 0; k < 160; k++) {
      float f = (float(k) + 0.5) / 160.0, a = float(k) * 2.39996323 + turn;
      vec3 s = tap(i, q + sqrt(f) * r * vec2(cos(a) * uRes.y / uRes.x, sin(a)), lod);
      float l = max(s.r, max(s.g, s.b)), w = 1.0 + 7.0 * l * l * l;
      c += s * w; n += w;
    }
    c /= n;
  }
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(y), c, uA[i].w) * uB[i].rgb;
  c = mix(c, y * vec3(0.62, 0.86, 1.22), uB[i].a) * uA[i].z;
  c = mix(c, y * uA[i].z * vec3(0.66, 0.84, 1.30), uShadow[i] * (1.0 - smoothstep(0.03, 0.34, y * uA[i].z)));
  c = pow(max(c, 0.0), vec3(uC[i].y));
  c *= 1.0 - uC[i].z * smoothstep(0.42, 0.02, uv.y);
  vec2 v = (uv - 0.5) * vec2(min(uRes.x / uRes.y, 1.78), 1.0);
  c *= 1.0 - uC[i].w * smoothstep(0.25, 1.05, length(v));
  return c;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 a = layer(0, uv), b = layer(1, uv);
  vec3 c;
  if (uSeam > -5.0) {
    float edge = uSeam + 0.05 * (uv.x - 0.5) * (uv.x - 0.5) * -1.0 + 0.006 * sin(uv.x * 23.0) + 0.003 * sin(uv.x * 71.0 + 1.0) + 0.0015 * sin(uv.x * 190.0);
    float k = smoothstep(-0.0015, 0.0015, uv.y - edge);
    a *= 0.35 + 0.65 * smoothstep(0.0, 0.5, edge - uv.y);
    c = mix(a, b, k);
  } else c = a * uA[0].x + b * uA[1].x;
  float n = hash(gl_FragCoord.xy + uFrame * 7.13) + hash(gl_FragCoord.yx + uFrame * 3.71 + 11.0) - 1.0;
  o = vec4(enc(clamp(c, 0.0, 1.0)) + n / 255.0, 1.0);
}`;

export async function createStage(canvas, W, H, ss, SHOTS) {
  canvas.width = W; canvas.height = H;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  gl.getExtension('EXT_color_buffer_float');
  const compile = (frag, name) => {
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(o)}`); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(prog)}`);
    const U = {};
    for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(prog, i).name.replace(/\[0\]$/, ''); U[n] = gl.getUniformLocation(prog, n); }
    return { prog, U };
  };
  gl.bindVertexArray(gl.createVertexArray());
  const programs = { valley: compile(VALLEY, 'valley') };
  const program = (k) => programs[k] || (programs[k] = compile(withCamera(studies[`./studies/${k}.glsl`]), k));
  const composer = compile(COMPOSE, 'compose');
  const portrait = H > W;

  const w = W * ss, h = H * ss;
  const slots = [0, 1].map(() => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 9, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo };
  });
  const px = new Uint8Array(4);

  function valleyUniforms(v, w, h) {
    const { prog, U } = programs.valley;
    gl.useProgram(prog);
    const f = (n, x) => gl.uniform1f(U[n], x);
    gl.uniform3f(U.iResolution, w, h, 1);
    f('iTime', v.time); gl.uniform1i(U.iFrame, Math.round(v.time * 30)); gl.uniform1i(U.uView, 0);
    gl.uniform3f(U.uSunDir, Math.sin(v.az) * Math.cos(v.el), Math.sin(v.el), -Math.cos(v.az) * Math.cos(v.el));
    f('uHeading', v.heading); gl.uniform3f(U.uCam, ...v.cam); f('uPitch', v.pitch);
    f('uLit', v.lit); f('uWorld', v.world ?? 1); f('uSpark', 0); f('uBeat', 0);
    f('uScan', v.scan ?? 0); f('uMachine', v.machine ?? 0); f('uCold', v.cold ?? 0); f('uStars', v.stars ?? 1);
    gl.uniform4f(U.uHole, ...(v.hole || [0, 0, 0, 0])); gl.uniform3f(U.uSparkAt, 0, 0, 1);
    gl.uniform4f(U.uHome, ...v.home);
    return U;
  }

  function picture(sh, T, slot) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.fbo);
    gl.viewport(0, 0, w, h);
    if (sh.key === 'valley') valleyUniforms(sh.valley(T, portrait), w, h);
    else {
      const { prog, U } = program(sh.key);
      const c = { x: 0, y: 0, z: 1, r: 0, ...(sh.cam ? sh.cam(T, portrait) : {}) };
      const tall = h * c.z * (portrait ? 0.6 : 1), res = [tall * (sh.aspect || 16 / 9), tall];
      gl.useProgram(prog);
      const t = sh.t(T);
      gl.uniform2f(U.kOut, w, h); gl.uniform2f(U.kVirtual, ...res); gl.uniform2f(U.kLook, c.x, c.y); gl.uniform1f(U.kRoll, c.r);
      if (U.uResolution) gl.uniform2f(U.uResolution, ...res);
      if (U.iResolution) gl.uniform3f(U.iResolution, ...res, 1);
      if (U.uTime) gl.uniform1f(U.uTime, t);
      if (U.iTime) gl.uniform1f(U.iTime, t);
      if (U.uOpen) gl.uniform1f(U.uOpen, sh.open ? sh.open(T) : 0);
      if (U.uLightMode) gl.uniform1i(U.uLightMode, sh.light || 0);
      if (U.uCamMode) gl.uniform1i(U.uCamMode, 0);
      for (const [n, fn] of Object.entries(sh.set || {})) gl.uniform1f(U[n], typeof fn === 'function' ? fn(T) : fn);
    }
    // in bands, so one heavy picture cannot trip the graphics driver's time limit
    gl.enable(gl.SCISSOR_TEST);
    const bands = sh.bands || 4;
    for (let i = 0; i < bands; i++) {
      const y0 = Math.round((h * i) / bands), y1 = Math.round((h * (i + 1)) / bands);
      gl.scissor(0, y0, w, y1 - y0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (bands > 4) gl.readPixels(0, y0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  // which shots are on screen, and how much of each. x: seconds the shot takes to arrive, 0 for a cut
  function weights(T) {
    const on = [];
    SHOTS.forEach((sh, i) => {
      const next = SHOTS[i + 1], x = sh.x || 0, out = next && next.from < sh.to ? next.x || 0 : sh.fade || 0;
      const a = sh.from, b = sh.to;
      if (T < a || T >= b) return;
      const up = x ? smooth(a, a + x, T) : 1, down = out ? 1 - smooth(b - out, b, T) : 1;
      on.push({ sh, w: up * down });
    });
    return on.slice(-2);
  }
  const val = (v, T, d) => (v === undefined ? d : typeof v === 'function' ? v(T) : v);

  function draw(T, frame) {
    const on = weights(T);
    on.forEach(({ sh }, i) => picture(sh, T, slots[i]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    const { prog, U } = composer;
    gl.useProgram(prog);
    const A = [], B = [], C = [], D = [];
    for (let i = 0; i < 2; i++) {
      const o = on[i], sh = o?.sh || {};
      A.push(o ? o.w : 0, val(sh.blur, T, 0), val(sh.gain, T, 1), val(sh.sat, T, 1));
      B.push(...val(sh.tint, T, [1, 1, 1]), val(sh.cold, T, 0));
      C.push(val(sh.slide, T, 0), val(sh.contrast, T, 1), val(sh.shade, T, 0.45), val(sh.vignette, T, 0.35));
      D.push(val(sh.shadow, T, 0));
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, slots[i].tex);
    }
    gl.uniform1iv(U.uTex, [0, 1]);
    gl.uniform4fv(U.uA, A); gl.uniform4fv(U.uB, B); gl.uniform4fv(U.uC, C); gl.uniform1fv(U.uShadow, D);
    gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uFrame, frame % 1024);
    const seam = on.length === 2 ? on[1].sh.seam?.(T) : undefined;
    gl.uniform1f(U.uSeam, seam ?? -10);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }
  const buf = new Uint8Array(W * H * 4);
  const pixels = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf); return buf; };

  // the valley shader's two measuring views, in floats: 8 the place on the ground, 9 which light
  function probe(v, view, pw, ph) {
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, pw, ph);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const U = valleyUniforms(v, pw, ph);
    gl.uniform1i(U.uView, view);
    gl.viewport(0, 0, pw, ph); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const out = new Float32Array(pw * ph * 4);
    gl.readPixels(0, 0, pw, ph, gl.RGBA, gl.FLOAT, out);
    gl.deleteFramebuffer(fbo); gl.deleteTexture(tex);
    return out;
  }
  return { draw, pixels, probe, clamp };
}
