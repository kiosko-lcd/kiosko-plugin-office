/**
 * The coffee pot is your AI allowance: the usage plugin's `usage/ccusage`
 * says how much of Claude's limit windows (a subscription's 5-hour block
 * and week) or of your spending caps (on the API) is gone. The pot empties
 * as it goes; near the limit someone at the coffee corner looks at it sadly;
 * past it, a "no coffee" sign. It fills again when the window renews.
 */
export const USAGE = 'usage/ccusage';

export interface CoffeeData {
  /** How much of the tightest limit is used, 0..1 (more: over it); null if the source says nothing usable. */
  used: number | null;
  /** When that window renews (epoch ms), if known. */
  resetsAt?: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The tightest of the usage plugin's limits: its limit windows (subscription) or its spend against caps (API). */
export function coffeeOf(v: unknown): CoffeeData | null {
  if (!isObj(v)) return null;
  let used: number | null = null;
  let resetsAt: number | undefined;
  if (Array.isArray(v.windows)) {
    for (const w of v.windows as unknown[]) {
      if (!isObj(w) || !fin(w.ratio)) continue;
      if (used === null || w.ratio > used) {
        used = w.ratio;
        resetsAt = fin(w.resetsAt) ? w.resetsAt : undefined;
      }
    }
  }
  if (Array.isArray(v.spend)) {
    for (const s of v.spend as unknown[]) {
      if (!isObj(s) || !fin(s.amount) || !fin(s.cap) || s.cap <= 0) continue;
      const r = s.amount / s.cap;
      if (used === null || r > used) {
        used = r;
        resetsAt = undefined;
      }
    }
  }
  if (used === null) return { used: null };
  return { used: Math.max(0, used), ...(resetsAt !== undefined ? { resetsAt } : {}) };
}

export interface Coffee {
  /** What is left in the pot, 0..1. */
  level: number;
  /** Near the limit: someone looks at it sadly. */
  low: boolean;
  /** Past it: a "no coffee" sign. */
  out: boolean;
}

/** The pot, from the data and the threshold (percent of the limit) where it is "nearly empty"; null: no pot to show. */
export function coffeePot(d: Partial<CoffeeData> | null | undefined, show: boolean, lowAtPct: number): Coffee | null {
  if (!show || !d || typeof d.used !== 'number') return null;
  const used = d.used;
  const out = used >= 1;
  return { level: Math.max(0, Math.min(1, 1 - used)), low: !out && used >= Math.min(0.99, Math.max(0.05, lowAtPct / 100)), out };
}

export function demoCoffee(now: number): CoffeeData {
  return { used: 0.42, resetsAt: now + 134 * 60_000 };
}
