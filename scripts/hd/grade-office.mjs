/**
 * From the raw light of an office to its pictures: by day, by night, and
 * what each lamp adds (the sun, a desk's lamp and screen, your office, the
 * rack in green or red), each to be laid over in 'lighter'.
 *   node grade-office.mjs <world> <raw folder> <out folder>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { G, WORLDS } from './office.mjs';
import { denoise, bloom, film, blur } from './post.mjs';
const [, , name, raw, dir] = process.argv, W = WORLDS[name];
const read = (q) => { const b = readFileSync(`${raw}/${name}/${q}.f32`); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const { w, h } = JSON.parse(readFileSync(`${raw}/${name}/size.json`, 'utf8')), n = w * h;
const aux = { w, h, albedo: read('albedo'), normal: read('normal'), depth: read('depth') }, cov = read('cov');
const sum = (list) => { const q = new Float32Array(n * 3); for (const [i, a] of list) { const g = read(`g${i}`); for (let j = 0; j < n * 3; j++) q[j] += g[j] * (Array.isArray(a) ? a[j % 3] : a); } return q; };
const clean = (list, sigma = 1, local = false) => {
  const q = sum(list); let mask;
  // A lamp's light reaches only its surroundings: the rest isn't worth the work.
  if (local) { const b = blur(q, w, h, 5); mask = new Uint8Array(n); for (let i = 0; i < n; i++) if (b[i * 3] + b[i * 3 + 1] + b[i * 3 + 2] > 0.002) mask[i] = 1; }
  return denoise(q, aux, { levels: 4, sigma, mask });
};
const N = W.night.map((x) => x * 0.07);
const day = clean([[G.sky, 1], [G.lamps, 0.12], [G.accent, 0.6], [G.boss, 0.12], [G.fill, 1]]), night = clean([[G.sky, N], [G.lamps, 1], [G.accent, 1.15], [G.fill, [0.05, 0.075, 0.15]]]);
const sun = clean([[G.sun, 1]]), air = blur(sum([[G.air, 1]]), w, h, 2);
// The shafts, thin; none over the windows themselves (the view stays clear).
for (let i = 0; i < n * 3; i++) sun[i] = (sun[i] * 0.8 + air[i] * 0.22) * Math.min(1, cov[(i / 3) | 0]);
// Exposure: the room's middle light to the same grey, most of the way.
const expo = (a, extra, grey, k) => { let s = 0, m = 0; for (let y = Math.floor(h * 0.13); y < h * 0.84; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (cov[i] < 0.9) continue; const l = 0.2126 * a[i * 3] + 0.7152 * a[i * 3 + 1] + 0.0722 * a[i * 3 + 2] + (extra ? 0.35 * (0.2126 * extra[i * 3] + 0.7152 * extra[i * 3 + 1] + 0.0722 * extra[i * 3 + 2]) : 0); s += Math.log(l + 1e-3); m++; } return Math.pow(grey / Math.exp(s / m), k) ; };
const eDay = expo(day, sun, 0.2, 0.85), eNight = expo(night, null, 0.105, 0.8);
console.log(name, 'exposure', eDay.toFixed(2), eNight.toFixed(2));
mkdirSync(dir, { recursive: true });
const grain = (i) => ((Math.imul(i, 2654435761) >>> 24) / 255 - 0.5) * 0.7;
const save = (file, px, W2 = w, H2 = h) => { const c = createCanvas(W2, H2), g = c.getContext('2d'), id = g.createImageData(W2, H2); id.data.set(px); g.putImageData(id, 0, 0); writeFileSync(`${dir}/${file}`, c.toBuffer('image/png')); };
function base(a, ex, file) {
  const b = bloom(a, w, h, 0.07, 1.4 / ex), px = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const c = Math.min(1, cov[i]), k = 1 / Math.max(0.02, c), glow = Math.max(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]) * ex; const A = Math.max(c, Math.min(1, glow * 0.9)); const q = film(b[i * 3] * Math.min(k, 1 / Math.max(0.02, A)), b[i * 3 + 1] / Math.max(0.02, A), b[i * 3 + 2] / Math.max(0.02, A), ex); for (let j = 0; j < 3; j++) px[i * 4 + j] = q[j] * 255 + grain(i); px[i * 4 + 3] = A * 255; }
  save(file, px);
}
base(day, eDay, `office-${name}-day.png`); base(night, eNight, `office-${name}-night.png`);
/** What a light adds to a picture, after the film. */
function delta(a, add, ex, sat = 1.12) {
  const b = bloom(add, w, h, 0.06, 1.4 / ex), px = new Uint8ClampedArray(n * 4);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < n; i++) {
    const p = film(a[i * 3], a[i * 3 + 1], a[i * 3 + 2], ex, sat), q = film(a[i * 3] + b[i * 3], a[i * 3 + 1] + b[i * 3 + 1], a[i * 3 + 2] + b[i * 3 + 2], ex, sat); let m = 0;
    for (let j = 0; j < 3; j++) { const v = Math.max(0, (q[j] - p[j]) * 255 + (q[j] - p[j] > 0.004 ? grain(i) : 0)); px[i * 4 + j] = v; m = Math.max(m, v); }
    px[i * 4 + 3] = 255; if (m > 3.5) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  }
  return { px, x0, y0, x1, y1 };
}
const meta = {};
{ const d = delta(day, sun, eDay); save(`office-${name}-sun.png`, d.px); }
if (process.env.ONLY === 'base') process.exit(0);
const lights = [...Array.from({ length: 8 }, (_, i) => [`seat${i}`, [[G.seat + i, 1]], 260]), ['boss', [[G.boss, 1]], 400], ['green', [[G.green, 1]], 300], ['red', [[G.red, 1]], 300]].map(([key, list, max]) => {
  const d = delta(night, clean(list, 1.6, true), eNight);
  // Only its surroundings, fading to nothing at the edges.
  let cx = 0, cy = 0, W0 = 0; for (let y = d.y0; y < d.y1; y++) for (let x = d.x0; x < d.x1; x++) { const v = d.px[(y * w + x) * 4 + 1] + d.px[(y * w + x) * 4] + d.px[(y * w + x) * 4 + 2]; cx += v * x; cy += v * y; W0 += v; }
  cx /= W0; const x0 = Math.max(0, Math.round(Math.max(d.x0, cx - max / 2))), x1 = Math.min(w, Math.round(Math.min(d.x1, cx + max / 2)));
  return { key, d, x: x0, y: d.y0, w: x1 - x0, h: d.y1 - d.y0 };
});
{
  // All of them in one picture, side by side.
  let X = 0, Y = 0, row = 0; const AW = 1400; for (const l of lights) { if (X + l.w > AW) { X = 0; Y += row + 2; row = 0; } l.sx = X; l.sy = Y; X += l.w + 2; row = Math.max(row, l.h); }
  const AH = Y + row, px = new Uint8ClampedArray(AW * AH * 4).fill(0); for (let i = 3; i < px.length; i += 4) px[i] = 255;
  for (const l of lights) for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) { const s = ((l.y + y) * w + l.x + x) * 4, t = ((l.sy + y) * AW + l.sx + x) * 4, f = Math.min(1, (l.x > 0 ? x / 26 : 1), (l.x + l.w < w ? (l.w - 1 - x) / 26 : 1)); for (let j = 0; j < 3; j++) px[t + j] = l.d.px[s + j] * f; }
  save(`office-${name}-lights.png`, px, AW, AH);
  for (const l of lights) meta[l.key] = [l.sx, l.sy, l.w, l.h, l.x, l.y];
}
writeFileSync(`${dir}/office-${name}.json`, JSON.stringify(meta)); process.exit(0);
