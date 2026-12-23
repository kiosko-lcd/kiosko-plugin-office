/**
 * From the raw light of an office to its pictures: by day, by night, and
 * what each lamp adds (the sun, a desk's lamp and screen, your office, the
 * rack in green or red), each to be laid over in 'lighter'.
 *   node grade-office.mjs <world> <raw folder> <out folder>
 * With FULL=1 the pictures keep the raw light's size (twice the office's, for a 4K monitor).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { G, WORLDS, project } from './office.mjs';
import { denoise, bloom, blur } from './post.mjs';
import { grade, ink, strokes, smooth, wob, lum3 } from './ink.mjs';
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
const SZ = JSON.parse(readFileSync(`${raw}/${name}/size.json`, 'utf8')), K = SZ.k ?? 1, D = process.env.FULL ? 1 : K, S = K / D, w1 = Math.round(w / D), h1 = Math.round(h / D);
const add = (q, list) => { for (const [a, k] of list) for (let j = 0; j < n * 3; j++) q[j] += a[j] * (Array.isArray(k) ? k[j % 3] : k); return q; };
const N = W.night.map((x) => x * 0.05), moon = W.moon ?? [0.05, 0.09, 0.2];
const sunRaw = clean([[G.sun, 1]]), airRaw = blur(sum([[G.air, 1]]), w, h, 2 * K);
for (let i = 0; i < n * 3; i++) airRaw[i] *= Math.min(1, cov[(i / 3) | 0]);
// Lamps on a string have a cone of lit air under them, with a little dust.
const cones = new Float32Array(n * 3);
for (const c of SZ.cones ?? []) {
  const [X, Y] = project([c.x, c.y, c.z]).map((v) => v * K), q = (67 * 22) / (22 + c.z) * K, len = (c.y + 0.1) * q, r0 = c.r * q;
  for (let y = Math.max(0, Math.floor(Y)); y < Math.min(h, Y + len); y++) {
    const t = (y - Y) / len, R = r0 * (0.8 + t * 2.7);
    for (let x = Math.max(0, Math.floor(X - R)); x < Math.min(w, X + R); x++) { const u = Math.abs(x - X) / R, i = y * w + x, v = (1 - smooth(0.35, 1, u)) * Math.pow(1 - t, 1.7) * smooth(0, 0.03, t) * c.k * (0.75 + 0.5 * wob(x / 46 / K, y / 70 / K)) * 0.075 * Math.min(1, 0.25 + cov[i]); for (let j = 0; j < 3; j++) cones[i * 3 + j] += v * W.lampC[j]; }
  }
}
const lampN = W.lampN ?? 1.35;
const night = add(clean([[G.sky, N], [G.lamps, lampN], [G.accent, 1.1], [G.fill, [0.045, 0.06, 0.1]]]), [[sunRaw, moon], [airRaw, moon.map((x) => x * 0.4)], [cones, 1]]);
const day = clean([[G.sky, 1], [G.lamps, 0.1], [G.accent, 0.5], [G.boss, 0.1], [G.fill, 1]]);
const sun = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) sun[i] = (sunRaw[i] * 0.7 + airRaw[i] * 0.3) * Math.min(1, cov[(i / 3) | 0]);
// Exposure: the room's middle light to the same grey, most of the way.
const expo = (a, extra, grey, k) => { let s = 0, m = 0; for (let y = Math.floor(h * 0.13); y < h * 0.84; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (cov[i] < 0.9) continue; const l = lum3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]) + (extra ? 0.35 * lum3(extra[i * 3], extra[i * 3 + 1], extra[i * 3 + 2]) : 0); s += Math.log(l + 1e-3); m++; } return Math.pow(grey / Math.exp(s / m), k); };
const LOOK = { day: { ex: expo(day, sun, 0.18, 0.9), shadow: W.shadeDay ?? [0.05, 0.06, 0.13], light: [1.05, 1, 0.9], sat: 0.95, tone: 0.75 }, night: { ex: expo(night, null, W.grey ?? 0.085, 0.8), shadow: W.shadeNight ?? [0.022, 0.042, 0.085], light: [1.07, 1, 0.84], sat: 0.96, tone: 1 } };
console.log(name, 'exposure', LOOK.day.ex.toFixed(2), LOOK.night.ex.toFixed(2));
mkdirSync(dir, { recursive: true });
const line = ink(aux, w, h, Math.max(1, K * 0.85));
const grain = (i) => ((Math.imul(i, 2654435761) >>> 24) / 255 - 0.5) * 1.6;
const save = (file, px, W2 = w1, H2 = h1) => { const c = createCanvas(W2, H2), g = c.getContext('2d'), id = g.createImageData(W2, H2); id.data.set(px); g.putImageData(id, 0, 0); writeFileSync(`${dir}/${file}`, c.toBuffer('image/png')); };
/** K×K points to a pixel: colours (premultiplied by `a`, if any) and alpha. */
function down(c, a) {
  const o = new Float32Array(w1 * h1 * 4);
  for (let y = 0; y < h1; y++) for (let x = 0; x < w1; x++) { let r = 0, g = 0, b = 0, A = 0; for (let v = 0; v < D; v++) for (let u = 0; u < D; u++) { const i = (y * D + v) * w + x * D + u, k = a ? a[i] : 1; r += c[i * 3] * k; g += c[i * 3 + 1] * k; b += c[i * 3 + 2] * k; A += k; } const j = (y * w1 + x) * 4, q = A > 1e-5 ? 1 / A : 0; o[j] = r * q; o[j + 1] = g * q; o[j + 2] = b * q; o[j + 3] = A / (D * D); }
  return o;
}
function base(a, look, file, haze, edge) {
  // The building's cut edge stays in the dark, for the room to shine.
  a = Float32Array.from(a); for (let i = 0; i < n; i++) if (cov[i] > 0.5) { const k = aux.depth[i] < 20.79 ? edge : i / w < h * 0.21 && aux.depth[i] < 20.95 ? Math.sqrt(edge) : 1; if (k < 1) for (let j = 0; j < 3; j++) a[i * 3 + j] *= k; }
  const b = bloom(a, w, h, 0.035, 1.7 / look.ex), c = new Float32Array(n * 3), A = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const cv = Math.min(1, cov[i]), glow = Math.max(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]) * look.ex; A[i] = Math.max(cv, Math.min(1, glow * 0.9)); const k = 1 / Math.max(0.02, A[i]);
    // Far things a little paler than near ones.
    const f = cv > 0.5 ? smooth(1.5, 5.6, aux.depth[i] - 20.7) * haze[3] : 0;
    const v = grade(b[i * 3] * k, b[i * 3 + 1] * k, b[i * 3 + 2] * k, look); for (let j = 0; j < 3; j++) c[i * 3 + j] = v[j] + (haze[j] - v[j]) * f;
  }
  const s = strokes(c, w, h, 2.2 * K, 0.85), dark = [0.055, 0.05, 0.085];
  for (let i = 0; i < n; i++) { const k = line[i] * 0.8; for (let j = 0; j < 3; j++) s[i * 3 + j] = s[i * 3 + j] * (1 - k) + (dark[j] + s[i * 3 + j] * 0.12) * k; A[i] = Math.max(A[i], k); }
  const o = down(s, A), px = new Uint8ClampedArray(w1 * h1 * 4);
  for (let i = 0; i < w1 * h1; i++) { for (let j = 0; j < 3; j++) px[i * 4 + j] = o[i * 4 + j] * 255 + grain(i); px[i * 4 + 3] = o[i * 4 + 3] * 255; }
  save(file, px);
}
base(night, LOOK.night, `office-${name}-night.png`, W.hazeNight ?? [0.13, 0.19, 0.3, 0.2], 0.3); if (process.env.ONLY === 'night') process.exit(0);
base(day, LOOK.day, `office-${name}-day.png`, W.hazeDay ?? [0.8, 0.82, 0.86, 0.16], 0.22);
/** What a light adds to a picture, after the film: under the ink, like the rest. */
function delta(a, plus, look) {
  const b = bloom(plus, w, h, 0.04, 1.6 / look.ex), c = new Float32Array(n * 3), mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (b[i * 3] + b[i * 3 + 1] + b[i * 3 + 2] < 2e-4) continue; mask[i] = 1;
    const p = grade(a[i * 3], a[i * 3 + 1], a[i * 3 + 2], look), q = grade(a[i * 3] + b[i * 3], a[i * 3 + 1] + b[i * 3 + 1], a[i * 3 + 2] + b[i * 3 + 2], look);
    for (let j = 0; j < 3; j++) c[i * 3 + j] = Math.max(0, q[j] - p[j]);
  }
  const s = strokes(c, w, h, 1.6 * K, 0.85, mask);
  for (let i = 0; i < n; i++) { const k = 1 - line[i] * 0.75; for (let j = 0; j < 3; j++) s[i * 3 + j] *= k; }
  const o = down(s), px = new Uint8ClampedArray(w1 * h1 * 4); let x0 = w1, y0 = h1, x1 = 0, y1 = 0;
  for (let i = 0; i < w1 * h1; i++) { let m = 0; for (let j = 0; j < 3; j++) { const v = o[i * 4 + j] * 255; px[i * 4 + j] = v; m = Math.max(m, v); } px[i * 4 + 3] = 255; if (m > 3.5) { const x = i % w1, y = (i / w1) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); } }
  return { px, x0, y0, x1, y1 };
}
const meta = {};
{ const d = delta(day, sun, LOOK.day); save(`office-${name}-sun.png`, d.px); }
const lights = [...Array.from({ length: 8 }, (_, i) => [`seat${i}`, [[G.seat + i, 1]], 260]), ['boss', [[G.boss, 1]], 400], ['green', [[G.green, 1]], 300], ['red', [[G.red, 1]], 300]].map(([key, list, max]) => {
  const d = delta(night, clean(list, 1.6, true), LOOK.night);
  // Only its surroundings, fading to nothing at the edges.
  let cx = 0, cy = 0, W0 = 0; for (let y = d.y0; y < d.y1; y++) for (let x = d.x0; x < d.x1; x++) { const v = d.px[(y * w1 + x) * 4 + 1] + d.px[(y * w1 + x) * 4] + d.px[(y * w1 + x) * 4 + 2]; cx += v * x; cy += v * y; W0 += v; }
  cx /= W0; const x0 = Math.max(0, Math.round(Math.max(d.x0, cx - max * S / 2))), x1 = Math.min(w1, Math.round(Math.min(d.x1, cx + max * S / 2)));
  return { key, d, x: x0, y: d.y0, w: x1 - x0, h: d.y1 - d.y0 };
});
{
  // All of them in one picture, side by side.
  let X = 0, Y = 0, row = 0; const AW = 1400 * S; for (const l of lights) { if (X + l.w > AW) { X = 0; Y += row + 2; row = 0; } l.sx = X; l.sy = Y; X += l.w + 2; row = Math.max(row, l.h); }
  const AH = Y + row, px = new Uint8ClampedArray(AW * AH * 4).fill(0); for (let i = 3; i < px.length; i += 4) px[i] = 255;
  for (const l of lights) for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) { const s = ((l.y + y) * w1 + l.x + x) * 4, t = ((l.sy + y) * AW + l.sx + x) * 4, f = Math.min(1, (l.x > 0 ? x / 26 / S : 1), (l.x + l.w < w1 ? (l.w - 1 - x) / 26 / S : 1)); for (let j = 0; j < 3; j++) px[t + j] = l.d.px[s + j] * f; }
  save(`office-${name}-lights.png`, px, AW, AH);
  for (const l of lights) meta[l.key] = [l.sx, l.sy, l.w, l.h, l.x, l.y];
}
writeFileSync(`${dir}/office-${name}.json`, JSON.stringify(meta)); process.exit(0);
