// A quick look at an office: node try-office.mjs <world> <out.png> [scale] [spp]
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { buildOffice, VIEW, G, WORLDS } from './office.mjs';
import { pack, render } from './trace.mjs';
import { denoise, bloom, film } from './post.mjs';
const [, , name, file, sc = '0.5', spp = '24'] = process.argv, k = Number(sc);
let t = Date.now(); const s = buildOffice(name), p = pack(s); console.log(name, p.nTri, 'tris', p.nLights, 'lights', Date.now() - t, 'ms');
const v = { ...VIEW, w: Math.round(1920 * k), h: Math.round(462 * k), ppm: VIEW.ppm * k, cx: 960 * k, floorY: 380 * k }, W = WORLDS[name];
t = Date.now(); const o = await render(p, v, { spp: Number(spp), groups: G.n, maxBounce: 4, sun: { dir: W.sun, size: 0.02, e: W.sunC, group: G.sun }, fill: { e: [0.5, 0.52, 0.58], group: G.fill } }); console.log('render', Date.now() - t);
const n = v.w * v.h, c = createCanvas(v.w, v.h * 2), g = c.getContext('2d'), id = g.createImageData(v.w, v.h * 2);
const mix = (w) => { const q = new Float32Array(n * 3); for (const [i, a] of w) for (let j = 0; j < n * 3; j++) q[j] += o.groups[i][j] * (Array.isArray(a) ? a[j % 3] : a); return q; };
const N = W.night.map((x) => x * 0.05), on = [0, 1, 2, 3, 4, 5, 6, 7, 8];
[[[0, 1], [1, 1], [2, 0.1], [3, 0.5], [15, 0.9], [12, 0.25]], [[0, N], [2, 0.55], [3, 1], ...on.map((i) => [4 + i, 1]), [13, 1], [15, [0.05, 0.07, 0.13]]]].forEach((w, part) => { const d = bloom(denoise(mix(w), o, { levels: 3, sigma: 1.4 }), v.w, v.h, 0.1); for (let i = 0; i < n; i++) { const cv = o.cov[i] || 1e-3, q = film(d[i * 3], d[i * 3 + 1], d[i * 3 + 2], part ? 1.5 : 1.1), b = part ? [0.05, 0.07, 0.16] : [0.55, 0.75, 0.95], j = (i + part * n) * 4; for (let a = 0; a < 3; a++) id.data[j + a] = 255 * (q[a] + b[a] * (1 - Math.min(1, cv))); id.data[j + 3] = 255; } });
g.putImageData(id, 0, 0); writeFileSync(file, c.toBuffer('image/png')); process.exit(0);
