/**
 * Decorations by date, over whichever office it is: Christmas (a tree in
 * your glass office and a garland over the desks, 1 December to 6
 * January), Halloween (pumpkins, 25 October to 1 November) and New Year's
 * Eve (confetti and streamers, 31 December and 1 January, with the
 * Christmas ones). In the user's local dates.
 */
import type { DecoPicture } from './art.ts';

export type Season = 'christmas' | 'halloween' | 'newyear';
export type DecoMode = 'auto' | 'off' | Season;

/** The seasons of a day (none, one, or Christmas and New Year's Eve together). */
export function seasonsOf(now: number): Season[] {
  const d = new Date(now);
  const m = d.getMonth() + 1, day = d.getDate();
  const out: Season[] = [];
  if ((m === 12 && day >= 1) || (m === 1 && day <= 6)) out.push('christmas');
  if ((m === 12 && day === 31) || (m === 1 && day === 1)) out.push('newyear');
  if ((m === 10 && day >= 25) || (m === 11 && day === 1)) out.push('halloween');
  return out;
}

/** What the office wears: by date, none, or one season forced (the sample pictures). */
export function decorationsFor(mode: DecoMode | undefined, now: number): Season[] {
  if (mode === 'off') return [];
  if (mode === 'christmas' || mode === 'halloween') return [mode];
  // New Year's Eve forced: with the Christmas ones, as on the day.
  if (mode === 'newyear') return ['christmas', 'newyear'];
  return seasonsOf(now);
}

/** The pictures the seasons need (New Year's confetti is drawn, not a picture). */
export function picturesOf(seasons: readonly Season[]): DecoPicture[] {
  const out: DecoPicture[] = [];
  if (seasons.includes('christmas')) out.push('tree', 'garland');
  if (seasons.includes('halloween')) out.push('pumpkins');
  return out;
}

/**
 * Where they go, in the office picture: on the floor of your glass office,
 * left of its desk (clear of the door's queue, the desks and your name);
 * the garland under the ceiling, over the desks, above the labels' rows.
 */
export const DECO_AT = {
  tree: { x: 1662, floor: 384 },
  pumpkins: { x: 1650, floor: 386 },
  garland: { x0: 470, x1: 1130, y: 96 },
  confetti: { x0: 160, x1: 1300, y0: 92, y1: 300 },
} as const;
