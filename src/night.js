// The picture behind the home page: one night over the valley, as a set of stills made in advance
// (film/home.js). Scrolling moves the clock. Two neighbouring stills are blended for the time in
// between, which is all the work the page does, so it runs on any machine.
const A = 22, B = 40, C = 18;
const TIMES = [
  ...Array.from({ length: A }, (_, i) => i / (A - 1)),
  ...Array.from({ length: B }, (_, i) => 1 + (i + 1) / B),
  ...Array.from({ length: C }, (_, i) => 2.15 + (0.85 * i) / (C - 1)),
];
export function createNight(canvas, { still = false } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const flights = (i) => i >= A && i < A + B;             // the way down to the window: moving, so never blended
  // machines with little memory get half the pictures; the blend hides the difference
  const light = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
  const wanted = TIMES.map((_, i) => i).filter((i) => !(still && flights(i) && i !== A + B - 1) && !(light && i % 2 && i !== A - 1 && i !== A + B - 1 && i !== TIMES.length - 1));
  let set = {}, dir = '', t = 0, drawn = '', stopped = 0, scale = 1, last = 0, gaps = [];

  const url = (d, i) => `/night/${d}/${String(i).padStart(2, '0')}.avif`;
  async function load(d, i) {
    if (set[i]) return;
    const img = new Image();
    set[i] = { img, ok: false };
    img.src = url(d, i);
    try { await img.decode(); } catch { return; }
    if (d !== dir) return;
    set[i].ok = true;
    drawn = ''; draw();
  }
  async function fill(d) {
    await load(d, 0);
    // coarse first, so any scroll position has something close, then the rest from here outwards
    const near = () => wanted.filter((i) => !set[i]).sort((a, b) => Math.abs(TIMES[a] - t) - Math.abs(TIMES[b] - t));
    const first = wanted.filter((i) => i % 6 === 0 || i === A - 1 || i === A + B - 1 || i === TIMES.length - 1);
    const run = ++stopped;
    const lane = async (next) => { for (let i = next(); i !== undefined && run === stopped; i = next()) await load(d, i); };
    await Promise.all([1, 2, 3, 4].map(() => lane(() => first.shift())));
    await Promise.all([1, 2, 3, 4].map(() => lane(() => near()[0])));
  }
  // when the page comes to rest on a big sharp screen, fetch the large version of what is showing
  const fine = !light && !still && !navigator.connection?.saveData;
  const sharp = new Map();
  let shown = [], rest = 0;
  async function settle() {
    if (scale < 1) { const was = scale; scale = 1; size(); scale = was; }
    if (!fine || Math.max(canvas.width, canvas.height) < 1700 || !shown.length) return;
    const at = t, d = dir, [lo, hi, k] = shown;
    const get = async (i) => {
      if (sharp.has(d + i)) return sharp.get(d + i);
      const img = new Image(); img.src = `/night/${d}-large/${String(i).padStart(2, '0')}.avif`;
      await img.decode();
      sharp.set(d + i, img);
      if (sharp.size > 6) sharp.delete(sharp.keys().next().value);
      return img;
    };
    try {
      const one = await get(lo), two = k > 0.002 && await get(hi);
      if (at !== t || d !== dir) return;
      cover(one, 1); if (two) cover(two, k);
    } catch { /* the ordinary version is already there */ }
  }
  const cover = (img, a) => {
    const w = canvas.width, h = canvas.height, s = Math.max(w / img.naturalWidth, h / img.naturalHeight), W = img.naturalWidth * s, H = img.naturalHeight * s;
    ctx.globalAlpha = a; ctx.drawImage(img, (w - W) / 2, (h - H) / 2, W, H);
  };
  function draw() {
    const ready = wanted.filter((i) => set[i]?.ok);
    if (!ready.length) return;
    let lo = ready[0], hi = ready[ready.length - 1];
    for (const i of ready) { if (TIMES[i] <= t) lo = i; if (TIMES[i] >= t) { hi = i; break; } }
    let k = lo === hi ? 0 : (t - TIMES[lo]) / (TIMES[hi] - TIMES[lo]);
    if (!still && flights(hi) && (flights(lo) || lo === A - 1)) k = Math.round(k);
    k = Math.min(Math.max(k, 0), 1);
    const key = `${lo} ${hi} ${k.toFixed(3)} ${canvas.width} ${canvas.height}`;
    if (key === drawn) return;
    drawn = key; shown = [lo, hi, k];
    clearTimeout(rest); rest = setTimeout(settle, 140);
    cover(set[lo].img, 1);
    if (k > 0.002) cover(set[hi].img, k);
    canvas.classList.add('on');
  }
  function size() {
    const r = Math.min(devicePixelRatio || 1, 2, 2560 / Math.max(innerWidth, innerHeight)) * scale, w = Math.round(innerWidth * r), h = Math.round(canvas.clientHeight * r);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; drawn = ''; }
    const d = innerHeight > innerWidth ? 'tall' : 'wide';
    if (d !== dir) { dir = d; set = {}; fill(d); }
    draw();
  }
  addEventListener('resize', size);
  size();
  // if scrolling is not keeping up, draw a smaller picture: it is mist and night, so it hardly shows
  function pace() {
    const now = performance.now(), gap = now - last;
    last = now;
    if (gap > 250 || scale < 0.4) return;
    gaps.push(gap);
    if (gaps.length < 14) return;
    const usual = gaps.sort((a, b) => a - b)[7];
    gaps = [];
    if (usual > 26) { scale *= 0.62; size(); }
  }
  return { at(x) { if (x !== t) pace(); t = x; draw(); } };
}
