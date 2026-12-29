// Renders the night behind the home page (film/home.js) and saves it as light web pictures,
// public/night/{wide,tall}/00.avif to 79.avif, plus a large version of each for when the page is
// still on a sharp screen. The times match src/night.js.
//   node film/night.mjs                 draw and encode
//   node film/night.mjs --encode-only   the stills in build/night are already there
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
const times = [...Array.from({ length: 22 }, (_, i) => i / 21), ...Array.from({ length: 40 }, (_, i) => 1 + (i + 1) / 40), ...Array.from({ length: 18 }, (_, i) => 2.15 + (0.85 * i) / 17)].map((t) => t.toFixed(3)).join();
for (const [d, size] of [['wide', '1600x900'], ['tall', '900x1600'], ['wide-large', '2560x1440'], ['tall-large', '1296x2304']]) {
  if (process.argv.includes('--large') && !d.endsWith('large')) continue;
  if (!process.argv.includes('--encode-only')) spawnSync('node', ['film/render.mjs', '--cut', 'home', '--size', size, '--stills', times, '--out', `build/night/${d}`], { stdio: 'inherit' });
  const from = `build/night/${d}`, to = `public/night/${d}`;
  if (!fs.existsSync(from)) continue;
  fs.mkdirSync(to, { recursive: true });
  const files = fs.readdirSync(from).filter((f) => f.endsWith('.png')).sort();
  files.forEach((f, i) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', `${from}/${f}`, '-c:v', 'libsvtav1', '-preset', '4', '-crf', d.endsWith('large') ? '30' : '26', '-pix_fmt', 'yuv420p10le', '-color_range', 'pc', '-vf', 'scale=out_range=pc:out_color_matrix=bt709,format=yuv420p10le', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-f', 'avif', `${to}/${String(i).padStart(2, '0')}.avif`], { env: { ...process.env, SVT_LOG: '1' } });
    if (r.status) throw new Error(String(r.stderr));
  });
  const kb = fs.readdirSync(to).reduce((n, f) => n + fs.statSync(`${to}/${f}`).size, 0) / 1024;
  console.log(d, files.length, 'pictures', Math.round(kb), 'KB');
}
