/* Makes the voice recordings with Kokoro, a free AI voice that runs on this computer.
   One-time setup in any folder:  npm install kokoro-js @breezystack/lamejs
   Then from the game folder:     node tools/voices.mjs <that folder> [--all]
   Only new or changed lines are recorded, unless --all is given. */
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import fs from 'node:fs'; import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url)), game = path.join(here, '../little-helper'), out = path.join(game, 'voices');
const local = createRequire(import.meta.url);
const load = async n => { // the modern (ES module) build of a package
  const dir = path.join(path.resolve(process.argv[2]), 'node_modules', n), p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json')));
  const e = p.exports && (p.exports['.'] || p.exports), pick = q => typeof q === 'string' ? q : q && pick(q.node || q.import || q.default);
  return import(pathToFileURL(path.join(dir, pick(e) || p.module || p.main)));
};
const { LEVELS } = local(path.join(game, 'levels.js')), { spokenLines } = local(path.join(game, 'voice.js'));
// pitch above 1 makes a grown-up voice sound like a child
const CAST = {
  M: { voice: 'af_heart', speed: 0.9, pitch: 1 }, D: { voice: 'am_michael', speed: 0.92, pitch: 1 },
  1: { voice: 'af_bella', speed: 0.95, pitch: 1.2 }, 2: { voice: 'af_aoede', speed: 0.92, pitch: 1.28 }
};
const lines = spokenLines(LEVELS, { M: 'Mom', D: 'Dad', 1: 'Mia', 2: 'Leo' });
fs.mkdirSync(out, { recursive: true });
const todo = lines.filter(l => process.argv.includes('--all') || !fs.existsSync(path.join(out, l.key + '.mp3')));
const { KokoroTTS } = await load('kokoro-js'), lame = await load('@breezystack/lamejs'), Mp3Encoder = lame.Mp3Encoder || lame.default?.Mp3Encoder;
const tts = todo.length && await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });

function pitchOf(a, sr) { // typical voice pitch in Hz, to compare the characters
  const f = [];
  for (let s = 0; s + 1600 < a.length; s += 2400) {
    let e = 0; for (let i = 0; i < 800; i++) e += a[s + i] ** 2; if (e / 800 < 0.002) continue;
    let best = 0, lag = 0;
    for (let L = Math.floor(sr / 420); L < sr / 75; L++) { let c = 0, n = 0; for (let i = 0; i < 800; i += 2) { c += a[s + i] * a[s + i + L]; n += a[s + i + L] ** 2; } c /= Math.sqrt(n * e / 2) || 1; if (c > best + 0.03) { best = c; lag = L; } }
    if (best > 0.6) f.push(sr / lag);
  }
  return f.sort((x, y) => x - y)[f.length >> 1] || 0;
}
const report = {};
for (const l of todo) {
  const v = CAST[l.who], r = await tts.generate(l.text.replaceAll('Pisyusha', 'Peesyoosha').replace(/piu/gi, 'pew'), { voice: v.voice, speed: v.speed / v.pitch }), sr = r.sampling_rate;
  let a = r.audio;
  if (v.pitch !== 1) { const b = new Float32Array(Math.floor(a.length / v.pitch) - 1); for (let i = 0; i < b.length; i++) { const p = i * v.pitch, k = Math.floor(p); b[i] = a[k] + (a[k + 1] - a[k]) * (p - k); } a = b; }
  let i0 = a.findIndex(x => Math.abs(x) > 0.01), i1 = a.length - 1; while (i1 > 0 && Math.abs(a[i1]) < 0.01) i1--;
  a = a.slice(Math.max(0, i0 - sr * 0.04), Math.min(a.length, i1 + sr * 0.12));
  let peak = 0, sum = 0; for (const x of a) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
  const gain = Math.min(0.09 / Math.sqrt(sum / a.length), 0.95 / peak), pcm = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) pcm[i] = a[i] * gain * Math.min(1, i / 240, (a.length - i) / 960) * 32767;
  const enc = new Mp3Encoder(1, sr, 64), parts = [];
  for (let i = 0; i < pcm.length; i += 1152) parts.push(Buffer.from(enc.encodeBuffer(pcm.subarray(i, i + 1152)))); parts.push(Buffer.from(enc.flush()));
  fs.writeFileSync(path.join(out, l.key + '.mp3'), Buffer.concat(parts));
  const q = report[l.who] ||= { lines: 0, sec: 0, hz: [], wps: [] }, sec = a.length / sr; q.lines++; q.sec += sec; q.hz.push(pitchOf(a, sr)); q.wps.push(l.text.split(' ').length / sec);
}
const keep = new Set(lines.map(l => l.key + '.mp3'));
for (const f of fs.readdirSync(out)) if (/^(mom|dad|mia|leo)-[0-9a-f]{8}\.mp3$/.test(f) && !keep.has(f)) fs.unlinkSync(path.join(out, f)); // recordings of old texts
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify([...keep].sort()));
const mid = l => l.sort((a, b) => a - b)[l.length >> 1];
for (const [w, q] of Object.entries(report)) console.log(w, CAST[w].voice, q.lines + ' lines', q.sec.toFixed(0) + 's', 'pitch ' + mid(q.hz).toFixed(0) + 'Hz', mid(q.wps).toFixed(1) + ' words/s');
console.log(`${todo.length} recorded, ${lines.length} in total`);
