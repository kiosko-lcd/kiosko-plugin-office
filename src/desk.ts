/**
 * What a session's desk shows besides its person: interns for its
 * subagents, a stack of papers for the tokens it spent and empty cups for
 * what it cost, in steps (a few pixels, readable from afar, no text). Only
 * what the sessions' source gives: nothing for a kind of agent that says
 * nothing about it.
 */
import type { SessionView } from './types.ts';

/** At most this many interns by a desk; the rest, a "+N". */
export const MAX_INTERNS = 3;

/** Subagents at work for a session (0 if the source doesn't say). */
export function subagentsOf(s: Pick<SessionView, 'subagents'>): number {
  const v = s.subagents;
  const n = Array.isArray(v) ? v.length : typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
  return Math.max(0, n);
}

/** Token steps: a sheet from the first token, then at 100 k, 500 k, 2 M and 10 M. */
export const TOKEN_STEPS = [1, 100_000, 500_000, 2_000_000, 10_000_000] as const;
/** Cup steps, in US dollars: one from the first cent, then at 1, 5 and 20. */
export const COST_STEPS = [0.01, 1, 5, 20] as const;

function stepOf(v: unknown, steps: readonly number[]): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return 0;
  let n = 0;
  for (const s of steps) if (v >= s) n++;
  return n;
}

/** How high the paper stack is (0: none, or nothing known). */
export function paperStep(s: Pick<SessionView, 'tokens'>): number {
  return stepOf(s.tokens, TOKEN_STEPS);
}

/** How many empty cups (0: none, or nothing known). */
export function cupStep(s: Pick<SessionView, 'cost'>): number {
  return stepOf(s.cost, COST_STEPS);
}
