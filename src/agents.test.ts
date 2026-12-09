import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorFor, KNOWN_AGENTS, lookOf, typeOf, type AgentSetting } from './agents.ts';

const setting = (type: string, extra: Partial<AgentSetting> = {}): AgentSetting => ({ type, hide: false, name: '', color: '', people: [], zone: 'mixed', ...extra });

test('types are compared trimmed and in lower case; none is unknown', () => {
  assert.equal(typeOf(' AGY '), 'agy');
  assert.equal(typeOf(''), 'unknown');
  assert.equal(typeOf(undefined), 'unknown');
});

test('agy is known: Antigravity, with a colour of its own', () => {
  const look = lookOf('agy', []);
  assert.equal(look.name, 'Antigravity');
  assert.match(look.color, /^#[0-9a-f]{6}$/i);
  assert.ok(KNOWN_AGENTS.some((k) => k.id === 'agy'));
});

test('an unknown type works as a known one: its id as name, a stable colour, mixed zone', () => {
  const look = lookOf('Some-New-Agent', []);
  assert.deepEqual(look, { type: 'some-new-agent', hide: false, name: 'some-new-agent', color: colorFor('some-new-agent'), people: [], zone: 'mixed' });
  assert.equal(colorFor('some-new-agent'), colorFor('some-new-agent'));
  assert.notEqual(colorFor('some-new-agent'), colorFor('another'));
});

test('the user’s settings for a type, then for *, then the defaults', () => {
  const settings = [setting('*', { color: '#112233', zone: 'island', people: ['afro'] }), setting('codex', { name: 'My Codex', color: 'not a colour' })];
  const codex = lookOf('codex', settings);
  assert.equal(codex.name, 'My Codex');
  assert.equal(codex.color, '#112233'); // its own is not a colour: the *'s
  assert.equal(codex.zone, 'mixed'); // set on its own entry
  assert.deepEqual(codex.people, ['afro']);
  const other = lookOf('whatever', settings);
  assert.equal(other.name, 'whatever');
  assert.equal(other.color, '#112233');
  assert.equal(other.zone, 'island');
  // Settings for a type written in another case still apply.
  assert.equal(lookOf('AGY', [setting('agy', { name: 'AG' })]).name, 'AG');
});

test('hide: the type’s own setting wins over *', () => {
  assert.equal(lookOf('x', [setting('*', { hide: true })]).hide, true);
  assert.equal(lookOf('x', [setting('*', { hide: true }), setting('x')]).hide, false);
});
