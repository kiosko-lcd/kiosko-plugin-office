import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AgentSetting } from './agents.ts';
import { activityOf, COFFEE, DOOR, doorQueue, layoutOffice, placeLabels, POSE, SEATS, seatOrder, type LabelRect } from './layout.ts';
import type { SessionView } from './types.ts';

const NOW = Date.parse('2026-12-09T11:40:00Z');
const MIN = 60_000;
const ZOMBIE = 15 * MIN;

function sv(id: string, state: SessionView['state'], extra: Partial<SessionView> = {}): SessionView {
  return { schemaVersion: 1, session_id: id, provider: 'claude', state, detail: '', project: id, cwd: `/w/${id}`, since: NOW - 5 * MIN, started: NOW - 20 * MIN, updated: NOW - 10_000, event: 'PreToolUse', ...extra };
}
const setting = (type: string, extra: Partial<AgentSetting> = {}): AgentSetting => ({ type, hide: false, name: '', color: '', people: [], zone: 'mixed', ...extra });

test('each state has its posture and its place', () => {
  const cases: [SessionView, string, number, string][] = [
    [sv('t', 'active'), 'typing', POSE.typing, 'desk'],
    [sv('th', 'active', { event: 'UserPromptSubmit' }), 'thinking', POSE.thinking, 'desk'],
    [sv('st', 'active', { updated: NOW - 9 * MIN }), 'stuck', POSE.slumped, 'desk'],
    [sv('fs', 'active', { failStreak: 3 }), 'stuck', POSE.slumped, 'desk'],
    [sv('p', 'permission', { detail: 'Bash: rm -rf build' }), 'permission', POSE.paper, 'door'],
    [sv('q', 'permission', { detail: 'AskUserQuestion: which one?' }), 'question', POSE.hand, 'door'],
    [sv('w', 'waiting'), 'waiting', POSE.hand, 'door'],
    [sv('r', 'ready'), 'done', POSE.coffee, 'coffee'],
    [sv('i', 'idle'), 'new', POSE.coffee, 'coffee'],
  ];
  for (const [s, activity, pose, place] of cases) {
    assert.equal(activityOf(s, NOW, ZOMBIE), activity, s.session_id);
    const a = layoutOffice([s], { now: NOW, zombieMs: ZOMBIE }).actors[0]!;
    assert.equal(a.pose, pose, s.session_id);
    assert.equal(a.place, place, s.session_id);
    assert.equal(a.claim, place === 'door');
  }
});

test('the queue at your door: the longest waiting closest to it, in order', () => {
  const list = [
    sv('new', 'permission', { since: NOW - 1 * MIN }),
    sv('old', 'waiting', { since: NOW - 30 * MIN }),
    sv('mid', 'permission', { since: NOW - 8 * MIN, detail: 'elicitation' }),
  ];
  const door = layoutOffice(list, { now: NOW, zombieMs: ZOMBIE }).actors.filter((a) => a.place === 'door');
  assert.deepEqual(door.map((a) => a.id), ['old', 'mid', 'new']);
  assert.deepEqual(door.map((a) => a.x), [DOOR[0], DOOR[1], DOOR[2]]);
  assert.deepEqual(doorQueue(list, { now: NOW, zombieMs: ZOMBIE }).map((q) => q.session.session_id), ['old', 'mid', 'new']);
});

test('nobody shares a spot, and what does not fit is counted', () => {
  const list = [
    ...Array.from({ length: 11 }, (_, i) => sv(`d${i}`, 'active', { since: NOW - i * MIN })),
    ...Array.from({ length: 7 }, (_, i) => sv(`q${i}`, 'permission', { since: NOW - i * MIN })),
    ...Array.from({ length: 4 }, (_, i) => sv(`c${i}`, 'ready', { since: NOW - i * MIN })),
  ];
  const l = layoutOffice(list, { now: NOW, zombieMs: ZOMBIE });
  const spots = l.actors.map((a) => `${a.place}:${a.x}`);
  assert.equal(new Set(spots).size, spots.length);
  assert.equal(l.actors.filter((a) => a.place === 'desk').length, SEATS.length);
  assert.equal(l.actors.filter((a) => a.place === 'door').length, DOOR.length);
  assert.equal(l.actors.filter((a) => a.place === 'coffee').length, COFFEE.length);
  assert.deepEqual(l.overflow, { desk: 3, door: 2, coffee: 1 });
});

test('while everyone fits, a session keeps its desk on a coffee break', () => {
  const list = [sv('a', 'active', { since: NOW - 9 * MIN }), sv('b', 'ready', { since: NOW - 8 * MIN }), sv('c', 'active', { since: NOW - 7 * MIN })];
  const order = seatOrder(list, {}).map((s) => s?.session_id ?? null);
  const l = layoutOffice(list, { now: NOW, zombieMs: ZOMBIE });
  const c = l.actors.find((a) => a.id === 'c')!;
  assert.equal(c.slot, order.indexOf('c'));
  assert.ok(c.slot > order.indexOf('a'));
});

test('islands: a kind of agent with an island sits apart from the rest', () => {
  const list = [
    sv('c1', 'active', { provider: 'claude', since: NOW - 9 * MIN, started: NOW - 9 * MIN }),
    sv('a1', 'active', { provider: 'agy', since: NOW - 8 * MIN, started: NOW - 8 * MIN }),
    sv('c2', 'active', { provider: 'claude', since: NOW - 7 * MIN, started: NOW - 7 * MIN }),
    sv('a2', 'active', { provider: 'agy', since: NOW - 6 * MIN, started: NOW - 6 * MIN }),
  ];
  const order = seatOrder(list, { agents: [setting('agy', { zone: 'island' })], groupBy: 'none' }).map((s) => s?.session_id ?? null);
  assert.deepEqual(order, ['c1', 'c2', null, 'a1', 'a2']);
  const grouped = seatOrder(list, { groupBy: 'type' }).map((s) => s?.session_id ?? null);
  assert.deepEqual(grouped, ['c1', 'c2', 'a1', 'a2']);
});

test('a hidden kind of agent is not in the office, nor in the queue', () => {
  const list = [sv('x', 'permission', { provider: 'secret-bot' }), sv('y', 'active')];
  const o = { now: NOW, zombieMs: ZOMBIE, agents: [setting('secret-bot', { hide: true })] };
  assert.deepEqual(layoutOffice(list, o).actors.map((a) => a.id), ['y']);
  assert.equal(doorQueue(list, o).length, 0);
  // '*' hides the rest, but a kind listed on its own still shows.
  const rest = { now: NOW, zombieMs: ZOMBIE, agents: [setting('*', { hide: true }), setting('claude')] };
  assert.deepEqual(layoutOffice([...list, sv('z', 'active', { provider: 'agy' })], rest).actors.map((a) => a.id), ['y']);
});

test('no sessions: an empty office', () => {
  const l = layoutOffice([], { now: NOW, zombieMs: ZOMBIE });
  assert.equal(l.actors.length, 0);
  assert.deepEqual(l.overflow, { desk: 0, door: 0, coffee: 0 });
});

test('real sessions (recorded, anonymised): placed as their states say', () => {
  const rec = JSON.parse(readFileSync(new URL('./fixtures/sessions-2026-12-09.json', import.meta.url), 'utf8')) as { now: number; zombieMs: number; sessions: SessionView[] };
  const l = layoutOffice(rec.sessions, { now: rec.now, zombieMs: rec.zombieMs });
  assert.equal(l.actors.length, rec.sessions.length);
  for (const s of rec.sessions) {
    const a = l.actors.find((x) => x.id === s.session_id)!;
    if (s.state === 'ready') assert.equal(a.place, 'coffee');
    if (s.state === 'active') assert.equal(a.place, 'desk');
    if (s.state === 'permission' || s.state === 'waiting') assert.equal(a.place, 'door');
  }
});

// ---------- Labels ----------

const overlap = (a: LabelRect, b: LabelRect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test('labels never cover each other, and stay inside the picture', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed);
    const n = 1 + Math.floor(r() * 14);
    const wishes = Array.from({ length: n }, (_, i) => ({ id: `l${i}`, x: r() * 1920, bottom: 200 + r() * 120, w: 40 + r() * 160, h: 18 + r() * 20, priority: r() < 0.3 ? 1 : 0 }));
    const o = { minX: 0, maxX: 1920, minY: 4, gap: 3, rows: 4 };
    const placed = [...placeLabels(wishes, o).entries()];
    for (const [, p] of placed) {
      assert.ok(p.x >= o.minX && p.x + p.w <= o.maxX + 0.001 && p.y >= o.minY, `seed ${seed}`);
    }
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) assert.ok(!overlap(placed[i]![1], placed[j]![1]), `seed ${seed}: ${placed[i]![0]} over ${placed[j]![0]}`);
  }
});

test('claims on you are placed first: a crowd never hides them', () => {
  const crowd = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, x: 1500, bottom: 300, w: 200, h: 30, priority: 0 }));
  const placed = placeLabels([...crowd, { id: 'claim', x: 1500, bottom: 300, w: 200, h: 30, priority: 1 }], { minX: 0, maxX: 1920, minY: 0, gap: 2, rows: 3 });
  assert.ok(placed.has('claim'));
  assert.equal(placed.get('claim')!.y, 270);
  assert.equal(placed.size, 3);
});
