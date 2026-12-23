// The visit: the office full screen now and then (an interlude).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createBaseContext, themeById, validate } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import { preloadArt, preloadDeco, STYLES } from './art.ts';
import { demoSessions } from './demo.ts';
import { layoutOffice } from './layout.ts';
import { assignPeople } from './people.ts';
import { flashAt, paintedWhole } from './scene.ts';
import plugin, { visit } from './index.ts';
import { CYCLE_FRAMES, STRIKE_FRAMES, STRIKE_GAP, VISIT_FPS, VISIT_SECONDS, visitMotion, visitPlan } from './visit.ts';
import { skyOfCode } from './weather.ts';
import type { SessionView } from './types.ts';

before(async () => {
  await preloadArt({ loadImage }, [...STYLES]);
  await preloadDeco({ loadImage });
  registerPanelFonts();
});

const MIN = 60_000;
const MADRID = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
const NOW = Date.parse('2026-12-09T10:40:00Z');
const OPTIONS = validate(visit.options!, { decorations: 'off' }).value as Record<string, unknown>;

function sv(id: string, extra: Partial<SessionView> = {}): SessionView {
  return { schemaVersion: 1, session_id: id, provider: 'claude', state: 'active', detail: '', project: id, cwd: `/w/${id}`, since: NOW - 5 * MIN, started: NOW - 20 * MIN, updated: NOW - 10_000, event: 'PreToolUse', ...extra };
}

function sources(sessions: SessionView[], code = 2) {
  return {
    'agents/sessions': { sessions, zombieMs: 15 * MIN },
    'office/sky': { ...skyOfCode(code), latitude: MADRID.latitude, longitude: MADRID.longitude, fetched: NOW - 5 * MIN },
  };
}

async function prepare(o: { sessions?: SessionView[]; code?: number; options?: Record<string, unknown>; w?: number; h?: number; dataDir?: string; seed?: number } = {}) {
  const dataDir = o.dataDir ?? join(tmpdir(), 'office-visit-none');
  return visit.prepare({
    ...createBaseContext({ now: NOW, locale: 'en' }),
    location: MADRID,
    dataDir,
    cacheDir: dataDir,
    options: { ...OPTIONS, ...o.options } as never,
    width: o.w ?? 1920,
    height: o.h ?? 462,
    seed: o.seed ?? 1,
    theme: themeById('midnight'),
    canvas: { createCanvas, loadImage },
    sources: sources(o.sessions ?? demoSessions(NOW, 'en'), o.code),
  });
}

function frame(player: { draw: (g: never, i: number) => void | Promise<void> }, i: number, w = 1920, h = 462): Uint8ClampedArray {
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  void player.draw(g as never, i);
  return g.getImageData(0, 0, w, h).data;
}

const differ = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  let k = 0;
  for (let p = 0; p < a.length; p += 4) if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2]) k++;
  return k;
};

test('the plugin offers the visit, with a preview, at a low frame rate', () => {
  assert.ok(plugin.interludes?.some((i) => i.id === 'visit'));
  assert.ok(visit.fps >= 6 && visit.fps <= 8);
  assert.equal(visit.preview?.video, 'docs/visit.webm');
  assert.equal(visit.preview?.poster, 'docs/visit.jpg');
  // The widget's options, to set the visit apart from it, and one of its own.
  for (const k of ['office', 'labels', 'projects', 'agents', 'showWeather', 'showLightning', 'showEmpty']) assert.ok(k in OPTIONS, k);
});

test('a minute of frames, painted one by one: the office at work in a loop', async () => {
  const p = (await prepare())!;
  assert.equal(p.frames, VISIT_SECONDS * VISIT_FPS);
  // Something moves: the people typing, a pixel up and down.
  assert.ok(differ(frame(p, 0), frame(p, 1)) > 20);
  // Every frame paints the whole screen (a new canvas each time, as an isolated plugin's process gives it).
  const last = frame(p, p.frames - 1);
  let blank = 0;
  for (let i = 3; i < last.length; i += 4) if (last[i] === 0) blank++;
  assert.equal(blank, 0);
});

test('nobody in: no visit (skip, and prepare gives nothing), unless asked to show the office anyway', async () => {
  const empty = sources([]);
  assert.equal(visit.skip!({ sources: empty, now: NOW, options: OPTIONS as never }), true);
  assert.equal(await prepare({ sessions: [] }), null);
  // Hidden or filtered out counts as nobody.
  const hidden = sources([sv('a', { provider: 'codex' })]);
  assert.equal(visit.skip!({ sources: hidden, now: NOW, options: { ...OPTIONS, agents: [{ type: 'codex', hide: true }] } as never }), true);
  assert.equal(visit.skip!({ sources: hidden, now: NOW, options: { ...OPTIONS, projects: ['other'] } as never }), true);
  const p = await prepare({ sessions: [], options: { showEmpty: true } });
  assert.ok(p && p.frames > 0);
  assert.equal(visit.skip!({ sources: empty, now: NOW, options: { ...OPTIONS, showEmpty: true } as never }), false);
});

test('someone waiting at your door is no reason to skip: the visit shows them there', async () => {
  const waiting = [sv('a', { state: 'permission', detail: 'Bash: npm publish' }), sv('b', { state: 'waiting' })];
  assert.equal(visit.skip!({ sources: sources(waiting), now: NOW, options: OPTIONS as never }), false);
  assert.ok(await prepare({ sessions: waiting }));
});

test('the same people as on the widget: its choices in the data folder, read and never written', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'office-visit-'));
  try {
    const sessions = [sv('a'), sv('b')];
    const free = assignPeople(sessions, [], { byProject: false, kept: {}, reserved: 1 });
    // The widget gave `a` someone else than it would get by its id (not you: person 1).
    const other = (free.a! + 5) % 16 === 1 ? (free.a! + 6) % 16 : (free.a! + 5) % 16;
    const file = join(dir, 'staff.json');
    writeFileSync(file, JSON.stringify({ v: 1, sessions: { a: { p: other, seen: NOW } } }));
    const withStaff = (await prepare({ sessions, dataDir: dir }))!;
    const without = (await prepare({ sessions }))!;
    assert.ok(differ(frame(withStaff, 0), frame(without, 0)) > 200);
    // What the widget's layout gives with that choice is what the visit paints.
    assert.equal(layoutOffice(sessions, { now: NOW, zombieMs: 15 * MIN, staff: { a: other }, reserved: 1 }).actors.find((x) => x.id === 'a')!.person, other);
    assert.equal((await import('node:fs')).readFileSync(file, 'utf8'), JSON.stringify({ v: 1, sessions: { a: { p: other, seen: NOW } } }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('small screens: the part by your door with the queue as a list, inside the screen', async () => {
  for (const [w, h] of [[320, 240], [172, 320]] as const) {
    const p = (await prepare({ w, h, sessions: [sv('a', { state: 'permission' }), sv('b')] }))!;
    const px = frame(p, 3, w, h);
    assert.equal(px.length, w * h * 4);
    let blank = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] === 0) blank++;
    assert.equal(blank, 0);
  }
});

test('lightning in a storm: one flash per strike, strikes at least 6 s apart (WCAG 2.3.1: never more than three flashes a second)', () => {
  for (let seed = 1; seed < 200; seed++) {
    const plan = visitPlan({ storm: true, seed });
    assert.ok(plan.strikes.length >= 3, `seed ${seed}: a few strikes in a minute`);
    for (let k = 1; k < plan.strikes.length; k++) assert.ok(plan.strikes[k]! - plan.strikes[k - 1]! >= STRIKE_GAP[0] * VISIT_FPS);
    for (const s of plan.strikes) assert.ok(s + STRIKE_FRAMES <= plan.frames);
    // Flashes: frames whose sky brightness goes up; never more than three in any second.
    const bright = Array.from({ length: plan.frames }, (_, i) => {
      const m = visitMotion(plan, i);
      return m.kind === 'storm' ? flashAt(m.i).sky : 0;
    });
    const rises = bright.map((b, i) => (i > 0 && b > bright[i - 1]! ? 1 : 0) as number);
    for (let i = 0; i + VISIT_FPS <= rises.length; i++) assert.ok(rises.slice(i, i + VISIT_FPS).reduce((a, b) => a + b, 0) <= 1);
  }
  assert.deepEqual(visitPlan({ storm: false, seed: 1 }).strikes, []);
  // The same seed, the same strikes.
  assert.deepEqual(visitPlan({ storm: true, seed: 9 }), visitPlan({ storm: true, seed: 9 }));
});

test('the work loop: never the still picture’s 0 or 1, and back where it was every cycle', () => {
  const plan = visitPlan({ storm: false, seed: 1 });
  for (let i = 0; i < plan.frames; i++) {
    const m = visitMotion(plan, i) as { kind: string; t: number };
    assert.equal(m.kind, 'work');
    assert.ok(m.t > 0 && m.t < 1);
    assert.equal(m.t, (visitMotion(plan, i % CYCLE_FRAMES) as { t: number }).t);
  }
});

test('a storm visit flashes in the windows; without lightning, or on the space station, it doesn’t', async () => {
  const p = (await prepare({ code: 95, seed: 3 }))!;
  const plan = visitPlan({ storm: true, seed: 3 });
  const flash = plan.strikes[0]! + 2;
  assert.ok(differ(frame(p, flash - 3), frame(p, flash)) > 20_000);
  const off = (await prepare({ code: 95, seed: 3, options: { showLightning: false } }))!;
  assert.ok(differ(frame(off, flash - 3), frame(off, flash)) < 20_000);
  const space = (await prepare({ code: 95, seed: 3, options: { office: 'space' } }))!;
  assert.ok(differ(frame(space, flash - 3), frame(space, flash)) < 20_000);
});

test('in high definition: whole from its first frame, and it moves', async () => {
  const p = (await prepare({ options: { graphics: 'hd', office: 'loft' } }))!;
  const a = frame(p as never, 0), again = frame(p as never, 0), b = frame(p as never, 5), pixel = frame((await prepare({ options: { office: 'loft' } })) as never, 0);
  const differ = (x: Uint8ClampedArray, y: Uint8ClampedArray) => x.reduce((n, v, i) => n + (v !== y[i] ? 1 : 0), 0);
  assert.ok(paintedWhole(), 'every picture was ready');
  assert.equal(differ(a, again), 0);
  assert.ok(differ(a, b) > 1000, 'people move');
  assert.ok(differ(a, pixel) > 400_000, 'it is the other office');
});
