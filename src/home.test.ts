import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callOf, homeByHa, homeBySwitchbot, presencesOf, readHome, sensorsOf, youOf, type HomeData, type YouOptions } from './home.ts';

const NOW = Date.parse('2026-12-09T10:40:00Z');
const MIN = 60_000;
const O: YouOptions = { showYou: true, showCall: true, presence: 'auto', presenceFilter: [], awayAfterMs: 30 * MIN };

const ha = (entities: Record<string, unknown>[], state = 'ok') => ({ state, entities: Object.fromEntries(entities.map((e) => [e.id, e])) });
const person = (id: string, state: string, changedAt = NOW - 40 * MIN) => ({ id, domain: 'person', name: id.split('.')[1] ?? id, state, changedAt });
const sensor = (o: Record<string, unknown>) => ({ key: 'AA:BB', name: 'Study', kind: 'presence', stale: false, lastSeen: NOW, ...o });

test('without any of the plugins: nothing read, and you are in (if shown)', () => {
  const home = readHome({});
  assert.deepEqual(home, { call: null, switchbot: null, ha: null });
  assert.deepEqual(youOf(home, O, NOW), { state: 'in' });
  assert.equal(youOf(home, { ...O, showYou: false }, NOW), null);
  assert.deepEqual(youOf(undefined, O, NOW), { state: 'in' });
});

test('calls: an app holding the microphone is a call, with its app and since when', () => {
  assert.deepEqual(callOf({ available: true, active: true, app: 'Teams', since: NOW - 5 * MIN }), { available: true, active: true, app: 'Teams', since: NOW - 5 * MIN });
  assert.deepEqual(callOf({ available: false, active: false }), { available: false, active: false });
  assert.equal(callOf('nonsense'), null);
  assert.equal(callOf({ active: 'yes' }), null);
  const home: HomeData = { call: { available: true, active: true, app: 'Zoom', since: NOW - MIN }, switchbot: null, ha: null };
  assert.deepEqual(youOf(home, O, NOW), { state: 'call', since: NOW - MIN, app: 'Zoom' });
  // Calls off: in.
  assert.deepEqual(youOf(home, { ...O, showCall: false }, NOW), { state: 'in' });
  // A call wins over "out": the microphone is where the computer is.
  assert.equal(youOf({ ...home, ha: [{ id: 'person.alex', name: 'Alex', domain: 'person', state: 'not_home', changedAt: NOW - MIN }] }, O, NOW)!.state, 'call');
});

test('Home Assistant: its people (or what the filter names); not connected says nothing', () => {
  const list = presencesOf(ha([person('person.alex', 'not_home'), { id: 'sensor.temp', domain: 'sensor', name: 'Temp', state: '21', changedAt: 0 }, { id: 'binary_sensor.study', domain: 'binary_sensor', deviceClass: 'occupancy', name: 'Study', state: 'on', changedAt: NOW }]))!;
  assert.deepEqual(list.map((p) => p.id), ['binary_sensor.study', 'person.alex']);
  assert.equal(presencesOf(ha([], 'unconfigured')), null);
  assert.equal(presencesOf(ha([], 'connecting')), null);
  assert.equal(presencesOf(undefined), null);
  // By default its people only (the occupancy sensor says someone is in the study, but that may be anyone): Alex is out, since his state changed.
  assert.deepEqual(homeByHa(list, []), { home: false, since: NOW - 40 * MIN });
  // The occupancy sensor named: in.
  assert.deepEqual(homeByHa(list, ['binary_sensor.study']), { home: true });
  // Anyone home among several: in.
  assert.deepEqual(homeByHa([...list, { id: 'person.sam', name: 'Sam', domain: 'person', state: 'home', changedAt: 0 }], []), { home: true });
  // Unavailable: can't tell.
  assert.equal(homeByHa([{ id: 'person.alex', name: 'Alex', domain: 'person', state: 'unavailable', changedAt: 0 }], []), null);
  // A zone (Work) is not home.
  assert.equal(homeByHa([{ id: 'person.alex', name: 'Alex', domain: 'person', state: 'Work', changedAt: 1 }], [])!.home, false);
});

test('SwitchBot: someone seen now or lately is in; nobody for the time set, out; stale sensors say nothing', () => {
  const list = sensorsOf({ devices: [sensor({ motion: false, lastMotion: NOW - 45 * MIN }), { key: 'CC', kind: 'climate', name: 'Living', stale: false }] })!;
  assert.equal(list.length, 1);
  assert.deepEqual(homeBySwitchbot(list, [], 30 * MIN, NOW), { home: false, since: NOW - 45 * MIN });
  assert.deepEqual(homeBySwitchbot(list, [], 60 * MIN, NOW), { home: true });
  assert.deepEqual(homeBySwitchbot([{ ...list[0]!, motion: true }], [], 30 * MIN, NOW), { home: true });
  assert.equal(homeBySwitchbot([{ ...list[0]!, stale: true }], [], 30 * MIN, NOW), null);
  assert.equal(homeBySwitchbot(list, ['Kitchen'], 30 * MIN, NOW), null);
  assert.equal(homeBySwitchbot([], [], 30 * MIN, NOW), null);
  assert.equal(sensorsOf({ nope: 1 }), null);
});

test('which presence: automatic prefers Home Assistant, else SwitchBot; each can be chosen, or none', () => {
  const home: HomeData = {
    call: { available: true, active: false },
    ha: [person('person.alex', 'home')],
    switchbot: [{ name: 'Study', key: 'AA', kind: 'presence', motion: false, lastMotion: NOW - 2 * 3_600_000, stale: false }],
  };
  assert.equal(youOf(home, O, NOW)!.state, 'in');
  assert.equal(youOf(home, { ...O, presence: 'switchbot' }, NOW)!.state, 'out');
  assert.equal(youOf(home, { ...O, presence: 'homeassistant' }, NOW)!.state, 'in');
  assert.equal(youOf({ ...home, ha: null }, O, NOW)!.state, 'out');
  // Home Assistant can't tell (unavailable): automatic falls back to SwitchBot.
  assert.equal(youOf({ ...home, ha: [person('person.alex', 'unavailable')] }, O, NOW)!.state, 'out');
  assert.equal(youOf({ ...home, ha: null }, { ...O, presence: 'off' }, NOW)!.state, 'in');
  assert.deepEqual(youOf({ ...home, ha: [person('person.alex', 'not_home', NOW - 3 * MIN)] }, O, NOW), { state: 'out', since: NOW - 3 * MIN });
});
