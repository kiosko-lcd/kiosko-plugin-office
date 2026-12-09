import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignPeople, byArrival, PEOPLE, PERSON_LABELS } from './people.ts';
import type { AgentSetting } from './agents.ts';

const T0 = Date.parse('2026-12-09T09:00:00Z');
const MIN = 60_000;
const s = (id: string, provider = 'claude', project = id, at = 0) => ({ session_id: id, provider, project, since: T0 + at * MIN, started: T0 + at * MIN });
const setting = (type: string, extra: Partial<AgentSetting> = {}): AgentSetting => ({ type, hide: false, name: '', color: '', people: [], zone: 'mixed', ...extra });

test('every person has a label in the five languages', () => {
  for (const p of PEOPLE) for (const l of ['en', 'es', 'de', 'zh-Hant', 'zh-Hans'] as const) assert.ok((PERSON_LABELS[p] as Record<string, string>)[l], `${p} ${l}`);
});

test('the same sessions always get the same people, whatever order they come in', () => {
  const list = Array.from({ length: 8 }, (_, i) => s(`session-${i}`, i % 2 ? 'agy' : 'claude', `p${i}`, i));
  const a = assignPeople(list, []);
  const b = assignPeople([...list].reverse(), []);
  assert.deepEqual(a, b);
  // Eight sessions, sixteen people: nobody twice.
  assert.equal(new Set(Object.values(a)).size, 8);
});

test('a newcomer does not take the person of someone already there', () => {
  const old = [s('a', 'claude', 'x', 0), s('b', 'claude', 'y', 1)];
  const before = assignPeople(old, []);
  const after = assignPeople([...old, s('c', 'claude', 'z', 2)], [], { kept: before });
  assert.equal(after.a, before.a);
  assert.equal(after.b, before.b);
  assert.ok(after.c !== after.a && after.c !== after.b);
});

test('kept choices stay, unless the person is no longer allowed for that kind of agent', () => {
  const list = [s('a', 'codex'), s('b', 'codex', 'b', 1)];
  const kept = { a: 5, b: 6 };
  assert.deepEqual(assignPeople(list, [], { kept }), kept);
  const only = assignPeople(list, [setting('codex', { people: ['afro', 'hoodie'] })], { kept });
  for (const v of Object.values(only)) assert.ok([0, 1].includes(v));
});

test('a kind of agent with one person always gets that person, even twice', () => {
  const list = [s('a', 'agy'), s('b', 'agy', 'b', 1)];
  const r = assignPeople(list, [setting('agy', { people: ['turban'] })]);
  assert.deepEqual(r, { a: PEOPLE.indexOf('turban'), b: PEOPLE.indexOf('turban') });
});

test('with personByProject, the same project is the same person, across sessions', () => {
  const one = assignPeople([s('a', 'claude', 'shop')], [], { byProject: true });
  const later = assignPeople([s('zzz', 'claude', 'shop', 5)], [], { byProject: true });
  assert.equal(later.zzz, one.a);
  const mates = assignPeople([s('a', 'claude', 'shop'), s('b', 'claude', 'shop', 1)], [], { byProject: true });
  assert.equal(mates.a, mates.b);
});

test('more sessions than people: everyone gets someone', () => {
  const list = Array.from({ length: 20 }, (_, i) => s(`s${i}`, 'claude', `p${i}`, i));
  const r = assignPeople(list, []);
  assert.equal(Object.keys(r).length, 20);
  assert.equal(new Set(Object.values(r)).size, 16);
});

test('byArrival: oldest first, ties by id', () => {
  const list = [s('b', 'x', 'b', 1), s('c', 'x', 'c', 0), s('a', 'x', 'a', 0)];
  assert.deepEqual(byArrival(list).map((x) => x.session_id), ['a', 'c', 'b']);
});
