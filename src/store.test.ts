import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { builtOf, keptOf, loadBuilds, loadStaff, saveBuilds, saveStaff } from './store.ts';
import { forgetBranches, readBranches } from './branch.ts';

const H = 3_600_000;

test('who sits for each session is kept, and forgotten a day after it left', () => {
  const dir = mkdtempSync(join(tmpdir(), 'office-store-'));
  try {
    const file = join(dir, 'staff.json');
    const t0 = Date.parse('2026-12-09T09:00:00Z');
    assert.deepEqual(keptOf(loadStaff(file)), {});
    saveStaff(file, loadStaff(file), { a: 3, b: 7 }, t0);
    assert.deepEqual(keptOf(loadStaff(file)), { a: 3, b: 7 });
    // b is gone; still kept after an hour, forgotten after a day.
    saveStaff(file, loadStaff(file), { a: 3 }, t0 + H);
    assert.deepEqual(keptOf(loadStaff(file)), { a: 3, b: 7 });
    saveStaff(file, loadStaff(file), { a: 3 }, t0 + 25 * H);
    assert.deepEqual(keptOf(loadStaff(file)), { a: 3 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('nothing is written when nothing changed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'office-store-'));
  try {
    const file = join(dir, 'staff.json');
    const t0 = Date.parse('2026-12-09T09:00:00Z');
    saveStaff(file, loadStaff(file), { a: 1 }, t0);
    const before = statSync(file).mtimeMs;
    saveStaff(file, loadStaff(file), { a: 1 }, t0 + 60_000);
    assert.equal(statSync(file).mtimeMs, before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a broken file starts again', () => {
  const dir = mkdtempSync(join(tmpdir(), 'office-store-'));
  try {
    const file = join(dir, 'staff.json');
    writeFileSync(file, '{not json');
    assert.deepEqual(keptOf(loadStaff(file)), {});
    saveStaff(file, loadStaff(file), { x: 2 }, 1);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).sessions.x.p, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('branches: asked once a minute per repository, none for a detached HEAD', async () => {
  forgetBranches();
  const asked: string[] = [];
  const exec = async (cwd: string) => (asked.push(cwd), cwd === '/w/detached' ? '' : `feat/${cwd.split('/').pop()}`);
  const t0 = 1_000_000;
  const r = await readBranches(['/w/a', '/w/b', '/w/a', '', '/w/detached'], t0, undefined, exec);
  assert.deepEqual(r, { '/w/a': 'feat/a', '/w/b': 'feat/b' });
  assert.equal(asked.length, 3);
  await readBranches(['/w/a'], t0 + 30_000, undefined, exec);
  assert.equal(asked.length, 3);
  await readBranches(['/w/a'], t0 + 61_000, undefined, exec);
  assert.equal(asked.length, 4);
  forgetBranches();
});

test('branches: really asks git, and a folder outside git has none', async () => {
  forgetBranches();
  const dir = mkdtempSync(join(tmpdir(), 'office-branch-'));
  try {
    assert.deepEqual(await readBranches([dir], Date.now()), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
    forgetBranches();
  }
});

test('the sets finished: kept across restarts, forgotten a day after their session ends', () => {
  const dir = mkdtempSync(join(tmpdir(), 'office-'));
  try {
    const file = join(dir, 'sub', 'builds.json');
    assert.deepEqual(loadBuilds(file), {});
    saveBuilds(file, {}, {}, ['a'], 0);
    assert.equal(existsSync(file), false, 'nothing to write');
    saveBuilds(file, {}, { a: 'rocket', b: 'dino' }, ['a', 'b'], 0);
    assert.deepEqual(builtOf(loadBuilds(file)), { a: 'rocket', b: 'dino' });
    saveBuilds(file, loadBuilds(file), { a: 'ship' }, ['a'], 20 * H);
    assert.deepEqual(builtOf(saveBuilds(file, loadBuilds(file), {}, ['a'], 25 * H)), { a: 'ship' });
    writeFileSync(file, '{"v":1,"sessions":{"x":3,"y":{"set":"dino"}}}');
    assert.deepEqual(loadBuilds(file), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
