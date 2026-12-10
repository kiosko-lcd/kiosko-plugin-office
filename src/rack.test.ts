import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gitlabOf, newMemory, rackStateOf, runnersOf } from './rack.ts';

const NOW = Date.parse('2026-12-09T10:40:00Z');
const MIN = 60_000;
const HOLD = 30 * MIN;
const mr = (reference: string, pipeline: string | null, updatedAt = '2026-12-01T10:00:00Z') => ({ reference, title: 't', draft: false, createdAt: updatedAt, updatedAt, author: 'me', approvedBy: [], pipeline });
const mrs = (authored: unknown[], assigned: unknown[] = []) => ({ me: 'me', authored, toReview: [], assigned });

test('GitLab: running and waiting pipelines count once (authored and assigned), none without the plugin', () => {
  const mem = newMemory();
  assert.equal(gitlabOf(undefined, mem, NOW, HOLD), null);
  assert.equal(gitlabOf({ error: 'x' }, mem, NOW, HOLD), null);
  const d = gitlabOf(mrs([mr('a!1', 'RUNNING'), mr('a!2', 'PENDING'), mr('a!3', 'SUCCESS'), mr('a!4', null)], [mr('a!1', 'RUNNING')]), mem, NOW, HOLD)!;
  assert.deepEqual(d, { running: 2, failedAt: null });
});

test('GitLab: a pipeline turning red is a failure now; one already red counts from its last update if recent', () => {
  const mem = newMemory();
  gitlabOf(mrs([mr('a!1', 'RUNNING'), mr('a!2', 'FAILED')]), mem, NOW, HOLD);
  assert.equal(mem.gitlabFailedAt, null, 'red long ago: not a failure now');
  const d = gitlabOf(mrs([mr('a!1', 'FAILED'), mr('a!2', 'FAILED')]), mem, NOW + MIN, HOLD)!;
  assert.equal(d.failedAt, NOW + MIN);
  // Still red: no new failure.
  assert.equal(gitlabOf(mrs([mr('a!1', 'FAILED')]), mem, NOW + 5 * MIN, HOLD)!.failedAt, NOW + MIN);
  // Fresh memory, red and updated two minutes ago: a failure two minutes ago.
  const fresh = newMemory();
  const recent = new Date(NOW - 2 * MIN).toISOString();
  assert.equal(gitlabOf(mrs([mr('b!1', 'FAILED', recent)]), fresh, NOW, HOLD)!.failedAt, NOW - 2 * MIN);
});

test('runners: the most running jobs any side sees; the failed count going up is a failure', () => {
  const mem = newMemory();
  assert.equal(runnersOf(null, NOW, mem), null);
  const data = (failed: number | null, local = 1, api = 0, metrics = 0) => ({
    at: NOW,
    local: { jobs: Array.from({ length: local }, (_, i) => ({ id: String(i) })) },
    gitlab: { running: api },
    github: null,
    metrics: failed === null ? null : { running: metrics, failedTotal: failed },
  });
  assert.deepEqual(runnersOf(data(4, 1, 2, 3), NOW, mem), { running: 3, failedAt: null });
  assert.deepEqual(runnersOf(data(4, 0, 0, 0), NOW + MIN, mem), { running: 0, failedAt: null });
  assert.deepEqual(runnersOf(data(5, 0, 0, 0), NOW + 2 * MIN, mem), { running: 0, failedAt: NOW + 2 * MIN });
  // No metrics: no failures known, the last one kept.
  assert.deepEqual(runnersOf(data(null, 2), NOW + 3 * MIN, mem), { running: 2, failedAt: NOW + 2 * MIN });
});

test('the rack: red for a while after a failure, green while running, off when idle, the old blinking without a source', () => {
  const run = { running: 1, failedAt: null };
  const failed = { running: 0, failedAt: NOW - 5 * MIN };
  assert.equal(rackStateOf(undefined, 'auto', 15 * MIN, NOW), 'decor');
  assert.equal(rackStateOf({ gitlab: null, runners: null }, 'auto', 15 * MIN, NOW), 'decor');
  assert.equal(rackStateOf({ gitlab: run, runners: null }, 'off', 15 * MIN, NOW), 'decor');
  assert.equal(rackStateOf({ gitlab: run, runners: null }, 'auto', 15 * MIN, NOW), 'running');
  assert.equal(rackStateOf({ gitlab: { running: 0, failedAt: null }, runners: null }, 'auto', 15 * MIN, NOW), 'idle');
  assert.equal(rackStateOf({ gitlab: run, runners: failed }, 'auto', 15 * MIN, NOW), 'failed');
  assert.equal(rackStateOf({ gitlab: run, runners: failed }, 'auto', 4 * MIN, NOW), 'running');
  assert.equal(rackStateOf({ gitlab: run, runners: failed }, 'gitlab', 15 * MIN, NOW), 'running');
  assert.equal(rackStateOf({ gitlab: run, runners: failed }, 'runners', 15 * MIN, NOW), 'failed');
  // Chosen but not installed: the old blinking.
  assert.equal(rackStateOf({ gitlab: run, runners: null }, 'runners', 15 * MIN, NOW), 'decor');
});
