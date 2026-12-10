// What the office keeps decoded: only what it paints now (a file of its own: the other tests keep everything).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById, validate } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import { ART, artReady, forgetPictures, heldPictures, preloadArt } from './art.ts';
import { layoutOffice } from './layout.ts';
import { keptSizes, maskRects, paintedWhole } from './scene.ts';
import { office } from './index.ts';
import { skyOfCode } from './weather.ts';
import type { SessionView } from './types.ts';

registerPanelFonts();
const MIN = 60_000;
const MADRID = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
/** Wednesday: the loft. Noon, dusk and night in Madrid. */
const NOON = Date.parse('2026-12-09T12:00:00Z');
const DUSK = Date.parse('2026-12-09T17:05:00Z');
const NIGHT = Date.parse('2026-12-09T22:00:00Z');
const OPTIONS = validate(office.options!, { decorations: 'off' }).value;

function sv(id: string, now: number): SessionView {
  return { schemaVersion: 1, session_id: id, provider: 'claude', state: 'active', detail: '', project: id, cwd: `/w/${id}`, since: now - 5 * MIN, started: now - 20 * MIN, updated: now - 10_000, event: 'PreToolUse' };
}

function render(now: number, w = 1920, h = 462, sessions = [sv('a', now), sv('b', now)]): void {
  const theme = themeById('midnight');
  const c = createCanvas(w, h);
  office.render(c.getContext('2d'), {
    ...createBaseContext({ now, locale: 'en' }),
    location: MADRID,
    options: OPTIONS as never,
    data: { staff: {}, branches: {} },
    sources: { 'agents/sessions': { sessions, zombieMs: 15 * MIN }, 'office/sky': { ...skyOfCode(0), latitude: MADRID.latitude, longitude: MADRID.longitude, fetched: now }, 'office/types': { types: [] } },
    working: true,
    box: { x: 0, y: 0, w, h },
    theme,
    fonts: theme.fonts,
    kit,
    canvas: { createCanvas, loadImage },
    preview: false,
  });
}

/** Paints until nothing is missing (the pictures are decoded in the background), as `redraw` asks. */
async function settle(now: number, w = 1920, h = 462, sessions?: SessionView[]): Promise<void> {
  for (let k = 0; k < 50; k++) {
    render(now, w, h, sessions);
    if (paintedWhole()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.fail('never painted whole');
}

test('by day the day’s office only, at night the night’s only, both at dusk; and only the people in it', async () => {
  forgetPictures();
  await settle(NOON);
  // You at your desk (person 1 by default, kept from the sessions) and the people of the sessions.
  const people = [1, ...layoutOffice([sv('a', NOON), sv('b', NOON)], { now: NOON, zombieMs: 15 * MIN, reserved: 1 }).actors.map((a) => a.person)].map((p) => `people-${String(p).padStart(2, '0')}.png`);
  assert.deepEqual(heldPictures(), ['office-loft-day.png', ...new Set(people), 'sky-loft.png'].sort());
  await settle(DUSK);
  assert.ok(heldPictures().includes('office-loft-day.png') && heldPictures().includes('office-loft-night.png'));
  await settle(NIGHT);
  assert.ok(!heldPictures().includes('office-loft-day.png') && heldPictures().includes('office-loft-night.png'));
  // Another day's office replaces it.
  await settle(NIGHT + 86_400_000);
  assert.ok(heldPictures().every((n) => !n.includes('loft')));
});

test('the office is kept composed for two sizes at most, each on its own canvas', async () => {
  forgetPictures();
  await settle(NOON, 1920, 462);
  await settle(NOON, 320, 240);
  await settle(NOON, 172, 320);
  assert.deepEqual(keptSizes(), ['320x240', '172x320']);
});

test('while a picture is being decoded the frame says so (painted again soon), and the one before stands in', async () => {
  forgetPictures();
  render(NOON);
  assert.equal(paintedWhole(), false);
  assert.equal(artReady({ style: 'loft', day: true, night: false, sky: true, people: [] }), false);
  await settle(NOON);
  assert.equal(paintedWhole(), true);
});

test('the windows’ shape as rectangles: every sky pixel in exactly one', () => {
  const w = 7, h = 5;
  const sky = new Set(['0,0', '1,0', '0,1', '1,1', '4,1', '5,1', '4,2', '5,2', '6,2', '2,4']);
  const rects = maskRects((x, y) => (sky.has(`${x},${y}`) ? 255 : 0), w, h);
  const seen = new Map<string, number>();
  for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) seen.set(`${x},${y}`, (seen.get(`${x},${y}`) ?? 0) + 1);
  assert.deepEqual([...seen.keys()].sort(), [...sky].sort());
  assert.ok([...seen.values()].every((n) => n === 1));
  // Runs that go on unchanged are one rectangle.
  assert.ok(rects.some((r) => r.x === 0 && r.y === 0 && r.w === 2 && r.h === 2));
});

test('every person has a picture of their own, with their six poses inside it', async () => {
  forgetPictures();
  await preloadArt({ loadImage }, { style: 'loft', day: false, night: false, sky: false, people: ART.people.map((_, i) => i) });
  assert.equal(ART.people.length, 16);
  assert.equal(heldPictures().filter((n) => n.startsWith('people-')).length, 16);
});
