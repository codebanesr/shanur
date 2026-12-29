// Measures where every light in the valley lands in the picture, so the pages can let people touch
// them without drawing anything: node film/lights.mjs writes public/film/lights-{wide,tall}.json
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import fs from 'node:fs';
const vite = await createServer({ configFile: false, logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: 'build/.vite-lights', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null } });
await vite.listen();
const b = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
fs.mkdirSync('public/film', { recursive: true });
for (const [name, W, H] of [['wide', 1600, 900], ['tall', 900, 1600]]) {
  const p = await b.newPage();
  await p.goto(`http://127.0.0.1:${vite.httpServer.address().port}/film/render.html?cut=home&w=${W}&h=${H}&ss=1`);
  await p.waitForFunction(() => window.ready || window.failed);
  const out = await p.evaluate(async ([W, H]) => {
    const { SHOTS } = await import('/film/home.js');
    const a = stage.probe({ ...SHOTS[0].valley(1, H > W), lit: 1 }, 9, W, H), by = new Map();
    // red names the light a pixel belongs to, green says whether it is close enough to count
    for (let i = 0; i < W * H; i++) {
      if (a[i * 4 + 1] < 0.5) continue;
      const o = by.get(a[i * 4]) || [0, 0, 0]; o[0]++; o[1] += i % W; o[2] += (i / W) | 0; by.set(a[i * 4], o);
    }
    return [...by.values()].map(([n, x, y]) => [+(x / n / W).toFixed(4), +(1 - y / n / H).toFixed(4), n]);
  }, [W, H]);
  const lights = out.filter((l) => l[2] >= 4).map(([x, y], i) => [x, y, (i * 37) % 997]);
  fs.writeFileSync(`public/film/lights-${name}.json`, JSON.stringify(lights));
  console.log(name, out.length, 'found', lights.length, 'kept');
}
await b.close(); await vite.close(); fs.rmSync('build/.vite-lights', { recursive: true, force: true }); process.exit(0);
