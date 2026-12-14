import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@fontsource-variable/geist-mono';
import './style.css';
import worldSrc from './world.bundled.glsl?raw';
import { MEMORIES } from './memories.js';
import { renderNotes } from './notes.js';

renderNotes(document.getElementById('notes'));

// One fixed canvas holds a ray-marched landscape. Its sun sits where the real sun is over
// Himachal right now. Ray marching is expensive, so nothing is drawn unless something
// changed: a rough frame while you drag, then a sharp one, built a strip at a time so a slow
// phone never has to swallow the whole picture in one go.

const PLACE = { name: 'Himachal', lat: 32.1, lon: 77.2, utcOffsetMin: 330 };   // around Kullu
const HOME_HEADING = 3.55;          // where the camera looks when the page opens
const COMPASS_TURN = 0;             // rotates the world's idea of north under the fixed terrain

const canvas = document.getElementById('world');
const statusEl = document.getElementById('status');
const hintEl = document.getElementById('hint');
const timeEl = document.getElementById('time');
const nowEl = document.getElementById('now');
const memoryEl = document.getElementById('memory');

// ---------------------------------------------------------------- the sun
const RAD = Math.PI / 180;
function sunAt(ms) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0;            // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = 18.697374558 + 24.06570982441908 * d;          // hours
  const ha = (gmst * 15 + PLACE.lon) * RAD - ra;
  const lat = PLACE.lat * RAD;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha));
  return { el, az };                                          // az clockwise from north
}

const state = { heading: HOME_HEADING, minutes: null };       // minutes: null means "now"

function placeMinutesNow() {
  const t = new Date(Date.now() + PLACE.utcOffsetMin * 60000);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
}
function shownMs() {
  if (state.minutes === null) return Date.now();
  const shifted = Date.now() + PLACE.utcOffsetMin * 60000;
  const midnight = Math.floor(shifted / 86400000) * 86400000 - PLACE.utcOffsetMin * 60000;
  return midnight + state.minutes * 60000;
}
function clock(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

function describe() {
  const min = state.minutes === null ? placeMinutesNow() : state.minutes;
  const sun = sunAt(shownMs());
  const deg = Math.round(Math.abs(sun.el) / RAD);
  const where = sun.el >= 0 ? `sun ${deg}° up` : `sun ${deg}° below horizon`;
  statusEl.textContent = `${clock(min)} in ${PLACE.name} · ${where}`;
  const dark = sun.el < 0.02;
  hintEl.textContent = dark
    ? 'every light is someone · touch one'
    : 'lights come on after dark · slide the time';
  if (state.minutes === null) timeEl.value = min;
  timeEl.setAttribute('aria-valuetext', clock(min));
  nowEl.hidden = state.minutes === null;
  return sun;
}

// ---------------------------------------------------------------- drawing
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform int iFrame;
uniform vec2 uOrigin;
out vec4 outColor;
${worldSrc}
void main() { vec4 c; mainImage(c, gl_FragCoord.xy + uOrigin); outColor = c; }`;

function compile(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}

function start() {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindVertexArray(gl.createVertexArray());
  const u = (name) => gl.getUniformLocation(prog, name);
  const loc = { res: u('iResolution'), frame: u('iFrame'), origin: u('uOrigin'), sun: u('uSunDir'), heading: u('uHeading'), view: u('uView') };

  function target(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }
  function drop(t) { if (t) { gl.deleteFramebuffer(t.fbo); gl.deleteTexture(t.tex); } }
  const pickTarget = target(1, 1);

  const ROUGH = 0.36;                 // canvas pixels per CSS pixel while things are moving
  const MAX_PIXELS = 2.6e6;
  let quality = 1;                    // backs off if this machine is slow
  let frame = 0, sun = describe(), job = null, settle = 0, sharpSize = null;

  function size(scale) {
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    let w = Math.round(cw * scale), h = Math.round(ch * scale);
    const over = (w * h) / MAX_PIXELS;
    if (over > 1) { w = Math.round(w / Math.sqrt(over)); h = Math.round(h / Math.sqrt(over)); }
    return [Math.max(2, w), Math.max(2, h)];
  }
  function setUniforms(w, h, view) {
    const az = sun.az + COMPASS_TURN;
    gl.uniform3f(loc.res, w, h, 1);
    gl.uniform1i(loc.frame, frame++);
    gl.uniform3f(loc.sun, Math.sin(az) * Math.cos(sun.el), Math.sin(sun.el), -Math.cos(az) * Math.cos(sun.el));
    gl.uniform1f(loc.heading, state.heading);
    gl.uniform1i(loc.view, view);
  }

  function rough() {
    cancelSharp();
    const [w, h] = size(ROUGH);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, w, h);
    setUniforms(w, h, 0);
    gl.uniform2f(loc.origin, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function cancelSharp() {
    if (job) { cancelAnimationFrame(job.raf); drop(job.t); job = null; }
  }
  function sharp() {
    cancelSharp();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const [w, h] = size(dpr * quality);
    const strips = 14;
    job = { t: target(w, h), i: 0, began: performance.now(), raf: 0 };
    const step = () => {
      const { t } = job;
      const y0 = Math.floor((job.i * h) / strips), y1 = Math.floor(((job.i + 1) * h) / strips);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, y0, w, y1 - y0);
      setUniforms(w, h, 0);
      gl.uniform2f(loc.origin, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
      gl.finish();
      if (++job.i < strips) { job.raf = requestAnimationFrame(step); return; }
      // done: put it on screen in one go
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      sharpSize = [w, h];
      const took = performance.now() - job.began;
      if (took > 2600 && quality > 0.5) quality *= 0.8;
      drop(t);
      job = null;
      canvas.classList.add('ready');
    };
    job.raf = requestAnimationFrame(step);
  }

  function changed(delay = 170) {
    sun = describe();
    rough();
    clearTimeout(settle);
    settle = setTimeout(sharp, delay);
  }

  // Which light is under this point? Draw that one pixel in "id" mode and read it back.
  function lightAt(clientX, clientY) {
    const [w, h] = sharpSize || size(1);
    const r = canvas.getBoundingClientRect();
    const px = Math.floor(((clientX - r.left) / r.width) * w);
    const py = Math.floor((1 - (clientY - r.top) / r.height) * h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pickTarget.fbo);
    gl.viewport(0, 0, 1, 1);
    setUniforms(w, h, 9);
    gl.uniform2f(loc.origin, px, py);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const out = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out[1] > 127 ? out[0] : -1;
  }

  // ---- looking around, and touching a light
  let drag = null, fade = 0;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, heading: state.heading, moved: false, t: performance.now() };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) drag.moved = true;
    if (!drag.moved) return;
    state.heading = drag.heading - (dx / canvas.clientHeight) * 1.1;
    changed();
  });
  const release = (e) => {
    if (!drag) return;
    const tap = !drag.moved && Math.abs(e.clientY - drag.y) < 8 && performance.now() - drag.t < 500;
    drag = null;
    if (!tap || sun.el > 0.1) return;
    const id = lightAt(e.clientX, e.clientY);
    if (id < 0) return;
    memoryEl.textContent = MEMORIES[(id * 7) % MEMORIES.length];
    const x = Math.min(Math.max(e.clientX, 130), window.innerWidth - 130);
    memoryEl.style.left = `${x}px`;
    memoryEl.style.top = `${Math.max(e.clientY - 18, 70)}px`;
    memoryEl.classList.add('on');
    clearTimeout(fade);
    fade = setTimeout(() => memoryEl.classList.remove('on'), 5200);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', () => { drag = null; });

  // ---- time
  timeEl.addEventListener('input', () => { state.minutes = Number(timeEl.value); changed(); });
  nowEl.addEventListener('click', () => { state.minutes = null; changed(); });
  setInterval(() => {
    if (state.minutes !== null || document.hidden || drag) return;
    const before = statusEl.textContent;
    sun = describe();
    if (statusEl.textContent !== before && !job) sharp();
  }, 20000);

  let last = '';
  new ResizeObserver(() => {
    const key = `${canvas.clientWidth}x${canvas.clientHeight}`;
    if (key !== last) { last = key; changed(); }
  }).observe(canvas);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => window.location.reload());

  document.documentElement.classList.add('gl');
  window.__world = { state, changed, lightAt };   // handy in the console
}

if (gl) {
  try { start(); } catch (err) { console.error(err); canvas.remove(); describe(); }
} else {
  canvas.remove();
  describe();
}
