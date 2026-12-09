/**
 * Who sits for each session, kept in the plugin's data folder so a session
 * keeps its person across restarts. Sessions not seen for a day are
 * forgotten.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Staff } from './people.ts';

const FORGET_MS = 24 * 3_600_000;

interface Stored {
  v: 1;
  sessions: Record<string, { p: number; seen: number }>;
}

export function loadStaff(file: string): Stored {
  try {
    const d = JSON.parse(readFileSync(file, 'utf8')) as Partial<Stored>;
    if (d && d.v === 1 && d.sessions && typeof d.sessions === 'object') return { v: 1, sessions: d.sessions };
  } catch {
    /* none yet, or unreadable: start again */
  }
  return { v: 1, sessions: {} };
}

/** What was kept, as `assignPeople` takes it. */
export function keptOf(stored: Stored): Staff {
  return Object.fromEntries(Object.entries(stored.sessions).filter(([, v]) => Number.isInteger(v?.p)).map(([k, v]) => [k, v.p]));
}

/** Notes today's choices and forgets the sessions gone for a day; writes only when something changed. */
export function saveStaff(file: string, stored: Stored, staff: Staff, now: number): void {
  let changed = false;
  const next: Stored = { v: 1, sessions: {} };
  for (const [id, v] of Object.entries(stored.sessions)) {
    if (staff[id] === undefined && now - v.seen > FORGET_MS) {
      changed = true;
      continue;
    }
    next.sessions[id] = v;
  }
  for (const [id, p] of Object.entries(staff)) {
    const old = next.sessions[id];
    // "Seen" is refreshed at most every ten minutes: no write on every read.
    if (!old || old.p !== p || now - old.seen > 10 * 60_000) {
      next.sessions[id] = { p, seen: now };
      changed = true;
    }
  }
  if (!changed) return;
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(next));
  renameSync(tmp, file);
}
