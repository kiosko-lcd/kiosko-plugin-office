// The high definition office: its pictures' data, who is bored and with what,
// its animations' cycles, what it keeps decoded, and that every state of a
// session is told from the others.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { loadImage } from '@napi-rs/canvas';
import { validate, type AnimationFrame } from '@kiosko/sdk';
import { registerPanelFonts } from '@kiosko/sdk/testing';
import { artReady, forgetPictures, heldPictures, preloadArt, STYLES, useArtCanvas, type Style } from './art.ts';
import { demoSessions } from './demo.ts';
import { BORED_AFTER_MS, buildOf, buildStep, catAt, cellOf, fallKind, frameOf, HD, moodOf, SETS, sunIn, type HdPose } from './hd.ts';
import { DOOR_HD, internSpots, layoutOffice, placeLabels, POSE, SEAT_SPAN_HD, SEATS_HD } from './layout.ts';
import { PEOPLE } from './people.ts';
import { changed, MIN, paint } from './paint.testkit.ts';
import { hitRects, paintedWhole } from './scene.ts';
import { office } from './index.ts';
import type { SessionView } from './types.ts';
import { skyOfCode } from './weather.ts';

before(() => registerPanelFonts());

const NOON = Date.parse('2026-12-09T12:00:00'), NIGHT = Date.parse('2026-12-09T23:00:00');
const POSES: Record<HdPose, number> = { typing: 4, thinking: 4, paper: 2, hand: 4, coffee: 4, slumped: 3, walk: 8, phone: 3, seated: 2, sleep: 3, bricks: 4, juggle: 4, dance: 4, console: 3, stretch: 3 };
const HDO = { graphics: 'hd', decorations: 'off' };

type PaintOptions = Parameters<typeof paint>[0];
/** Paints until every picture is decoded, as the panel does by redrawing. */
async function shown(o: PaintOptions): Promise<Uint8ClampedArray> {
  const all = { ...o, options: { ...HDO, ...o.options } };
  let px = paint(all);
  for (let i = 0; i < 200 && !paintedWhole(); i++) {
    await new Promise((r) => setTimeout(r, 10));
    px = paint(all);
  }
  assert.ok(paintedWhole(), 'every picture is there');
  return px;
}

const one = (o: Partial<SessionView>, now = NOON): SessionView => ({ ...demoSessions(now, 'en')[0]!, session_id: 'one', provider: 'claude', project: 'one', since: now - MIN, updated: now - 1000, started: now - 60 * MIN, tokens: 0, cost: 0, subagents: 0, failStreak: 0, ...o }) as SessionView;

test('the pictures: everybody in every pose, inside their sheets, and every office with its lights', async () => {
  assert.equal(HD.people.length, PEOPLE.length);
  const sizes = new Map<string, { width: number; height: number }>();
  const size = async (f: string) => sizes.get(f) ?? sizes.set(f, await loadImage(readFileSync(new URL(`../assets/hd/${f}.webp`, import.meta.url)))).get(f)!;
  for (const [p, poses] of HD.people.entries()) for (const [pose, n] of Object.entries(POSES)) {
    assert.equal(poses[pose]?.length, n, `${PEOPLE[p]} ${pose}`);
    const rest = ['phone', 'seated', 'sleep', 'bricks', 'juggle', 'dance', 'console', 'stretch'].includes(pose);
    for (const when of ['day', 'night']) {
      const s = await size(`p${String(p).padStart(2, '0')}${rest ? '-x' : ''}-${when}`);
      for (const c of poses[pose]!) {
        assert.equal(c.length, 10);
        assert.ok(c[0]! + c[2]! <= s.width && c[1]! + c[3]! <= s.height, `${PEOPLE[p]} ${pose} inside its sheet`);
      }
    }
  }
  for (const style of STYLES) {
    const s = await size(`${style}-lights`);
    for (const k of [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `seat${i}`).concat('boss', 'green', 'red')) {
      const l = HD.lights[style][k]!;
      assert.ok(l && l[0]! + l[2]! <= s.width && l[1]! + l[3]! <= s.height, `${style} ${k}`);
    }
    for (const f of ['day', 'night', 'sun', 'land-day']) assert.ok(statSync(new URL(`../assets/hd/${style}-${f}.webp`, import.meta.url)).size > 1000);
  }
  for (const [k, n] of Object.entries({ cat_walk: 6, cat_sit: 3, cat_sleep: 2, chair_empty: 1, thing_tree: 1, thing_garland: 1, thing_pumpkins: 1, thing_pizza: 1 })) assert.equal(HD.things[k]?.length, n, k);
});

test('bored after ten minutes at your door or resting, never at a desk; quiet at night', () => {
  const at = (id: string, mins: number, place: 'desk' | 'door' | 'coffee', pose: number, now = NOON) => moodOf({ id, place, pose, session: { since: now - mins * MIN } } as never, now);
  assert.equal(at('a', 9, 'door', POSE.hand), 'hand');
  assert.equal(at('a', 9, 'door', POSE.paper), 'paper');
  assert.equal(at('a', 500, 'desk', POSE.typing), 'typing');
  assert.equal(at('a', 500, 'desk', POSE.slumped), 'slumped');
  assert.equal(at('a', 500, 'door', POSE.seated), 'seated');
  const byDay = new Set<string>(), byNight = new Set<string>();
  for (let i = 0; i < 40; i++) byDay.add(at(`s${i}`, 12, 'coffee', POSE.coffee)), byNight.add(at(`s${i}`, 12, 'door', POSE.hand, NIGHT));
  assert.deepEqual([...byDay].sort(), ['bricks', 'console', 'dance', 'juggle', 'sleep']);
  assert.deepEqual([...byNight].sort(), ['console', 'sleep']);
  // One pastime for ten minutes, then another.
  assert.equal(at('a', 11, 'door', POSE.hand), at('a', 19, 'door', POSE.hand));
  assert.notEqual(at('a', 11, 'door', POSE.hand), at('a', 21, 'door', POSE.hand));
  // A set grows, and is done before the pastime ends.
  const steps = Array.from({ length: 10 }, (_, m) => buildStep(NOON - BORED_AFTER_MS - m * MIN, NOON));
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
  assert.equal(steps[0], 0);
  assert.equal(steps[9], 7);
});

test('each has a set of their own to build, keeps it beside them and builds another the next time', () => {
  for (const set of SETS) assert.equal(HD.things[`set_${set}`]?.length, 8, set);
  const who = (id: string, mins: number, place: 'desk' | 'door' = 'door') => ({ id, place, pose: place === 'desk' ? POSE.typing : POSE.hand, session: { since: NOON - mins * MIN } }) as never;
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const id = `s${i}`, first = [11, 21, 31, 41, 51].find((m) => moodOf(who(id, m), NOON) === 'bricks')!;
    assert.equal(buildOf(who(id, first - 2), NOON), null, 'nothing before');
    const b = buildOf(who(id, first), NOON)!;
    seen.add(b.set);
    assert.equal(b.step, 0);
    assert.deepEqual(buildOf(who(id, first + 8), NOON), { set: b.set, step: 7 });
    assert.deepEqual(buildOf(who(id, first + 25), NOON), { set: b.set, step: 7 }, 'still beside them');
    assert.notEqual(buildOf(who(id, first + 50), NOON)!.set, b.set, 'another one');
    assert.equal(buildOf(who(id, first, 'desk'), NOON), null);
  }
  assert.equal(seen.size, SETS.length);
});

test('what they built goes with them to their desk', async () => {
  const base = { now: NOON, options: { office: 'loft', rack: 'off', showYou: false } };
  const typing = layoutOffice(demoSessions(NOON, 'en'), { now: NOON, zombieMs: 15 * MIN, hd: true }).actors.find((a) => a.place === 'desk')!;
  const a = await shown(base), b = await shown({ ...base, builds: { [typing.id]: 'rocket' } });
  const near = (x: number) => Math.abs(x - typing.x - (typing.slot === 7 ? -56 : 56)) < 36;
  assert.ok(changed(a, b, (x, y) => near(x) && y > 250 && y < 330) > 80);
  assert.equal(changed(a, b, (x) => !near(x)), 0);
});

test('every cycle ends where it began, and only asks for frames there are', () => {
  for (const [pose, n] of Object.entries(POSES) as [HdPose, number][]) for (const shift of [0, 1, 7]) {
    assert.equal(frameOf(pose, 24, shift), frameOf(pose, 0, shift), pose);
    for (let i = 0; i < 48; i++) assert.ok(frameOf(pose, i, shift) < n, `${pose} ${i}`);
  }
  const still = catAt(NOON, undefined);
  for (let seed = 0; seed < 12; seed++) {
    const end = catAt(NOON, { kind: 'work', t: 1, i: 24, seed });
    assert.equal(end.x, still.x, 'the cat comes back');
    for (let i = 0; i < 25; i++) {
      const c = catAt(NOON, { kind: 'work', t: i / 24, i, seed });
      assert.ok(HD.things[c.pose]?.[c.frame], `${c.pose} ${c.frame}`);
    }
  }
  assert.equal(catAt(NIGHT, undefined).pose, 'cat_sleep');
});

test('its own seats: people and interns by them, taps where they are', () => {
  const sessions = Array.from({ length: 8 }, (_, i) => one({ session_id: `s${i}`, state: 'active', event: 'PreToolUse', since: NOON - i * MIN, started: NOON - (60 - i) * MIN, subagents: 3 } as never));
  const l = layoutOffice(sessions, { now: NOON, zombieMs: 15 * MIN, hd: true });
  assert.deepEqual(l.actors.map((a) => a.x).sort((a, b) => a - b), [...SEATS_HD]);
  for (const [slot, [lo, hi]] of SEAT_SPAN_HD.entries()) for (const x of internSpots(slot, true)) assert.ok(x >= lo && x <= hi);
  const door = layoutOffice(sessions.slice(0, 5).map((s) => ({ ...s, state: 'waiting' as const })), { now: NOON, zombieMs: 15 * MIN, hd: true });
  assert.deepEqual(door.actors.map((a) => a.x).sort((a, b) => b - a), [...DOOR_HD]);
  const box = { x: 0, y: 0, w: 1920, h: 462 };
  for (const { rect } of hitRects({ layout: l, graphics: 'hd', now: NOON }, box)) assert.ok(rect.w > 20 && rect.h > 40 && rect.y > 150 && rect.y + rect.h <= 400);
});

test('each state of a session looks different from the others, by day and by night', async () => {
  const states: Record<string, Partial<SessionView>> = {
    typing: { state: 'active', event: 'PreToolUse' },
    thinking: { state: 'active', event: 'UserPromptSubmit' },
    stuck: { state: 'active', event: 'PreToolUse', failStreak: 3 },
    permission: { state: 'permission', detail: 'Bash: npm test' },
    waiting: { state: 'waiting' },
    done: { state: 'ready' },
  };
  for (const now of [NOON, NIGHT]) {
    const px: Record<string, Uint8ClampedArray> = {};
    for (const [k, s] of Object.entries(states)) px[k] = await shown({ now, sessions: [one(s, now)], options: { labels: 'none', office: 'loft', showDeskStuff: false } });
    const names = Object.keys(states);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) assert.ok(changed(px[names[i]!]!, px[names[j]!]!) > 700, `${names[i]} and ${names[j]}`);
  }
});

test('pixel art is still what is painted unless asked', async () => {
  await preloadArt({ loadImage }, ['loft']);
  const o = { now: NOON, options: { office: 'loft', decorations: 'off' } };
  assert.equal(changed(paint(o), paint({ ...o, options: { ...o.options, graphics: 'pixel' } })), 0);
  assert.ok(changed(paint(o), await shown(o)) > 400_000);
  forgetPictures();
});

test('it keeps only today’s office and its people decoded, and lets a pixel-art screen keep its own', async (t) => {
  forgetPictures();
  await shown({ now: NOON, options: { office: 'nordic' } });
  // Kept a few minutes, another screen may be showing it.
  const later = Date.now() + 6 * MIN;
  t.mock.method(Date, 'now', () => later);
  await shown({ now: NOON, options: { office: 'cabin' } });
  const held = heldPictures();
  assert.ok(held.every((n) => n.startsWith('hd/')), 'no pixel art');
  assert.ok(!held.some((n) => n.includes('nordic')), 'yesterday’s office is let go');
  assert.ok(!held.some((n) => n.includes('night')), 'nothing of the night at noon');
  // Both kinds of screen at once: neither makes the other decode again.
  await shown({ now: NOON, w: 320, h: 240, options: { office: 'loft', graphics: 'pixel' } });
  await shown({ now: NOON, options: { office: 'cabin' } });
  const both = heldPictures();
  assert.ok(both.includes('office-loft-day.png') && both.includes('hd/cabin-day.webp'));
  forgetPictures();
});

test('the weather goes behind the room, the sun comes in only under a clear sky', async () => {
  const light = { night: 0, warmth: 0, elevation: 30 };
  const i = (style: Style, code: number) => ({ style, light, sky: { ...skyOfCode(code), fetched: NOON }, paintSky: true });
  assert.equal(sunIn(i('loft', 0)), 1);
  assert.equal(sunIn(i('loft', 65)), 0);
  assert.equal(sunIn(i('space', 65)), 1);
  assert.equal(sunIn({ ...i('loft', 0), light: { night: 1, warmth: 0, elevation: -20 } }), 0);
  assert.equal(fallKind(i('loft', 63)), 'rain');
  assert.equal(fallKind(i('loft', 73)), 'snow');
  assert.equal(fallKind(i('space', 73)), null);
  const frame = (k: number): AnimationFrame => ({ plan: { id: 'work', frames: 25, fps: 8, params: { kind: 'work', seed: 1 } }, i: k, t: k / 24 });
  const base = { now: NOON, code: 65, sessions: [], options: { office: 'loft', rack: 'off', showYou: false } };
  const a = await shown({ ...base, anim: frame(3) }), b = await shown({ ...base, anim: frame(4) });
  assert.ok(changed(a, b, (x, y) => x > 480 && x < 730 && y > 110 && y < 280) > 2000, 'rain in the window');
  assert.equal(changed(a, b, (x, y) => x > 760 && x < 790 && y > 160 && y < 230), 0, 'none on the wall');
});

test('nobody has a frame without a picture', () => {
  for (let person = 0; person < PEOPLE.length; person++) for (const pose of Object.keys(POSES) as HdPose[]) assert.ok(cellOf({ person, pose, frame: 0 }));
});

test('a full queue keeps every label, bored or not: nobody who claims you goes without one', () => {
  const labels = (['permission', 'waiting', 'waiting', 'permission', 'waiting'] as const).map((_, i) => ({ id: `q${i}`, x: DOOR_HD[i]!, bottom: 258, w: 146, h: 40, priority: 1 }));
  assert.equal(placeLabels(labels, { minX: 2, maxX: 1918, minY: 2, gap: 3, rows: 6 }).size, 5);
});

test('two screens with different worlds: neither lets go of what the other is still decoding', async () => {
  forgetPictures();
  useArtCanvas({ loadImage });
  const needs = (style: Style) => ({ style, day: true, night: false, sky: false, people: [], files: ['day', 'lights', 'land-day'].map((x) => `hd/${style}-${x}.webp`) });
  const worlds = [needs('loft'), needs('cabin'), needs('nordic')];
  // Each repaint asks for its own, one screen after the other, as Kiosko paints them.
  let ready: boolean[] = [];
  for (let i = 0; i < 100 && !(ready.length && ready.every(Boolean)); i++) {
    ready = worlds.map((n) => artReady(n));
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.deepEqual(ready, [true, true, true]);
  forgetPictures();
});

test('asked when to repaint before the first frame: soon, not in a minute', async () => {
  for (const graphics of ['pixel', 'hd']) {
    forgetPictures();
    const { value } = validate(office.options!, { ...HDO, graphics, office: 'loft' });
    const sources = { 'agents/sessions': { sessions: demoSessions(NOON, 'en'), zombieMs: 15 * MIN } };
    const ask = () => (office.redraw as (c: unknown) => unknown)({ options: value, sources, data: undefined, now: NOON });
    assert.deepEqual(ask(), { everyMs: 500 }, graphics);
    await shown({ now: NOON, sessions: sources['agents/sessions'].sessions, options: { graphics, office: 'loft' } });
    assert.equal(ask(), 'minute', graphics);
  }
  forgetPictures();
});
