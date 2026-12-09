/**
 * The office's pictures (assets/, made by scripts/prepare-art.py from the
 * generated art): an office for each day of the week, by day and by night,
 * the mask of the sky in its windows, and the sixteen people in their six
 * poses.
 *
 * They are decoded in the background with the panel's canvas
 * (`ctx.canvas.loadImage`) the first time a frame asks for them: until they
 * are there the widget paints the office's dark bands only and asks to be
 * painted again in half a second (see `redraw`). Each thread that paints
 * keeps its own: one office (two pictures of 1920×462) and the people,
 * about 8 MB; another day's office replaces it.
 */
import { readFileSync } from 'node:fs';
import type { CanvasApi, Image } from '@kiosko/sdk';
import meta from '../assets/art.json' with { type: 'json' };

/** The offices, Monday to Sunday. */
export const STYLES = ['modern', 'nordic', 'loft', 'retro', 'tropical', 'cabin', 'space'] as const;
export type Style = (typeof STYLES)[number];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ArtMeta {
  width: number;
  height: number;
  offices: Record<Style, { band: [string, string]; sky: Rect }>;
  /** `people[person][pose]`: where each sprite is in people.png. */
  people: Rect[][];
}

export const ART = meta as unknown as ArtMeta;

/** The office of a day: Monday is `modern`… Sunday is `space`. */
export function styleOfDay(now: number): Style {
  const d = new Date(now).getDay();
  return STYLES[(d + 6) % 7]!;
}

const cache = new Map<string, Image | null>();
const pending = new Map<string, Promise<void>>();
let current: Style | null = null;
let api: Pick<CanvasApi, 'loadImage'> | null = null;
/** Keep every office once loaded (tests and scripts that paint several days). */
let keepAll = false;

/** The canvas the pictures are decoded with (the panel's, `ctx.canvas`). */
export function useArtCanvas(a: Pick<CanvasApi, 'loadImage'>): void {
  api = a;
}

function load(name: string): Promise<void> {
  let p = pending.get(name);
  if (p) return p;
  const a = api;
  if (!a) return Promise.resolve();
  let mine: Promise<void> | undefined = undefined;
  mine = (async () => {
    let img: Image | null = null;
    try {
      const i = await a.loadImage(readFileSync(new URL(`../assets/${name}`, import.meta.url)));
      img = i.width > 0 ? i : null;
    } catch {
      img = null;
    }
    // Not if another day's office took its place meanwhile.
    if (pending.get(name) === mine) cache.set(name, img);
  })();
  p = mine;
  pending.set(name, p);
  return p;
}

/** A picture if it is decoded; else starts decoding it and gives null for now. */
function get(name: string): Image | null {
  const img = cache.get(name);
  if (img !== undefined) return img;
  void load(name);
  return null;
}

/** Keeps the pictures of one office only: another day's drops the last one. */
function use(style: Style): void {
  if (current === style || keepAll) return;
  for (const key of [...cache.keys()]) if (current && key.includes(`-${current}`)) cache.delete(key), pending.delete(key);
  current = style;
}

const names = (style: Style) => [`office-${style}-day.png`, `office-${style}-night.png`, `sky-${style}.png`, 'people.png'];

/** Whether a frame of this office can be painted now (and if not, starts decoding what it needs). */
export function artReady(style: Style): boolean {
  use(style);
  let ok = true;
  for (const n of names(style)) {
    if (cache.get(n) === undefined) {
      void load(n);
      ok = false;
    }
  }
  return ok;
}

/** Decodes an office's pictures (or every office's) and waits for them: tests, scripts, `fetch`. */
export async function preloadArt(a: Pick<CanvasApi, 'loadImage'>, styles: readonly Style[]): Promise<void> {
  api ??= a;
  if (styles.length > 1) keepAll = true;
  for (const style of styles) {
    use(style);
    await Promise.all(names(style).map(load));
  }
}

export function officePicture(style: Style, when: 'day' | 'night'): Image | null {
  use(style);
  return get(`office-${style}-${when}.png`);
}

export function skyMask(style: Style): Image | null {
  use(style);
  return get(`sky-${style}.png`);
}

export function peoplePicture(): Image | null {
  return get('people.png');
}

/** The dated decorations' pictures (small, kept once decoded). */
export const DECO_PICTURES = ['tree', 'garland', 'pumpkins'] as const;
export type DecoPicture = (typeof DECO_PICTURES)[number];

export function decoPicture(name: DecoPicture): Image | null {
  return get(`deco-${name}.png`);
}

/** Whether these decorations can be painted now (and if not, starts decoding them). */
export function decoReady(list: readonly DecoPicture[]): boolean {
  let ok = true;
  for (const n of list) if (cache.get(`deco-${n}.png`) === undefined) void load(`deco-${n}.png`), (ok = false);
  return ok;
}

/** Decodes the decorations and waits for them. */
export async function preloadDeco(a: Pick<CanvasApi, 'loadImage'>, list: readonly DecoPicture[] = DECO_PICTURES): Promise<void> {
  api ??= a;
  await Promise.all(list.map((n) => load(`deco-${n}.png`)));
}
