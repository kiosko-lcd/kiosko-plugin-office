/**
 * Paints an office's light, each group of lamps apart, and keeps it raw:
 *   node bake-office.mjs <world> <folder> [paths a pixel] [scale]  (the final ones: 24 paths, scale 2)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildOffice, VIEW, G, WORLDS } from './office.mjs';
import { pack, render } from './trace.mjs';
const [, , name, dir, spp = '200', sc = '1'] = process.argv, k = Number(sc), W = WORLDS[name];
const t = Date.now(), scene = buildOffice(name), p = pack(scene);
const v = { ...VIEW, w: Math.round(1920 * k), h: Math.round(462 * k), ppm: VIEW.ppm * k, cx: 960 * k, floorY: 380 * k };
const o = await render(p, v, { spp: Number(spp), groups: G.n, maxBounce: 5, sun: { dir: W.sun, size: 0.02, e: W.sunC, group: G.sun }, fill: { e: [0.5, 0.52, 0.58], group: G.fill }, air: { z0: -1.2, z1: 4.1, density: 0.0011, group: G.air } });
mkdirSync(`${dir}/${name}`, { recursive: true });
o.groups.forEach((g, i) => writeFileSync(`${dir}/${name}/g${i}.f32`, new Uint8Array(g.buffer)));
for (const q of ['cov', 'albedo', 'normal', 'depth']) writeFileSync(`${dir}/${name}/${q}.f32`, new Uint8Array(o[q].buffer));
writeFileSync(`${dir}/${name}/size.json`, JSON.stringify({ w: v.w, h: v.h, k, cones: scene.cones }));
console.log(name, p.nTri, 'triangles', Math.round((Date.now() - t) / 1000), 's'); process.exit(0);
