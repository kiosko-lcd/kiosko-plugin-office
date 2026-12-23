/**
 * The pictures of the README and the store (docs/), painted by Kiosko's own
 * compositor with the sample office (made-up sessions) in Madrid: the bar of
 * 1920×462 on a Wednesday morning, every office of the week, by night and at
 * sunset, rain, snow, a storm's flash, and the small screens (320×240 and
 * an ESP32's 172×320); interns, papers and cups, and ranks, up close; and the
 * decorations of Christmas, Halloween and New Year's Eve (forced, as the
 * `decorations` option can). The rest without decorations.
 *
 * 0.2: you on the phone and out, the rack green and red, the coffee pot
 * nearly and quite empty, a celebration and Friday's pizza, from made-up
 * readings of the calls, Home Assistant, GitLab, usage and agents plugins.
 *
 *   node --conditions=source scripts/screenshots.ts
 *   node --conditions=source scripts/screenshots.ts hd    (only the high definition ones)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById, type AnimationFrame } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import plugin, { office } from '../src/index.ts';
import { preloadArt, preloadDeco, STYLES } from '../src/art.ts';
import { DEMO_BRANCHES, demoExtras, demoSessions } from '../src/demo.ts';
import { paintedWhole } from '../src/scene.ts';
import { skyOfCode } from '../src/weather.ts';

const onlyHd = process.argv[2] === 'hd';
if (!onlyHd) {
  await preloadArt({ loadImage }, [...STYLES]);
  await preloadDeco({ loadImage });
}
registerPanelFonts();
const registry = new Registry();
registry.add(plugin);
const MADRID = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
const cfg = normalize({ locale: 'en', theme: 'midnight', location: MADRID });
const theme = themeById('midnight');
const out = new URL('../docs/', import.meta.url);
mkdirSync(new URL('days/', out), { recursive: true });

/** A Wednesday morning, and the same week's days. */
const WEDNESDAY = Date.parse('2026-12-09T11:40:00');
const DAY = 86_400_000;

function sourcesAt(now: number, code = 2, extra: Record<string, unknown> = {}) {
  return {
    'agents/sessions': { sessions: demoSessions(now, 'en'), zombieMs: 15 * 60_000 },
    'office/sky': { ...skyOfCode(code), latitude: MADRID.latitude, longitude: MADRID.longitude, fetched: now - 300_000 },
    'office/types': { types: ['agy', 'claude', 'codex'] },
    ...demoExtras(now),
    ...extra,
  };
}

function shot(file: string, now: number, width: number, height: number, o: { code?: number; options?: Record<string, unknown>; scale?: number; crop?: { x: number; y: number; w: number; h: number }; sources?: Record<string, unknown> } = {}): void {
  const options = { decorations: 'off', ...o.options };
  const r = composeWidget({ cfg, registry, theme, type: 'office/office', width, height, now, sources: sourcesAt(now, o.code, o.sources), data: { staff: {}, branches: DEMO_BRANCHES }, options });
  let canvas = r.canvas;
  if (o.crop) {
    const c = createCanvas(o.crop.w * 2, o.crop.h * 2);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(canvas, o.crop.x, o.crop.y, o.crop.w, o.crop.h, 0, 0, c.width, c.height);
    canvas = c;
  }
  if (o.scale && o.scale !== 1) {
    const c = createCanvas(Math.round(width * o.scale), Math.round(height * o.scale));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, c.width, c.height);
    canvas = c;
  }
  writeFileSync(new URL(file, out), file.endsWith('.webp') ? canvas.toBuffer('image/webp', 90) : canvas.toBuffer('image/png'));
  console.log(`docs/${file}`);
}

/** The same in high definition: painted again until its pictures are decoded. */
async function shotHd(file: string, now: number, o: Parameters<typeof shot>[4] = {}): Promise<void> {
  const all = { ...o, options: { graphics: 'hd', ...o.options } };
  const log = console.log;
  console.log = () => {};
  shot(file, now, 1920, 462, all);
  for (let i = 0; i < 300 && !paintedWhole(); i++) {
    await new Promise((r) => setTimeout(r, 20));
    shot(file, now, 1920, 462, all);
  }
  console.log = log;
  if (!paintedWhole()) throw new Error(`docs/${file}: a picture is missing`);
  console.log(`docs/${file}`);
}

/** Both looks in one picture: the left of `pixel` and the right of `hd`, cut on a slant. Kept in `pixel`. */
async function both(pixel: string, hd: string): Promise<void> {
  const [a, b] = await Promise.all([pixel, hd].map((f) => loadImage(readFileSync(new URL(f, out)))));
  const c = createCanvas(a!.width, a!.height);
  const g = c.getContext('2d');
  g.drawImage(a!, 0, 0);
  const [top, bottom] = [c.width * 0.595, c.width * 0.535];
  g.save();
  g.beginPath();
  g.moveTo(top, 0);
  g.lineTo(c.width, 0);
  g.lineTo(c.width, c.height);
  g.lineTo(bottom, c.height);
  g.closePath();
  g.clip();
  g.drawImage(b!, 0, 0);
  g.restore();
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(top, 0);
  g.lineTo(bottom, c.height);
  g.stroke();
  writeFileSync(new URL(pixel, out), c.toBuffer('image/png'));
}

// High definition: a morning, a night, bored after a while, and the week.
await shotHd('hd-office.webp', WEDNESDAY);
await shotHd('hd-night.webp', Date.parse('2026-12-07T21:40:00'), { code: 0 });
{
  const waiting = demoSessions(WEDNESDAY, 'en').map((s, i) => ({ ...s, ...(i % 4 === 3 ? {} : { state: (['permission', 'waiting', 'ready'] as const)[i % 3]! }), since: WEDNESDAY - (14 + i * 9) * 60_000 }));
  await shotHd('hd-bored.webp', WEDNESDAY, { sources: { 'agents/sessions': { sessions: waiting, zombieMs: 15 * 60_000 } } });
}
await shotHd('hd-christmas.webp', Date.parse('2026-12-24T19:30:00'), { code: 73, options: { decorations: 'christmas', office: 'cabin' }, scale: 2 / 3 });
await shotHd('hd-rain.webp', Date.parse('2026-12-07T10:30:00'), { code: 63, scale: 2 / 3 });
for (const [i, style] of STYLES.entries()) await shotHd(`days/hd-${i + 1}-${style}.webp`, Date.parse('2026-12-07T11:40:00') + i * DAY, { scale: 2 / 3 });
for (const [i, style] of STYLES.entries()) await shotHd(`days/hd-${i + 1}-${style}-night.webp`, Date.parse('2026-12-07T21:40:00') + i * DAY, { scale: 2 / 3 });
if (onlyHd) process.exit(0);

// The store's picture of the widget (both looks), and the small screens.
shot('office.png', WEDNESDAY, 1920, 462);
await both('office.png', 'hd-office.webp');
shot('door.png', WEDNESDAY, 320, 240);
shot('door-esp32.png', WEDNESDAY, 172, 320);
shot('labels-branch.png', WEDNESDAY, 1920, 462, { options: { labels: 'branch' }, scale: 2 / 3 });

// Interns for subagents, papers for tokens and cups for cost, up close (twice the size).
shot('interns.png', WEDNESDAY, 1920, 462, { crop: { x: 470, y: 200, w: 660, h: 205 } });

// Ranks by model: a halo for a senior model, a trainee's lanyard for a junior one.
shot('ranks.png', WEDNESDAY, 1920, 462, { crop: { x: 470, y: 150, w: 840, h: 255 } });

// 0.2: you on the phone (the queue waits patiently) and out (your room dark, the queue sitting down).
const HOME = (now: number, call: boolean, home: boolean) => ({ 'office/home': { call: { available: true, active: call, ...(call ? { app: 'Teams', since: now - 12 * 60_000 } : {}) }, switchbot: null, ha: [{ id: 'person.alex', name: 'Alex', domain: 'person', state: home ? 'home' : 'not_home', changedAt: now - 40 * 60_000 }] } });
const RIGHT = { x: 1120, y: 80, w: 800, h: 330 };
shot('you-call.png', WEDNESDAY, 1920, 462, { sources: HOME(WEDNESDAY, true, true), crop: RIGHT });
shot('you-out.png', WEDNESDAY, 1920, 462, { sources: HOME(WEDNESDAY, false, false), crop: RIGHT });
// The rack: green while pipelines run (a still frame: some lit), red for a while after one failed.
const RACK = { x: 1250, y: 180, w: 200, h: 215 };
shot('rack-running.png', WEDNESDAY, 1920, 462, { crop: RACK });
shot('rack-failed.png', WEDNESDAY, 1920, 462, { sources: { 'office/rack': { gitlab: { running: 1, failedAt: WEDNESDAY - 4 * 60_000 }, runners: null } }, crop: RACK });
// The coffee pot: nearly out (someone looks at it sadly), and out (the sign).
const CORNER = { x: 0, y: 160, w: 420, h: 245 };
const done = { 'agents/sessions': { sessions: demoSessions(WEDNESDAY, 'en').map((s) => (s.session_id === 'demo-api-8c07' ? { ...s, state: 'ready' as const, since: WEDNESDAY - 9 * 60_000 } : s)), zombieMs: 15 * 60_000 } };
shot('coffee-low.png', WEDNESDAY, 1920, 462, { sources: { ...done, 'office/coffee': { used: 0.93 } }, crop: CORNER });
shot('coffee-out.png', WEDNESDAY, 1920, 462, { sources: { ...done, 'office/coffee': { used: 1.04 } }, crop: CORNER });
// A celebration (the scripts session just finished), and Friday's pizza.
shot('party.png', WEDNESDAY, 1920, 462, { crop: CORNER });
const FRIDAY = Date.parse('2026-12-11T17:10:00');
shot('pizza.png', FRIDAY, 1920, 462, { crop: { x: 1060, y: 190, w: 300, h: 210 } });

// The decorations, forced.
shot('deco-christmas.png', WEDNESDAY, 1920, 462, { options: { decorations: 'christmas' }, scale: 2 / 3 });
shot('deco-halloween.png', Date.parse('2026-10-30T18:30:00'), 1920, 462, { options: { decorations: 'halloween' }, scale: 2 / 3 });
shot('deco-newyear.png', Date.parse('2026-12-31T21:30:00'), 1920, 462, { code: 0, options: { decorations: 'newyear' }, scale: 2 / 3 });

// Every office of the week, from Monday 7 December 2026.
STYLES.forEach((style, i) => shot(`days/${i + 1}-${style}.png`, Date.parse('2026-12-07T11:40:00') + i * DAY, 1920, 462, { scale: 2 / 3 }));

// By night, at sunset, and the weather.
shot('night.png', Date.parse('2026-12-07T22:10:00'), 1920, 462, { code: 0, scale: 2 / 3 });
shot('sunset.png', Date.parse('2026-12-11T18:05:00'), 1920, 462, { code: 1, scale: 2 / 3 });
shot('rain.png', Date.parse('2026-12-08T10:30:00'), 1920, 462, { code: 63, scale: 2 / 3 });
shot('snow.png', Date.parse('2026-12-12T16:30:00'), 1920, 462, { code: 73, scale: 2 / 3 });
shot('fog.png', Date.parse('2026-12-10T09:20:00'), 1920, 462, { code: 45, scale: 2 / 3 });

// A storm's flash: frame 2 of the lightning, painted as the runtime paints an animation's frame.
{
  const now = Date.parse('2026-12-07T19:40:00');
  const c = createCanvas(1920, 462);
  const g = c.getContext('2d');
  const options = { office: 'weekday', labels: 'agent', groupBy: 'type', you: '', showYou: true, me: 'hoodie', showCall: true, presence: 'auto', presenceFilter: [], awayAfterMs: 1_800_000, rack: 'auto', rackRedMs: 900_000, showCoffee: true, coffeeLowAt: 85, showParty: true, pizzaAfter: 15, showDaylight: true, showWeather: true, showLightning: true, showInterns: true, showDeskStuff: true, showRanks: true, seniorModels: 'opus, fable, pro, ultra, max', juniorModels: 'haiku, mini, nano, lite, small, ollama, local, llama*, gemma*, phi*, *:*b', decorations: 'off', personByProject: false, projects: [], agents: [] };
  const anim: AnimationFrame = { plan: { id: 'lightning', frames: 12, fps: 12, params: { kind: 'storm', seed: 7 } }, i: 2, t: 2 / 11 };
  office.render(g, {
    ...createBaseContext({ now, locale: 'en' }),
    location: MADRID,
    options: options as never,
    data: { staff: {}, branches: DEMO_BRANCHES },
    sources: sourcesAt(now, 95),
    working: true,
    box: { x: 0, y: 0, w: 1920, h: 462 },
    theme,
    fonts: theme.fonts,
    kit,
    canvas: { createCanvas, loadImage },
    preview: false,
    anim,
  });
  const small = createCanvas(1280, 308);
  small.getContext('2d').drawImage(c, 0, 0, 1280, 308);
  writeFileSync(new URL('storm.png', out), small.toBuffer('image/png'));
  console.log('docs/storm.png');
}
