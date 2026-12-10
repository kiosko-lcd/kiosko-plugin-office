/**
 * Celebrations. A session that finishes well (from working, for a while,
 * to ready; or one whose pull request appears: the `pr` the agents plugin
 * gives from 0.4.0) cheers in a shower of confetti, for a moment. And on
 * Friday afternoon, after a week with many sessions done, a box of pizza on
 * the meeting table.
 *
 * The `office/party` source watches the sessions' changes (it remembers
 * each session's last state between reads) and counts the sessions done
 * this week, kept in its data folder so the count lasts across restarts
 * (`week.json`: the week and the ids, a few KB at most).
 *
 * Confetti is small pieces drifting down, never a flash (WCAG 2.3.1).
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface PartyEvent {
  id: string;
  /** When the office saw it (epoch ms). */
  at: number;
  kind: 'done' | 'pr';
}

export interface PartyData {
  /** The last few minutes' celebrations, newest last. */
  events: PartyEvent[];
  /** Sessions done this week: the week's Monday (local, YYYY-MM-DD) and how many. */
  week: { key: string; count: number };
}

/** Working at least this long before it is ready: something done, not a quick answer. */
export const WORK_MS = 2 * 60_000;
/** Celebrations are kept this long (the widget shows each for `CHEER_MS`). */
export const KEEP_MS = 10 * 60_000;
/** How long a session cheers after it finished. */
export const CHEER_MS = 2 * 60_000;
/** At most this many ids in the week's file. */
const MAX_IDS = 2000;

interface Seen {
  state: string;
  /** Since when it works (this stretch), if it does. */
  workSince?: number;
  pr?: string;
}

export interface PartyMemory {
  sessions: Map<string, Seen>;
  events: PartyEvent[];
  week: { key: string; ids: string[] };
  /** First read done: what was there before isn't news. */
  primed: boolean;
}

export const newPartyMemory = (week: { key: string; ids: string[] } = { key: '', ids: [] }): PartyMemory => ({ sessions: new Map(), events: [], week, primed: false });

/** The local Monday of a moment's week, YYYY-MM-DD. */
export function weekKey(now: number): string {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

/** A session's pull request, as a key (its url, or repo and number). */
function prOf(s: Record<string, unknown>): string | undefined {
  const pr = s.pr;
  if (!isObj(pr)) return undefined;
  if (typeof pr.url === 'string' && pr.url) return pr.url;
  if (typeof pr.number === 'number') return `${String(pr.repo ?? '')}#${pr.number}`;
  return undefined;
}

/**
 * One look at the sessions: what changed since the last one. Returns
 * whether the week's count changed (to save it).
 */
export function watchSessions(mem: PartyMemory, sessions: readonly unknown[], now: number): boolean {
  const key = weekKey(now);
  let weekChanged = false;
  if (mem.week.key !== key) {
    mem.week = { key, ids: [] };
    weekChanged = true;
  }
  const next = new Map<string, Seen>();
  for (const raw of sessions) {
    if (!isObj(raw) || typeof raw.session_id !== 'string') continue;
    const id = raw.session_id;
    const state = typeof raw.state === 'string' ? raw.state : '';
    const was = mem.sessions.get(id);
    const pr = prOf(raw);
    const since = typeof raw.since === 'number' ? raw.since : now;
    const seen: Seen = { state, ...(pr ? { pr } : {}) };
    if (state === 'active') seen.workSince = was?.state === 'active' && was.workSince !== undefined ? was.workSince : was ? now : since;
    if (mem.primed && was) {
      let event: PartyEvent['kind'] | null = null;
      if (state === 'ready' && was.state === 'active' && was.workSince !== undefined && now - was.workSince >= WORK_MS) event = 'done';
      if (pr && pr !== was.pr) event = 'pr';
      if (event) {
        mem.events.push({ id, at: now, kind: event });
        if (!mem.week.ids.includes(id)) {
          mem.week.ids.push(id);
          if (mem.week.ids.length > MAX_IDS) mem.week.ids.splice(0, mem.week.ids.length - MAX_IDS);
          weekChanged = true;
        }
      }
    }
    next.set(id, seen);
  }
  mem.sessions = next;
  mem.primed = true;
  mem.events = mem.events.filter((e) => now - e.at < KEEP_MS).slice(-20);
  return weekChanged;
}

export function partyData(mem: PartyMemory): PartyData {
  return { events: mem.events.map((e) => ({ ...e })), week: { key: mem.week.key, count: mem.week.ids.length } };
}

export function loadWeek(file: string): { key: string; ids: string[] } {
  try {
    const d = JSON.parse(readFileSync(file, 'utf8')) as { key?: unknown; ids?: unknown };
    if (typeof d.key === 'string' && Array.isArray(d.ids)) return { key: d.key, ids: d.ids.filter((x): x is string => typeof x === 'string').slice(-MAX_IDS) };
  } catch {
    /* none yet, or broken: start the count again */
  }
  return { key: '', ids: [] };
}

export function saveWeek(file: string, week: { key: string; ids: string[] }): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(week));
  renameSync(tmp, file);
}

/** The sessions cheering now (finished in the last `CHEER_MS`). */
export function cheering(d: Partial<PartyData> | undefined, now: number): string[] {
  const out = new Set<string>();
  for (const e of d?.events ?? []) if (e && typeof e.id === 'string' && now - e.at >= 0 && now - e.at < CHEER_MS) out.add(e.id);
  return [...out];
}

/** Pizza: Friday from 3 pm, local, when this week's count reaches `threshold` (0: never). */
export function pizzaTime(d: Partial<PartyData> | undefined, threshold: number, now: number): boolean {
  if (!threshold || threshold <= 0) return false;
  const t = new Date(now);
  if (t.getDay() !== 5 || t.getHours() < 15) return false;
  return !!d?.week && d.week.key === weekKey(now) && d.week.count >= threshold;
}

export function demoParty(now: number): PartyData {
  return { events: [{ id: 'demo-scripts-0a44', at: now - 30_000, kind: 'done' }], week: { key: weekKey(now), count: 23 } };
}
