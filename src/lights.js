import { MEMORIES } from './memories.js';

// Every light in the valley is someone. The positions were measured when the picture was made
// (film/lights.mjs), so touching one needs no graphics work here: only the nearest point.
export function touchLights({ surface, note, when, view }) {
  const load = {};
  const lights = (tall) => (load[tall] ||= fetch(`/film/lights-${tall ? 'tall' : 'wide'}.json`).then((r) => r.json()).catch(() => []));
  let hide = 0;
  // the picture fills the window like object-fit: cover, so undo that to find where a point lands
  const map = () => {
    const w = innerWidth, h = innerHeight, tall = h > w, ar = tall ? 9 / 16 : 16 / 9;
    const s = Math.max(w / ar, h);
    return { tall, x: (u) => w / 2 + (u - 0.5) * s * ar, y: (v) => h / 2 + (v - 0.5) * s };
  };
  async function nearest(px, py, reach) {
    const m = map(); let best = null, bd = reach;
    for (const [u, v, id] of await lights(m.tall)) {
      const d = Math.hypot(m.x(u) - px, m.y(v) - py);
      if (d < bd) { bd = d; best = { x: m.x(u), y: m.y(v), id }; }
    }
    return best;
  }
  function say(l) {
    clearTimeout(hide);
    note.textContent = MEMORIES[l.id % MEMORIES.length];
    const half = Math.min(150, innerWidth * 0.38);
    note.style.left = `${Math.min(Math.max(l.x, half + 16), innerWidth - half - 16)}px`;
    note.style.top = `${Math.max(l.y, 80)}px`;
    note.classList.add('on');
    hide = setTimeout(() => note.classList.remove('on'), 5200);
  }
  surface.addEventListener('click', async (e) => {
    if (!when() || e.target.closest('a, button')) return;
    const l = await nearest(e.clientX, e.clientY, 60);
    if (l) say(l); else note.classList.remove('on');
  });
  return {
    ready: () => lights(innerHeight > innerWidth),
    quiet: () => note.classList.remove('on'),
    async another() { const all = await lights(innerHeight > innerWidth), m = map(); const inside = all.filter(([u, v]) => m.x(u) > 40 && m.x(u) < innerWidth - 40 && m.y(v) < innerHeight * 0.8); const [u, v, id] = inside[Math.floor(Math.random() * inside.length)] || []; if (id !== undefined) say({ x: m.x(u), y: m.y(v), id }); },
  };
}
