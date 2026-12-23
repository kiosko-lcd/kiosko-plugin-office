/** Pictures of the people: each pose lit by day and by night, with their own shadow, cut out where the desk covers them. */
import { Scene, M4, F } from './mesh.mjs';
import { pack, render } from './trace.mjs';
import { denoise, blur } from './post.mjs';
import { grade, ink, strokes } from './ink.mjs';
import { LOOKS, poseOf, addPerson, addCat, addChair, AT_DESK } from './people.mjs';
import { addThing } from './things.mjs';
import { addSet } from './sets.mjs';
import { addDesk, DESK, SCREEN, screenMatrix } from './props.mjs';

export const PPM = 67;
export const CELL = { w: 172, h: 158, x: 78, floor: 144 };

function build(person, name, f, withPerson = true) {
  const s = new Scene();
  if (withPerson) { if (person === 'cat') addCat(s, name, f); else if (person === 'thing') addThing(s, name); else if (person === 'set') addSet(s, name, f); else if (person === 'chair') s.with([M4.rotY(-1.36)], () => addChair(s)); else addPerson(s, LOOKS[person], poseOf(name, f)); }
  const own = s.mats.length;
  const hold = (c, o = {}) => s.material({ c, rough: 0.6, flags: F.holdout, ...o });
  s.span(-6, -0.1, -4, 6, 0, 5, hold('#8a8580', { rough: 0.8 }));
  if (AT_DESK.has(name)) { const w = hold('#a9805a'), d = hold('#33363d'); addDesk(s, { top: w, leg: d, dark: d }); }
  // Day: the sky through the windows behind, a wide soft light in front. Night: lamps above, the screen.
  s.rectLight([1.2, 3.2, 3.9], [2.6, 0, 0], [0, -1.3, 0], [8.5, 9.4, 11], 0, { hidden: true });
  s.rectLight([-2.4, 3.4, -3.2], [1.3, 0, -0.9], [0.5, 1.0, 0.7], [7.6, 7.0, 6.2], 0, { hidden: true });
  s.rectLight([0.5, 3.7, 0.3], [1.1, 0, 0], [0, 0, 0.5], [17, 12, 7.2], 1, { hidden: true });
  s.rectLight([-2.2, 3.2, -3.0], [0.9, 0, -0.65], [0.4, 0.7, 0.5], [6.6, 5.0, 4.0], 1, { hidden: true });
  s.rectLight([2.6, 2.4, 3.2], [0.5, 0, 0.5], [0, 0.9, 0], [15, 25, 46], 1, { hidden: true });
  s.rectLight([-2.5, 2.7, 2.6], [0.45, 0, -0.45], [0, 0.8, 0], [30, 17, 7], 1, { hidden: true });
  if (AT_DESK.has(name)) s.with(screenMatrix(), () => s.rectLight([0, 0, -0.03], [-SCREEN.w / 2, 0, 0], [0, SCREEN.h / 2, 0], [6, 8.6, 13], 2, { hidden: true }));
  return { s, own };
}
/** Painted at twice the size, so lines come out clean. */
const K = 2;
/** Kept at that size with FULL=1 (for a 4K monitor), else brought down. */
const D = process.env.FULL ? 1 : K;
export const OUT = { w: (CELL.w * K) / D, h: (CELL.h * K) / D };
export const view = (x = CELL) => ({ w: x.w * K, h: x.h * K, D: 22, H: 3.6, ppm: PPM * K, camX: 0, cx: x.x * K, floorY: x.floor * K, x0: 0, y0: 0 });
const LOOK = { day: { ex: 1.25, shadow: [0.05, 0.06, 0.13], light: [1.04, 1, 0.92], sat: 1, tone: 0.7 }, night: { ex: 1.45, shadow: [0.026, 0.04, 0.085], light: [1.06, 1, 0.86], sat: 1, tone: 0.9 } };

const empty = new Map();
/** One frame, by day and by night: { day, night } RGBA (straight alpha). */
export async function frame(person, name, f, spp = 64) {
  const v = view(), n = v.w * v.h, o = { spp, groups: 4, maxBounce: 4, fill: { e: [0.42, 0.44, 0.5], group: 3, even: 1 }, seed: 7 };
  const a = build(person, name, f), p = pack(a.s);
  // A quick look first: the light is worked out only around the person and its shadow.
  const look = await render(p, v, { ...o, spp: 2, maxBounce: 1 }), near = blur(look.cov, v.w, v.h, 5 * K, 1), mask = new Uint8Array(n);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) { let m = near[y * v.w + x] > 1e-4; for (let q = -34 * K; !m && y > 84 * K && q <= 34 * K; q += 4) if (x + q >= 0 && x + q < v.w && near[y * v.w + x + q] > 1e-4) m = true; if (m) mask[y * v.w + x] = 1; }
  const out = await render(p, v, { ...o, mask });
  // The floor and the desk with nobody there: the same for everyone.
  const alone = `${AT_DESK.has(name)}:${spp}`;
  if (!empty.has(alone)) empty.set(alone, await render(pack(build(person, name, f, false).s), v, o));
  const ref = empty.get(alone);
  const sum = (r, w) => { const q = new Float32Array(n * 3); w.forEach((k, g) => { if (k) for (let i = 0; i < n * 3; i++) q[i] += r.groups[g][i] * k; }); return q; };
  const looks = { day: [1, 0, 0.12, 1], night: [0, 1, 1, 0.32] };
  const res = {}, line = ink(out, v.w, v.h, K * 0.8, { crease: 0.35, colour: 0.22 });
  // Only the person's own lines: not the desk's or the picture's edges.
  { const own = new Uint8Array(n), R = K; for (let i = 0; i < n; i++) if (out.cov[i] > 0.3) { const x = i % v.w, y = (i / v.w) | 0; for (let Y = Math.max(0, y - R); Y <= Math.min(v.h - 1, y + R); Y++) for (let X = Math.max(0, x - R); X <= Math.min(v.w - 1, x + R); X++) own[Y * v.w + X] = 1; } for (let i = 0; i < n; i++) if (!own[i]) line[i] = 0; }
  // Where the head's top and the neck are, in the cell.
  if (a.s.headAt) res.head = a.s.headAt.flatMap(([x, y, z]) => { const k = (PPM * 22) / (22 + z); return [CELL.x + x * k, CELL.floor - 3.6 * PPM + (3.6 - y) * k]; }).map((q) => Math.round(q * 10) / 10);
  for (const [key, w] of Object.entries(looks)) {
    const c = denoise(sum(out, w), out, { levels: 3, sigma: 1.1, mask }), l = sum(out, w), r = sum(ref, w);
    // The shadow: how much darker the floor and the desk are with someone there.
    const sh = new Float32Array(n);
    for (let i = 0; i < n; i++) { const A = l[i * 3 + 1] + l[i * 3] + l[i * 3 + 2], B = r[i * 3 + 1] + r[i * 3] + r[i * 3 + 2]; sh[i] = !mask[i] ? 0 : out.cov[i] > 0.02 || B < 1e-4 ? -1 : Math.max(0, Math.min(1, 1 - A / B)); }
    // Under the person, the shadow of the nearest floor (so edges don't show a light rim).
    const K0 = new Float32Array(n), W = new Float32Array(n);
    for (let i = 0; i < n; i++) { K0[i] = sh[i] >= 0 ? sh[i] : 0; W[i] = sh[i] >= 0 ? 1 : 0; }
    const bk = blur(K0, v.w, v.h, 1.4 * K, 1), bw = blur(W, v.w, v.h, 1.4 * K, 1);
    const q = new Float32Array(n * 3), solid = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (out.cov[i] > 0.02) { solid[i] = 1; const g = grade(c[i * 3], c[i * 3 + 1], c[i * 3 + 2], LOOK[key]); q[i * 3] = g[0]; q[i * 3 + 1] = g[1]; q[i * 3 + 2] = g[2]; }
    const s2 = strokes(q, v.w, v.h, 1.5 * K, 0.7, solid);
    const px = new Uint8ClampedArray(OUT.w * OUT.h * 4);
    for (let y = 0; y < OUT.h; y++) for (let x = 0; x < OUT.w; x++) {
      let r = 0, g = 0, b = 0, A = 0;
      for (let e = 0; e < D; e++) for (let d = 0; d < D; d++) {
        const i = (y * D + e) * v.w + x * D + d, cv = Math.min(1, out.cov[i]), l = line[i] * 0.88;
        const s0 = Math.max(0, (bw[i] > 0.01 ? bk[i] / bw[i] : 0) * 1.05 - 0.035) * Math.min(1, bw[i] * 3) * (1 - cv) * 0.9;
        // The shadow, the person over it, the ink over both.
        r += s2[i * 3] * cv * (1 - l) + (0.06 + s2[i * 3] * 0.14 * cv) * l; g += s2[i * 3 + 1] * cv * (1 - l) + (0.045 + s2[i * 3 + 1] * 0.12 * cv) * l; b += s2[i * 3 + 2] * cv * (1 - l) + (0.075 + s2[i * 3 + 2] * 0.12 * cv) * l;
        A += (cv + s0) * (1 - l) + l;
      }
      const j = (y * OUT.w + x) * 4; if (A > 1e-4) { px[j] = (r / A) * 255; px[j + 1] = (g / A) * 255; px[j + 2] = (b / A) * 255; } px[j + 3] = (A / (D * D)) * 255;
    }
    res[key] = px;
  }
  return res;
}
