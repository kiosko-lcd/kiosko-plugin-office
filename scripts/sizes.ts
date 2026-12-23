/**
 * The office at the shapes panels and monitors have, to look at them side by side:
 *
 *   node --conditions=source scripts/sizes.ts <folder> [hd|pixel] [weekday|<office>] [date] [weather code] [WxH…]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadImage } from '@napi-rs/canvas';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import { themeById } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import { preloadDeco } from '../src/art.ts';
import { DEMO_BRANCHES, demoExtras, demoSessions } from '../src/demo.ts';
import plugin from '../src/index.ts';
import { paintedWhole } from '../src/scene.ts';
import { skyOfCode } from '../src/weather.ts';

const [out = 'sizes', graphics = 'hd', office = 'weekday', date = '2026-12-09T11:40:00', code = '2', ...sizes] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
registerPanelFonts();
await preloadDeco({ loadImage });
const registry = new Registry();
registry.add(plugin);
const now = Date.parse(date);
const place = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
const cfg = normalize({ locale: 'en', theme: 'midnight', location: place });
const sources = {
  'agents/sessions': { sessions: demoSessions(now, 'en'), zombieMs: 15 * 60_000 },
  'office/sky': { ...skyOfCode(Number(code)), latitude: place.latitude, longitude: place.longitude, fetched: now - 300_000 },
  'office/types': { types: ['agy', 'claude', 'codex'] },
  ...demoExtras(now),
};
for (const size of sizes.length ? sizes : ['1920x462', '1920x1080', '3840x2160', '480x480', '1280x480', '480x1920', '1080x1920', '800x480', '320x240', '172x320']) {
  const [width, height] = size.split('x').map(Number) as [number, number];
  const paint = () => composeWidget({ cfg, registry, theme: themeById('midnight'), type: 'office/office', width, height, now, sources, data: { staff: {}, branches: DEMO_BRANCHES }, options: { graphics, office, decorations: 'off' } });
  let r = paint();
  for (let i = 0; i < 300 && !paintedWhole(); i++) {
    await new Promise((ok) => setTimeout(ok, 30));
    r = paint();
  }
  paint();
  const t = performance.now();
  for (let i = 0; i < 5; i++) paint();
  writeFileSync(join(out, `${graphics}-${office}-${size}.png`), r.canvas.toBuffer('image/png'));
  console.log(size, graphics, paintedWhole() ? '' : 'NOT WHOLE', `${((performance.now() - t) / 5).toFixed(1)} ms`, `${Math.round(process.memoryUsage().rss / 1e6)} MB`);
}
