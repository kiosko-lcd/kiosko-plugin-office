/**
 * The high definition office as Kiosko would paint it, to look at:
 *   node --conditions=source scripts/hd/preview.ts <file.png> <office> <ISO local time> [weather code] [json options] [frame] [WxH]
 */
import { writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById, validate, type AnimationFrame } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import { DEMO_BRANCHES, demoExtras, demoSessions } from '../../src/demo.ts';
import { office } from '../../src/index.ts';
import { paintedWhole } from '../../src/scene.ts';
import { skyOfCode } from '../../src/weather.ts';

const [, , file, style, at, code = '1', json = '{}', frame, size = '1920x462'] = process.argv;
registerPanelFonts();
const now = Date.parse(at!), [w, h] = size.split('x').map(Number) as [number, number], theme = themeById('midnight');
const { sources = {}, age = 0, ...options } = JSON.parse(json) as Record<string, any>;
const c = createCanvas(w, h), g = c.getContext('2d');
const sessions = demoSessions(now, 'es').map((s) => ({ ...s, since: s.since - age * 60_000 }));
const anim: AnimationFrame | undefined = frame ? { plan: { id: 'work', frames: 25, fps: 8, params: { kind: 'work', seed: 3 } }, i: Number(frame), t: Number(frame) / 24 } : undefined;
const paint = () => office.render(g, {
  ...createBaseContext({ now, locale: 'es' }),
  location: { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' },
  options: { ...(validate(office.options!, {}).value as object), graphics: 'hd', office: style, decorations: 'off', ...options } as never,
  data: { staff: {}, branches: DEMO_BRANCHES },
  sources: { 'agents/sessions': { sessions, zombieMs: 15 * 60_000 }, 'office/sky': { ...skyOfCode(Number(code)), latitude: 40.4168, longitude: -3.7038, fetched: now }, 'office/types': { types: [] }, ...demoExtras(now), ...sources },
  working: true, box: { x: 0, y: 0, w, h }, theme, fonts: theme.fonts, kit, canvas: { createCanvas, loadImage }, preview: false, ...(anim ? { anim } : {}),
} as never);
paint();
for (let i = 0; i < 100 && !paintedWhole(); i++) { await new Promise((r) => setTimeout(r, 30)); paint(); }
if (!paintedWhole()) console.log('some pictures are missing');
const t = performance.now();
for (let i = 0; i < 20; i++) paint();
g.getImageData(0, 0, 1, 1);
console.log(((performance.now() - t) / 20).toFixed(1), 'ms a frame', Math.round(process.memoryUsage().rss / 1e6), 'MB');
writeFileSync(file!, c.toBuffer('image/png'));
