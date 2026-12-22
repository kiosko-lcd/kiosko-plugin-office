// 0.2: the office connected with your home and your work. You in your glass
// office (calls, presence), the rack (pipelines), the coffee pot (your AI
// allowance), celebrations and Friday's pizza: in the widget and the visit,
// each only when its source says something.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById, validate, type AnimationPlan } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import { preloadArt, preloadDeco, STYLES } from './art.ts';
import { coffeeSource, homeSource, partySource, rackSource } from './connect.ts';
import { DEMO_BRANCHES, demoSessions } from './demo.ts';
import { GLASS, layoutOffice, POSE, POT, RACK } from './layout.ts';
import { needsOf } from './scene.ts';
import plugin, { extrasOf, office, visit } from './index.ts';
import { skyOfCode } from './weather.ts';
import type { SessionView } from './types.ts';

before(async () => {
  await preloadArt({ loadImage }, [...STYLES]);
  await preloadDeco({ loadImage });
  registerPanelFonts();
});

const MIN = 60_000;
const MADRID = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
/** Wednesday 9 December 2026, late morning in Madrid. */
const NOW = Date.parse('2026-12-09T10:40:00Z');
const DEFAULTS = validate(office.options!, { decorations: 'off' }).value as Record<string, unknown>;
const ME = 1; // hoodie, the default

function sv(id: string, extra: Partial<SessionView> = {}): SessionView {
  return { schemaVersion: 1, session_id: id, provider: 'claude', state: 'active', detail: '', project: id, cwd: `/w/${id}`, since: NOW - 5 * MIN, started: NOW - 20 * MIN, updated: NOW - 10_000, event: 'PreToolUse', ...extra };
}

const home = (o: { call?: boolean; home?: boolean } = {}) => ({
  'office/home': {
    call: { available: true, active: !!o.call, ...(o.call ? { app: 'Teams', since: NOW - 12 * MIN } : {}) },
    switchbot: null,
    ha: o.home === undefined ? null : [{ id: 'person.alex', name: 'Alex', domain: 'person', state: o.home ? 'home' : 'not_home', changedAt: NOW - 40 * MIN }],
  },
});

function sourcesAt(extra: Record<string, unknown> = {}, sessions: SessionView[] = demoSessions(NOW, 'en'), now = NOW) {
  return {
    'agents/sessions': { sessions, zombieMs: 15 * MIN },
    'office/sky': { ...skyOfCode(2), latitude: MADRID.latitude, longitude: MADRID.longitude, fetched: now - 5 * MIN },
    ...extra,
  };
}

function paint(o: { sources?: Record<string, unknown>; options?: Record<string, unknown>; now?: number; w?: number; h?: number } = {}): Uint8ClampedArray {
  const now = o.now ?? NOW, w = o.w ?? 1920, h = o.h ?? 462;
  const theme = themeById('midnight');
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  office.render(g, {
    ...createBaseContext({ now, locale: 'en' }),
    location: MADRID,
    options: { ...DEFAULTS, ...o.options } as never,
    data: { staff: {}, branches: DEMO_BRANCHES },
    sources: o.sources ?? sourcesAt(),
    working: true,
    box: { x: 0, y: 0, w, h },
    theme,
    fonts: theme.fonts,
    kit,
    canvas: { createCanvas, loadImage },
    preview: false,
  });
  return g.getImageData(0, 0, w, h).data;
}

function changedIn(a: Uint8ClampedArray, b: Uint8ClampedArray, r: { x: number; y: number; w: number; h: number }, w = 1920): number {
  let n = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const p = (y * w + x) * 4;
    if (a[p] !== b[p] || a[p + 1] !== b[p + 1] || a[p + 2] !== b[p + 2]) n++;
  }
  return n;
}

const brightness = (px: Uint8ClampedArray, r: { x: number; y: number; w: number; h: number }, w = 1920) => {
  let t = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const p = (y * w + x) * 4;
    t += px[p]! + px[p + 1]! + px[p + 2]!;
  }
  return t / (r.w * r.h * 3);
};

const ROOM = { x: 1760, y: 250, w: 120, h: 130 };

test('without the other plugins: you at your desk, the rack as before, no pot, no confetti, no pizza', () => {
  const x = extrasOf(DEFAULTS as never, sourcesAt(), NOW);
  assert.deepEqual(x, { you: { state: 'in', person: ME }, rack: 'decor', coffee: null, cheer: [], pizza: false });
  assert.equal(extrasOf({ ...DEFAULTS, showYou: false } as never, sourcesAt(), NOW).you, null);
  // You at your desk paint your room; without you, it is as in 0.1.
  assert.ok(changedIn(paint(), paint({ options: { showYou: false } }), ROOM) > 400);
});

test('on a call: you on the phone, a sign on the door, the queue waits with no hand up', () => {
  const s = sourcesAt(home({ call: true }));
  const x = extrasOf(DEFAULTS as never, s, NOW);
  assert.deepEqual(x.you, { state: 'call', since: NOW - 12 * MIN, app: 'Teams', person: ME });
  const sessions = [sv('a', { state: 'waiting' }), sv('b', { state: 'permission', detail: 'AskUserQuestion: which one?' }), sv('c', { state: 'permission', detail: 'Bash: rm' })];
  const call = layoutOffice(sessions, { now: NOW, zombieMs: 15 * MIN, you: 'call' });
  assert.ok(call.actors.every((a) => a.pose !== POSE.hand));
  assert.equal(call.actors.find((a) => a.id === 'c')!.pose, POSE.paper);
  assert.ok(layoutOffice(sessions, { now: NOW, zombieMs: 15 * MIN, you: 'in' }).actors.some((a) => a.pose === POSE.hand));
  // The phone pose is in your extra picture: only that is asked for.
  const needs = needsOf({ style: 'loft', light: { night: 0, warmth: 0, elevation: 30 }, paintSky: true, sky: { ...skyOfCode(0), fetched: NOW }, now: NOW, layout: layoutOffice([], { now: NOW, zombieMs: MIN }), you: x.you });
  assert.deepEqual(needs.extra, [ME]);
  assert.deepEqual(needs.people, []);
  const a = paint({ sources: s }), b = paint();
  assert.ok(changedIn(a, b, ROOM) > 300, 'you on the phone');
  assert.ok(changedIn(a, b, { x: 1600, y: 270, w: 70, h: 30 }) > 100, 'the sign on the door');
  // Calls off: as when there is no call.
  assert.equal(changedIn(paint({ sources: s, options: { showCall: false } }), b, { x: 1560, y: 60, w: 360, h: 330 }), 0);
});

test('out: your room dark and empty, the queue sitting down', () => {
  const s = sourcesAt(home({ home: false }));
  assert.equal(extrasOf(DEFAULTS as never, s, NOW).you!.state, 'out');
  const sessions = [sv('a', { state: 'waiting' }), sv('b', { state: 'permission' })];
  const out = layoutOffice(sessions, { now: NOW, zombieMs: 15 * MIN, you: 'out' });
  assert.ok(out.actors.every((a) => a.pose === POSE.seated));
  const needs = needsOf({ style: 'loft', light: { night: 0, warmth: 0, elevation: 30 }, paintSky: true, sky: { ...skyOfCode(0), fetched: NOW }, now: NOW, layout: out, you: { state: 'out', person: ME } });
  assert.deepEqual(needs.people, []);
  assert.deepEqual(needs.extra, [...new Set(out.actors.map((a) => a.person))].sort((x, y) => x - y));
  assert.ok(brightness(paint({ sources: s }), { x: GLASS.x + 20, y: 120, w: 200, h: 120 }) < brightness(paint({ options: { showYou: false } }), { x: GLASS.x + 20, y: 120, w: 200, h: 120 }) * 0.75);
  // Presence off: always in.
  assert.equal(extrasOf({ ...DEFAULTS, presence: 'off' } as never, s, NOW).you!.state, 'in');
});

test('your person is yours: no session gets it, unless its kind of agent may only have it', () => {
  const many = Array.from({ length: 8 }, (_, i) => sv(`s${i}`));
  const l = layoutOffice(many, { now: NOW, zombieMs: 15 * MIN, reserved: ME });
  assert.ok(l.actors.every((a) => a.person !== ME));
  assert.ok(l.interns.every((i) => i.person !== ME));
  const only = layoutOffice([sv('a')], { now: NOW, zombieMs: 15 * MIN, reserved: ME, agents: [{ type: 'claude', hide: false, name: '', color: '', people: ['hoodie'], zone: 'mixed' }] });
  assert.equal(only.actors[0]!.person, ME);
});

const RACK_BOX = { x: RACK.x, y: RACK.y, w: RACK.w, h: RACK.h };
const redIn = (px: Uint8ClampedArray, r: typeof RACK_BOX) => {
  let n = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const p = (y * 1920 + x) * 4;
    if (px[p]! > 220 && px[p + 1]! < 90 && px[p + 2]! < 90) n++;
  }
  return n;
};
const greenIn = (px: Uint8ClampedArray, r: typeof RACK_BOX) => {
  let n = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const p = (y * 1920 + x) * 4;
    if (px[p + 1]! > 230 && px[p]! < 120 && px[p + 2]! < 150) n++;
  }
  return n;
};

test('the rack: green while pipelines run, red after a failure, nothing more when idle', () => {
  const rack = (d: unknown) => sourcesAt({ 'office/rack': d });
  const idle = paint({ sources: rack({ gitlab: { running: 0, failedAt: null }, runners: null }) });
  const running = paint({ sources: rack({ gitlab: { running: 2, failedAt: null }, runners: null }) });
  const failed = paint({ sources: rack({ gitlab: { running: 0, failedAt: NOW - 3 * MIN }, runners: null }) });
  assert.ok(greenIn(running, RACK_BOX) > greenIn(idle, RACK_BOX) + 20);
  assert.ok(redIn(failed, RACK_BOX) > redIn(idle, RACK_BOX) + 20);
  assert.equal(changedIn(idle, paint(), RACK_BOX), 0, 'idle: the rack of the picture');
  // A loop plays while pipelines run, even with nobody typing.
  const resting = demoSessions(NOW).map((s) => ({ ...s, state: 'ready' as const }));
  const plan = (d: unknown) => office.animation!({ trigger: 'idle', options: DEFAULTS, sources: sourcesAt({ 'office/rack': d }, resting), data: undefined, now: NOW, rnd: () => 0.9 } as never) as AnimationPlan | null;
  assert.equal(plan({ gitlab: { running: 1, failedAt: null }, runners: null })?.id, 'work');
  assert.equal(plan({ gitlab: { running: 0, failedAt: null }, runners: null }), null);
});

test('the coffee pot: full, nearly empty with someone sad, and the "no coffee" sign past the limit', () => {
  // Someone on a break at the coffee corner.
  const sessions = [sv('a', { state: 'ready' }), sv('b')];
  const at = (used: number) => paint({ sources: sourcesAt({ 'office/coffee': { used } }, sessions) });
  const POT_BOX = { x: POT.x - 8, y: POT.bottom - 20, w: 24, h: 22 };
  const full = at(0), low = at(0.92), out = at(1.1);
  const none = paint({ sources: sourcesAt({}, sessions) });
  assert.ok(changedIn(full, none, POT_BOX) > 100, 'a pot only with the usage plugin');
  assert.ok(changedIn(full, low, POT_BOX) > 40, 'it empties');
  assert.ok(changedIn(low, full, { x: 100, y: 150, w: 120, h: 120 }) > 100, 'someone turns to it, sad');
  assert.ok(changedIn(out, low, { x: 20, y: 262, w: 70, h: 30 }) > 100, 'the sign');
  assert.equal(changedIn(paint({ sources: sourcesAt({ 'office/coffee': { used: 0.5 } }, sessions), options: { showCoffee: false } }), none, POT_BOX), 0);
});

test('celebrations: confetti over who just finished, a cheer at the coffee corner; a short loop when it starts; off when asked', () => {
  const sessions = [sv('a', { state: 'ready' }), sv('b')];
  const party = (at: number) => ({ 'office/party': { events: [{ id: 'a', at, kind: 'done' }], week: { key: '2026-12-07', count: 1 } } });
  const x = extrasOf(DEFAULTS as never, sourcesAt(party(NOW - 30_000), sessions), NOW);
  assert.deepEqual(x.cheer, ['a']);
  const l = layoutOffice(sessions, { now: NOW, zombieMs: 15 * MIN, cheer: x.cheer });
  assert.equal(l.actors.find((a) => a.id === 'a')!.pose, POSE.hand);
  assert.notEqual(l.actors.find((a) => a.id === 'b')!.pose, POSE.hand);
  const cheer = paint({ sources: sourcesAt(party(NOW - 30_000), sessions) });
  const later = paint({ sources: sourcesAt(party(NOW - 3 * MIN), sessions) });
  assert.ok(changedIn(cheer, later, { x: 60, y: 180, w: 260, h: 215 }) > 300);
  assert.equal(changedIn(paint({ sources: sourcesAt(party(NOW - 30_000), sessions), options: { showParty: false } }), later, { x: 0, y: 0, w: 1920, h: 462 }), 0);
  // The party starts: a short animation (from the data), the first and last frames still.
  const prev = { sources: sourcesAt({}, sessions), data: undefined };
  const plan = office.animation!({ trigger: 'data', options: DEFAULTS, sources: sourcesAt(party(NOW), sessions), data: undefined, prev, now: NOW, rnd: () => 0.5 } as never) as AnimationPlan;
  assert.equal(plan.id, 'party');
  assert.ok(plan.frames / plan.fps <= 3);
});

test('pizza on Friday afternoon after a busy week, on the meeting table', () => {
  const friday = Date.parse('2026-12-11T16:10:00Z');
  const s = (count: number) => sourcesAt({ 'office/party': { events: [], week: { key: '2026-12-07', count } } }, [sv('a')], friday);
  assert.equal(extrasOf(DEFAULTS as never, s(20), friday).pizza, true);
  assert.equal(extrasOf(DEFAULTS as never, s(3), friday).pizza, false);
  assert.equal(extrasOf({ ...DEFAULTS, pizzaAfter: 0 } as never, s(20), friday).pizza, false);
  assert.ok(changedIn(paint({ sources: s(20), now: friday }), paint({ sources: s(3), now: friday }), { x: 1130, y: 270, w: 80, h: 65 }) > 300);
});

test('the visit shows it all too', async () => {
  const prepare = async (extra: Record<string, unknown>) =>
    visit.prepare({
      ...createBaseContext({ now: NOW, locale: 'en' }),
      location: MADRID,
      dataDir: join(tmpdir(), 'office-visit-none'),
      cacheDir: join(tmpdir(), 'office-visit-none'),
      options: { ...validate(visit.options!, { decorations: 'off' }).value } as never,
      width: 1920,
      height: 462,
      seed: 1,
      theme: themeById('midnight'),
      canvas: { createCanvas, loadImage },
      sources: sourcesAt(extra),
    });
  const draw = (p: Awaited<ReturnType<typeof prepare>>, i: number) => {
    const c = createCanvas(1920, 462);
    void p!.draw(c.getContext('2d') as never, i);
    return c.getContext('2d').getImageData(0, 0, 1920, 462).data;
  };
  const plain = await prepare({});
  const call = await prepare(home({ call: true }));
  assert.ok(changedIn(draw(call, 0), draw(plain, 0), ROOM) > 300);
  const running = await prepare({ 'office/rack': { gitlab: { running: 1, failedAt: null }, runners: null } });
  // The rack blinks: its lights change from frame to frame.
  assert.ok(changedIn(draw(running, 3), draw(running, 5), RACK_BOX) > 0);
  const coffee = await prepare({ 'office/coffee': { used: 1.2 } });
  assert.ok(changedIn(draw(coffee, 0), draw(plain, 0), { x: 20, y: 262, w: 70, h: 50 }) > 100);
});

test('the sources: what they keep of other plugins, the week in its data folder; nothing without them', async () => {
  const ctx = (sources: Record<string, unknown>, dataDir = tmpdir()) => ({ ...createBaseContext({ now: NOW, locale: 'en' }), options: {}, signal: new AbortController().signal, intervalMs: 1, timeoutMs: 1, dataDir, cacheDir: dataDir, sources, now: NOW }) as never;
  assert.deepEqual(await homeSource.read!(ctx({})), { call: null, switchbot: null, ha: null });
  const h = await homeSource.read!(ctx({ 'calls/active': { available: true, active: true, app: 'Zoom', since: 5 }, 'homeassistant/states': { state: 'ok', entities: { 'person.a': { id: 'person.a', domain: 'person', name: 'A', state: 'home', changedAt: 1, history: [1, 2, 3] } } } }));
  assert.deepEqual(h, { call: { available: true, active: true, app: 'Zoom', since: 5 }, switchbot: null, ha: [{ id: 'person.a', name: 'A', domain: 'person', state: 'home', changedAt: 1 }] });
  assert.deepEqual(await rackSource.read!(ctx({})), { gitlab: null, runners: null });
  assert.equal(await coffeeSource.read!(ctx({})), null);
  const dir = mkdtempSync(join(tmpdir(), 'office-party-'));
  try {
    const p = await partySource.read!(ctx({ 'agents/sessions': { sessions: [sv('a')] } }, dir));
    assert.deepEqual(p, { events: [], week: { key: '2026-12-07', count: 0 } });
    // The week's file: written when the week starts, a few bytes.
    assert.ok(existsSync(join(dir, 'week.json')));
    assert.ok(readFileSync(join(dir, 'week.json'), 'utf8').length < 100);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // Declared: the other plugins' sources it reads, all optional.
  for (const s of ['calls/active', 'homeassistant/states', 'switchbot/devices', 'gitlab/merge-requests', 'runners/runners', 'usage/ccusage']) {
    assert.ok(plugin.permissions!.sources!.includes(s), s);
    assert.ok(plugin.optional!.includes(s), s);
  }
});
