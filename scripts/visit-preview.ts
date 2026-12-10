/**
 * The visit's preview for the store (docs/visit.jpg, and the frames of
 * docs/visit.webm): the interlude played as Kiosko plays it, with the
 * sample office (made-up sessions) in Madrid on a stormy Wednesday
 * afternoon, at 1920×462, shrunk to 1280×308: you at your desk, the rack
 * blinking for running pipelines, the coffee pot, a session cheering.
 *
 *   node --conditions=source scripts/visit-preview.ts <folder for the frames>
 *   ffmpeg -framerate 6 -i <folder>/%03d.png -c:v libvpx-vp9 -b:v 0 -crf 40 -pix_fmt yuv420p docs/visit.webm
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createBaseContext, themeById, validate } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import { visit } from '../src/index.ts';
import { demoExtras, demoSessions } from '../src/demo.ts';
import { skyOfCode } from '../src/weather.ts';
import { VISIT_FPS } from '../src/visit.ts';

const dir = process.argv[2];
if (!dir) throw new Error('usage: visit-preview.ts <folder for the frames>');
mkdirSync(dir, { recursive: true });
registerPanelFonts();
const MADRID = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
const now = Date.parse('2026-12-09T16:20:00');
const sources = {
  'agents/sessions': { sessions: demoSessions(now, 'en'), zombieMs: 15 * 60_000 },
  'office/sky': { ...skyOfCode(95), latitude: MADRID.latitude, longitude: MADRID.longitude, fetched: now - 300_000 },
  ...demoExtras(now),
};
const W = 1920, H = 462;
const player = await visit.prepare({
  ...createBaseContext({ now, locale: 'en' }),
  location: MADRID,
  dataDir: join(dir, 'data'),
  cacheDir: join(dir, 'data'),
  options: validate(visit.options!, { decorations: 'off' }).value as never,
  width: W,
  height: H,
  seed: 3,
  theme: themeById('midnight'),
  canvas: { createCanvas, loadImage },
  sources,
});
if (!player) throw new Error('the visit had nothing to show');
const c = createCanvas(W, H);
const small = createCanvas(1280, 308);
const frames = 9 * VISIT_FPS;
for (let i = 0; i < frames; i++) {
  await player.draw(c.getContext('2d') as never, i);
  const g = small.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, small.width, small.height);
  writeFileSync(join(dir, `${String(i).padStart(3, '0')}.png`), small.toBuffer('image/png'));
  if (i === 1) writeFileSync(new URL('../docs/visit.jpg', import.meta.url), small.toBuffer('image/jpeg', 88));
}
console.log(`${frames} frames in ${dir}; docs/visit.jpg`);
