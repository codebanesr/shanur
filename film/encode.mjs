// Joins the rendered pieces, adds the music, and writes the files the site plays:
//   node film/encode.mjs        from build/film and build/film-tall, to public/film
// Files are made in build/out and moved only once they are whole. The host takes at most 25 MiB each.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
const run = (args) => new Promise((ok, no) => { const p = spawn('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, SVT_LOG: '1' } }); p.on('close', (c) => (c ? no(new Error(`ffmpeg ${args.at(-1)}`)) : ok())); });
const BT = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'];
const SOUND = ['-map', '0:v', '-map', '1:a', '-af', 'apad', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', '-g', '60'];
fs.mkdirSync('public/film', { recursive: true });
fs.mkdirSync('build/out', { recursive: true });
for (const [name, from, W] of [['wide', 'build/film', 1280], ['tall', 'build/film-tall', 720]]) {
  const pieces = fs.existsSync(from) ? fs.readdirSync(from).filter((f) => /^\d+\.mkv$/.test(f)).sort() : [];
  if (pieces.length !== 32) { console.log(name, `has ${pieces.length} of 32 pieces, skipped`); continue; }
  fs.writeFileSync(`${from}/list.txt`, pieces.map((f) => `file '${f}'`).join('\n'));
  const src = ['-f', 'concat', '-i', `${from}/list.txt`, '-i', 'public/audio/score.mp3'], out = `build/out/${name}`;
  await Promise.all([
    run([...src, '-c:v', 'libsvtav1', '-preset', '6', '-crf', '30', '-pix_fmt', 'yuv420p10le', ...BT, ...SOUND, `${out}-1080.av1.mp4`]),
    run([...src, '-c:v', 'libx264', '-preset', 'slow', '-crf', '23.5', '-maxrate', '1250k', '-bufsize', '5M', '-profile:v', 'high', '-level', '4.0', '-pix_fmt', 'yuv420p', ...BT, ...SOUND, `${out}-1080.mp4`]),
    run([...src, '-vf', `scale=${W}:-2:flags=lanczos`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-maxrate', '900k', '-bufsize', '4M', '-profile:v', 'main', '-pix_fmt', 'yuv420p', ...BT, ...SOUND, `${out}-720.mp4`]),
  ]);
  await run(['-ss', '3.6', '-i', `${from}/000.mkv`, '-frames:v', '1', '-c:v', 'libsvtav1', '-preset', '4', '-crf', '28', '-pix_fmt', 'yuv420p10le', '-f', 'avif', `public/film/poster${name === 'tall' ? '-tall' : ''}.avif`]);
  for (const f of ['1080.av1.mp4', '1080.mp4', '720.mp4']) {
    const { size } = fs.statSync(`${out}-${f}`), ok = size < 25 * 1024 * 1024;
    if (ok) fs.renameSync(`${out}-${f}`, `public/film/${name}-${f}`);
    console.log(`${name}-${f}`, (size / 1e6).toFixed(1), 'MB', ok ? '' : 'TOO BIG for the host, left in build/out');
  }
}
