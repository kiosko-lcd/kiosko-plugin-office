import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { loadImage } from '@napi-rs/canvas';
import { registerPanelFonts, tapWidget } from '@kiosko/sdk/testing';
import type { AnimationPlan } from '@kiosko/sdk';
import { forgetPictures, namesOf, preloadArt } from './art.ts';
import { buildingFor, spotsOf, type Box } from './building.ts';
import { demoSessions } from './demo.ts';
import { HD, keepTiles } from './hd.ts';
import { motionOf, office, walkPlan } from './index.ts';
import { COFFEE, DOOR, SEATS, layoutOffice, WORLD } from './layout.ts';
import { DAYLIGHT, DEFAULTS, paint, sourcesAt } from './paint.testkit.ts';
import { floorsFor, hitRects, needsOf, paintedWhole, type SceneInput } from './scene.ts';

const NOW = Date.parse('2026-12-09T10:40:00Z');
const MIN = 60_000;
const box = (w: number, h: number): Box => ({ x: 0, y: 0, w, h });
const SIZES = [[1920, 462], [1920, 480], [1920, 1080], [2560, 1440], [3840, 2160], [2560, 1080], [1280, 480], [1280, 800], [1024, 768], [800, 480], [480, 480], [720, 720], [1080, 1920], [480, 1920], [320, 240], [172, 320], [480, 320], [128, 64]] as const;

before(() => registerPanelFonts());

test('each shape its building: floors where the office is small for the screen', () => {
  const kind = (w: number, h: number) => {
    const b = buildingFor(box(w, h));
    return `${b.floors.length}${b.stretches ? ' stretches' : ''}${b.door ? ' door' : ''}${b.roof ? ' roof' : ''}${b.street ? ' street' : ''}`;
  };
  assert.equal(kind(1920, 462), '1');
  assert.equal(kind(1920, 480), '1');
  assert.equal(kind(1920, 1080), '2 roof street');
  assert.equal(kind(3840, 2160), '2 roof street');
  assert.equal(kind(1280, 480), '1 roof street');
  assert.equal(kind(480, 480), '2 stretches');
  assert.equal(kind(480, 1920), '4 stretches');
  assert.equal(kind(320, 240), '1 door');
  assert.equal(kind(172, 320), '1 door');
});

test('the floors, the roof and the street fill the screen, without gaps or overlaps', () => {
  for (const [w, h] of SIZES) {
    const b = buildingFor({ x: 7, y: 11, w, h });
    if (b.floors.length === 1 && !b.roof) continue;
    const parts = [...(b.street ? [b.street] : []), ...b.floors.map((f) => f.box), ...(b.roof ? [b.roof] : [])].sort((p, q) => p.y - q.y);
    let y = 11;
    for (const p of parts) {
      assert.equal(p.y, y, `${w}x${h}`);
      assert.ok(p.h > 0 && p.x === 7 && p.w === w, `${w}x${h}`);
      y += p.h;
    }
    assert.equal(y, 11 + h, `${w}x${h}`);
  }
});

test('stretches: between them, all of the office; your door on the ground, the coffee on top', () => {
  for (const [w, h] of [[480, 480], [480, 1920], [1080, 1920], [720, 720]] as const) {
    const b = buildingFor(box(w, h)), floors = b.floors, top = floors.at(-1)!;
    assert.ok(b.stretches);
    assert.ok(Math.abs(floors[0]!.x1 - WORLD.w) < 1 && Math.abs(top.x0) < 1);
    for (let i = 1; i < floors.length; i++) assert.ok(floors[i]!.x1 >= floors[i - 1]!.x0 - 100, 'no part of the office is missing');
    for (const hd of [false, true]) {
      const spots = spotsOf(b, hd)!;
      assert.ok(spots[0]!.queue.length > 0 && spots.at(-1)!.coffee.length > 0);
      const queue = spots.flatMap((s) => s.queue);
      assert.equal(new Set(queue).size, queue.length, 'nobody queues twice');
    }
  }
});

test('nobody twice in the same place, everyone in view, whatever the shape', () => {
  const sessions = Array.from({ length: 30 }, (_, i) => ({ ...demoSessions(NOW, 'en')[i % 8]!, session_id: `s${i}` }));
  for (const graphics of ['pixel', 'hd'] as const) for (const [w, h] of SIZES) {
    const b = buildingFor(box(w, h));
    const l = layoutOffice(sessions, { now: NOW, zombieMs: 15 * MIN, hd: graphics === 'hd', floors: floorsFor(box(w, h), graphics) });
    const at = l.actors.map((a) => `${a.floor}:${a.place}:${a.slot}`);
    assert.equal(new Set(at).size, at.length);
    assert.equal(l.actors.length + l.overflow.desk + l.overflow.door + l.overflow.coffee, sessions.length);
    if (b.floors.length < 2) continue;
    for (const a of l.actors) {
      const f = b.floors[a.floor]!;
      assert.ok(a.x > f.x0 && a.x < f.x1, `${w}x${h} ${a.place}`);
    }
  }
});

test('one floor keeps everyone where they always were', () => {
  const o = { now: NOW, zombieMs: 15 * MIN };
  assert.equal(floorsFor(box(1920, 462), 'pixel'), undefined);
  const l = layoutOffice(demoSessions(NOW, 'en'), o);
  const of = { desk: SEATS, door: DOOR, coffee: COFFEE };
  for (const a of l.actors) assert.ok(a.floor === 0 && of[a.place][a.slot] === a.x);
});

test('two floors have twice the desks', () => {
  const at = demoSessions(NOW, 'en').find((s) => s.state === 'active')!;
  const many = Array.from({ length: 14 }, (_, i) => ({ ...at, session_id: `w${i}`, started: NOW - i * MIN }));
  const one = layoutOffice(many, { now: NOW, zombieMs: 15 * MIN }), two = layoutOffice(many, { now: NOW, zombieMs: 15 * MIN, floors: floorsFor(box(1920, 1080), 'pixel') });
  assert.equal(one.overflow.desk, 14 - SEATS.length);
  assert.equal(two.overflow.desk, 0);
  assert.deepEqual([...new Set(two.actors.map((a) => a.floor))].sort(), [0, 1]);
});

test('whoever changes floors walks out of one and into the other', () => {
  const floors = floorsFor(box(1920, 1080), 'pixel'), o = { now: NOW, zombieMs: 15 * MIN, floors };
  const before = layoutOffice(demoSessions(NOW, 'en'), o), up = before.actors.find((a) => a.floor === 1)!;
  const after = { ...before, actors: before.actors.map((a) => (a.id === up.id ? { ...a, floor: 0, slot: 5 } : a)) };
  const plan = walkPlan(before, after)!;
  assert.ok(plan, 'the same place on another floor is a walk too');
  assert.equal((plan.params as { from: Record<string, { floor: number }> }).from[up.id]!.floor, 1);
});

test('a tap on someone upstairs shows their card', async () => {
  const [w, h] = [1920, 1080], all = box(w, h);
  const layout = layoutOffice(demoSessions(NOW, 'en'), { now: NOW, zombieMs: 15 * MIN, groupBy: DEFAULTS.groupBy as 'type', floors: floorsFor(all, 'pixel') });
  const up = layout.actors.find((a) => a.floor === 1)!;
  const r = hitRects({ layout }, all).find((q) => q.id === up.id)!.rect;
  assert.ok(r.y < buildingFor(all).floors[0]!.box.y);
  const tapped = await tapWidget(office, { fx: (r.x + r.w / 2) / w, fy: (r.y + r.h / 2) / h }, { now: NOW, size: { w, h } });
  assert.deepEqual(tapped?.view, { id: up.id });
});

test('a building paints whole in both looks, and keeps its pictures from one frame to the next', async () => {
  for (const graphics of ['pixel', 'hd'] as const) for (const [w, h] of [[960, 540], [480, 480]] as const) {
    forgetPictures();
    await preloadArt({ loadImage }, { style: 'loft', day: false, night: false, sky: false, people: [], files: [] });
    const o = { now: NOW, w, h, options: { graphics, decorations: 'off' } };
    paint(o);
    for (let i = 0; i < 300 && !paintedWhole(); i++) {
      await new Promise((r) => setTimeout(r, 20));
      paint(o);
    }
    assert.ok(paintedWhole(), `${graphics} ${w}x${h}`);
    const a = paint(o);
    assert.ok(paintedWhole());
    assert.deepEqual(a, paint(o));
    // Every row has something of its own: no bands left.
    if (w === 960) for (const y of [8, 40, h - 8]) {
      const row = new Set<number>();
      for (let x = 0; x < w; x++) row.add((a[(y * w + x) * 4]! << 16) | (a[(y * w + x) * 4 + 1]! << 8) | a[(y * w + x) * 4 + 2]!);
      assert.ok(row.size > 6, `${graphics} row ${y}: ${row.size} colours`);
    }
  }
});

test('large screens ask for the large pictures, and only they do', () => {
  const input = (w: number, h: number) => ({ style: 'loft', light: DAYLIGHT, sky: { kind: 'sun', clouds: 0, rain: 0, snow: 0, fog: 0, storm: false }, paintSky: true, now: NOW, graphics: 'hd', layout: layoutOffice(demoSessions(NOW, 'en'), { now: NOW, zombieMs: 15 * MIN, hd: true, floors: floorsFor(box(w, h), 'hd') }) }) as unknown as SceneInput;
  const of = (w: number, h: number) => namesOf(needsOf(input(w, h), box(w, h)));
  assert.ok(of(1920, 1080).every((n) => !n.includes('/2x/')));
  assert.ok(of(3840, 2160).filter((n) => !n.includes('aurora')).every((n) => n.startsWith('hd/2x/')));
});

test('tiles are let go of whole, the ones not used for longest first', () => {
  const m = new Map<string, unknown>(['a#1', 'a#0', 'b', 'c#1', 'c#0'].map((k) => [k, 1]));
  keepTiles(m, 2);
  assert.deepEqual([...m.keys()], ['b', 'c#1', 'c#0']);
});

test('every large picture is in the package, twice the size of the one it stands for', async () => {
  const dir = new URL('../assets/hd/', import.meta.url);
  const names = readdirSync(dir).filter((n) => n.endsWith('.webp') && !n.includes('aurora'));
  assert.ok(names.length > 60);
  await Promise.all(names.map(async (n) => {
    const [a, b] = await Promise.all([loadImage(new URL(n, dir)), loadImage(new URL(`2x/${n}`, dir))]);
    if (n.endsWith('-lights.webp')) {
      // Cut to its lamps: the small sheet has a margin.
      const lamps = Object.values((HD.lights as unknown as Record<string, object>)[n.split('-')[0]!]!) as number[][];
      assert.deepEqual([b.width, b.height], [Math.max(...lamps.map((l) => l[0]! + l[2]!)) * 2, Math.max(...lamps.map((l) => l[1]! + l[3]!)) * 2], n);
    } else assert.deepEqual([b.width, b.height], [a.width * 2, a.height * 2], n);
  }));
});

test('on a huge screen the little loop goes at half the pace, through the same steps', () => {
  const plan = (w: number, h: number) => office.animation!({ trigger: 'idle', options: { ...DEFAULTS, graphics: 'hd' }, sources: sourcesAt(NOW), data: undefined, now: NOW, rnd: () => 0.9, box: box(w, h) } as never) as AnimationPlan;
  const bar = plan(1920, 462), huge = plan(3840, 2160);
  assert.deepEqual([bar.fps, bar.frames, huge.fps, huge.frames], [8, 25, 4, 13]);
  const step = (p: AnimationPlan, i: number) => (motionOf({ plan: p, i, t: i / (p.frames - 1) } as never) as { i: number }).i;
  assert.deepEqual([step(bar, 7), step(bar, 24), step(huge, 3), step(huge, 12)], [7, 24, 6, 24]);
});
