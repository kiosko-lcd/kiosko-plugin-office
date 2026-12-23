/**
 * The building: how the office fills a screen of any shape.
 *
 *   a bar (1920×462)          one floor, the whole office, as always
 *   a monitor (Full HD, 4K)   the whole office as many times as it fits, one
 *                             floor over another, each its own world; what is
 *                             left over is the roof with its sky, and the street
 *   square, or upright        too narrow for the office's length: each floor is
 *                             a stretch of it, the coffee corner on the top one
 *                             and your door on the ground one
 *   very small (320×240)      only the part by your door, the queue as a list
 *
 * Floors are counted from the ground (0): your door is always there. What a
 * floor doesn't show whole (a desk cut by the screen's edge) isn't used.
 */
import { COFFEE, DOOR, DOOR_HD, SEATS, SEATS_HD, WORLD, type FloorSpots } from './layout.ts';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** From the office picture to the panel: `panel = o + world * s`. */
export interface Transform {
  s: number;
  ox: number;
  oy: number;
  /** The small view: the part by your door, the queue as a list. */
  door: boolean;
}

export interface Floor {
  /** 0 the ground floor. */
  up: number;
  /** Where it is on the panel. */
  box: Box;
  tr: Transform;
  /** The stretch of the office it shows (office x). */
  x0: number;
  x1: number;
}

export interface Building {
  /** From the ground up. */
  floors: Floor[];
  /** Over the top floor and under the ground one, when there is room to spare. */
  roof: Box | null;
  street: Box | null;
  /** The small view. */
  door: boolean;
  /** Every floor is the same office, a stretch each (else each floor is a whole one). */
  stretches: boolean;
}

/** Where your door is, for the small view. */
const DOOR_FOCUS = 1560;
/** The part of the office the small view needs, at least: the window and your glass office. */
const DOOR_SPAN = 590;
/** Smaller than this, people are too small to tell: no more floors, and no stretches. */
const MIN_FLOORS = 0.5;
const MIN_STRETCH = 0.45;
/** A building of whole offices, unless this much of the screen would be left over. */
const MAX_SPARE = 0.45;
const MAX_FLOORS = 3;

/** Wide enough for the whole office on one floor? */
const wide = (b: Box) => b.w >= 480 && b.w / b.h >= 2;

/** How the office fills a tile. */
export function buildingFor(box: Box): Building {
  const whole = Math.min(box.w / WORLD.w, box.h / WORLD.h);
  const n = whole >= MIN_FLOORS ? Math.max(1, Math.min(MAX_FLOORS, Math.floor((box.h / (WORLD.h * whole)) * 1.005))) : 1;
  const spare = 1 - (n * WORLD.h * whole) / box.h;
  if (wide(box) || (whole >= MIN_FLOORS && spare <= MAX_SPARE)) return offices(box, whole, n);
  // Stretches: as few as cover the office's length, as tall as the tile lets them.
  const rows = Math.max(2, Math.min(6, Math.ceil(Math.sqrt(((WORLD.w / WORLD.h) * box.h * 0.95) / box.w))));
  const s = box.h / (rows * WORLD.h);
  if (s >= MIN_STRETCH && box.w / s <= WORLD.w) return stretches(box, s, rows);
  return smallView(box);
}

function offices(box: Box, s: number, n: number): Building {
  const fh = WORLD.h * s, left = box.h - fh * n;
  const ox = Math.round(box.x + (box.w - WORLD.w * s) / 2);
  // A sliver to spare: in the middle, as in any bar. More: a roof and, if there is enough, a street.
  const open = left >= 34 * s && box.w <= WORLD.w * s + 1;
  const street = !open ? 0 : left >= 100 * s ? Math.round(Math.min(left * 0.26, 96 * s)) : 0;
  const top = open ? box.y + left - street : box.y + left / 2;
  const floors: Floor[] = [];
  for (let up = 0; up < n; up++) {
    const y0 = Math.round(top + (n - 1 - up) * fh), y1 = Math.round(top + (n - up) * fh);
    // A single floor paints on the whole tile, for its bands.
    const fb = open || n > 1 ? { x: box.x, y: y0, w: box.w, h: y1 - y0 } : box;
    floors.push({ up, box: fb, tr: { s, ox, oy: y0, door: false }, x0: 0, x1: WORLD.w });
  }
  const roofH = Math.round(top) - box.y, streetY = Math.round(top + n * fh);
  return {
    floors, door: false, stretches: false,
    roof: open ? { x: box.x, y: box.y, w: box.w, h: roofH } : null,
    street: street ? { x: box.x, y: streetY, w: box.w, h: box.y + box.h - streetY } : null,
  };
}

function stretches(box: Box, s: number, rows: number): Building {
  const span = box.w / s;
  const floors = Array.from({ length: rows }, (_, up): Floor => {
    const r = rows - 1 - up, y0 = Math.round(box.y + (r * box.h) / rows), y1 = Math.round(box.y + ((r + 1) * box.h) / rows);
    const x0 = (r * (WORLD.w - span)) / (rows - 1);
    return { up, box: { x: box.x, y: y0, w: box.w, h: y1 - y0 }, tr: { s, ox: Math.round(box.x - x0 * s), oy: y0, door: false }, x0, x1: x0 + span };
  });
  return { floors, roof: null, street: null, door: false, stretches: true };
}

function smallView(box: Box): Building {
  const s = Math.max(box.h / WORLD.h, box.w / DOOR_SPAN);
  const vw = box.w / s;
  const x0 = Math.max(0, Math.min(WORLD.w - vw, DOOR_FOCUS - vw * 0.55));
  const vh = box.h / s;
  // Taller than the picture's share: keep the floor in, crop the ceiling.
  const y0 = Math.max(0, Math.min(WORLD.h - vh, (WORLD.h - vh) * 0.75));
  const tr = { s, ox: Math.round(box.x - x0 * s), oy: Math.round(box.y - y0 * s), door: true };
  return { floors: [{ up: 0, box, tr, x0, x1: x0 + vw }], roof: null, street: null, door: true, stretches: false };
}

/** Half a person, and a desk's reach from its chair (office pixels). */
const HALF = 38, DESK = 62;

/** The places to be on each floor (undefined: a single whole office, or the small view, that keeps everyone). */
export function spotsOf(b: Building, hd: boolean): FloorSpots[] | undefined {
  if (b.door || b.floors.length < 2) return undefined;
  const seats = hd ? SEATS_HD : SEATS, door = hd ? DOOR_HD : DOOR;
  const queued = new Set<number>();
  return b.floors.map((f) => {
    const sees = (lo: number, hi: number) => lo >= f.x0 && hi <= f.x1;
    // The queue goes on in the stretch of the floor above; in a building of offices, only at yours.
    const queue = door.map((_, i) => i).filter((i) => (f.up === 0 || b.stretches) && !queued.has(i) && sees(door[i]! - HALF, door[i]! + HALF));
    queue.forEach((i) => queued.add(i));
    return {
      seats: seats.map((_, i) => i).filter((i) => (hd && i === 7 ? sees(seats[i]! - DESK, seats[i]! + HALF) : sees(seats[i]! - HALF, seats[i]! + DESK))),
      queue,
      coffee: COFFEE.map((_, i) => i).filter((i) => sees(COFFEE[i]! - HALF, COFFEE[i]! + HALF)),
    };
  });
}
