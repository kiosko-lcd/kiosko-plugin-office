/**
 * Paints everybody, in every pose, by day and by night, a file each; what is
 * there already isn't painted again. Share the work among processes:
 *   THREADS=1 node bake-people.mjs <folder> [paths a pixel] [i/n] [who:pose,…]
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { frame, OUT } from './studio.mjs';
import { THINGS } from './things.mjs';
import { SETS, STEPS } from './sets.mjs';
import { FRAMES, CAT_FRAMES, LOOKS } from './people.mjs';
const [, , dir, spp = '64', part = '0/1', only] = process.argv, [i, n] = part.split('/').map(Number);
const all = [];
for (const [pose, k] of Object.entries(FRAMES)) LOOKS.forEach((_, p) => { for (let f = 0; f < k; f++) all.push([p, pose, f]); });
for (const [pose, k] of Object.entries(CAT_FRAMES)) for (let f = 0; f < k; f++) all.push(['cat', pose, f]);
for (const set of Object.keys(SETS)) for (let f = 0; f < STEPS; f++) all.push(['set', set, f]);
all.push(['chair', 'empty', 0]);
for (const t of THINGS) all.push(['thing', t, 0]);
if (process.env.REVERSE) all.reverse();
const wanted = only?.split(',');
mkdirSync(dir, { recursive: true });
for (const [q, [p, pose, f]] of all.entries()) {
  if (q % n !== i || (wanted && !wanted.some((w) => { const [a, b] = w.split(':'); return (a === '*' || a === String(p)) && (!b || b === pose); }))) continue;
  const name = `${dir}/${p}-${pose}-${f}`;
  if (existsSync(`${name}.json`)) continue;
  const r = await frame(p, pose, f, Number(spp));
  for (const when of ['day', 'night']) { const c = createCanvas(OUT.w, OUT.h), g = c.getContext('2d'), id = g.createImageData(OUT.w, OUT.h); id.data.set(r[when]); g.putImageData(id, 0, 0); writeFileSync(`${name}-${when}.png`, c.toBuffer('image/png')); }
  writeFileSync(`${name}.tmp`, JSON.stringify({ head: r.head ?? null })); renameSync(`${name}.tmp`, `${name}.json`);
}
process.exit(0);
