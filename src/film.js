import '@fontsource-variable/figtree';
import './film.css';
import { LINES, MESSAGE, SWEEP, HER_VOICE, ITS_VOICE, FILM_END } from './captions.js';
import { touchLights } from './lights.js';

// The film is an ordinary video. The words are real text laid over it, so they stay sharp,
// can be read aloud and take up no room in the file.
const $ = (s) => document.querySelector(s);
const video = $('#film'), body = document.body, bar = $('.bar'), track = $('.track');
const playBtn = $('.play'), soundBtn = $('.sound'), waiting = $('.waiting'), after = $('.after');

// ---------------------------------------------------------------- which file suits this device
async function choose() {
  const tall = innerHeight > innerWidth, dir = tall ? '/film/tall' : '/film/wide';
  const type = { av1: 'video/mp4; codecs="av01.0.08M.10"', h264: 'video/mp4; codecs="avc1.640028"' };
  const smooth = async (contentType, width, height, bitrate) => {
    try {
      const r = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType, width, height, bitrate, framerate: 30 } });
      return r.supported && r.smooth && r.powerEfficient;
    } catch { return false; }
  };
  const [w, h] = tall ? [1080, 1920] : [1920, 1080];
  const big = Math.min(screen.width, screen.height) * devicePixelRatio > 760 && !navigator.connection?.saveData;
  const list = [`${dir}-720.mp4`, '/film/wide-720.mp4'];                  // these play on anything
  if (big && await smooth(type.h264, w, h, 2.4e6)) list.unshift(`${dir}-1080.mp4`);
  if (big && await smooth(type.av1, w, h, 7e5)) list.unshift(`${dir}-1080.av1.mp4`);
  return [...new Set(list)];
}
// The address is set as soon as it is known, so that a press of the button can start the film at once:
// browsers only allow sound in direct answer to a press.
let files = [];
const ready = choose().then((list) => { files = list; video.src = files.shift(); });

// ---------------------------------------------------------------- the words
const lines = LINES.map(([id, from, to]) => ({ id, from, to, el: $(`[data-line="${id}"]`), on: false }));
const span = (word, at, parent) => {
  const el = document.createElement('span');
  el.textContent = word;
  parent.append(el, ' ');
  return { el, at };
};
const words = [];
for (const [id, from, list] of [['mother', HER_VOICE, MESSAGE], ['voice', ITS_VOICE, MESSAGE.slice(0, 3)]]) {
  const q = $(`[data-line="${id}"] .message`);
  for (const [w, s] of list) words.push(span(w, from + (s / 4) * SWEEP, q));
}
// what a language model is given in place of that sentence (OpenAI's o200k_base vocabulary)
const NUMBERS = ['3206 802', '1606', '668 13', '9238', '668', '1261', '481', '717', '2237 13'];
const tokens = MESSAGE.map(([w], i) => ({ w, n: NUMBERS[i], at: 66.5 + i * 0.24, ...span(w, 0, $('.tokens')), at2: 66.5 + i * 0.24 }));

function words_at(t) {
  for (const l of lines) {
    const on = t >= l.from && t < l.to;
    if (on !== l.on) { l.on = on; l.el.classList.toggle('on', on); }
  }
  for (const w of words) w.el.classList.toggle('said', t >= w.at);
  for (const k of tokens) {
    const num = t >= k.at2;
    if (k.num !== num) { k.num = num; k.el.textContent = num ? k.n : k.w; k.el.classList.toggle('num', num); }
  }
}

// ---------------------------------------------------------------- playing
let started = false, idle = 0, scrubbing = false;
function show() {
  const t = video.currentTime;
  words_at(started ? t : -1);
  const p = Math.min(t / FILM_END, 1);
  track.style.setProperty('--p', p);
  track.setAttribute('aria-valuenow', Math.round(Math.min(t, FILM_END)));
  track.setAttribute('aria-valuetext', `${Math.floor(t / 60)} min ${Math.floor(t % 60)} s`);
  after.classList.toggle('on', video.ended);
  body.classList.toggle('ended', video.ended);
}
function loop() { show(); if (!video.paused && !video.ended) requestAnimationFrame(loop); }
function wake() {
  body.classList.remove('idle');
  clearTimeout(idle);
  if (!video.paused) idle = setTimeout(() => body.classList.add('idle'), 2400);
}
async function begin(at = 0) {
  if (!video.src) await ready;
  started = true;
  if (at || video.ended) video.currentTime = at;
  const go = video.play();
  body.classList.add('playing');
  $('.title').classList.remove('on');
  try { await go; } catch (e) {
    if (e.name !== 'NotAllowedError') return;      // a missing file is dealt with below
    started = false;                               // the browser wants a press on this page first
    body.classList.remove('playing');
    $('.title').classList.add('on');
  }
}
const toggle = () => { if (!started || video.ended) begin(); else if (video.paused) video.play(); else video.pause(); };
const seek = (t) => { video.currentTime = Math.min(Math.max(t, 0), video.duration || FILM_END); show(); wake(); };

video.addEventListener('play', () => { playBtn.textContent = 'Pause'; loop(); wake(); });
video.addEventListener('pause', () => { playBtn.textContent = 'Play'; show(); wake(); });
video.addEventListener('ended', () => { playBtn.textContent = 'Play'; show(); wake(); });
let slow = 0;
const here = () => { clearTimeout(slow); waiting.classList.remove('on'); body.classList.add('rolling'); };   // a real frame is on screen
video.addEventListener('seeked', () => { here(); show(); });
video.addEventListener('waiting', () => { clearTimeout(slow); slow = setTimeout(() => waiting.classList.add('on'), 500); });
video.addEventListener('playing', here);
video.addEventListener('error', () => {              // missing, or more than this browser can really play: try the next
  const t = video.currentTime, next = files.shift();
  if (!next) { waiting.textContent = 'The film could not be loaded. Check your connection and reload.'; waiting.classList.add('on'); return; }
  video.src = next;
  if (started) { if (t) video.currentTime = t; video.play().catch(() => {}); }
});

$('.begin').addEventListener('click', () => begin());
$('.begin').addEventListener('pointerenter', () => { video.preload = 'auto'; }, { once: true });
$('.again').addEventListener('click', () => begin());
playBtn.addEventListener('click', toggle);
const setSound = (m) => { video.muted = m; soundBtn.textContent = m ? 'Sound off' : 'Sound on'; };
soundBtn.addEventListener('click', () => setSound(!video.muted));

const place = (e) => { const r = track.getBoundingClientRect(); seek(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * FILM_END); };
track.addEventListener('pointerdown', async (e) => { track.setPointerCapture(e.pointerId); scrubbing = true; if (!started) await begin(); place(e); });
track.addEventListener('pointermove', (e) => { if (scrubbing) place(e); });
for (const n of ['pointerup', 'pointercancel']) track.addEventListener(n, () => { scrubbing = false; });
addEventListener('pointermove', wake);
addEventListener('pointerdown', wake);
addEventListener('keydown', (e) => {
  wake();
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const onButton = e.target.closest?.('button, a');
  if (e.key === ' ' && !onButton) { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); seek(video.currentTime + 5); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(video.currentTime - 5); }
  else if (e.key === 'm') setSound(!video.muted);
  else if (e.key === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
});

// ---------------------------------------------------------------- after the film, the valley can be touched
touchLights({ surface: $('.stage'), note: $('.memory'), when: () => video.ended });

if (location.hash === '#play') { history.replaceState(null, '', location.pathname); begin(); }   // from the home page's button
const at = new URLSearchParams(location.search).get('t');     // /singularity/?t=48 opens there, for checking a moment
if (at !== null) { setSound(true); begin(+at).then(() => { if (new URLSearchParams(location.search).has('hold')) video.pause(); }); }
