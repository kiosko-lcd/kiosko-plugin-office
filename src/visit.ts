/**
 * The visit: the office full screen for a minute, now and then (an
 * interlude). The same office as the widget, with its people at work in a
 * loop: typing, the rain or the snow in the windows, the rack's lights, and
 * in a storm a flash of lightning now and then.
 *
 * Every frame is painted when it is asked for, from the scene of the moment
 * it started (only the clock moves on): nothing is kept but that.
 *
 * Lightning and WCAG 2.3.1 (three flashes): a strike is one flash (bright,
 * then fading over half a second), and strikes are at least six seconds
 * apart, so never more than one flash in any second.
 */
import type { Motion } from './scene.ts';

/** Frames per second: slow, so it costs little; enough for typing and rain. */
export const VISIT_FPS = 6;
/** How long a visit lasts, if its slot lets it (`maxSeconds`). */
export const VISIT_SECONDS = 60;
/** The work loop: typing, the rain and the snow are back where they were every 3 s. */
export const CYCLE_FRAMES = 3 * VISIT_FPS;
/** Frames of a strike (see `flashAt`: the flash is in its 3rd to 5th). */
export const STRIKE_FRAMES = 6;
/** Seconds between strikes, at least and at most. */
export const STRIKE_GAP = [6, 14] as const;

export interface VisitPlan {
  frames: number;
  /** Frames where a lightning strike starts. */
  strikes: number[];
  seed: number;
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A visit's frames, and its strikes when there is a storm in the windows (the same seed, the same visit). */
export function visitPlan(o: { storm: boolean; seed: number; fps?: number; seconds?: number }): VisitPlan {
  const fps = o.fps ?? VISIT_FPS;
  const frames = Math.max(1, Math.round((o.seconds ?? VISIT_SECONDS) * fps));
  const strikes: number[] = [];
  if (o.storm) {
    const r = rng(o.seed ^ 0x5eed);
    // The first after 2–5 s, then every 6–14 s.
    let at = Math.round((2 + r() * 3) * fps);
    while (at + STRIKE_FRAMES <= frames) {
      strikes.push(at);
      at += Math.round((STRIKE_GAP[0] + r() * (STRIKE_GAP[1] - STRIKE_GAP[0])) * fps);
    }
  }
  return { frames, strikes, seed: o.seed };
}

/** What moves in frame `i`: the work loop, or a strike of lightning over it. */
export function visitMotion(plan: VisitPlan, i: number): Motion {
  // Never 0 or 1: those are the still picture (no typing, no rack lights).
  const t = ((i % CYCLE_FRAMES) + 0.5) / CYCLE_FRAMES;
  const strike = plan.strikes.find((s) => i >= s && i < s + STRIKE_FRAMES);
  if (strike !== undefined) return { kind: 'storm', t, i: i - strike, seed: (plan.seed + strike * 7919) >>> 0 };
  return { kind: 'work', t, i, seed: plan.seed };
}
