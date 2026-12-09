import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadImage } from '@napi-rs/canvas';
import { renderWidget, tapWidget } from '@kiosko/sdk/testing';
import { preloadArt, preloadDeco, STYLES } from './art.ts';
import { DECO_AT, decorationsFor, picturesOf, seasonsOf } from './deco.ts';
import { cupStep, MAX_INTERNS, paperStep, subagentsOf } from './desk.ts';
import { demoSessions } from './demo.ts';
import { DOOR, INTERN_W, internSpots, layoutOffice, SEAT_SPAN, SEATS } from './layout.ts';
import { figuresOf, headOf, hitRects } from './scene.ts';
import { DEFAULT_JUNIOR, DEFAULT_SENIOR, matches, patternsOf, rankOf } from './rank.ts';
import { office, walkPlan } from './index.ts';
import { changed, MIN, paint, sourcesAt } from './paint.testkit.ts';
import type { SessionView } from './types.ts';

before(async () => {
  await preloadArt({ loadImage }, [...STYLES]);
  await preloadDeco({ loadImage });
});

const NOW = Date.parse('2026-12-09T10:40:00Z');
const ZOMBIE = 15 * MIN;
const day = (d: string) => new Date(`${d}T12:00:00`).getTime();

function sv(id: string, extra: Partial<SessionView> = {}): SessionView {
  return { schemaVersion: 1, session_id: id, provider: 'claude', state: 'active', detail: '', project: id, cwd: `/w/${id}`, since: NOW - 5 * MIN, started: NOW - 20 * MIN, updated: NOW - 10_000, event: 'PreToolUse', ...extra };
}

// ---------- Decorations by date ----------

test('the seasons by date, at their edges', () => {
  const cases: [string, string[]][] = [
    ['2026-10-24', []],
    ['2026-10-25', ['halloween']],
    ['2026-11-01', ['halloween']],
    ['2026-11-02', []],
    ['2026-11-30', []],
    ['2026-12-01', ['christmas']],
    ['2026-12-30', ['christmas']],
    ['2026-12-31', ['christmas', 'newyear']],
    ['2027-01-01', ['christmas', 'newyear']],
    ['2027-01-02', ['christmas']],
    ['2027-01-06', ['christmas']],
    ['2027-01-07', []],
    ['2027-07-15', []],
  ];
  for (const [d, want] of cases) assert.deepEqual(seasonsOf(day(d)), want, d);
});

test('decorations: by date, none, or one forced (for the sample pictures)', () => {
  assert.deepEqual(decorationsFor('off', day('2026-12-24')), []);
  assert.deepEqual(decorationsFor('auto', day('2026-12-24')), ['christmas']);
  assert.deepEqual(decorationsFor('halloween', day('2027-07-15')), ['halloween']);
  assert.deepEqual(decorationsFor('newyear', day('2027-07-15')), ['christmas', 'newyear']);
  assert.deepEqual(picturesOf(['christmas', 'newyear']), ['tree', 'garland']);
  assert.deepEqual(picturesOf(['halloween']), ['pumpkins']);
});

test('decorations stay off the desks, your door’s queue and your name', () => {
  // The tree and the pumpkins on your office's floor, right of the queue's first place; the garland above the desks' labels.
  const first = DOOR[0] + 36;
  for (const k of ['tree', 'pumpkins'] as const) {
    const w = { tree: 74, pumpkins: 81 }[k];
    assert.ok(DECO_AT[k].x - w / 2 > first, k);
    assert.ok(DECO_AT[k].x - w / 2 > SEATS[SEATS.length - 1]! + 60, k);
  }
  assert.ok(DECO_AT.garland.y + 30 < 200);
});

test('a decoration paints only where it goes, in every office, the space station too', () => {
  const quiet = demoSessions(NOW).map((s) => ({ ...s, state: 'ready' as const }));
  const off = { decorations: 'off', office: 'loft' };
  for (const office of ['loft', 'space'] as const) {
    const base = paint({ now: NOW, sessions: quiet, options: { ...off, office } });
    const xmas = paint({ now: NOW, sessions: quiet, options: { decorations: 'christmas', office } });
    const tree = (x: number, y: number) => x >= DECO_AT.tree.x - 40 && x <= DECO_AT.tree.x + 40 && y >= DECO_AT.tree.floor - 140 && y <= DECO_AT.tree.floor;
    const garland = (x: number, y: number) => x >= DECO_AT.garland.x0 - 1 && x <= DECO_AT.garland.x1 + 1 && y >= DECO_AT.garland.y - 1 && y <= DECO_AT.garland.y + 31;
    assert.ok(changed(base, xmas, tree) > 500, `${office}: a tree`);
    assert.ok(changed(base, xmas, garland) > 500, `${office}: a garland`);
    assert.equal(changed(base, xmas, (x, y) => !tree(x, y) && !garland(x, y)), 0, `${office}: nothing else`);
    const hw = paint({ now: NOW, sessions: quiet, options: { decorations: 'halloween', office } });
    const pumpkins = (x: number, y: number) => Math.abs(x - DECO_AT.pumpkins.x) <= 42 && y >= DECO_AT.pumpkins.floor - 41 && y <= DECO_AT.pumpkins.floor;
    assert.ok(changed(base, hw, pumpkins) > 300, `${office}: pumpkins`);
    assert.equal(changed(base, hw, (x, y) => !pumpkins(x, y)), 0, `${office}: only pumpkins`);
  }
  // New Year's Eve: confetti and streamers too.
  const nye = paint({ now: NOW, sessions: quiet, options: { decorations: 'newyear', office: 'loft' } });
  const xmas = paint({ now: NOW, sessions: quiet, options: { decorations: 'christmas', office: 'loft' } });
  const { x0, x1, y0, y1 } = DECO_AT.confetti;
  assert.ok(changed(xmas, nye) > 200);
  assert.equal(changed(xmas, nye, (x, y) => x < x0 - 4 || x > x1 + 4 || y < y0 - 4 || y > y1 + 4), 0);
});

// ---------- Interns ----------

test('subagents: a count or a list; anything else is none', () => {
  assert.equal(subagentsOf({ subagents: 2 }), 2);
  assert.equal(subagentsOf({ subagents: [{}, {}, {}] }), 3);
  assert.equal(subagentsOf({}), 0);
  assert.equal(subagentsOf({ subagents: -1 }), 0);
  assert.equal(subagentsOf({ subagents: Number.NaN }), 0);
  assert.equal(subagentsOf({ subagents: 'two' as never }), 0);
});

test('interns by the desk of a session with subagents: at most three, never its own person, the rest a +N', () => {
  const l = layoutOffice([sv('a', { subagents: 5 }), sv('b', { since: NOW - MIN })], { now: NOW, zombieMs: ZOMBIE });
  const a = l.actors.find((x) => x.id === 'a')!;
  const mine = l.interns.filter((i) => i.owner === 'a');
  assert.equal(mine.length, MAX_INTERNS);
  assert.deepEqual(mine.map((i) => i.x), internSpots(a.slot));
  assert.equal(new Set([a.person, ...mine.map((i) => i.person)]).size, MAX_INTERNS + 1);
  assert.deepEqual(l.internsMore, { a: 2 });
  assert.equal(l.interns.filter((i) => i.owner === 'b').length, 0);
  // The same every time.
  assert.deepEqual(layoutOffice([sv('a', { subagents: 5 }), sv('b', { since: NOW - MIN })], { now: NOW, zombieMs: ZOMBIE }).interns, l.interns);
  // Off, or a session away from its desk: none.
  assert.equal(layoutOffice([sv('a', { subagents: 5 })], { now: NOW, zombieMs: ZOMBIE, interns: false }).interns.length, 0);
  assert.equal(layoutOffice([sv('a', { subagents: 2, state: 'permission' })], { now: NOW, zombieMs: ZOMBIE }).interns.length, 0);
});

test('interns stand by their own desk: inside its stretch of floor, never by the neighbour’s; what doesn’t fit is a +N there', () => {
  for (let slot = 0; slot < SEATS.length; slot++) {
    const [lo, hi] = SEAT_SPAN[slot]!;
    assert.ok(lo < SEATS[slot]! && SEATS[slot]! < hi, `seat ${slot} inside its span`);
    if (slot > 0) assert.ok(SEAT_SPAN[slot - 1]![1] <= lo, `spans ${slot - 1} and ${slot} don't overlap`);
    const spots = internSpots(slot);
    assert.ok(spots.length >= 1, `seat ${slot} has room for one`);
    for (const x of spots) assert.ok(x - INTERN_W / 2 >= lo && x + INTERN_W / 2 <= hi, `seat ${slot}: ${x} inside ${lo}..${hi}`);
    // Each nearer its own seat than any other seat.
    for (const x of spots) for (let j = 0; j < SEATS.length; j++) if (j !== slot) assert.ok(Math.abs(x - SEATS[slot]!) < Math.abs(x - SEATS[j]!), `seat ${slot}: ${x} nearer seat ${j}`);
  }
  // Three at a desk, fewer at the meeting table: the rest a +N on that seat.
  assert.equal(internSpots(0).length, MAX_INTERNS);
  assert.ok(internSpots(7).length < MAX_INTERNS);
  const eight = Array.from({ length: 8 }, (_, i) => sv(`s${i}`, { since: NOW - (10 - i) * MIN, subagents: 3 }));
  const l = layoutOffice(eight, { now: NOW, zombieMs: ZOMBIE, groupBy: 'none' });
  for (const a of l.actors) {
    const mine = l.interns.filter((i) => i.owner === a.id);
    assert.equal(mine.length, internSpots(a.slot).length);
    assert.equal(l.internsMore[a.id] ?? 0, 3 - mine.length);
  }
});

test('interns come out of their desk and, when their subagent finishes, go back to it and leave', () => {
  const o = { now: NOW, zombieMs: ZOMBIE };
  const one = layoutOffice([sv('a', { subagents: 1 })], o);
  const two = layoutOffice([sv('a', { subagents: 2 })], o);
  const desk = one.actors[0]!.x;
  // A new subagent: a walk, the new intern out of the desk.
  const come = walkPlan(one, two)!;
  assert.equal(come.id, 'walk');
  const start = figuresOf(two, { kind: 'walk', t: 0, from: (come.params as { from: Record<string, never> }).from, gone: [] });
  assert.equal(start.find((f) => f.id === 'a~1')!.x, desk);
  assert.equal(start.find((f) => f.id === 'a~0')!.x, one.interns[0]!.x);
  // It finishes: back to the desk, gone at the end.
  const go = walkPlan(two, one)!;
  const gone = (go.params as { gone: { id: string; intern?: boolean; to?: number }[] }).gone;
  assert.deepEqual(gone.map((g) => [g.id, g.intern, g.to]), [['a~1', true, desk]]);
  const mid = figuresOf(one, { kind: 'walk', t: 1 - 1e-9, from: {}, gone: gone as never });
  const leaving = mid.find((f) => f.id === 'a~1')!;
  assert.ok(Math.abs(leaving.x - desk) < 0.01 && leaving.alpha < 0.01);
  // Nothing changed: no walk.
  assert.equal(walkPlan(two, layoutOffice([sv('a', { subagents: 2 })], o)), null);
});

test('a tap on an intern shows its session’s card', async () => {
  const sessions = demoSessions(NOW);
  const layout = layoutOffice(sessions, { now: NOW, zombieMs: ZOMBIE });
  const intern = layout.interns.find((i) => i.owner === 'demo-data-3b6f' && i.slot === 1)!;
  const box = { x: 24, y: 24, w: 1920, h: 462 };
  const hit = hitRects({ layout }, box).filter((h) => h.id === 'demo-data-3b6f');
  assert.equal(hit.length, 1 + MAX_INTERNS);
  const r = await tapWidget(office, { x: box.x + intern.x, y: box.y + 375 }, { now: NOW, sources: sourcesAt(NOW) });
  assert.deepEqual(r?.view, { id: 'demo-data-3b6f' });
});

test('interns paint by the desk, and not at all when switched off', () => {
  const with2 = [sv('a', { subagents: 2 })];
  const none = [sv('a')];
  const on = paint({ now: NOW, sessions: with2, options: { decorations: 'off' } });
  const plain = paint({ now: NOW, sessions: none, options: { decorations: 'off' } });
  const x = layoutOffice(with2, { now: NOW, zombieMs: ZOMBIE }).actors[0]!.x;
  assert.ok(changed(plain, on, (px) => Math.abs(px - x) < 70) > 1000);
  assert.equal(changed(plain, on, (px, py) => Math.abs(px - x) >= 70 && py > 250), 0);
  assert.equal(changed(plain, paint({ now: NOW, sessions: with2, options: { decorations: 'off', showInterns: false } })), 0);
  assert.ok(renderWidget(office, { now: NOW }).texts.includes('+1'));
});

// ---------- Papers and cups ----------

test('papers by tokens and cups by cost, in steps; nothing when not known', () => {
  assert.deepEqual([undefined, 0, 1, 99_999, 100_000, 499_999, 500_000, 2_000_000, 9_999_999, 10_000_000, 1e9].map((tokens) => paperStep({ tokens })), [0, 0, 1, 1, 2, 2, 3, 4, 4, 5, 5]);
  assert.deepEqual([undefined, 0, 0.005, 0.01, 0.99, 1, 5, 19.99, 20, 500].map((cost) => cupStep({ cost })), [0, 0, 0, 1, 1, 2, 3, 3, 4, 4]);
  assert.equal(paperStep({ tokens: Number.NaN }), 0);
  assert.equal(cupStep({ cost: -3 }), 0);
});

test('papers and cups paint on the desk only, and only when known and switched on', () => {
  const opts = { decorations: 'off' };
  const plain = paint({ now: NOW, sessions: [sv('a')], options: opts });
  const rich = paint({ now: NOW, sessions: [sv('a', { tokens: 3_000_000, cost: 25 })], options: opts });
  const x = layoutOffice([sv('a')], { now: NOW, zombieMs: ZOMBIE }).actors[0]!.x;
  const desk = (px: number, py: number) => px >= x + 30 && px <= x + 78 && py >= 285 && py <= 318;
  assert.ok(changed(plain, rich, desk) > 150);
  assert.equal(changed(plain, rich, (px, py) => !desk(px, py)), 0);
  assert.equal(changed(plain, paint({ now: NOW, sessions: [sv('a', { tokens: 3_000_000, cost: 25 })], options: { ...opts, showDeskStuff: false } })), 0);
  // A kind of agent that says nothing: the same as no papers.
  assert.equal(changed(plain, paint({ now: NOW, sessions: [sv('a', { tokens: undefined, cost: undefined })], options: opts })), 0);
});

// ---------- Ranks by model ----------

const LISTS = { senior: patternsOf(DEFAULT_SENIOR), junior: patternsOf(DEFAULT_JUNIOR) };

test('ranks by model: the default lists', () => {
  const cases: [string | undefined, string][] = [
    ['claude-opus-5-5', 'senior'],
    ['claude-fable-5', 'senior'],
    ['gemini-3-pro', 'senior'],
    ['o3-pro', 'senior'],
    ['claude-sonnet-5-5', 'normal'],
    ['gemini-3-flash', 'normal'],
    ['gpt-5-codex', 'normal'],
    ['claude-haiku-5-5', 'junior'],
    ['gpt-5-mini', 'junior'],
    ['gpt-5-nano', 'junior'],
    ['gemini-2.5-flash-lite', 'junior'],
    ['qwen2.5-coder:7b', 'junior'],
    ['ollama/qwen3', 'junior'],
    ['llama3.1', 'junior'],
    ['prompt-engineer-9', 'normal'],
    ['Claude-OPUS-5-5', 'senior'],
    ['something-new', 'normal'],
    ['', 'normal'],
    ['   ', 'normal'],
    [undefined, 'normal'],
  ];
  for (const [model, want] of cases) assert.equal(rankOf({ model }, LISTS), want, String(model));
  assert.equal(rankOf({ model: 42 as never }, LISTS), 'normal');
});

test('ranks: lists of the user’s own, words and wildcards', () => {
  const mine = { senior: patternsOf('codex, *-max'), junior: patternsOf(' Sonnet ,') };
  assert.equal(rankOf({ model: 'gpt-5-codex' }, mine), 'senior');
  assert.equal(rankOf({ model: 'gpt-5-codex-max' }, mine), 'senior');
  assert.equal(rankOf({ model: 'claude-sonnet-5-5' }, mine), 'junior');
  assert.equal(rankOf({ model: 'claude-opus-5-5' }, mine), 'normal');
  assert.equal(matches('a.b', 'a.b*'), true);
  assert.equal(matches('axb', 'a.b*'), false);
  assert.deepEqual(patternsOf(''), []);
});

test('the layout carries each one’s rank; none when ranks are off', () => {
  const list = [sv('a', { model: 'claude-opus-5-5' }), sv('b', { model: 'claude-haiku-5-5', since: NOW - MIN }), sv('c', { since: NOW - 2 * MIN })];
  const l = layoutOffice(list, { now: NOW, zombieMs: ZOMBIE, ranks: LISTS });
  assert.deepEqual(['a', 'b', 'c'].map((id) => l.actors.find((x) => x.id === id)!.rank), ['senior', 'junior', 'normal']);
  assert.ok(layoutOffice(list, { now: NOW, zombieMs: ZOMBIE }).actors.every((a) => a.rank === 'normal'));
});

test('every person in every pose has a head to wear a halo or a lanyard', () => {
  for (let p = 0; p < 16; p++) {
    for (let pose = 0; pose < 6; pose++) {
      const h = headOf(p, pose)!;
      assert.ok(h && h.fx > 0.1 && h.fx < 0.9 && h.top >= 0 && h.top < 0.5 && h.neck > h.top, `${p}/${pose}`);
    }
  }
});

test('a change of model changes the badge, by the head only; off or no model, nothing', () => {
  const opts = { decorations: 'off', labels: 'none' };
  const at = (model?: string, o: Record<string, unknown> = {}) => paint({ now: NOW, sessions: [sv('a', model ? { model } : {})], options: { ...opts, ...o } });
  const plain = at();
  const senior = at('claude-opus-5-5');
  const junior = at('claude-haiku-5-5');
  const x = layoutOffice([sv('a')], { now: NOW, zombieMs: ZOMBIE }).actors[0]!.x;
  const near = (px: number) => Math.abs(px - x) < 45;
  assert.ok(changed(plain, senior, near) > 20);
  assert.ok(changed(plain, junior, near) > 20);
  assert.ok(changed(senior, junior, near) > 20);
  assert.equal(changed(plain, senior, (px) => !near(px)), 0);
  assert.equal(changed(plain, junior, (px) => !near(px)), 0);
  assert.equal(changed(plain, at('claude-sonnet-5-5')), 0);
  assert.equal(changed(plain, at('claude-opus-5-5', { showRanks: false })), 0);
});

test('the card says the model and its rank', () => {
  const r = renderWidget(office, { now: NOW, view: { id: 'demo-docs-9d11' }, touch: true });
  assert.ok(r.texts.includes('Model: gemini-3-pro · senior'), r.texts.join(' | '));
  const es = renderWidget(office, { now: NOW, locale: 'es', view: { id: 'demo-data-3b6f' }, touch: true });
  assert.ok(es.texts.some((t) => t.startsWith('Modelo: claude-haiku-5-5 · en pr')), es.texts.join(' | '));
  const normal = renderWidget(office, { now: NOW, view: { id: 'demo-api-8c07' }, touch: true });
  assert.ok(normal.texts.includes('Model: gpt-5-codex'));
});
