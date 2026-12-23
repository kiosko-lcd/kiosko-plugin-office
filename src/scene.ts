/**
 * Paints the office: the picture of the day's office (by day, by night, or
 * in between as the sun goes), the sky in its windows with the weather, the
 * people where the layout puts them, their labels, your name on the glass
 * office and, after a tap, one session's card.
 *
 * Wide tiles show the whole office, scaled to fit (the bar of 1920×462 at
 * one to one); narrow or small ones (an ESP32's 172×320, a 320×240) show
 * the part by your door, with the queue as a list.
 *
 * What doesn't change from one frame to the next (the office in its light,
 * the sky and its clouds) is composed once per tile size, on a canvas of the
 * tile's size that is painted over when the light or the weather change; a
 * frame then paints that, the rain or snow, the people and the labels.
 */
import type { Canvas, Formatters, Graphics, Image, Localized, PluralForms, Theme } from '@kiosko/sdk';
import type * as Kit from '@loksly/lcd-canvas-kit';
import { lookOf, type AgentSetting } from './agents.ts';
import { ART, decoPicture, officePicture, skyMask, spriteOf, STYLES, type Needs, type Rect, type Style } from './art.ts';
import { buildingFor, spotsOf, type Box, type Building, type Floor, type Transform } from './building.ts';
import type { Coffee } from './coffee.ts';
import type { YouState } from './home.ts';
import type { RackState } from './rack.ts';
import { DECO_AT, picturesOf, type Season } from './deco.ts';
import type { DecoPicture } from './art.ts';
import { cupStep, paperStep } from './desk.ts';
import { createCanvas } from './canvas.ts';
import { hashString } from './hash.ts';
import { hdFigures, hdLabelRect, hdNeeds, hdRect, isFine, keepTiles, moodOf, paintHd } from './hd.ts';
import { forgetRoofs, paintRoof, paintStreet, roofFiles } from './roof.ts';
import { BOSS, claims, COFFEE, EXIT, GLASS, GLASS_DOOR, internsMoreAt, FLOOR, INTERN_FLOOR, INTERN_SCALE, OVERFLOW_AT, PIZZA_AT, PLATE, POSE, POT, RACK, SEATS, SITTING, WORLD, placeLabels, type Activity, type Actor, type Layout, type Place, type Pose } from './layout.ts';
import { mix, skyColors } from './light.ts';
import type { SessionView } from './types.ts';
import type { Sky } from './weather.ts';
import { ACTIVITY, AT_WORK, WORDS } from './words.ts';

export type GraphicsMode = 'pixel' | 'hd';
export type LabelMode = 'agent' | 'branch' | 'state' | 'none';

export interface Light {
  /** 0 the daytime picture … 1 the night one. */
  night: number;
  /** 0..1, the warm tint of sunrise and sunset. */
  warmth: number;
  /** The sun's height, degrees: the sky's colour. */
  elevation: number;
}

/** Someone who left the office, walking out in a `walk` animation. */
export interface Leaver {
  id: string;
  x: number;
  pose: Pose;
  person: number;
  /** The building's floor it was on (none: the ground one). */
  floor?: number;
  /** An intern: smaller, and back to its desk (`to`) rather than out of the door. */
  intern?: boolean;
  to?: number;
}

export type Motion =
  | { kind: 'work'; t: number; i: number; seed?: number }
  | { kind: 'party'; t: number; i: number }
  | { kind: 'storm'; t: number; i: number; seed: number }
  | { kind: 'walk'; t: number; from: Record<string, From>; gone: Leaver[] };

/** Where someone was before a walk. */
export interface From {
  x: number;
  pose: Pose;
  place: Place;
  floor?: number;
}

export interface SceneInput {
  layout: Layout;
  /** Everyone at your door, longest waiting first, also the ones that don't fit. */
  queue: { session: SessionView; activity: Activity }[];
  style: Style;
  light: Light;
  sky: Sky;
  /** Paint the sky (weather, the sun's colours); off: the picture's own. */
  paintSky: boolean;
  labels: LabelMode;
  /** The name on your glass office. */
  youName: string;
  agents: readonly AgentSetting[];
  branches: Record<string, string>;
  /** The set of bricks each session finished while it waited: on its desk, in high definition. */
  builds?: Record<string, string>;
  now: number;
  theme: Theme;
  kit: typeof Kit;
  t: (text: Localized) => string;
  plural: (n: number, forms: Record<string, PluralForms>) => string;
  fmt: Formatters;
  motion?: Motion;
  /** The session a tap chose to show. */
  view?: { id: string };
  /** Sessions in the office that are at work (for the small view's "3 at work"). */
  working: number;
  /** Papers for tokens and cups for cost on the desks (when the source gives them). */
  deskStuff: boolean;
  /** Today's decorations. */
  seasons: readonly Season[];
  /** You in your glass office (null: not shown): at your desk, on the phone, or out (the room dark). */
  you?: { state: YouState; person: number; since?: number } | null;
  /** The rack's lights: your pipelines, or the old blinking (`decor`) when nothing says. */
  rack?: RackState;
  /** The coffee pot: your AI allowance (null: not shown). */
  coffee?: Coffee | null;
  /** Sessions cheering now (confetti over them). */
  cheer?: readonly string[];
  /** Friday's pizza on the meeting table. */
  pizza?: boolean;
  /** Pixel art (the default: the cheapest to paint), or the high definition office (see hd.ts). */
  graphics?: GraphicsMode;
  /** Each floor of a building another world: the week's, from today's up. */
  mixed?: boolean;
  /** Large enough for the high definition pictures of twice the size. */
  fine?: boolean;
  /** The floor being painted (see `onFloor`): where its layers are kept, what it shows of the office, and whether the cat is on it. */
  floor?: { key: string; x0: number; x1: number; cat: boolean };
}

// ---------- Geometry ----------

export type { Box, Transform } from './building.ts';

/** Every floor's transform is in its building (see building.ts); this is the ground one's. */
export function transformFor(box: Box): Transform {
  return buildingFor(box).floors[0]!.tr;
}

/** Where a person's sprite is on the panel. */
export function spriteRect(tr: Transform, person: number, pose: number, x: number, lift = 0, intern = false): Rect {
  const r = spriteOf(person, pose)?.rect ?? ART.people[0]![0]!;
  const k = intern ? INTERN_SCALE : 1;
  const w = r.w * tr.s * k, h = r.h * tr.s * k;
  const feet = FLOOR + (intern ? INTERN_FLOOR : 0) - lift;
  return { x: Math.round(tr.ox + x * tr.s - w / 2), y: Math.round(tr.oy + feet * tr.s - h), w: Math.round(w), h: Math.round(h) };
}

// ---------- Helpers ----------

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

/** `#rrggbb` with an alpha; anything else as it is. */
export function alpha(color: string, a: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRect(g: Graphics, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

/** Label text size for a scale: 17 px on the 1920 bar, never under 10. */
export function labelSize(s: number): number {
  return Math.max(10, Math.round(17 * Math.pow(s, 0.6)));
}

// ---------- The office in its light (kept) ----------

interface Kept {
  key: string;
  canvas: Canvas;
}
/** The office composed at a tile's size, by size (`w×h`), the last used last. */
const bases = new Map<string, Kept>();
/** Tiles kept, each with its floors: a bar and a small screen, say (an interlude plays at its screen's size, the same as its page's). */
const MAX_BASES = 2;
/** Sizes whose last frame lacked a picture still being decoded (see `paintedWhole`). */
const lacking = new Set<string>();

/** The light's steps the office is composed at: 24 between day and night. */
export const nightStep = (night: number) => Math.round(night * 24) / 24;

function skyKey(input: Pick<SceneInput, 'paintSky' | 'style' | 'sky' | 'light'>): string {
  if (!input.paintSky || input.style === 'space') return 'picture';
  const k = input.sky;
  return `${Math.round(input.light.elevation)}|${k.kind}|${Math.round(k.clouds * 10)}|${Math.round(k.fog * 10)}`;
}

/** What the composed office depends on: the office, the light's step, the warmth, the sky. */
function baseKey(input: Pick<SceneInput, 'paintSky' | 'style' | 'sky' | 'light'>): string {
  return `${input.style}|${nightStep(input.light.night)}|${Math.round(input.light.warmth * 12) / 12}|${skyKey(input)}`;
}

const sizeOf = (box: Pick<Box, 'w' | 'h'>) => `${Math.max(1, Math.round(box.w))}x${Math.max(1, Math.round(box.h))}`;

export type NeedsInput = Pick<SceneInput, 'style' | 'light' | 'paintSky' | 'layout' | 'sky' | 'now' | 'graphics' | 'mixed' | 'fine'> & { motion?: Motion | undefined; you?: SceneInput['you'] };

/**
 * The pictures a frame needs decoded: the office by day, by night or both
 * (only while the light goes, at dawn and dusk, or in a dark storm), its
 * sky's mask, the people in it. Kept while needed: decoding them again each
 * time the light changes a step would cost little time but leave the
 * process' memory more scattered than keeping them.
 */
export function needsOf(input: NeedsInput, box?: Box): Needs {
  const b = box ? buildingFor(box) : null;
  if (b) input = { ...input, fine: isFine(b.floors[0]!.tr.s) };
  if (!b || (b.floors.length < 2 && !b.roof)) return floorNeeds(input);
  // Every floor's, and what is seen from the roof.
  const top = { ...input, style: styleAt(input, b, b.floors.length - 1) };
  return mergeNeeds([...b.floors.map((f) => floorNeeds(onFloor(input, b, f))), ...(b.roof ? [{ style: top.style, day: false, night: false, sky: false, people: [], files: roofFiles(top) }] : [])], input.graphics === 'hd');
}

/** What several pictures need, together. */
export function mergeNeeds(list: readonly Needs[], hd: boolean): Needs {
  const files = [...new Set(list.flatMap((n) => n.files ?? []))];
  const first = list[0]!;
  if (hd) return { ...first, files };
  const sorted = (x: readonly number[]) => [...new Set(x)].sort((a, b) => a - b);
  const extra = sorted(list.flatMap((n) => n.extra ?? [])), offices = [...new Set(list.filter((n) => n.day || n.night).map((n) => n.style))].slice(1);
  return { ...first, sky: list.some((n) => n.sky), people: sorted(list.flatMap((n) => n.people)), ...(extra.length ? { extra } : {}), ...(offices.length ? { offices } : {}), ...(files.length ? { views: files } : {}) };
}

/** The world of a floor: today's on yours; over it, when the office changes with the day, the days to come. */
function styleAt(input: Pick<SceneInput, 'style' | 'mixed'>, b: Building, up: number): Style {
  return input.mixed && !b.stretches ? STYLES[(STYLES.indexOf(input.style) + up) % STYLES.length]! : input.style;
}

/**
 * The scene of one floor: who is on it and what happens there. Who changes
 * floors goes out of one by its door and comes in by the other's.
 */
function onFloor<T extends NeedsInput & Partial<SceneInput>>(input: T, b: Building, f: Floor): T {
  const here = (x: { floor?: number }) => (x.floor ?? 0) === f.up;
  const layout = input.layout, style = styleAt(input, b, f.up);
  let motion = input.motion;
  if (motion?.kind === 'walk') {
    const from = Object.fromEntries(Object.entries(motion.from).filter(([, p]) => here(p)));
    const stay = new Set(layout.actors.filter(here).map((a) => a.id));
    const left = layout.actors.filter((a) => !stay.has(a.id) && from[a.id]).map((a): Leaver => ({ id: a.id, x: from[a.id]!.x, pose: from[a.id]!.pose, person: a.person, floor: f.up }));
    motion = { ...motion, from, gone: [...motion.gone.filter(here), ...left] };
  } else if (motion?.kind === 'storm' && style === 'space') motion = { kind: 'work', t: motion.t, i: motion.i };
  // "+N" once: by your door, and on the lowest floor that has the place.
  const lowest = (has: (x0: number, x1: number) => boolean) => b.floors.find((q) => has(q.x0, q.x1))?.up === f.up;
  const overflow = { door: f.up === 0 ? layout.overflow.door : 0, desk: lowest((x0, x1) => x0 < 900 && x1 > 900) ? layout.overflow.desk : 0, coffee: lowest((x0) => x0 < COFFEE[0]) ? layout.overflow.coffee : 0 };
  const tile = b.floors.length > 1 ? `#${f.up}` : '';
  const quarter = Math.floor(input.now / (15 * 60_000));
  return {
    ...input, style, ...(motion ? { motion } : {}),
    layout: { ...layout, actors: layout.actors.filter(here), interns: layout.interns.filter(here), overflow },
    // Your office is on the ground floor; upstairs, nobody is in.
    ...(f.up > 0 ? { you: null, pizza: false } : {}),
    floor: { key: tile, x0: f.x0, x1: f.x1, cat: hashString(`floor:${quarter}`) % b.floors.length === f.up },
  };
}

function floorNeeds(input: NeedsInput): Needs {
  if (input.graphics === 'hd') return hdNeeds(input);
  const night = nightStep(input.light.night);
  const people = new Set<number>();
  const extra = new Set<number>();
  const add = (person: number, pose: number) => (pose >= POSE.phone ? extra : people).add(person);
  for (const a of input.layout.actors) add(a.person, a.pose);
  for (const i of input.layout.interns) people.add(i.person);
  if (input.motion?.kind === 'walk') {
    for (const g of input.motion.gone) add(g.person, g.pose);
    // On the way, a person stands as it was: those who were sitting waiting need that pose too.
    for (const a of input.layout.actors) {
      const f = input.motion.from[a.id];
      if (f) add(a.person, f.pose);
    }
  }
  const you = input.you;
  if (you && you.state !== 'out') add(you.person, youPose(you.state));
  const sort = (x: Set<number>) => [...x].sort((a, b) => a - b);
  return { style: input.style, day: night < 1, night: night > 0, sky: input.paintSky && input.style !== 'space', people: sort(people), ...(extra.size ? { extra: sort(extra) } : {}) };
}

/** Your pose: at your desk (typing), or on the phone. */
const youPose = (state: YouState): Pose => (state === 'call' ? POSE.phone : POSE.typing);

/** Whether the last frame of every size had all its pictures (else it is painted again soon: see the widget's `redraw`). */
export function paintedWhole(): boolean {
  return lacking.size === 0;
}

/**
 * The office lit, with its sky, as the tile shows it (the part of it in the
 * tile, on a canvas of the tile's size): composed once per light, weather
 * and size, on the same canvas each time for a size. While the pictures for
 * a new light are being decoded, the one composed before (a step of light
 * behind) stands in.
 */
function baseFor(input: SceneInput, box: Box, tr: Transform): { canvas: Canvas; stale: boolean } | null {
  const w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h));
  const night = nightStep(input.light.night);
  const warmth = Math.round(input.light.warmth * 12) / 12;
  const size = input.floor?.key ?? `${w}x${h}`;
  const key = baseKey(input);
  const kept = bases.get(size);
  if (kept) {
    bases.delete(size);
    bases.set(size, kept);
    if (kept.key === key) return { canvas: kept.canvas, stale: false };
  }
  const day = night < 1 ? officePicture(input.style, 'day') : null;
  const dark = night > 0 ? officePicture(input.style, 'night') : null;
  const mask = skyKey(input) !== 'picture' ? skyMask(input.style) : null;
  if ((night < 1 && !day) || (night > 0 && !dark) || (skyKey(input) !== 'picture' && !mask)) return kept && kept.key.startsWith(`${input.style}|`) ? { canvas: kept.canvas, stale: true } : null;
  let k = kept;
  if (!k || k.canvas.width !== w || k.canvas.height !== h) {
    k = { key: '', canvas: createCanvas(w, h) };
    bases.set(size, k);
    keepTiles(bases, MAX_BASES);
  }
  const g = k.canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, w, h);
  const x = tr.ox - box.x, y = tr.oy - box.y;
  const dw = Math.max(1, Math.round(WORLD.w * tr.s)), dh = Math.max(1, Math.round(WORLD.h * tr.s));
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  if (day) g.drawImage(day, x, y, dw, dh);
  if (dark) {
    g.globalAlpha = night;
    g.drawImage(dark, x, y, dw, dh);
    g.globalAlpha = 1;
  }
  if (warmth > 0) {
    g.globalCompositeOperation = 'overlay';
    g.fillStyle = `rgba(255,140,60,${(0.32 * warmth).toFixed(3)})`;
    g.fillRect(x, y, dw, dh);
    g.globalCompositeOperation = 'source-over';
  }
  if (skyKey(input) !== 'picture') paintSky(g, input, tr.s, { x, y });
  k.key = key;
  return { canvas: k.canvas, stale: false };
}

/** The sky's box on the panel picture at scale `s`. */
function skyBox(style: Style, s: number): Rect {
  const b = ART.offices[style].sky;
  return { x: Math.floor(b.x * s), y: Math.floor(b.y * s), w: Math.max(1, Math.ceil(b.w * s)), h: Math.max(1, Math.ceil(b.h * s)) };
}

/** The sky's shape in its mask, as rectangles (mask pixels), found once per office. */
const windowsOf = new Map<Style, Rect[]>();

/** Rows of the mask's sky pixels joined into rectangles (runs that go on unchanged from one row to the next). */
export function maskRects(alphaAt: (x: number, y: number) => number, w: number, h: number): Rect[] {
  const rects: Rect[] = [];
  let open = new Map<string, Rect>();
  for (let y = 0; y <= h; y++) {
    const next = new Map<string, Rect>();
    for (let x = 0; y < h && x < w; ) {
      if (alphaAt(x, y) < 128) {
        x++;
        continue;
      }
      const x0 = x;
      while (x < w && alphaAt(x, y) >= 128) x++;
      const key = `${x0}:${x}`;
      const r = open.get(key);
      if (r) {
        r.h++;
        next.set(key, r);
        open.delete(key);
      } else next.set(key, { x: x0, y, w: x - x0, h: 1 });
    }
    rects.push(...open.values());
    open = next;
  }
  return rects;
}

function windowRects(style: Style): Rect[] | null {
  const hit = windowsOf.get(style);
  if (hit) return hit;
  const mask = skyMask(style);
  if (!mask) return null;
  const c = createCanvas(mask.width, mask.height);
  const g = c.getContext('2d');
  g.drawImage(mask, 0, 0);
  const px = g.getImageData(0, 0, mask.width, mask.height).data;
  const rects = maskRects((x, y) => px[(y * mask.width + x) * 4 + 3]!, mask.width, mask.height);
  windowsOf.set(style, rects);
  return rects;
}

/**
 * Paints `draw` (in the sky's box, from its top left) only where the sky
 * shows through the windows: clipped to them, straight on `g` (no layer of
 * its own: a canvas painted on another each frame leaves copies behind).
 */
function throughWindows(g: Graphics, style: Style, s: number, at: { x: number; y: number }, draw: (sg: Graphics, b: Rect) => void): void {
  const rects = windowRects(style);
  if (!rects) return;
  const sky = ART.offices[style].sky;
  const b = skyBox(style, s);
  const X = at.x + sky.x * s, Y = at.y + sky.y * s;
  g.save();
  g.beginPath();
  for (const r of rects) g.rect(X + r.x * s, Y + r.y * s, r.w * s, r.h * s);
  g.clip();
  g.translate(at.x + b.x, at.y + b.y);
  draw(g, b);
  g.restore();
}

/** The sky: its colours by the sun, clouds by the weather, fog, a few stars on a clear night. */
function paintSky(g: Graphics, input: SceneInput, s: number, at: { x: number; y: number }): void {
  const { sky, light, style } = input;
  throughWindows(g, style, s, at, (sg, b) => {
    const [top, bottom] = skyColors(light.elevation, sky.clouds);
    const grad = sg.createLinearGradient(0, 0, 0, b.h);
    grad.addColorStop(0, top);
    grad.addColorStop(1, bottom);
    sg.fillStyle = grad;
    sg.fillRect(0, 0, b.w, b.h);
    const r = rng(hashString(style) ^ 0x51ed);
    if (sky.clouds < 0.35 && light.night > 0.7) {
      sg.fillStyle = 'rgba(235,240,255,0.85)';
      for (let i = 0; i < 26; i++) {
        const sz = r() < 0.2 ? 2 : 1;
        sg.fillRect(Math.floor(r() * b.w), Math.floor(r() * b.h * 0.7), sz, sz);
      }
    }
    if (sky.clouds > 0) {
      // Darker the wetter, and with the night.
      const wet = Math.max(sky.rain, sky.snow * 0.6, sky.storm ? 1 : 0);
      const lit = mix(mix('#f4f6f9', '#8d96a6', wet), mix('#3d4556', '#1d222c', wet), light.night);
      const n = Math.round(3 + sky.clouds * 14);
      for (let i = 0; i < n; i++) {
        const cx = r() * b.w, cy = (0.1 + r() * 0.55) * b.h;
        const rw = (0.12 + r() * 0.22) * b.w * (0.6 + sky.clouds * 0.6), rh = rw * (0.28 + r() * 0.15);
        const cg = sg.createRadialGradient(cx, cy, 0, cx, cy, rw);
        cg.addColorStop(0, alpha(lit, 0.55 + sky.clouds * 0.4));
        cg.addColorStop(0.6, alpha(lit, 0.35 + sky.clouds * 0.3));
        cg.addColorStop(1, alpha(lit, 0));
        sg.save();
        sg.translate(cx, cy);
        sg.scale(1, rh / rw);
        sg.translate(-cx, -cy);
        sg.fillStyle = cg;
        sg.beginPath();
        sg.arc(cx, cy, rw, 0, Math.PI * 2);
        sg.fill();
        sg.restore();
      }
      if (sky.clouds >= 0.85) {
        sg.fillStyle = alpha(lit, 0.35 * sky.clouds);
        sg.fillRect(0, 0, b.w, b.h);
      }
    }
    if (sky.fog > 0) {
      const fg = sg.createLinearGradient(0, 0, 0, b.h);
      const veil = mix('#d7dbe0', '#4a505b', light.night);
      fg.addColorStop(0, alpha(veil, 0.45 * sky.fog));
      fg.addColorStop(1, alpha(veil, 0.85 * sky.fog));
      sg.fillStyle = fg;
      sg.fillRect(0, 0, b.w, b.h);
    }
  });
}

// ---------- Rain, snow, lightning (each frame) ----------

interface Drop {
  x: number;
  y: number;
  len: number;
  /** Whole falls through the window per animation, so its last frame is its first. */
  laps: number;
  phase: number;
}
const drops = new Map<string, Drop[]>();

function dropsFor(style: Style, kind: 'rain' | 'snow'): Drop[] {
  const key = `${style}|${kind}`;
  let list = drops.get(key);
  if (!list) {
    const r = rng(hashString(key));
    list = Array.from({ length: 320 }, () => ({ x: r(), y: r(), len: 0.6 + r() * 0.8, laps: kind === 'rain' ? 4 + Math.floor(r() * 3) : 1, phase: r() }));
    drops.set(key, list);
  }
  return list;
}

/** Rain or snow in the windows, at `t` of an animation (0 and 1: the still picture). */
function paintFall(g: Graphics, input: SceneInput, tr: Transform, t: number): void {
  const { sky, style } = input;
  if (!input.paintSky || style === 'space') return;
  const kind = sky.snow > 0 ? 'snow' : sky.rain > 0 ? 'rain' : null;
  if (!kind) return;
  const amount = kind === 'snow' ? sky.snow : sky.rain;
  const list = dropsFor(style, kind);
  const n = Math.round(40 + amount * (list.length - 40));
  const s = tr.s;
  throughWindows(g, style, s, { x: tr.ox, y: tr.oy }, (sg, b) => {
    if (kind === 'rain') {
      sg.strokeStyle = input.light.night > 0.5 ? 'rgba(160,178,205,0.55)' : 'rgba(205,218,238,0.6)';
      sg.lineWidth = Math.max(1, 1.4 * s);
      sg.beginPath();
      for (let i = 0; i < n; i++) {
        const d = list[i]!;
        const y = ((d.y + d.laps * t) % 1) * (b.h + 20 * s) - 10 * s;
        const x = d.x * b.w;
        const len = (8 + d.len * 10) * s;
        sg.moveTo(x, y);
        sg.lineTo(x - len * 0.22, y + len);
      }
      sg.stroke();
    } else {
      sg.fillStyle = 'rgba(244,247,255,0.9)';
      for (let i = 0; i < n; i++) {
        const d = list[i]!;
        const y = ((d.y + t) % 1) * b.h;
        const x = d.x * b.w + Math.sin((t + d.phase) * Math.PI * 2) * 3 * s;
        const sz = Math.max(1, Math.round((1.2 + d.len) * s * 1.4));
        sg.fillRect(Math.round(x), Math.round(y), sz, sz);
      }
    }
  });
}

/** How bright the lightning is at frame `i` of a storm animation: one flash, then it fades. */
export function flashAt(i: number): { sky: number; room: number; bolt: boolean } {
  if (i === 2) return { sky: 0.85, room: 0.2, bolt: true };
  if (i === 3) return { sky: 0.5, room: 0, bolt: true };
  if (i === 4) return { sky: 0.2, room: 0, bolt: false };
  return { sky: 0, room: 0, bolt: false };
}

function paintLightning(g: Graphics, input: SceneInput, tr: Transform, i: number, seed: number): { room: number } {
  const f = flashAt(i);
  if (!f.sky) return { room: 0 };
  throughWindows(g, input.style, tr.s, { x: tr.ox, y: tr.oy }, (sg, b) => {
    sg.fillStyle = `rgba(236,240,255,${f.sky})`;
    sg.fillRect(0, 0, b.w, b.h);
    if (f.bolt) {
      const r = rng(seed);
      let x = (0.2 + r() * 0.6) * b.w, y = 0;
      sg.strokeStyle = '#ffffff';
      sg.lineWidth = Math.max(1.5, 3 * tr.s);
      sg.lineJoin = 'miter';
      sg.beginPath();
      sg.moveTo(x, y);
      while (y < b.h * 0.85) {
        x += (r() - 0.5) * 40 * tr.s;
        y += (14 + r() * 16) * tr.s;
        sg.lineTo(x, y);
      }
      sg.stroke();
    }
  });
  return { room: f.room };
}

// ---------- People ----------

interface Figure {
  id: string;
  x: number;
  pose: Pose;
  person: number;
  alpha: number;
  lift: number;
  actor: Actor | null;
  intern: boolean;
  /** Facing left (you at your desk; someone looking at the coffee pot). */
  flip?: boolean;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Where everyone is in this frame: at rest, or on the way in a `walk`. */
export function figuresOf(layout: Layout, motion: Motion | undefined): Figure[] {
  const out: Figure[] = [];
  const walk = motion?.kind === 'walk' ? motion : null;
  const t = walk ? walk.t : 1;
  const e = ease(t);
  for (const a of layout.actors) {
    let x = a.x, pose: Pose = a.pose, alphaV = 1, lift = 0;
    if (walk && t < 1) {
      const f = walk.from[a.id];
      if (f) {
        x = f.x + (a.x - f.x) * e;
        const dist = Math.abs(a.x - f.x);
        if (dist > 1) {
          // Sitting where it goes, standing where it was: it walks standing and sits on arrival.
          if (SITTING.has(a.pose) && !SITTING.has(f.pose)) pose = f.pose;
          const steps = Math.max(1, Math.round(dist / 45));
          lift = Math.abs(Math.sin(Math.PI * steps * t)) * 3;
        }
      } else {
        // A newcomer comes in through the door with a coffee.
        x = EXIT + (a.x - EXIT) * e;
        pose = POSE.coffee;
        alphaV = Math.min(1, t * 4);
        lift = Math.abs(Math.sin(Math.PI * Math.max(1, Math.round(Math.abs(a.x - EXIT) / 45)) * t)) * 3;
      }
    }
    out.push({ id: a.id, x, pose, person: a.person, alpha: alphaV, lift, actor: a, intern: false });
  }
  for (const i of layout.interns) {
    let x = i.x, alphaV = 1, lift = 0;
    if (walk && t < 1) {
      const f = walk.from[i.id];
      // A new one comes out of its desk; one already there stays (or follows its desk).
      const x0 = f ? f.x : i.home;
      x = x0 + (i.x - x0) * e;
      if (!f) alphaV = Math.min(1, t * 3);
      if (Math.abs(i.x - x0) > 1) lift = Math.abs(Math.sin(Math.PI * Math.max(1, Math.round(Math.abs(i.x - x0) / 30)) * t)) * 2;
    }
    out.push({ id: i.id, x, pose: POSE.paper, person: i.person, alpha: alphaV, lift, actor: null, intern: true });
  }
  if (walk && t < 1) {
    for (const l of walk.gone) {
      const x = l.x + (EXIT - l.x) * e;
      const steps = Math.max(1, Math.round(Math.abs(EXIT - l.x) / 45));
      if (l.intern) {
        // Back to its desk, and gone.
        const to = l.to ?? l.x;
        out.push({ id: l.id, x: l.x + (to - l.x) * e, pose: POSE.paper, person: l.person, alpha: 1 - Math.max(0, (t - 0.5) / 0.5), lift: 0, actor: null, intern: true });
        continue;
      }
      out.push({ id: l.id, x, pose: POSE.coffee, person: l.person, alpha: 1 - Math.max(0, (t - 0.7) / 0.3), lift: Math.abs(Math.sin(Math.PI * steps * t)) * 3, actor: null, intern: false });
    }
  }
  // Back to front: the desks, then those standing.
  const depth = (f: Figure) => (f.intern ? 2 : SITTING.has(f.pose) ? 0 : 1);
  return out.sort((a, b) => depth(a) - depth(b) || a.x - b.x);
}

function paintPeople(g: Graphics, tr: Transform, figures: Figure[], motion: Motion | undefined): void {
  g.imageSmoothingEnabled = tr.s !== 1;
  g.imageSmoothingQuality = 'high';
  const work = motion && motion.kind !== 'walk' ? motion : null;
  for (const f of figures) {
    if (f.alpha <= 0) continue;
    const sprite = spriteOf(f.person, f.pose);
    if (!sprite?.picture) continue;
    const src = sprite.rect;
    // Typing: a pixel up and down, each at its own beat (never on the first or the last frame).
    let lift = f.lift;
    if (work && f.pose === POSE.typing && work.t > 0 && work.t < 1) lift += (work.i + (f.actor?.slot ?? 0)) % 2 ? 1 / tr.s : 0;
    const r = spriteRect(tr, f.person, f.pose, f.x, lift, f.intern);
    g.globalAlpha = f.alpha;
    if (f.flip) {
      g.save();
      g.translate(r.x + r.w, r.y);
      g.scale(-1, 1);
      g.drawImage(sprite.picture, src.x, src.y, src.w, src.h, 0, 0, r.w, r.h);
      g.restore();
    } else g.drawImage(sprite.picture, src.x, src.y, src.w, src.h, r.x, r.y, r.w, r.h);
  }
  g.globalAlpha = 1;
  g.imageSmoothingEnabled = true;
}

// ---------- Ranks: a halo for seniors, a trainee's lanyard for juniors ----------

/** Where a sprite's head is, as fractions of its box: its centre, its top and the neck. */
interface Head {
  fx: number;
  top: number;
  neck: number;
}
const heads = new Map<string, Head | null>();

/**
 * The head of a person in a pose, found once in that person's picture: the
 * top of the figure joined to the floor (the chair, the body), so the "…"
 * bubble of the thinking pose is left out.
 */
export function headOf(person: number, pose: number): Head | null {
  const key = `${person}:${pose}`;
  const hit = heads.get(key);
  if (hit !== undefined) return hit;
  const sprite = spriteOf(person, pose);
  const picture = sprite?.picture, r = sprite?.rect;
  if (!picture || !r) return null;
  const c = createCanvas(r.w, r.h);
  const g = c.getContext('2d');
  g.drawImage(picture, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const px = g.getImageData(0, 0, r.w, r.h).data;
  const solid = (x: number, y: number) => px[(y * r.w + x) * 4 + 3]! > 128;
  const seen = new Uint8Array(r.w * r.h);
  const stack: number[] = [];
  for (let y = r.h - 3; y < r.h; y++) for (let x = 0; x < r.w; x++) if (solid(x, y)) stack.push(y * r.w + x), (seen[y * r.w + x] = 1);
  let top = r.h;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % r.w, y = (i - x) / r.w;
    if (y < top) top = y;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= r.w || ny >= r.h) continue;
      const j = ny * r.w + nx;
      if (!seen[j] && solid(nx, ny)) (seen[j] = 1), stack.push(j);
    }
  }
  if (top >= r.h) return heads.set(key, null), null;
  // The head: the joined pixels of the first rows from the top.
  let sx = 0, n = 0;
  const band = Math.max(4, Math.round(r.h * 0.1));
  for (let y = top; y < Math.min(r.h, top + band); y++) for (let x = 0; x < r.w; x++) if (seen[y * r.w + x]) (sx += x), n++;
  const head = { fx: (sx / Math.max(1, n) + 0.5) / r.w, top: top / r.h, neck: Math.min(1, (top + r.h * 0.35) / r.h) };
  heads.set(key, head);
  return head;
}

const HALO = '#ffd34d';
const LANYARD = '#38c172';

function paintRanks(g: Graphics, tr: Transform, figures: Figure[]): void {
  const s = tr.s;
  for (const f of figures) {
    const rank = f.actor?.rank;
    if (!rank || rank === 'normal' || f.alpha <= 0) continue;
    const head = headOf(f.person, f.pose);
    if (!head) continue;
    const r = spriteRect(tr, f.person, f.pose, f.x, f.lift);
    const hx = r.x + (f.flip ? 1 - head.fx : head.fx) * r.w;
    g.globalAlpha = f.alpha;
    if (rank === 'senior') {
      const cy = r.y + head.top * r.h - 4 * s;
      g.beginPath();
      g.ellipse(hx, cy, Math.max(4, 8 * s), Math.max(1.5, 2.4 * s), 0, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,211,77,0.25)';
      g.fill();
      g.strokeStyle = HALO;
      g.lineWidth = Math.max(1, 1.8 * s);
      g.stroke();
    } else {
      const ny = r.y + head.neck * r.h;
      g.strokeStyle = LANYARD;
      g.lineWidth = Math.max(1, 1.6 * s);
      g.beginPath();
      g.moveTo(hx - 4 * s, ny);
      g.lineTo(hx, ny + 9 * s);
      g.lineTo(hx + 4 * s, ny);
      g.stroke();
      const cw = Math.max(3, Math.round(6 * s)), ch = Math.max(4, Math.round(7 * s));
      const cx = Math.round(hx - cw / 2), cy = Math.round(ny + 8 * s);
      g.fillStyle = '#1d2a22';
      g.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
      g.fillStyle = '#f5f7f4';
      g.fillRect(cx, cy, cw, ch);
      g.fillStyle = LANYARD;
      g.fillRect(cx, cy, cw, Math.max(1, Math.round(2 * s)));
    }
  }
  g.globalAlpha = 1;
}

/**
 * The rack's lights. `decor` (nothing says what runs): a few blinking while
 * an animation plays, as in 0.1. Your pipelines: green blinking while they
 * run (a still frame shows some lit), red and still for a while after a
 * failure, nothing more when nothing runs. A light changes at most every
 * other frame, a small spot: no flashing.
 */
export function paintRack(g: Graphics, tr: Transform, state: RackState, i: number | null): void {
  if (state === 'idle') return;
  const cols = 4, rows = 8;
  const size = Math.max(1, Math.round((state === 'decor' ? 2 : 3) * tr.s));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let color: string | null = null;
      if (state === 'failed') {
        // The lights of the upper half, red and still.
        if ((r + c) % 2 === 0) color = 'rgba(255,60,50,1)';
      } else if (state === 'running') {
        const h = hashString(`${r}:${c}:${i === null ? 0 : Math.floor(i / 2)}`);
        if (h % 3 !== 0) color = 'rgba(90,255,120,1)';
      } else {
        if (i === null) continue;
        const h = hashString(`${r}:${c}:${Math.floor(i / 2)}`);
        if (h % 3) continue;
        color = h % 2 ? 'rgba(120,255,140,0.9)' : 'rgba(255,190,80,0.85)';
      }
      if (!color) continue;
      const x = tr.ox + (RACK.x + 6 + c * 13) * tr.s, y = tr.oy + (RACK.y + 4 + r * 7.5) * tr.s;
      g.fillStyle = color;
      g.fillRect(Math.round(x), Math.round(y), size, size);
    }
  }
}

// ---------- Labels ----------

interface LabelText {
  first: string;
  second: string;
  color: string;
  claim: boolean;
}

/** What a person's label says: the project, and what the user asked for under it; a claim, what it wants and for how long. */
export function labelOf(a: Pick<Actor, 'session' | 'activity' | 'type'>, input: Pick<SceneInput, 'labels' | 'agents' | 'branches' | 'now' | 't' | 'fmt'>): LabelText | null {
  if (input.labels === 'none') return null;
  const look = lookOf(a.type, input.agents);
  const s = a.session;
  const claim = claims(a.activity);
  let second = '';
  if (claim) second = `${input.t(ACTIVITY[a.activity])} · ${input.fmt.duration(Math.max(0, input.now - s.since))}`;
  else if (input.labels === 'agent') second = look.name;
  else if (input.labels === 'branch') second = branchOf(s, input.branches) ?? look.name;
  else second = input.t(ACTIVITY[a.activity]);
  return { first: s.project || look.name, second, color: look.color, claim };
}

export function branchOf(s: SessionView, branches: Record<string, string>): string | undefined {
  if (s.branch) return s.branch;
  const key = s.repo ?? s.cwd;
  return key ? branches[key] || undefined : undefined;
}

/** What a label needs to know of who it is over. */
interface Labelled {
  id: string;
  alpha: number;
  intern: boolean;
  actor: Actor | null;
  rect: Rect;
}

function paintLabels(g: Graphics, input: SceneInput, tr: Transform, box: Box, figures: readonly Labelled[]): void {
  const { theme, kit } = input;
  const L = labelSize(tr.s), L2 = Math.max(9, Math.round(L * 0.82));
  const padX = Math.round(L * 0.35), padY = Math.max(2, Math.round(L * 0.18)), gapLine = Math.max(1, Math.round(L * 0.1));
  const badge = Math.max(5, Math.round(L * 0.55));
  const f1 = { size: L, family: theme.fonts.sansBold, color: theme.colors.ink, ink: true };
  const f2 = { size: L2, family: theme.fonts.sans, color: theme.colors.inkDim, ink: true };
  const maxW = Math.max(60, Math.round(190 * Math.pow(tr.s, 0.7)));
  const wishes = [];
  const texts = new Map<string, { t: LabelText; first: string; second: string }>();
  for (const f of figures) {
    if (!f.actor || f.alpha < 1 || f.intern) continue;
    const t = labelOf(f.actor, input);
    if (!t) continue;
    const first = kit.truncate(g, t.first, maxW - badge - padX, f1);
    const second = t.second ? kit.truncate(g, t.second, maxW, f2) : '';
    const w = Math.ceil(Math.max(badge + padX * 0.7 + kit.measureTracked(g, first, f1), second ? kit.measureTracked(g, second, f2) : 0)) + padX * 2;
    const h = padY * 2 + L + (second ? gapLine + L2 : 0);
    const r = f.rect;
    texts.set(f.id, { t, first, second });
    // A senior's halo stays in sight: its label a little higher.
    const halo = f.actor.rank === 'senior' ? Math.round((input.graphics === 'hd' ? 12 : 8) * tr.s) : 0;
    wishes.push({ id: f.id, x: r.x + r.w / 2, bottom: r.y - Math.max(2, Math.round(4 * tr.s)) - halo, w, h, priority: t.claim ? 1 : 0 });
  }
  const placed = placeLabels(wishes, { minX: box.x + 2, maxX: box.x + box.w - 2, minY: box.y + 2, gap: Math.max(2, Math.round(3 * tr.s)), rows: input.graphics === 'hd' ? 6 : 4 });
  for (const [id, r] of placed) {
    const x = texts.get(id)!;
    roundRect(g, r.x, r.y, r.w, r.h, Math.round(L * 0.3));
    g.fillStyle = alpha(theme.colors.surface, 0.86);
    g.fill();
    if (x.t.claim) {
      g.strokeStyle = theme.colors.warn;
      g.lineWidth = Math.max(1, Math.round(L / 12));
      g.stroke();
    }
    g.fillStyle = x.t.color;
    g.fillRect(r.x + padX, r.y + padY + Math.round((L - badge) / 2), badge, badge);
    kit.drawTracked(g, x.first, r.x + padX + badge + Math.round(padX * 0.7), r.y + padY + Math.round(L * 0.82), f1);
    if (x.second) kit.drawTracked(g, x.second, r.x + padX, r.y + padY + L + gapLine + Math.round(L2 * 0.82), { ...f2, color: x.t.claim ? theme.colors.warn : theme.colors.inkDim });
  }
}

function pill(g: Graphics, input: SceneInput, text: string, cx: number, cy: number, size: number, color: string): void {
  const f = { size, family: input.theme.fonts.sansBold, color, ink: true };
  const w = input.kit.measureTracked(g, text, f) + size;
  roundRect(g, Math.round(cx - w / 2), Math.round(cy - size * 0.75), Math.round(w), Math.round(size * 1.5), size * 0.75);
  g.fillStyle = alpha(input.theme.colors.surface, 0.88);
  g.fill();
  input.kit.drawTracked(g, text, cx, Math.round(cy + size * 0.36), { ...f, align: 'center' });
}

// ---------- A session's card (after a tap) ----------

function paintCard(g: Graphics, input: SceneInput, tr: Transform, box: Box, a: Actor, anchor: Rect | null): void {
  const { theme, kit, t, fmt, now } = input;
  const look = lookOf(a.type, input.agents);
  const s = a.session;
  const L = Math.max(11, Math.min(20, tr.door ? Math.round(Math.min(box.w / 16, box.h / 12)) : labelSize(tr.s) + 1));
  const pad = Math.round(L * 0.6);
  const f1 = { size: L, family: theme.fonts.sansBold, color: theme.colors.ink, ink: true };
  const f2 = { size: Math.round(L * 0.85), family: theme.fonts.sans, color: theme.colors.inkDim, ink: true };
  const claim = claims(a.activity);
  const lines: { text: string; f: typeof f1; color?: string }[] = [];
  lines.push({ text: `${s.project || look.name} · ${look.name}`, f: f1 });
  lines.push({ text: `${t(ACTIVITY[a.activity])} · ${fmt.duration(Math.max(0, now - s.since))}`, f: f2, color: claim ? theme.colors.warn : theme.colors.ink });
  const branch = branchOf(s, input.branches);
  if (branch) lines.push({ text: `${t(WORDS.branch)}: ${branch}`, f: f2 });
  if (typeof s.model === 'string' && s.model.trim()) {
    const rank = a.rank === 'senior' ? ` · ${t(WORDS.senior)}` : a.rank === 'junior' ? ` · ${t(WORDS.junior)}` : '';
    lines.push({ text: `${t(WORDS.model)}: ${s.model.trim()}${rank}`, f: f2 });
  }
  if (s.started) lines.push({ text: `${t(WORDS.started)}: ${fmt.time(s.started)}`, f: f2 });
  const width = Math.min(box.w - 8, Math.max(Math.round(L * 19), 160));
  const detail = (s.detail ?? '').replace(/\s+/g, ' ').trim();
  const detailLines = detail ? kit.wrapLines(g, `${t(claim ? WORDS.asks : WORDS.doing)}: ${detail}`, width - pad * 2, tr.door ? 4 : 2, f2) : [];
  const lineH = Math.round(L * 1.3);
  const h = pad * 2 + lineH * (lines.length + detailLines.length);
  let x: number, y: number;
  if (anchor && !tr.door) {
    x = Math.round(anchor.x + anchor.w / 2 - width / 2);
    y = Math.round(anchor.y - h - 6);
    if (y < box.y + 2) y = Math.round(anchor.y + anchor.h * 0.3);
  } else {
    x = Math.round(box.x + (box.w - width) / 2);
    y = Math.round(box.y + Math.max(2, (box.h - h) / 2));
  }
  x = Math.max(box.x + 2, Math.min(box.x + box.w - width - 2, x));
  y = Math.max(box.y + 2, Math.min(box.y + box.h - h - 2, y));
  roundRect(g, x, y, width, Math.min(h, box.h - 4), Math.round(L * 0.5));
  g.fillStyle = theme.colors.surface;
  g.fill();
  g.strokeStyle = claim ? theme.colors.warn : look.color;
  g.lineWidth = Math.max(1.5, L / 8);
  g.stroke();
  let cy = y + pad + Math.round(L * 0.95);
  const badge = Math.round(L * 0.6);
  g.fillStyle = look.color;
  g.fillRect(x + pad, cy - Math.round(L * 0.72), badge, badge);
  const first = lines.shift()!;
  kit.drawTracked(g, kit.truncate(g, first.text, width - pad * 2 - badge - 6, first.f), x + pad + badge + 6, cy, first.f);
  for (const l of [...lines.map((l) => ({ ...l })), ...detailLines.map((d) => ({ text: d, f: f2, color: theme.colors.inkDim }))]) {
    cy += lineH;
    if (cy > y + Math.min(h, box.h - 4)) break;
    kit.drawTracked(g, kit.truncate(g, l.text, width - pad * 2, l.f), x + pad, cy, { ...l.f, ...(l.color ? { color: l.color } : {}) });
  }
}

// ---------- The small view: your door, the queue as a list ----------

function paintQueueList(g: Graphics, input: SceneInput, box: Box): void {
  const { theme, kit, t, fmt, now } = input;
  const rowH = Math.max(14, Math.min(30, Math.round(Math.min(box.h / 8, box.w / 9))));
  const L = Math.round(rowH * 0.62);
  const pad = Math.round(rowH * 0.35);
  const f1 = { size: L, family: theme.fonts.sansBold, color: theme.colors.ink, ink: true };
  const f2 = { size: Math.round(L * 0.9), family: theme.fonts.sans, color: theme.colors.warn, ink: true };
  // At most the top half of the tile: the people by the door are the other half.
  const maxRows = Math.max(1, Math.floor((box.h * 0.5 - pad) / rowH));
  const q = input.queue;
  const shown = q.length > maxRows ? q.slice(0, maxRows - 1) : q;
  const more = q.length - shown.length;
  const lines = Math.max(1, shown.length + (more ? 1 : 0)) + (q.length ? 0 : 1);
  const h = pad * 2 + rowH * lines;
  g.fillStyle = alpha(theme.colors.surface, 0.84);
  g.fillRect(box.x, box.y, box.w, h);
  let y = box.y + pad;
  if (!q.length) {
    kit.drawTracked(g, kit.truncate(g, t(WORDS.nobody), box.w - pad * 2, { ...f1, color: theme.colors.inkDim }), box.x + pad, y + Math.round(rowH * 0.72), { ...f1, color: theme.colors.inkDim });
    y += rowH;
    const n = input.working;
    const text = n ? input.plural(n, AT_WORK) : t(WORDS.emptyOffice);
    kit.drawTracked(g, kit.truncate(g, text, box.w - pad * 2, { ...f2, color: theme.colors.inkDim }), box.x + pad, y + Math.round(rowH * 0.72), { ...f2, color: theme.colors.inkDim });
    return;
  }
  for (const { session, activity } of shown) {
    const look = lookOf(session.provider, input.agents);
    const badge = Math.round(L * 0.6);
    g.fillStyle = look.color;
    g.fillRect(box.x + pad, y + Math.round((rowH - badge) / 2), badge, badge);
    const time = fmt.duration(Math.max(0, now - session.since));
    const tw = kit.measureTracked(g, time, f2);
    kit.drawTracked(g, time, box.x + box.w - pad, y + Math.round(rowH * 0.72), { ...f2, align: 'right' });
    const name = input.labels === 'none' ? t(ACTIVITY[activity]) : session.project || look.name;
    const room = box.w - pad * 3 - badge - tw - 4;
    kit.drawTracked(g, kit.truncate(g, name, room, f1), box.x + pad + badge + Math.round(pad * 0.6), y + Math.round(rowH * 0.72), f1);
    y += rowH;
  }
  if (more) kit.drawTracked(g, t(WORDS.more).replace('{n}', String(more)), box.x + pad, y + Math.round(rowH * 0.72), { ...f2, color: theme.colors.inkDim });
}

// ---------- The whole scene ----------

/** The places there are in a tile of this size, for the layout. */
export const floorsFor = (box: Box, graphics: GraphicsMode | undefined) => spotsOf(buildingFor(box), graphics === 'hd');

/** Whether a tile this size shows only the part by your door. */
export const smallView = (box: Box): boolean => buildingFor(box).door;

/** Where the figures are drawn in this frame, for taps. */
export function hitRects(input: Pick<SceneInput, 'layout' | 'motion' | 'graphics'> & { now?: number }, box: Box): { id: string; rect: Rect }[] {
  const floors = buildingFor(box).floors;
  const on = new Map([...input.layout.actors, ...input.layout.interns].map((a) => [a.id, a.floor]));
  // An intern is part of its session: a tap on it shows its session's card.
  return figuresOf(input.layout, input.motion)
    .filter((f) => f.actor || f.intern)
    .map((f) => {
      const tr = (floors[on.get(f.id) ?? 0] ?? floors[0]!).tr;
      return { id: f.intern ? f.id.slice(0, f.id.lastIndexOf('~')) : f.id, rect: input.graphics === 'hd' ? hdRect(tr, { ...f, pose: f.actor ? moodOf(f.actor, input.now ?? 0) : 'paper', frame: 0, flip: false }) : spriteRect(tr, f.person, f.pose, f.x, f.lift, f.intern) };
    });
}

interface Painted {
  /** Who is in it and where, for the labels. */
  figures: Labelled[];
  /** Nothing is still being decoded. */
  whole: boolean;
}

/** The office in pixel art, up to the labels (null: its pictures are still being decoded). */
function paintOffice(g: Graphics, box: Box, tr: Transform, input: SceneInput): Painted | null {
  const base = baseFor(input, box, tr);
  if (!base) return null;
  // Something still being decoded: this frame is painted again soon.
  const needs = needsOf(input);
  const whole = !base.stale && needs.people.every((p) => spriteOf(p, 0)?.picture) && (needs.extra ?? []).every((p) => spriteOf(p, POSE.phone)?.picture) && extraPictures(input).every((d) => decoPicture(d));
  g.drawImage(base.canvas, box.x, box.y);
  const m = input.motion;
  const t = m && m.kind !== 'walk' ? m.t : 0;
  paintFall(g, input, tr, t);
  let room = 0;
  if (m?.kind === 'storm') room = paintLightning(g, input, tr, m.i, m.seed).room;
  const playing = !!m && m.kind !== 'walk' && m.t > 0 && m.t < 1;
  paintRack(g, tr, input.rack ?? 'decor', playing ? m.i : null);
  paintDecorations(g, input, tr);
  paintDesks(g, input, tr);
  if (input.coffee) paintPot(g, input, tr, input.coffee);
  const you = input.you;
  if (you?.state === 'out') {
    // Out: your room's lights off.
    g.fillStyle = 'rgba(8,12,22,0.5)';
    g.fillRect(Math.round(tr.ox + GLASS.x * tr.s), Math.round(tr.oy + GLASS.y * tr.s), Math.round(GLASS.w * tr.s), Math.round(GLASS.h * tr.s));
  }
  const figures = figuresOf(input.layout, m);
  if (you && you.state !== 'out') figures.unshift({ id: '~you', x: BOSS.x, pose: youPose(you.state), person: you.person, alpha: 1, lift: 0, actor: null, intern: false, flip: true });
  // Near the end of your allowance, the first one at the coffee corner turns to the pot.
  const sad = input.coffee && (input.coffee.low || input.coffee.out) ? figures.find((f) => f.actor?.place === 'coffee' && f.actor.slot === 0 && f.alpha >= 1) : undefined;
  if (sad) sad.flip = true;
  paintPeople(g, tr, figures, m);
  paintRanks(g, tr, figures);
  // On the table, in front of whoever sits there.
  if (input.pizza) paintPizza(g, tr);
  if (sad) paintSadBubble(g, tr, spriteRect(tr, sad.person, sad.pose, sad.x, sad.lift));
  if (input.cheer?.length) {
    const falling = m && m.t > 0 && m.t < 1 ? m.t : null;
    for (const id of input.cheer) {
      const f = figures.find((x) => x.id === id && x.alpha > 0);
      if (f) paintConfetti(g, tr, f.x, hashString(id), falling);
    }
  }
  if (you?.state === 'call') paintOnCall(g, input, tr);
  if (room > 0) {
    g.fillStyle = `rgba(235,240,255,${room})`;
    g.fillRect(box.x, box.y, box.w, box.h);
  }
  return { figures: figures.map((f) => ({ ...f, rect: spriteRect(tr, f.person, f.pose, f.x, f.lift) })), whole };
}

/** The high definition office, up to the labels. */
function paintOfficeHd(g: Graphics, box: Box, tr: Transform, input: SceneInput): Painted | null {
  const figures = hdFigures(input);
  const whole = paintHd(g, box, tr, input, figures);
  if (whole === null) return null;
  const labelled = figures.map((f) => ({ id: f.id, alpha: f.pose === 'walk' ? Math.min(f.alpha, 0.99) : f.alpha, intern: f.intern, actor: f.actor, rect: hdLabelRect(tr, f) }));
  const c = input.coffee;
  const sad = c && (c.low || c.out) ? labelled.find((f) => f.actor?.place === 'coffee' && f.actor.slot === 0 && f.alpha >= 1) : undefined;
  if (sad) paintSadBubble(g, tr, sad.rect);
  if (input.cheer?.length) {
    const m = input.motion, falling = m && m.t > 0 && m.t < 1 ? m.t : null;
    for (const id of input.cheer) {
      const f = figures.find((x) => x.id === id && x.alpha > 0);
      if (f) paintConfetti(g, tr, f.x, hashString(id), falling);
    }
  }
  if (input.seasons.includes('newyear')) paintNewYear(g, tr);
  if (input.you?.state === 'call') paintOnCall(g, input, tr);
  return { figures: labelled, whole };
}

export function paintScene(g: Graphics, box: Box, input: SceneInput): void {
  const b = buildingFor(box);
  input = { ...input, fine: isFine(b.floors[0]!.tr.s) };
  const size = sizeOf(box);
  const band = ART.offices[input.style]?.band ?? ['#151d28', '#131c26'];
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  // The dark bands of the picture, for a tile of another shape.
  g.fillStyle = band[0];
  g.fillRect(box.x, box.y, box.w, Math.ceil(box.h / 2));
  g.fillStyle = band[1];
  g.fillRect(box.x, box.y + Math.floor(box.h / 2), box.w, Math.ceil(box.h / 2));
  let whole = true;
  const s = b.floors[0]!.tr.s, top = b.floors.length - 1;
  if (b.roof && !paintRoof(g, { ...input, style: styleAt(input, b, top) }, b.roof, s, size)) whole = false;
  if (b.street) paintStreet(g, input, b.street, s, size);
  const chosen = input.view ? input.layout.actors.find((a) => a.id === input.view!.id) : undefined;
  let card: { tr: Transform; rect: Rect | null } | null = null;
  // From the top down.
  for (const f of [...b.floors].reverse()) {
    const alone = b.floors.length === 1;
    const on = alone ? input : onFloor(input, b, f);
    const figures = paintFloor(g, f, { ...on, floor: { ...(on.floor ?? { x0: f.x0, x1: f.x1, cat: true }), key: alone ? size : `${size}#${f.up}` } }, () => (whole = false));
    if (chosen && (chosen.floor ?? 0) === f.up && figures) card = { tr: f.tr, rect: figures.find((q) => q.id === chosen.id)?.rect ?? null };
  }
  if (chosen && card) paintCard(g, input, card.tr, box, chosen, card.rect);
  g.restore();
  if (whole) lacking.delete(size);
  else lacking.add(size);
}

/** One floor, with its names and signs (null: its pictures are still being decoded). */
function paintFloor(g: Graphics, floor: Floor, input: SceneInput, lacks: () => void): readonly Labelled[] | null {
  const { box, tr } = floor;
  const { theme } = input;
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  const people = input.graphics === 'hd' ? paintOfficeHd(g, box, tr, input) : paintOffice(g, box, tr, input);
  if (!people) {
    lacks();
    g.restore();
    return null;
  }
  const { figures, whole } = people;
  if (!whole) lacks();
  if (floor.up === 0) paintPlate(g, input, tr, box);
  if (tr.door) paintQueueList(g, input, box);
  else {
    paintLabels(g, input, tr, box, figures);
    const L = labelSize(tr.s);
    // More subagents than interns by a desk.
    for (const a of input.layout.actors) {
      const n = input.layout.internsMore[a.id];
      if (n) pill(g, input, `+${n}`, tr.ox + internsMoreAt(a.slot, input.graphics === 'hd') * tr.s, tr.oy + (FLOOR + 2) * tr.s, Math.max(9, Math.round(L * 0.75)), theme.colors.ink);
    }
    for (const place of ['desk', 'door', 'coffee'] as const) {
      const n = input.layout.overflow[place];
      // Its place may be out of the stretch a floor shows: by the edge then.
      const x = Math.max(box.x + L * 1.6, Math.min(box.x + box.w - L * 1.6, tr.ox + OVERFLOW_AT[place] * tr.s));
      if (n > 0) pill(g, input, input.t(WORDS.more).replace('{n}', String(n)), x, tr.oy + (FLOOR - 150) * tr.s, L, place === 'door' ? theme.colors.warn : theme.colors.ink);
    }
  }
  g.restore();
  return figures;
}

/** Your name on the glass office (and where you are, when you are on the phone or out). */
function paintPlate(g: Graphics, input: SceneInput, tr: Transform, box: Box): void {
  const { theme, you } = input;
  const plateName = input.youName.trim() || input.t(WORDS.you);
  const plate = you?.state === 'call' ? `${plateName} · ${input.t(WORDS.onCall)}` : you?.state === 'out' ? `${plateName} · ${input.t(WORDS.out)}` : plateName;
  const ps = Math.max(9, Math.round(labelSize(tr.s) * 0.85));
  const px = tr.ox + PLATE.x * tr.s, py = tr.oy + PLATE.y * tr.s;
  const pf = { size: ps, family: theme.fonts.sansBold };
  if (px > box.x + 20 && px < box.x + box.w - 20) {
    const text = input.kit.truncate(g, plate, Math.max(60, box.w - 16 - ps), pf);
    // Kept inside the tile: a longer plate (on a call, out) moves left.
    const half = input.kit.measureTracked(g, text, pf) / 2 + ps / 2;
    pill(g, input, text, Math.max(box.x + 2 + half, Math.min(px, box.x + box.w - 2 - half)), py, ps, you?.state === 'out' ? theme.colors.inkDim : theme.colors.ink);
  } else if (you && you.state !== 'in') {
    // Your office out of the tile (a narrow screen): where you are, at the bottom.
    const text = input.kit.truncate(g, plate, Math.max(40, box.w - 8 - ps), pf);
    pill(g, input, text, box.x + box.w / 2, box.y + box.h - ps, ps, theme.colors.ink);
  }
}

// ---------- Desks: papers for tokens, cups for cost ----------

/** Height of the desks' tops in the office picture: the six desks, then the meeting table. */
const DESK_TOP = 317;
const TABLE_TOP = 327;
/** Paper stack heights by step (office pixels). */
const PAPER_H = [0, 3, 6, 10, 15, 21] as const;
/** Where they go, from the seat: by the monitor, at the right end of the desk, the cups last. */
export const PAPERS_AT = 35;
export const CUPS_AT = 54;

function paintDesks(g: Graphics, input: SceneInput, tr: Transform): void {
  if (!input.deskStuff) return;
  const s = tr.s;
  const px = (v: number) => Math.max(1, Math.round(v * s));
  for (const a of input.layout.actors) {
    if (a.place !== 'desk') continue;
    const papers = paperStep(a.session), cups = cupStep(a.session);
    if (!papers && !cups) continue;
    const top = a.slot < SEATS.length - 2 ? DESK_TOP : TABLE_TOP;
    if (papers) {
      const h = PAPER_H[papers]!;
      const x0 = a.x + PAPERS_AT, w = 15;
      for (let k = 0; k < h; k += 3) {
        // Each sheet a little off the one below: a stack, not a block.
        const dx = (k / 3) % 2 ? 1 : 0;
        const y = top - k - 3;
        g.fillStyle = '#2b2f36';
        g.fillRect(Math.round(tr.ox + (x0 + dx - 1) * s), Math.round(tr.oy + y * s), px(w + 2), px(3));
        g.fillStyle = '#f4f1e8';
        g.fillRect(Math.round(tr.ox + (x0 + dx) * s), Math.round(tr.oy + y * s), px(w), px(2));
      }
    }
    for (let k = 0; k < cups; k++) {
      // Side by side, two at the back when there are more than two.
      const back = k >= 2;
      const x = a.x + CUPS_AT + (k % 2) * 8 + (back ? 4 : 0), y = top - 7 - (back ? 4 : 0);
      const X = (v: number) => Math.round(tr.ox + v * s), Y = (v: number) => Math.round(tr.oy + v * s);
      g.fillStyle = '#2b2f36';
      g.fillRect(X(x - 1), Y(y - 1), px(8), px(9));
      g.fillStyle = '#efe9dc';
      g.fillRect(X(x), Y(y), px(6), px(7));
      g.fillStyle = '#6b4a33';
      g.fillRect(X(x + 1), Y(y), px(4), px(1));
      g.fillStyle = '#2b2f36';
      g.fillRect(X(x + 6), Y(y + 2), px(2), px(3));
    }
  }
}

// ---------- Decorations by date ----------

/** Confetti and streamers: drawn, the same every frame. */
function paintNewYear(g: Graphics, tr: Transform): void {
  const s = tr.s;
  const { x0, x1, y0, y1 } = DECO_AT.confetti;
  const r = rng(2027);
  const colors = ['#f2c14e', '#e85d75', '#4cc9f0', '#80ed99', '#c77dff', '#ffffff'];
  for (let i = 0; i < 150; i++) {
    g.fillStyle = colors[i % colors.length]!;
    const x = x0 + r() * (x1 - x0), y = y0 + Math.pow(r(), 1.6) * (y1 - y0);
    g.fillRect(Math.round(tr.ox + x * s), Math.round(tr.oy + y * s), Math.max(1, Math.round((r() < 0.5 ? 3 : 2) * s)), Math.max(1, Math.round(2 * s)));
  }
  g.lineWidth = Math.max(1, 2 * s);
  for (let k = 0; k < 9; k++) {
    const x = x0 + 40 + k * ((x1 - x0 - 80) / 8);
    g.strokeStyle = colors[k % 5]!;
    g.beginPath();
    g.moveTo(tr.ox + x * s, tr.oy + y0 * s);
    for (let j = 1; j <= 8; j++) g.lineTo(tr.ox + (x + (j % 2 ? 4 : -4)) * s, tr.oy + (y0 + j * 7) * s);
    g.stroke();
  }
}

function paintDecorations(g: Graphics, input: SceneInput, tr: Transform): void {
  const seasons = input.seasons;
  if (!seasons.length) return;
  const s = tr.s;
  g.imageSmoothingEnabled = s !== 1;
  const put = (img: ReturnType<typeof decoPicture>, cx: number, floor: number) => {
    if (!img) return;
    const w = img.width * s, h = img.height * s;
    g.drawImage(img, Math.round(tr.ox + cx * s - w / 2), Math.round(tr.oy + floor * s - h), Math.round(w), Math.round(h));
  };
  if (seasons.includes('christmas')) {
    const garland = decoPicture('garland');
    if (garland) {
      const { x0, x1, y } = DECO_AT.garland;
      const n = Math.max(1, Math.round((x1 - x0) / garland.width));
      const tw = (x1 - x0) / n;
      for (let i = 0; i < n; i++) g.drawImage(garland, Math.round(tr.ox + (x0 + i * tw) * s), Math.round(tr.oy + y * s), Math.round(tw * s), Math.round(garland.height * s));
    }
    put(decoPicture('tree'), DECO_AT.tree.x, DECO_AT.tree.floor);
  }
  if (seasons.includes('halloween')) put(decoPicture('pumpkins'), DECO_AT.pumpkins.x, DECO_AT.pumpkins.floor);
  if (seasons.includes('newyear')) paintNewYear(g, tr);
  g.imageSmoothingEnabled = true;
}

/** The sizes the office is kept composed at now (tests). */
export function keptSizes(): string[] {
  return [...bases.keys()];
}

/** Forget what is kept (tests). */
export function forgetKept(): void {
  bases.clear();
  lacking.clear();
  drops.clear();
  forgetRoofs();
}

// ---------- 0.2: the coffee pot, the pizza, the confetti, the sign on your door ----------

/** The small pictures a frame needs besides the office and its people: the decorations, Friday's pizza. */
export function extraPictures(input: Pick<SceneInput, 'seasons' | 'pizza' | 'graphics'>): DecoPicture[] {
  // In high definition they come with the rest.
  if (input.graphics === 'hd') return [];
  return [...picturesOf(input.seasons), ...(input.pizza ? (['pizza'] as const) : [])];
}

/**
 * The coffee pot under the espresso machine: glass, with what is left of
 * your allowance in coffee. Past the limit, a "no coffee" sign on the
 * machine.
 */
function paintPot(g: Graphics, input: SceneInput, tr: Transform, c: Coffee): void {
  const s = tr.s;
  const X = (v: number) => Math.round(tr.ox + v * s), Y = (v: number) => Math.round(tr.oy + v * s);
  const px = (v: number) => Math.max(1, Math.round(v * s));
  const w = 15, h = 19, x0 = POT.x - w / 2, y0 = POT.bottom - h;
  // Outline, glass, the coffee left, a lid and a handle.
  g.fillStyle = '#20242b';
  g.fillRect(X(x0 - 1), Y(y0 - 1), px(w + 2), px(h + 2));
  g.fillStyle = '#d3e2ea';
  g.fillRect(X(x0), Y(y0 + 2), px(w), px(h - 2));
  const inner = h - 4;
  const fill = Math.round(inner * c.level);
  if (fill > 0) {
    g.fillStyle = '#5a3520';
    g.fillRect(X(x0 + 1), Y(POT.bottom - 1 - fill), px(w - 2), px(fill));
    g.fillStyle = '#7b4a2c';
    g.fillRect(X(x0 + 1), Y(POT.bottom - 1 - fill), px(w - 2), px(1));
  }
  g.fillStyle = '#20242b';
  g.fillRect(X(x0 - 1), Y(y0 - 1), px(w + 2), px(3));
  g.fillRect(X(x0 + w), Y(y0 + 5), px(4), px(2));
  g.fillRect(X(x0 + w + 2), Y(y0 + 5), px(2), px(9));
  g.fillRect(X(x0 + w), Y(y0 + 12), px(4), px(2));
  // A glint on the glass.
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.fillRect(X(x0 + 2), Y(y0 + 4), px(1), px(h - 8));
  if (!c.out) return;
  const { theme, kit } = input;
  const size = Math.max(8, Math.round(9 * s));
  const f = { size, family: theme.fonts.sansBold, color: '#c62828', ink: true };
  const text = input.t(WORDS.noCoffee);
  const tw = kit.measureTracked(g, text, f);
  const cx = X(53), cy = Y(276);
  const bw = Math.round(tw + size), bh = Math.round(size * 1.5);
  g.save();
  g.translate(cx, cy);
  g.rotate(-0.06);
  g.fillStyle = '#20242b';
  g.fillRect(-bw / 2 - 1, -bh / 2 - 1, bw + 2, bh + 2);
  g.fillStyle = '#fbf8ef';
  g.fillRect(-bw / 2, -bh / 2, bw, bh);
  kit.drawTracked(g, text, 0, Math.round(size * 0.36), { ...f, align: 'center' });
  g.restore();
}

function paintPizza(g: Graphics, tr: Transform): void {
  const img = decoPicture('pizza');
  if (!img) return;
  const s = tr.s;
  const w = img.width * s, h = img.height * s;
  g.imageSmoothingEnabled = s !== 1;
  g.drawImage(img, Math.round(tr.ox + PIZZA_AT.x * s - w / 2), Math.round(tr.oy + (PIZZA_AT.top + 2) * s - h), Math.round(w), Math.round(h));
  g.imageSmoothingEnabled = true;
}

/** A small bubble with a sad face over someone looking at the empty pot. */
function paintSadBubble(g: Graphics, tr: Transform, r: Rect): void {
  const s = tr.s;
  const w = Math.max(10, 20 * s), h = Math.max(8, 15 * s);
  const x = r.x - w * 0.35, y = r.y - h - 2 * s;
  roundRect(g, x, y, w, h, h * 0.35);
  g.fillStyle = '#fbfbf7';
  g.fill();
  g.strokeStyle = '#2b2f36';
  g.lineWidth = Math.max(1, 1.4 * s);
  g.stroke();
  g.fillStyle = '#2b2f36';
  const e = Math.max(1, Math.round(2 * s));
  g.fillRect(Math.round(x + w * 0.32 - e / 2), Math.round(y + h * 0.3), e, e);
  g.fillRect(Math.round(x + w * 0.68 - e / 2), Math.round(y + h * 0.3), e, e);
  g.beginPath();
  g.arc(x + w / 2, y + h * 0.88, w * 0.18, Math.PI * 1.15, Math.PI * 1.85);
  g.stroke();
}

const CONFETTI = ['#f2c14e', '#e85d75', '#4cc9f0', '#80ed99', '#c77dff', '#ff9f43'];

/**
 * Confetti over someone who just finished: drifting down while an animation
 * plays (`t`), else some on the floor and some still in the air. Small
 * pieces, no flash.
 */
export function paintConfetti(g: Graphics, tr: Transform, x: number, seed: number, t: number | null): void {
  const r = rng(seed);
  const s = tr.s;
  const top = FLOOR - 175, span = 175;
  for (let k = 0; k < 56; k++) {
    const dx = (r() - 0.5) * 120, p0 = r(), w = r() < 0.5 ? 4 : 3, rest = r() < 0.4;
    let y: number;
    if (t !== null) y = top + ((p0 + t * (1 + (k % 3) * 0.3)) % 1) * span;
    else y = rest ? FLOOR - 1 + Math.round(p0 * 6) : top + p0 * span * 0.85;
    const sway = t !== null ? Math.sin((t + p0) * Math.PI * 4) * 4 : 0;
    g.fillStyle = CONFETTI[k % CONFETTI.length]!;
    g.fillRect(Math.round(tr.ox + (x + dx + sway) * s), Math.round(tr.oy + y * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(3 * s)));
  }
}

/** A sign on your glass door while you are on the phone: they wait. */
function paintOnCall(g: Graphics, input: SceneInput, tr: Transform): void {
  const { theme, kit } = input;
  const s = tr.s;
  const size = Math.max(8, Math.round(11 * Math.pow(s, 0.8)));
  const f = { size, family: theme.fonts.sansBold, color: '#ffffff', ink: true };
  const text = input.t(WORDS.onCallSign);
  const w = kit.measureTracked(g, text, f) + size;
  const cx = Math.round(tr.ox + (GLASS_DOOR.x + GLASS_DOOR.w / 2) * s), cy = Math.round(tr.oy + (GLASS_DOOR.y + 120) * s);
  roundRect(g, Math.round(cx - w / 2), Math.round(cy - size * 0.8), Math.round(w), Math.round(size * 1.6), Math.round(size * 0.35));
  g.fillStyle = '#c62828';
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = Math.max(1, Math.round(size / 10));
  g.stroke();
  kit.drawTracked(g, text, cx, Math.round(cy + size * 0.36), { ...f, align: 'center' });
}
