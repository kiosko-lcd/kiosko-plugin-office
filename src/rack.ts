/**
 * The server rack is your pipelines: its lights blink green while
 * pipelines or CI jobs run, stay red for a while when one fails, and are
 * off when nothing runs.
 *
 *   gitlab/merge-requests   the GitLab plugin: the pipelines of your open
 *                           merge requests (running, pending, failed).
 *   runners/runners         the runners plugin: jobs running on your
 *                           runner (Docker, the APIs, its metrics), and its
 *                           count of failed jobs going up.
 *
 * The `office/rack` source reads them and remembers what it saw last, so a
 * pipeline that turns red (or the runner's failed count going up) is a
 * failure *now*: a red that was already there when Kiosko started counts
 * from the merge request's last update.
 */
export const GITLAB = 'gitlab/merge-requests';
export const RUNNERS = 'runners/runners';

export interface Pipelines {
  /** Running or waiting to run. */
  running: number;
  /** When one failed last (epoch ms), if it did while watched. */
  failedAt: number | null;
}

export interface RackData {
  /** Null: no GitLab plugin, or no reading yet. */
  gitlab: Pipelines | null;
  runners: Pipelines | null;
}

const RUNNING = new Set(['RUNNING', 'PENDING', 'CREATED', 'PREPARING', 'WAITING_FOR_RESOURCE']);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** What the source remembers between reads. */
export interface RackMemory {
  /** Each merge request's pipeline status, by reference. */
  pipelines: Map<string, string>;
  gitlabFailedAt: number | null;
  /** The runner's count of failed jobs, last seen. */
  failedTotal: number | null;
  runnersFailedAt: number | null;
}

export const newMemory = (): RackMemory => ({ pipelines: new Map(), gitlabFailedAt: null, failedTotal: null, runnersFailedAt: null });

/** The GitLab plugin's merge requests: how many pipelines run, and whether one just failed. */
export function gitlabOf(v: unknown, mem: RackMemory, now: number, holdMs: number): Pipelines | null {
  if (!isObj(v)) return null;
  const lists = ['authored', 'assigned'].map((k) => (Array.isArray(v[k]) ? (v[k] as unknown[]) : []));
  if (!Array.isArray(v.authored)) return null;
  const seen = new Map<string, { status: string; updated: number }>();
  for (const mr of lists.flat()) {
    if (!isObj(mr) || typeof mr.reference !== 'string') continue;
    const status = typeof mr.pipeline === 'string' ? mr.pipeline.toUpperCase() : '';
    seen.set(mr.reference, { status, updated: Date.parse(String(mr.updatedAt ?? '')) || 0 });
  }
  let running = 0;
  for (const [ref, { status, updated }] of seen) {
    if (RUNNING.has(status)) running++;
    if (status === 'FAILED') {
      const was = mem.pipelines.get(ref);
      if (was !== undefined && was !== 'FAILED') mem.gitlabFailedAt = now;
      // Already red when first seen: a failure as recent as the merge request's last change, if that is recent.
      else if (was === undefined && updated && now - updated < holdMs) mem.gitlabFailedAt = Math.max(mem.gitlabFailedAt ?? 0, updated);
    }
  }
  mem.pipelines = new Map([...seen].map(([k, x]) => [k, x.status]));
  return { running, failedAt: mem.gitlabFailedAt };
}

/** The runners plugin's reading: jobs running now, and whether its failed count went up. */
export function runnersOf(v: unknown, now: number, mem: RackMemory): Pipelines | null {
  if (!isObj(v)) return null;
  const local = isObj(v.local) && Array.isArray(v.local.jobs) ? v.local.jobs.length : 0;
  const api = (k: string) => (isObj(v[k]) ? num((v[k] as Record<string, unknown>).running) : 0);
  const metrics = isObj(v.metrics) ? v.metrics : null;
  // The same jobs seen from several sides: the most any of them sees.
  const running = Math.max(local, api('gitlab') + api('github'), metrics ? num(metrics.running) : 0);
  const failed = metrics && typeof metrics.failedTotal === 'number' ? metrics.failedTotal : null;
  if (failed !== null) {
    if (mem.failedTotal !== null && failed > mem.failedTotal) mem.runnersFailedAt = now;
    mem.failedTotal = failed;
  }
  return { running, failedAt: mem.runnersFailedAt };
}

export type RackFrom = 'auto' | 'gitlab' | 'runners' | 'off';

/** What the rack shows: the old blinking now and then (`decor`: nothing to show), off, green, red. */
export type RackState = 'decor' | 'idle' | 'running' | 'failed';

export function rackStateOf(data: Partial<RackData> | undefined, from: RackFrom, holdMs: number, now: number): RackState {
  if (from === 'off' || !data) return 'decor';
  const parts = (from === 'auto' ? [data.gitlab, data.runners] : [data[from]]).filter((p): p is Pipelines => !!p);
  if (!parts.length) return 'decor';
  const hold = Math.max(60_000, holdMs);
  if (parts.some((p) => p.failedAt !== null && now - p.failedAt >= 0 && now - p.failedAt < hold)) return 'failed';
  if (parts.some((p) => p.running > 0)) return 'running';
  return 'idle';
}

export function demoRack(now: number): RackData {
  return { gitlab: { running: 2, failedAt: null }, runners: { running: 1, failedAt: now - 3 * 3_600_000 } };
}
