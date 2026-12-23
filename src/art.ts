/**
 * The office's pictures (assets/, made by scripts/prepare-art.py from the
 * generated art): an office for each day of the week, by day and by night,
 * the mask of the sky in its windows, and the sixteen people in their six
 * poses, a file each.
 *
 * They are decoded with the panel's canvas (`ctx.canvas.loadImage`) the
 * first time a frame asks for them: until they are there the widget paints
 * the office's dark bands only and asks to be painted again in half a
 * second (see `redraw`). Each thread or process that paints keeps its own,
 * and only what it paints now (see `Needs`): today's office, by day or by
 * night (both only while the light changes, at dawn and at dusk, or in a
 * dark storm), its sky, and the people in it. What it stops needing is let
 * go, so a quiet day holds one picture of 1920×462 (3.5 MB) and a few people
 * (240 KB each).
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
  /** `people[person][pose]`: where each sprite is in that person's file (people-NN.png). */
  people: Rect[][];
  /** `extra[person][pose - 6]`: the two poses of 0.2 (on the phone, sitting waiting), in people-NN-x.png. */
  extra: Rect[][];
}

export const ART = meta as unknown as ArtMeta;

/** The office of a day: Monday is `modern`… Sunday is `space`. */
export function styleOfDay(now: number): Style {
  const d = new Date(now).getDay();
  return STYLES[(d + 6) % 7]!;
}

/** What a frame needs decoded: one office, by day, by night or both, its sky mask, and these people. */
export interface Needs {
  style: Style;
  day: boolean;
  night: boolean;
  sky: boolean;
  people: readonly number[];
  /** People who need their extra poses (on the phone, sitting waiting). */
  extra?: readonly number[];
  /** More offices: a building's other floors (pixel art). */
  offices?: readonly Style[];
  /** What is seen from its roof (pixel art too). */
  views?: readonly string[];
  /** The high definition office: just these files (see hd.ts), nothing of the above. */
  files?: readonly string[];
}

/** Everything of one or more offices (tests and scripts that paint several days and lights). */
export const ALL_PEOPLE: readonly number[] = ART.people.map((_, i) => i);

const cache = new Map<string, Image | null>();
const pending = new Map<string, Promise<void>>();
let api: Pick<CanvasApi, 'loadImage'> | null = null;
/** Keep every picture once decoded (tests and scripts that paint several days). */
let keepAll = false;
/** When each person's picture was last asked for (people not seen for a while are let go). */
const lastUsed = new Map<number, number>();
/** People not painted for this long are let go. */
const PEOPLE_IDLE_MS = 30 * 60_000;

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
    // Not if it was let go meanwhile.
    if (pending.get(name) === mine) cache.set(name, img);
  })();
  p = mine;
  pending.set(name, p);
  return p;
}

function drop(name: string): void {
  cache.delete(name);
  pending.delete(name);
}

/** A picture if it is decoded; else starts decoding it and gives null for now. */
function get(name: string): Image | null {
  const img = cache.get(name);
  if (img !== undefined) return img;
  void load(name);
  return null;
}

const dayName = (style: Style) => `office-${style}-day.png`;
const nightName = (style: Style) => `office-${style}-night.png`;
const skyName = (style: Style) => `sky-${style}.png`;
const personName = (person: number) => `people-${String(person).padStart(2, '0')}.png`;
const extraName = (person: number) => `people-${String(person).padStart(2, '0')}-x.png`;

/** The names of the pictures these needs ask for. */
export function namesOf(n: Needs): string[] {
  if (n.files) return [...n.files];
  const offices = [n.style, ...(n.offices ?? [])];
  return [...offices.flatMap((s) => [...(n.day ? [dayName(s)] : []), ...(n.night ? [nightName(s)] : []), ...(n.sky && (s !== 'space' || !n.offices) ? [skyName(s)] : [])]), ...(n.views ?? []), ...n.people.map(personName), ...(n.extra ?? []).map(extraName)];
}

/** The pixel-art pictures and the high definition ones may be in use at once (a small screen and a bar): each asks for its own, and lets the other's go only when nothing has asked for them for a while. */
const isHd = (name: string) => name.startsWith('hd/');
const askedAt = { pixel: 0, hd: 0 };
const OTHER_IDLE_MS = 5 * 60_000;
/** When each high definition picture was last asked for: kept a while, as people come and go between poses, and another screen may show another office (each dropping the other's, neither would ever have its own decoded). */
const sheetUsed = new Map<string, number>();
const SHEET_IDLE_MS = 5 * 60_000;

/** Lets go of the offices' pictures these needs don't ask for, and of people not painted for a while. */
function keepOnly(n: Needs, now = Date.now()): void {
  for (const p of n.people) lastUsed.set(p, now);
  for (const p of n.extra ?? []) lastUsed.set(p, now);
  if (keepAll) return;
  const wanted = new Set(namesOf(n));
  const mine = n.files ? 'hd' : 'pixel', other = n.files ? 'pixel' : 'hd';
  askedAt[mine] = now;
  const leaveOther = now - askedAt[other] < OTHER_IDLE_MS;
  for (const name of n.files ?? []) sheetUsed.set(name, now);
  for (const key of [...cache.keys(), ...pending.keys()]) {
    if (wanted.has(key) || key.startsWith('deco-')) continue;
    if (isHd(key) !== !!n.files && leaveOther) continue;
    if (isHd(key)) {
      if (now - (sheetUsed.get(key) ?? 0) < SHEET_IDLE_MS) continue;
      sheetUsed.delete(key);
    }
    if (key.startsWith('people-')) {
      // people-NN.png and people-NN-x.png: let go with the person.
      const person = Number(key.slice(7, 9));
      if (now - (lastUsed.get(person) ?? 0) < PEOPLE_IDLE_MS) continue;
      lastUsed.delete(person);
    }
    drop(key);
  }
}

/** Whether a frame with these needs can be painted now (if not, starts decoding what is missing); lets go of the rest. */
export function artReady(n: Needs): boolean {
  keepOnly(n);
  let ok = true;
  for (const name of namesOf(n)) {
    if (cache.get(name) === undefined) {
      void load(name);
      ok = false;
    }
  }
  return ok;
}

/** Whether what a frame needs is decoded already: only looks, neither decodes nor lets go of anything. */
export function artHeld(n: Needs): boolean {
  return namesOf(n).every((name) => cache.get(name) !== undefined);
}

/**
 * Decodes what a frame needs and waits for it (`fetch`, an interlude's
 * `prepare`); given offices, all of each and every person, kept for good
 * (tests, scripts).
 */
export async function preloadArt(a: Pick<CanvasApi, 'loadImage'>, what: readonly Style[] | Needs): Promise<void> {
  api ??= a;
  if (Array.isArray(what)) {
    keepAll = true;
    for (const style of what as readonly Style[]) await Promise.all(namesOf({ style, day: true, night: true, sky: true, people: ALL_PEOPLE, extra: ALL_PEOPLE }).map(load));
    return;
  }
  const n = what as Needs;
  keepOnly(n);
  await Promise.all(namesOf(n).map(load));
}

export function officePicture(style: Style, when: 'day' | 'night'): Image | null {
  return get(when === 'day' ? dayName(style) : nightName(style));
}

/** A picture by its file (null while it is being decoded). */
export function pictureOf(name: string): Image | null {
  return get(name);
}

export function skyMask(style: Style): Image | null {
  return get(skyName(style));
}

/** One person's six poses (`ART.people[person]` says where each is). */
export function personPicture(person: number): Image | null {
  if (person < 0 || person >= ART.people.length) return null;
  return get(personName(person));
}

/** The first extra pose: 6 on the phone, 7 sitting and waiting (in people-NN-x.png). */
export const EXTRA_POSE = 6;

/** Where a person's pose is drawn from: its picture (null while decoding) and the rectangle in it. */
export function spriteOf(person: number, pose: number): { picture: Image | null; rect: Rect } | null {
  if (pose >= EXTRA_POSE) {
    const rect = ART.extra[person]?.[pose - EXTRA_POSE];
    return rect ? { picture: person >= 0 && person < ART.extra.length ? get(extraName(person)) : null, rect } : null;
  }
  const rect = ART.people[person]?.[pose];
  return rect ? { picture: personPicture(person), rect } : null;
}

/** The pictures decoded now (tests: what is held). */
export function heldPictures(): string[] {
  return [...cache.entries()].filter(([, v]) => v).map(([k]) => k).sort();
}

/** Forgets every picture and goes back to keeping only what is needed (tests). */
export function forgetPictures(): void {
  cache.clear();
  pending.clear();
  lastUsed.clear();
  sheetUsed.clear();
  askedAt.pixel = askedAt.hd = 0;
  keepAll = false;
}

/** The dated decorations' pictures (small, kept once decoded). */
export const DECO_PICTURES = ['tree', 'garland', 'pumpkins', 'pizza'] as const;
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
