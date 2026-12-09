import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunTimes } from '@loksly/weather-astro';
import { clockElevation, nightOf, skyColors, sunElevation, warmthOf } from './light.ts';
import { lightAt } from './index.ts';
import { NO_WEATHER, skyOfCode } from './weather.ts';

const MADRID = { latitude: 40.4168, longitude: -3.7038 };

test('the sun at Madrid in December: low at noon, under the horizon at night', () => {
  const noon = sunElevation(Date.parse('2026-12-09T11:55:00Z'), MADRID.latitude, MADRID.longitude);
  assert.ok(noon > 24 && noon < 28, `noon ${noon}`);
  const night = sunElevation(Date.parse('2026-12-09T23:00:00Z'), MADRID.latitude, MADRID.longitude);
  assert.ok(night < -40, `night ${night}`);
});

test('the sun is at the horizon at the sunrise and sunset the weather plugin computes', () => {
  // weather-astro gives local decimal hours: back to an instant on the same day, in this machine's zone.
  const day = new Date(2026, 11, 9);
  const times = sunTimes(day, MADRID.latitude, MADRID.longitude)!;
  for (const h of [times.rise, times.set]) {
    const at = new Date(2026, 11, 9, 0, 0, 0).getTime() + h * 3_600_000;
    const e = sunElevation(at, MADRID.latitude, MADRID.longitude);
    // The disc's top at the horizon, with refraction: about -0.83°.
    assert.ok(Math.abs(e + 0.83) < 0.6, `elevation ${e} at ${h}`);
  }
});

test('night comes in as the sun goes down, and the warm tint lives around sunset', () => {
  assert.equal(nightOf(30), 0);
  assert.equal(nightOf(4), 0);
  assert.equal(nightOf(-6), 1);
  assert.ok(nightOf(-1) > 0.4 && nightOf(-1) < 0.6);
  for (let e = 10; e > -10; e--) assert.ok(nightOf(e - 1) >= nightOf(e));
  assert.equal(warmthOf(-1), 1);
  assert.equal(warmthOf(20), 0);
  assert.equal(warmthOf(-12), 0);
  assert.ok(warmthOf(2) > 0 && warmthOf(2) < 1);
});

test('sky colours: dark at night, blue by day, grey under clouds', () => {
  const lum = (c: string) => parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16);
  const [nightTop] = skyColors(-30);
  const [dayTop] = skyColors(40);
  assert.ok(lum(nightTop) < lum(dayTop));
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(dayTop.slice(i, i + 2), 16));
  assert.ok(b! > r! && b! > g!);
  const [grey] = skyColors(40, 1);
  const spread = (c: string) => {
    const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    return Math.max(...v) - Math.min(...v);
  };
  assert.ok(spread(grey) < spread(dayTop));
});

test('the light of the widget: the sun at your place, the clock without one, a storm turns lamps on', () => {
  const o = { showDaylight: true, showWeather: true };
  const noon = Date.parse('2026-12-09T12:00:00Z');
  const midnight = Date.parse('2026-12-09T23:30:00Z');
  assert.equal(lightAt(noon, o, NO_WEATHER, { ...MADRID, name: 'Madrid' }).night, 0);
  assert.equal(lightAt(midnight, o, NO_WEATHER, { ...MADRID, name: 'Madrid' }).night, 1);
  // No place in Settings: the weather reading's.
  assert.equal(lightAt(midnight, o, { ...NO_WEATHER, ...MADRID }, undefined).night, 1);
  // Daylight off: always day.
  assert.equal(lightAt(midnight, { ...o, showDaylight: false }, NO_WEATHER, { ...MADRID, name: 'Madrid' }).night, 0);
  // A storm at noon: some lamps on; not if the weather is off.
  const storm = { ...NO_WEATHER, ...skyOfCode(95) };
  assert.ok(lightAt(noon, o, storm, { ...MADRID, name: 'Madrid' }).night >= 0.3);
  assert.equal(lightAt(noon, { ...o, showWeather: false }, storm, { ...MADRID, name: 'Madrid' }).night, 0);
});

test('the clock sun: up by day, down by night', () => {
  assert.ok(clockElevation(new Date(2026, 11, 9, 13, 0).getTime()) > 40);
  assert.ok(clockElevation(new Date(2026, 11, 9, 2, 0).getTime()) < 0);
});
