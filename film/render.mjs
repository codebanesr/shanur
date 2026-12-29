// Renders the film to files, for example:
//   node film/render.mjs --stills 1,5,12.5 --out /tmp/look      single frames, as PNG
//   node film/render.mjs --out build/film                       the whole film, 1920x1080, in 5 s pieces
//   node film/render.mjs --out build/film-tall --size 1080x1920 the upright version for phones
//   node film/render.mjs --out build/film --from 30 --to 45     only redo some of the pieces
//   node film/render.mjs --cut home --stills 0,0.5,1 --out /tmp/h  the night behind the home page (film/home.js)
//   node film/render.mjs --out build/film --missing             carry on where a render stopped
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const [W, H] = arg('size', '1920x1080').split('x').map(Number);
const ss = +arg('ss', 2), fps = 30, out = arg('out', 'build/film');
// its own server, without live reload, so editing the cut cannot interrupt a render
const vite = await createServer({ configFile: false, logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: `build/.vite-${process.pid}`, server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null } });
await vite.listen();
const base = `http://127.0.0.1:${vite.httpServer.address().port}`;
const { TOTAL } = await import('./cut.js');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|websocket/.test(m.text())) console.log('page:', m.text()); });
await page.goto(`${base}/film/render.html?w=${W}&h=${H}&ss=${ss}&cut=${arg("cut", "film")}`);
await page.waitForFunction(() => window.ready || window.failed, null, { timeout: 120000 });
const failed = await page.evaluate(() => window.failed);
if (failed) { console.error(failed); process.exit(1); }

let sink = null;
const server = http.createServer((req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', async () => { await sink(Buffer.concat(parts)); res.end('ok'); });
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}`;
const raw = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-vf', 'vflip'];
async function encode(from, to, tail, file) {
  const ff = spawn('ffmpeg', [...raw, ...tail, file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = new Promise((r) => ff.on('close', r));
  sink = (b) => new Promise((r) => { if (ff.stdin.write(b)) r(); else ff.stdin.once('drain', r); });
  await page.evaluate(([a, b, f, u]) => window.run(a, b, f, u), [from, to, fps, url]);
  ff.stdin.end();
  if (await closed) throw new Error(`ffmpeg failed on ${file}`);
}
const t0 = Date.now();
if (arg('stills')) {
  for (const t of arg('stills').split(',').map(Number)) {
    const s = Date.now(), i = t * fps;
    await encode(i, i + 1, ['-frames:v', '1'], `${out}/${t.toFixed(3).padStart(7, '0')}.png`);
    console.log(t, `${Date.now() - s} ms`);
  }
} else {
  const PIECE = 5, a = +arg('from', 0), b = +arg('to', TOTAL);
  for (let p = Math.floor(a / PIECE); p * PIECE < b; p++) {
    const f0 = p * PIECE * fps, f1 = Math.min((p + 1) * PIECE * fps, Math.round(TOTAL * fps));
    if (f1 <= f0) break;
    const file = `${out}/${String(p).padStart(3, '0')}.mkv`;
    if (process.argv.includes('--missing') && fs.existsSync(file)) continue;
    // near-lossless, so the delivery encodes start from clean pictures
    await encode(f0, f1, ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '6', '-pix_fmt', 'yuv444p10le', '-g', '30', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-sws_flags', 'accurate_rnd+full_chroma_int', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv'], `${file}.part.mkv`);
    fs.renameSync(`${file}.part.mkv`, file);
    console.log(`${file}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}
await browser.close();
server.close();
await vite.close();
fs.rmSync(`build/.vite-${process.pid}`, { recursive: true, force: true });
process.exit(0);
