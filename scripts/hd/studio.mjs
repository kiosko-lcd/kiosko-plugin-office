/** Pictures of the people: each pose lit by day and by night, with their own shadow, cut out where the desk covers them. */
import { Scene, M4, F } from './mesh.mjs';
import { pack, render } from './trace.mjs';
import { denoise, film, blur } from './post.mjs';
import { LOOKS, poseOf, addPerson, addCat, addTower, addChair, AT_DESK } from './people.mjs';
import { addThing } from './things.mjs';
import { addDesk, DESK, SCREEN, screenMatrix } from './props.mjs';

export const PPM = 67;
export const CELL = { w: 172, h: 158, x: 78, floor: 144 };

function build(person, name, f, withPerson = true) {
  const s = new Scene();
  if (withPerson) { if (person === 'cat') addCat(s, name, f); else if (person === 'thing') addThing(s, name); else if (person === 'tower') addTower(s, f); else if (person === 'chair') s.with([M4.rotY(-1.36)], () => addChair(s)); else addPerson(s, LOOKS[person], poseOf(name, f)); }
  const own = s.mats.length;
  const hold = (c, o = {}) => s.material({ c, rough: 0.6, flags: F.holdout, ...o });
  s.span(-6, -0.1, -4, 6, 0, 5, hold('#8a8580', { rough: 0.8 }));
  if (AT_DESK.has(name)) { const w = hold('#a9805a'), d = hold('#33363d'); addDesk(s, { top: w, leg: d, dark: d }); }
  // Day: the sky through the windows behind, a wide soft light in front. Night: lamps above, the screen.
  s.rectLight([1.2, 3.2, 3.9], [2.6, 0, 0], [0, -1.3, 0], [8.5, 9.4, 11], 0, { hidden: true });
  s.rectLight([-2.4, 3.4, -3.2], [1.3, 0, -0.9], [0.5, 1.0, 0.7], [7.6, 7.0, 6.2], 0, { hidden: true });
  s.rectLight([0.5, 3.7, 0.3], [1.1, 0, 0], [0, 0, 0.5], [17, 12, 7.2], 1, { hidden: true });
  s.rectLight([-2.2, 3.2, -3.0], [0.9, 0, -0.65], [0.4, 0.7, 0.5], [6.6, 5.0, 4.0], 1, { hidden: true });
  s.rectLight([2.6, 2.4, 3.2], [0.5, 0, 0.5], [0, 0.9, 0], [4, 7, 14], 1, { hidden: true });
  if (AT_DESK.has(name)) s.with(screenMatrix(), () => s.rectLight([0, 0, -0.03], [-SCREEN.w / 2, 0, 0], [0, SCREEN.h / 2, 0], [6, 8.6, 13], 2, { hidden: true }));
  return { s, own };
}
export const view = (x = CELL) => ({ w: x.w, h: x.h, D: 22, H: 3.6, ppm: PPM, camX: 0, cx: x.x, floorY: x.floor, x0: 0, y0: 0 });

const empty = new Map();
/** One frame, by day and by night: { day, night } RGBA (straight alpha). */
export async function frame(person, name, f, spp = 64) {
  const v = view(), n = v.w * v.h, o = { spp, groups: 4, maxBounce: 4, fill: { e: [0.42, 0.44, 0.5], group: 3, even: 1 }, seed: 7 };
  const a = build(person, name, f), p = pack(a.s);
  // A quick look first: the light is worked out only around the person and its shadow.
  const look = await render(p, v, { ...o, spp: 2, maxBounce: 1 }), near = blur(look.cov, v.w, v.h, 5, 1), mask = new Uint8Array(n);
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) { let m = near[y * v.w + x] > 1e-4; for (let q = -34; !m && y > 84 && q <= 34; q += 4) if (x + q >= 0 && x + q < v.w && near[y * v.w + x + q] > 1e-4) m = true; if (m) mask[y * v.w + x] = 1; }
  const out = await render(p, v, { ...o, mask });
  // The floor and the desk with nobody there: the same for everyone.
  const alone = `${AT_DESK.has(name)}:${spp}`;
  if (!empty.has(alone)) empty.set(alone, await render(pack(build(person, name, f, false).s), v, o));
  const ref = empty.get(alone);
  const sum = (r, w) => { const q = new Float32Array(n * 3); w.forEach((k, g) => { if (k) for (let i = 0; i < n * 3; i++) q[i] += r.groups[g][i] * k; }); return q; };
  const looks = { day: [1, 0, 0.12, 1], night: [0, 1, 1, 0.32] };
  const res = {};
  // Where the head's top and the neck are, in the cell.
  if (a.s.headAt) res.head = a.s.headAt.flatMap(([x, y, z]) => { const k = (PPM * 22) / (22 + z); return [CELL.x + x * k, CELL.floor - 3.6 * PPM + (3.6 - y) * k]; }).map((q) => Math.round(q * 10) / 10);
  for (const [key, w] of Object.entries(looks)) {
    const c = denoise(sum(out, w), out, { levels: 3, sigma: 1.1, mask }), l = sum(out, w), r = sum(ref, w);
    // The shadow: how much darker the floor and the desk are with someone there.
    const sh = new Float32Array(n);
    for (let i = 0; i < n; i++) { const A = l[i * 3 + 1] + l[i * 3] + l[i * 3 + 2], B = r[i * 3 + 1] + r[i * 3] + r[i * 3 + 2]; sh[i] = !mask[i] ? 0 : out.cov[i] > 0.02 || B < 1e-4 ? -1 : Math.max(0, Math.min(1, 1 - A / B)); }
    // Under the person, the shadow of the nearest floor (so edges don't show a light rim).
    const K = new Float32Array(n), W = new Float32Array(n);
    for (let i = 0; i < n; i++) { K[i] = sh[i] >= 0 ? sh[i] : 0; W[i] = sh[i] >= 0 ? 1 : 0; }
    const bk = blur(K, v.w, v.h, 1.4, 1), bw = blur(W, v.w, v.h, 1.4, 1);
    const px = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      const cov = Math.min(1, out.cov[i]), ex = key === 'day' ? 1.02 : 1.0;
      // Only the person's own light counts for its colour.
      const own = cov > 0.004 ? film(c[i * 3] , c[i * 3 + 1], c[i * 3 + 2], ex, 1.14) : [0, 0, 0];
      const s0 = Math.max(0, (bw[i] > 0.01 ? bk[i] / bw[i] : 0) * 1.05 - 0.035) * Math.min(1, bw[i] * 3), A = cov + s0 * (1 - cov) * 0.9;
      const k = A > 0 ? cov / A : 0;
      px[i * 4] = own[0] * 255 * k; px[i * 4 + 1] = own[1] * 255 * k; px[i * 4 + 2] = own[2] * 255 * k; px[i * 4 + 3] = A * 255;
    }
    res[key] = px;
  }
  return res;
}
