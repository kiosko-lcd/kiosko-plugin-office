import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseOpenMeteo, WMO_ICON, type OpenMeteo } from '@loksly/weather-astro';
import { createBaseContext } from '@kiosko/sdk';
import { asSky, NO_WEATHER, skyOf, skyOfCode } from './weather.ts';
import { skySource } from './index.ts';

const raw = JSON.parse(readFileSync(new URL('./fixtures/open-meteo-madrid-2026-12-09.json', import.meta.url), 'utf8')) as OpenMeteo;
const FETCHED = Date.parse('2026-12-09T13:45:00Z');

test('a real reading (Open-Meteo, Madrid, recorded) through the weather plugin’s parser becomes a sky', () => {
  const w = parseOpenMeteo(raw, 'Madrid', FETCHED)!;
  const sky = skyOf(w);
  assert.equal(sky.code, w.code);
  assert.equal(sky.fetched, FETCHED);
  assert.ok(Math.abs(sky.latitude! - 40.4) < 0.1 && Math.abs(sky.longitude! + 3.7) < 0.1);
  assert.equal(sky.kind, skyOfCode(w.code).kind);
});

test('the source derived from weather/current: what the windows show, or a clear sky without the weather plugin', async () => {
  const w = parseOpenMeteo(raw, 'Madrid', FETCHED)!;
  const base = { ...createBaseContext({ now: FETCHED, locale: 'en' }), options: {}, signal: new AbortController().signal } as never;
  const read = skySource.read as (ctx: unknown) => Promise<unknown>;
  assert.equal(((await read({ ...(base as object), sources: { 'weather/current': w } })) as { code: number }).code, w.code);
  assert.deepEqual(await read({ ...(base as object), sources: {} }), NO_WEATHER);
  assert.deepEqual(skySource.sources, ['weather/current']);
});

test('every WMO code the weather plugin knows has an effect', () => {
  for (const code of Object.keys(WMO_ICON).map(Number)) {
    const s = skyOfCode(code);
    assert.equal(s.code, code);
    assert.ok(s.clouds >= 0 && s.clouds <= 1);
  }
});

test('weather to effects: clouds, rain, snow, fog, storm', () => {
  assert.deepEqual([skyOfCode(0).clouds, skyOfCode(0).rain, skyOfCode(0).snow], [0, 0, 0]);
  assert.ok(skyOfCode(3).clouds > skyOfCode(2).clouds);
  assert.ok(skyOfCode(65).rain > skyOfCode(61).rain && skyOfCode(61).rain > skyOfCode(51).rain);
  assert.ok(skyOfCode(75).snow > skyOfCode(71).snow);
  assert.equal(skyOfCode(73).rain, 0);
  assert.ok(skyOfCode(45).fog > 0 && skyOfCode(48).fog > skyOfCode(45).fog);
  for (const c of [95, 96, 99]) assert.equal(skyOfCode(c).storm, true);
  for (const c of [0, 3, 45, 63, 75, 82]) assert.equal(skyOfCode(c).storm, false);
});

test('anything else as the sky source is no weather', () => {
  assert.deepEqual(skyOf(null), NO_WEATHER);
  assert.deepEqual(asSky(undefined), NO_WEATHER);
  assert.deepEqual(asSky({ kind: 3 }), NO_WEATHER);
  assert.equal(asSky({ kind: 'rain', clouds: 1, rain: 0.5 }).rain, 0.5);
});
