/** The views outside, by the same brush as the rooms: node paint-land.mjs <landscapes> <out> [world…] */
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { strokes } from './ink.mjs';
const [, , from, to, ...only] = process.argv;
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from).filter((x) => x.endsWith('.png'))) {
  // Lights in the sky are soft already.
  if (f.startsWith('aurora') || f.includes('space')) { copyFileSync(`${from}/${f}`, `${to}/${f}`); continue; }
  if (only.length && !only.some((w) => f.includes(w))) continue;
  const img = await loadImage(`${from}/${f}`), w = img.width, h = img.height, c = createCanvas(w, h), g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, w, h), p = id.data, n = w * h, q = new Float32Array(n * 3), solid = new Uint8Array(n);
  for (let i = 0; i < n; i++) { if (p[i * 4 + 3] > 8) solid[i] = 1; for (let j = 0; j < 3; j++) q[i * 3 + j] = p[i * 4 + j] / 255; }
  // Mountains and woods in broad strokes, cities with a finer brush: their windows are the picture.
  const s = strokes(q, w, h, (/nordic|cabin/.test(f) ? 5 : 2) * (w / 1920), /nordic|cabin/.test(f) ? 1 : 0.55, solid);
  for (let i = 0; i < n; i++) if (solid[i]) for (let j = 0; j < 3; j++) p[i * 4 + j] = s[i * 3 + j] * 255;
  g.putImageData(id, 0, 0);
  writeFileSync(`${to}/${f}`, c.toBuffer('image/png'));
}
