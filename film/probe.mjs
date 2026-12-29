// Asks the valley where things are. `node film/probe.mjs` lists good places for the lit window.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
await p.goto('http://localhost:5199/film/render.html?w=320&h=180&ss=1');
await p.waitForFunction(() => window.ready);
const r = await p.evaluate(() => {
  const v = { el: -0.3, az: 3, time: 0, stars: 0, heading: 3.55, pitch: -0.1, cam: [0, 0.9, 0], lit: 0, home: [0, 0, 0, 0] };
  const w = 320, h = 180, a = stage.probe(v, 8, w, h), out = [];
  for (let y = 20; y < 80; y += 2) for (let x = 90; x < 230; x += 4) {
    const i = (y * w + x) * 4, j = (y * w + x + 1) * 4, k = ((y + 1) * w + x) * 4;
    const [X, Y, Z, t] = a.slice(i, i + 4);
    const ax = a[j] - X, ay = a[j + 1] - Y, az = a[j + 2] - Z, bx = a[k] - X, by = a[k + 1] - Y, bz = a[k + 2] - Z;
    let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]; const L = Math.hypot(...n); 
    out.push({ sx: +(x / w).toFixed(2), sy: +(1 - y / h).toFixed(2), x: +X.toFixed(3), y: +Y.toFixed(3), z: +Z.toFixed(3), t: +t.toFixed(2), ny: +Math.abs(n[1] / L).toFixed(2) });
  }
  return out.filter((o) => o.ny > 0.9 && o.t > 1.5 && o.t < 6 && o.y < 0.35).sort((a, b) => Math.abs(a.sx - 0.5) + Math.abs(a.sy - 0.68) - Math.abs(b.sx - 0.5) - Math.abs(b.sy - 0.68)).slice(0, 25);
});
console.table(r);
await b.close();
