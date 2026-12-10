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
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById, type AnimationFrame } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import plugin, { office } from '../src/index.ts';
import { preloadArt, preloadDeco, STYLES } from '../src/art.ts';
import { DEMO_BRANCHES, demoExtras, demoSessions } from '../src/demo.ts';
import { skyOfCode } from '../src/weather.ts';

await preloadArt({ loadImage }, [...STYLES]);
await preloadDeco({ loadImage });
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
  writeFileSync(new URL(file, out), canvas.toBuffer('image/png'));
  console.log(`docs/${file}`);
}

// The store's picture of the widget, and the small screens.
shot('office.png', WEDNESDAY, 1920, 462);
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
