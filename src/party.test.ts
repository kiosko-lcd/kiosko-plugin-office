import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coffeeOf, coffeePot } from './coffee.ts';
import { CHEER_MS, cheering, loadWeek, newPartyMemory, partyData, pizzaTime, saveWeek, watchSessions, weekKey, WORK_MS } from './party.ts';

const MIN = 60_000;
/** Wednesday 9 December 2026, late morning (local). */
const NOW = new Date(2026, 11, 9, 11, 40).getTime();
const s = (id: string, state: string, extra: Record<string, unknown> = {}) => ({ session_id: id, state, since: NOW - 30 * MIN, ...extra });

test('the week: its local Monday, also across midnight and the year', () => {
  assert.equal(weekKey(NOW), '2026-12-07');
  assert.equal(weekKey(new Date(2026, 11, 13, 23, 59).getTime()), '2026-12-07');
  assert.equal(weekKey(new Date(2026, 11, 14, 0, 1).getTime()), '2026-12-14');
  assert.equal(weekKey(new Date(2027, 0, 1, 12).getTime()), '2026-12-28');
});

test('a session that finishes after working a while cheers; a quick answer, or what was there before, does not', () => {
  const mem = newPartyMemory();
  watchSessions(mem, [s('a', 'active'), s('b', 'ready'), s('c', 'active', { since: NOW - 10_000 })], NOW);
  // First look: nothing is news.
  assert.equal(mem.events.length, 0);
  watchSessions(mem, [s('a', 'ready'), s('b', 'ready'), s('c', 'ready')], NOW + 20_000);
  // a worked 30 min: done; c only 30 s: no.
  assert.deepEqual(mem.events.map((e) => [e.id, e.kind]), [['a', 'done']]);
  assert.deepEqual(partyData(mem).week, { key: '2026-12-07', count: 1 });
  // A session new to the office that starts and finishes later, after working long enough.
  watchSessions(mem, [s('d', 'active')], NOW + MIN);
  watchSessions(mem, [s('d', 'active')], NOW + MIN + WORK_MS);
  watchSessions(mem, [s('d', 'ready')], NOW + MIN + WORK_MS + 1000);
  assert.deepEqual(mem.events.map((e) => e.id), ['a', 'd']);
  // New (not at the first look), just started, and ready 30 s later: no.
  watchSessions(mem, [s('e', 'active', { since: NOW + 2 * MIN })], NOW + 2 * MIN);
  watchSessions(mem, [s('e', 'ready')], NOW + 2 * MIN + 30_000);
  assert.ok(!mem.events.some((e) => e.id === 'e'));
});

test('a pull request appearing cheers too, once; one already there when first seen does not', () => {
  const mem = newPartyMemory();
  const pr = { url: 'https://example.com/acme/web/pull/7', number: 7, repo: 'acme/web' };
  watchSessions(mem, [s('a', 'active'), s('b', 'active', { pr })], NOW);
  watchSessions(mem, [s('a', 'active', { pr }), s('b', 'active', { pr })], NOW + 1000);
  watchSessions(mem, [s('a', 'active', { pr }), s('b', 'active', { pr })], NOW + 2000);
  assert.deepEqual(mem.events.map((e) => [e.id, e.kind]), [['a', 'pr']]);
});

test('cheering lasts two minutes; events are forgotten after ten', () => {
  const d = { events: [{ id: 'a', at: NOW, kind: 'done' as const }, { id: 'b', at: NOW - CHEER_MS - 1, kind: 'pr' as const }], week: { key: '', count: 0 } };
  assert.deepEqual(cheering(d, NOW + 1000), ['a']);
  assert.deepEqual(cheering(d, NOW + CHEER_MS), []);
  assert.deepEqual(cheering(undefined, NOW), []);
  const mem = newPartyMemory();
  mem.primed = true;
  mem.events.push({ id: 'old', at: NOW - 11 * MIN, kind: 'done' });
  watchSessions(mem, [], NOW);
  assert.deepEqual(mem.events, []);
});

test('the week’s count: kept in its file, started again on Monday; a broken file starts from zero', () => {
  const dir = mkdtempSync(join(tmpdir(), 'office-week-'));
  try {
    const file = join(dir, 'week.json');
    assert.deepEqual(loadWeek(file), { key: '', ids: [] });
    writeFileSync(file, '{ not json');
    assert.deepEqual(loadWeek(file), { key: '', ids: [] });
    saveWeek(file, { key: '2026-12-07', ids: ['a', 'b'] });
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { key: '2026-12-07', ids: ['a', 'b'] });
    const mem = newPartyMemory(loadWeek(file));
    // The same week: the count goes on.
    watchSessions(mem, [], NOW);
    assert.equal(partyData(mem).week.count, 2);
    // Next Monday: from zero, and it says the file must be written.
    assert.equal(watchSessions(mem, [], new Date(2026, 11, 14, 9).getTime()), true);
    assert.deepEqual(partyData(mem).week, { key: '2026-12-14', count: 0 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pizza: Friday from 3 pm, this week, enough sessions; never with 0', () => {
  const friday = new Date(2026, 11, 11, 17, 10).getTime();
  const d = { events: [], week: { key: '2026-12-07', count: 20 } };
  assert.equal(pizzaTime(d, 15, friday), true);
  assert.equal(pizzaTime(d, 25, friday), false);
  assert.equal(pizzaTime(d, 0, friday), false);
  assert.equal(pizzaTime(d, 15, new Date(2026, 11, 11, 14, 59).getTime()), false);
  assert.equal(pizzaTime(d, 15, NOW), false);
  // Last week's count on a Friday of the next one: no.
  assert.equal(pizzaTime(d, 15, friday + 7 * 86_400_000), false);
  assert.equal(pizzaTime(undefined, 15, friday), false);
});

test('the coffee pot: the tightest limit; nearly empty from the threshold; out past the limit; nothing without the plugin', () => {
  assert.equal(coffeeOf(undefined), null);
  assert.deepEqual(coffeeOf({ mode: 'max' }), { used: null });
  assert.deepEqual(coffeeOf({ mode: 'max', windows: [{ id: 'block', ratio: 0.4, resetsAt: 5 }, { id: 'week', ratio: 0.9, resetsAt: 9 }] }), { used: 0.9, resetsAt: 9 });
  assert.deepEqual(coffeeOf({ mode: 'api', spend: [{ id: 'day', amount: 11, cap: 25 }, { id: 'month', amount: 300, cap: 0 }] }), { used: 0.44 });
  assert.equal(coffeePot(null, true, 85), null);
  assert.equal(coffeePot({ used: null }, true, 85), null);
  assert.equal(coffeePot({ used: 0.5 }, false, 85), null);
  assert.deepEqual(coffeePot({ used: 0.25 }, true, 85), { level: 0.75, low: false, out: false });
  assert.deepEqual(coffeePot({ used: 0.9 }, true, 85)!.low, true);
  assert.deepEqual(coffeePot({ used: 1.2 }, true, 85), { level: 0, low: false, out: true });
  // Renewed: full again.
  assert.deepEqual(coffeePot({ used: 0 }, true, 85), { level: 1, low: false, out: false });
});
