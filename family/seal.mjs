// Locks the family page. Reads private/family.json and private/photos (both kept out of git),
// encrypts them, and writes public/family/sealed.json. Only the link in private/family-link.txt
// opens it: the key sits after the #, which browsers never send to the server.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';

const KEY = 'private/family.key', fresh = process.argv.includes('--new-link');
if (fresh || !fs.existsSync(KEY)) fs.writeFileSync(KEY, Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url'), { mode: 0o600 });
const key = fs.readFileSync(KEY, 'utf8').trim();

const { _help, ...about } = JSON.parse(fs.readFileSync('private/family.json', 'utf8'));
about.facts = (about.facts || []).filter(([, v]) => v);
const files = fs.existsSync('private/photos') ? fs.readdirSync('private/photos').filter((f) => /\.(jpe?g|png|webp|heic)$/i.test(f)).sort() : [];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seal-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
about.photos = files.map((f) => {
  let from = `private/photos/${f}`;
  // iPhone photos are stored in tiles that ffmpeg can't resize, so macOS turns them into JPEG first
  if (/\.heic$/i.test(f)) {
    const s = spawnSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', from, '--out', `${tmp}/photo.jpg`]);
    if (s.status !== 0) throw new Error(`Could not read ${f}. Save it as a JPEG and try again.`);
    from = `${tmp}/photo.jpg`;
  }
  // smaller copies, without the camera's location data
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', from, '-map_metadata', '-1', '-vf', "scale='min(1400,iw)':-2", '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-pix_fmt', 'yuvj420p', '-f', 'mjpeg', '-'], { maxBuffer: 5e7 });
  if (r.status !== 0) throw new Error(`Could not read ${f}: ${r.stderr}`);
  return `data:image/jpeg;base64,${r.stdout.toString('base64')}`;
});

const k = await crypto.subtle.importKey('raw', Buffer.from(key, 'base64url'), 'AES-GCM', false, ['encrypt']);
const iv = crypto.getRandomValues(new Uint8Array(12));
const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(about)));
fs.mkdirSync('public/family', { recursive: true });
fs.writeFileSync('public/family/sealed.json', JSON.stringify({ iv: Buffer.from(iv).toString('base64url'), data: Buffer.from(data).toString('base64url') }));
fs.writeFileSync('private/family-link.txt', `https://shanur.xyz/family/#${key}\n`, { mode: 0o600 });
console.log(`Sealed with ${files.length} photo${files.length === 1 ? '' : 's'}. The link to share is in private/family-link.txt`);
