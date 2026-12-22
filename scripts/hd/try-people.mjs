import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { frame, CELL } from './studio.mjs';
const [, , file, list, spp = '32', zoom = '2'] = process.argv;
// list: person:pose:frame,…
const items = list.split(',').map((x) => x.split(':')), per = Math.min(items.length, 8), z = Number(zoom);
const c = createCanvas(per * CELL.w * z, Math.ceil(items.length / per) * CELL.h * z), g = c.getContext('2d');
g.fillStyle = '#7f8c98'; g.fillRect(0, 0, c.width, c.height);
let t = Date.now(), i = 0;
for (const [p, name, f = '0', when = 'day'] of items) {
  const r = await frame(/^\d+$/.test(p) ? Number(p) : p, name, Number(f), Number(spp));
  const q = createCanvas(CELL.w, CELL.h), h = q.getContext('2d'), id = h.createImageData(CELL.w, CELL.h); id.data.set(r[when]); h.putImageData(id, 0, 0);
  if (when === 'night') { g.fillStyle = '#262b38'; g.fillRect((i % per) * CELL.w * z, Math.floor(i / per) * CELL.h * z, CELL.w * z, CELL.h * z); }
  g.drawImage(q, (i % per) * CELL.w * z, Math.floor(i / per) * CELL.h * z, CELL.w * z, CELL.h * z); i++;
}
console.log((Date.now() - t) / items.length, 'ms a frame'); writeFileSync(file, c.toBuffer('image/png')); process.exit(0);
