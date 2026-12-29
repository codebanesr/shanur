import '@fontsource-variable/figtree';
import './style.css';
import { createNight } from './night.js';
import { touchLights } from './lights.js';
import { renderNotes } from './notes.js';

const $ = (s) => document.querySelector(s);
renderNotes($('#notes'));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
const night = createNight($('#night'), { still: calm });
const opening = $('.opening'), veil = $('.veil'), floor = $('.floor'), top = $('.top');

// ---------------------------------------------------------------- scrolling is time passing
// Every section says what time it is when it fills the window; the clock runs evenly in between.
let stops = [];
function measure() {
  const vh = innerHeight, y = scrollY, end = document.documentElement.scrollHeight - vh;
  stops = [];
  for (const el of document.querySelectorAll('[data-t]')) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect(), a = r.top + y, b = a + r.height - vh;
    const v = +el.dataset.veil, f = +(el.dataset.floor ?? 0), t = +el.dataset.t, t2 = +(el.dataset.tEnd ?? t);
    const from = Math.min(Math.max(a - (t2 > t ? 0 : vh * 0.12), 0), end), to = Math.min(Math.max(t2 > t ? b - vh * 0.45 : b, from), end);
    stops.push({ y: from, t, v, f }, { y: to, t: t2, v, f });
    if (t2 > t) stops.push({ y: Math.min(b, end), t: t2, v, f });
  }
  scroll();
}
function scroll() {
  const y = scrollY;
  let i = stops.findIndex((s) => s.y >= y);
  if (i < 0) i = stops.length - 1;
  const b = stops[i], a = stops[Math.max(i - 1, 0)], k = b.y > a.y ? Math.min(Math.max((y - a.y) / (b.y - a.y), 0), 1) : 1;
  const t = a.t + (b.t - a.t) * k;
  night.at(t);
  // ease the shade in and out, so it never seems to start or stop
  const e = k * k * (3 - 2 * k);
  floor.style.opacity = (a.f + (b.f - a.f) * e).toFixed(3);
  veil.style.opacity = (a.v + (b.v - a.v) * e).toFixed(3);
  const gone = Math.min(Math.max((y / innerHeight - 0.16) / 0.34, 0), 1);
  opening.style.opacity = (1 - gone * gone * (3 - 2 * gone)).toFixed(3);
  opening.style.visibility = gone === 1 ? 'hidden' : '';
  top.classList.toggle('away', y > innerHeight * 0.6);
  document.body.classList.toggle('arrived', t > 1.8 && t < 2.1);
  if (Math.abs(y - noteAt) > 40) people.quiet();
}

// ---------------------------------------------------------------- people in the lights
let noteAt = 0;
const people = touchLights({ surface: $('.lights'), note: $('#memory'), when: () => { noteAt = scrollY; return true; } });
$('.another').addEventListener('click', () => { noteAt = scrollY; people.another(); });

let queued = false;
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; scroll(); }); } }, { passive: true });
addEventListener('resize', measure);
addEventListener('load', measure);
document.fonts?.ready.then(measure);
measure();
