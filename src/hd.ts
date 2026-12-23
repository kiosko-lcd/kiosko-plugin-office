/**
 * The office in high definition (`graphics: 'hd'`): the same layout and the
 * same meanings as the pixel-art one, from pictures of a 3D office worked
 * out beforehand, light by light (scripts/hd). Here they are only laid over
 * each other: the sky with its weather and the view, the room by day and by
 * night, and over it what each lamp adds (the sun, a desk's screen and lamp
 * when someone sits there, your office when you are in, the rack in green
 * or red).
 *
 * Whoever has waited (or rested) for long gets bored: a game, a set of
 * bricks (theirs to keep on their desk), juggling, a dance, a nap on a beanbag; only naps and the console
 * at night. An office cat comes and goes.
 *
 * It costs more than the pixel-art one: its layers are kept at the tile's
 * size (three laid each frame when it rains or snows, else one), and more
 * pictures are kept decoded.
 */
import type { Canvas, Graphics, Image } from '@kiosko/sdk';
import meta from '../assets/hd.json' with { type: 'json' };
import { lookOf } from './agents.ts';
import { pictureOf, type Needs, type Rect, type Style } from './art.ts';
import { createCanvas } from './canvas.ts';
import { cupStep, paperStep } from './desk.ts';
import { hashString } from './hash.ts';
import { BOSS, EXIT, FLOOR, INTERN_FLOOR, INTERN_SCALE, POSE, SEATS_HD, WORLD, type Actor, type Pose } from './layout.ts';
import { mix, skyColors } from './light.ts';
import type { Box, Transform } from './building.ts';
import { alpha, figuresOf, flashAt, nightStep, type Motion, type NeedsInput, type SceneInput } from './scene.ts';
import { WORDS } from './words.ts';

/** [sx, sy, w, h, x, y, head x, head y, neck x, neck y]: its place in its sheet, and from its feet. */
type Frame = readonly number[];
type Lights = Record<string, readonly number[]>;
interface HdMeta {
  lights: Record<Style, Lights>;
  people: Record<string, Frame[]>[];
  things: Record<string, Frame[]>;
}
export const HD = meta as unknown as HdMeta;

export type HdPose = 'typing' | 'thinking' | 'paper' | 'hand' | 'coffee' | 'slumped' | 'walk' | 'phone' | 'seated' | 'sleep' | 'bricks' | 'juggle' | 'dance' | 'console' | 'stretch';
/** The poses of a person's first sheet; the rest are in the second one (`-x`). */
const WORK = new Set<HdPose>(['typing', 'thinking', 'paper', 'hand', 'coffee', 'slumped', 'walk']);
const PLAIN: Record<Pose, HdPose> = { [POSE.typing]: 'typing', [POSE.thinking]: 'thinking', [POSE.paper]: 'paper', [POSE.hand]: 'hand', [POSE.coffee]: 'coffee', [POSE.slumped]: 'slumped', [POSE.phone]: 'phone', [POSE.seated]: 'seated' };

// ---------- Who is bored ----------

/** This long waiting for you, or resting, and they find something to do. */
export const BORED_AFTER_MS = 10 * 60_000;
/** Each pastime lasts this long; then another. */
const PASTIME_MS = 10 * 60_000;
const PASTIMES: readonly HdPose[] = ['console', 'bricks', 'juggle', 'sleep', 'dance'];
const QUIET: readonly HdPose[] = ['sleep', 'sleep', 'console'];

/** From nine at night to seven in the morning nobody makes a racket. */
const quiet = (now: number) => {
  const h = new Date(now).getHours();
  return h >= 21 || h < 7;
};

/** What a person at rest does: its activity's own pose, or a pastime when it has been there for long. */
export function moodOf(a: Pick<Actor, 'id' | 'pose' | 'place' | 'session'>, now: number): HdPose {
  const plain = PLAIN[a.pose];
  if (a.place === 'desk' || plain === 'seated') return plain;
  const bored = now - a.session.since - BORED_AFTER_MS;
  if (!(bored >= 0)) return plain;
  const list = quiet(now) ? QUIET : PASTIMES;
  return list[(hashString(a.id) + Math.floor(bored / PASTIME_MS)) % list.length]!;
}

/** The sets of bricks there are: whoever builds has one of their own, and another the next time. */
export const SETS = ['castle', 'rocket', 'robot', 'ship', 'dino', 'lighthouse'] as const;
export type BrickSet = (typeof SETS)[number];
const setOf = (id: string, pastime: number): BrickSet => SETS[((hashString(id) >>> 4) + Math.floor(pastime / PASTIMES.length)) % SETS.length]!;

/** The set someone is building, or built in this wait and has beside them: how far it is, 0..7. */
export function buildOf(a: Pick<Actor, 'id' | 'pose' | 'place' | 'session'>, now: number): { set: BrickSet; step: number } | null {
  if (a.place === 'desk') return null;
  const from = a.session.since + BORED_AFTER_MS, last = Math.floor((now - from) / PASTIME_MS);
  if (last >= 0 && moodOf(a, now) === 'bricks') return { set: setOf(a.id, last), step: buildStep(a.session.since, now) };
  // The latest one: no need to look further back than a night.
  for (let k = last - 1; k >= Math.max(0, last - 80); k--) if (moodOf(a, from + (k + 1) * PASTIME_MS - 1) === 'bricks') return { set: setOf(a.id, k), step: 7 };
  return null;
}

/** How far a set of bricks is, 0..7: it grows while the pastime lasts. */
export function buildStep(since: number, now: number): number {
  const into = Math.max(0, now - since - BORED_AFTER_MS) % PASTIME_MS;
  return Math.min(7, Math.floor((into / PASTIME_MS) * 8));
}

// ---------- Frames ----------

const pingPong = [0, 1, 2, 1] as const;
/** The frame of a pose at step `i` (8 a second, or 6 in a visit): every cycle is back at its first frame after 24. */
export function frameOf(pose: HdPose, i: number, shift = 0): number {
  switch (pose) {
    case 'typing': return (i + shift) % 4;
    case 'thinking':
    case 'coffee': return Math.floor((i + shift * 2) / 6) % 4;
    case 'paper':
    case 'seated': return Math.floor((i + shift * 3) / 12) % 2;
    case 'hand': return Math.floor((i + shift) / 2) % 4;
    case 'bricks': return Math.floor((i + shift) / 3) % 4;
    case 'juggle': return i % 4;
    case 'dance': return Math.floor((i + shift) / 2) % 4;
    case 'console': return [0, 1, 0, 2][Math.floor((i + shift) / 3) % 4]!;
    case 'walk': return (i + shift) % 8;
    default: return pingPong[Math.floor((i + shift) / 6) % 4]!;
  }
}

export interface HdFigure {
  id: string;
  x: number;
  person: number;
  pose: HdPose;
  frame: number;
  flip: boolean;
  alpha: number;
  actor: Actor | null;
  intern: boolean;
}

/** The step everyone is at: the animation's, or in a still picture one that changes with the minute (where nothing is animated, the office isn't frozen either). */
export const stepOf = (m: Motion | undefined, now: number): number => (m && m.kind !== 'walk' ? m.i : Math.floor(now / 60_000) * 7);

/** How far a whole step cycle takes a person, office pixels. */
const STRIDE = 78;

type Moment = Pick<NeedsInput, 'fine' | 'layout' | 'motion' | 'you' | 'now' | 'light'>;

/** Everyone in this frame, back to front, you included. */
export function hdFigures(input: Moment): HdFigure[] {
  const m = input.motion;
  const walk = m?.kind === 'walk' && m.t < 1 ? m : null;
  const i = stepOf(m, input.now);
  const out: HdFigure[] = [];
  const busy = input.layout.actors.filter((a) => a.pose === POSE.typing || a.pose === POSE.thinking);
  // Now and then someone at work stretches.
  const beat = m?.kind === 'work' ? hashString(`${m.seed ?? 0}:${Math.floor(i / 24)}`) : 1;
  const stretcher = busy.length && beat % 3 === 0 ? busy[(beat >>> 4) % busy.length]!.id : null;
  for (const f of figuresOf(input.layout, m)) {
    const a = f.actor;
    let from: number | null = null, to = f.x;
    if (walk) {
      const was = walk.from[f.id];
      if (a) (from = was ? was.x : EXIT), (to = a.x);
      else if (f.intern) {
        const intern = input.layout.interns.find((q) => q.id === f.id), gone = walk.gone.find((q) => q.id === f.id);
        from = intern ? (was ? was.x : intern.home) : gone ? gone.x : null;
        to = intern ? intern.x : (gone?.to ?? f.x);
      } else {
        const gone = walk.gone.find((q) => q.id === f.id);
        if (gone) (from = gone.x), (to = EXIT);
      }
    }
    const base = { id: f.id, x: f.x, person: f.person, alpha: f.alpha, actor: a, intern: f.intern };
    if (from !== null && Math.abs(to - from) > 1) {
      out.push({ ...base, pose: 'walk', frame: Math.floor((Math.abs(f.x - from) / (STRIDE * (f.intern ? INTERN_SCALE : 1))) * 8) % 8, flip: to < from });
      continue;
    }
    let pose = a ? moodOf(a, input.now) : PLAIN[f.pose];
    const shift = a ? a.slot : f.intern ? hashString(f.id) % 12 : 0;
    let frame = frameOf(pose, i, shift);
    const k = i % 24;
    if (a && a.id === stretcher && k >= 6 && k < 18 && pictureOf(sheetOf(hdDir(input), a.person, 'stretch', nightStep(input.light.night) >= 0.5 ? 'night' : 'day'))) {
      pose = 'stretch';
      frame = k < 8 || k >= 16 ? 0 : k < 10 || k >= 14 ? 2 : 1;
    }
    out.push({ ...base, pose, frame, flip: a?.place === 'desk' && a.slot === 7 });
  }
  const you = input.you;
  if (you && you.state !== 'out') {
    const pose: HdPose = you.state === 'call' ? 'phone' : 'typing';
    out.push({ id: '~you', x: BOSS.x, person: you.person, pose, frame: frameOf(pose, i, 1), flip: true, alpha: 1, actor: null, intern: false });
  }
  const depth = (f: HdFigure) => (f.intern ? 2 : f.actor?.place === 'desk' || f.id === '~you' ? 0 : 1);
  return out.sort((a, b) => depth(a) - depth(b) || a.x - b.x);
}

/** A figure's frame in the pictures' data (the first of its pose if there is no such one). */
export function cellOf(f: Pick<HdFigure, 'person' | 'pose' | 'frame'>): Frame | null {
  const list = HD.people[f.person]?.[f.pose];
  return list?.[f.frame] ?? list?.[0] ?? null;
}

/** The person without its shadow, on the panel: what labels stand on and taps land on. */
export function hdRect(tr: Transform, f: Pick<HdFigure, 'person' | 'pose' | 'frame' | 'x' | 'flip' | 'intern'>): Rect {
  const c = cellOf(f);
  const k = tr.s * (f.intern ? INTERN_SCALE : 1);
  // The resting frame's head, so that labels don't bob.
  const still = cellOf({ ...f, frame: 0 }) ?? c;
  const hx = (still?.[6] ?? 0) * (f.flip ? -1 : 1), top = still?.[7] ?? -120;
  const feet = FLOOR + (f.intern ? INTERN_FLOOR : 0);
  const w = 58 * k;
  return { x: Math.round(tr.ox + f.x * tr.s + hx * k - w / 2), y: Math.round(tr.oy + feet * tr.s + top * k), w: Math.round(w), h: Math.round(-top * k) };
}

/** Where a label stands: over the head, but for whoever is on the floor among people standing, as high as theirs (else it would cover a neighbour's face). */
export function hdLabelRect(tr: Transform, f: Pick<HdFigure, 'person' | 'pose' | 'frame' | 'x' | 'flip' | 'intern'>): Rect {
  const r = hdRect(tr, f);
  if (f.pose !== 'sleep' && f.pose !== 'bricks') return r;
  const top = hdRect(tr, { ...f, pose: 'coffee', frame: 0 }).y;
  return { ...r, y: Math.min(r.y, top), h: r.y + r.h - Math.min(r.y, top) };
}

// ---------- The pictures a frame needs ----------

type When = 'day' | 'night';
/**
 * On a screen that shows the office much larger than its pictures (4K), others
 * twice their size: the same names in a folder of their own, everything in
 * them at the same places times two.
 */
const FINE_FROM = 1.3;
export const isFine = (s: number): boolean => s > FINE_FROM;
/** Where a frame's pictures are. */
export const hdDir = (i: { fine?: boolean | undefined }): string => (i.fine ? 'hd/2x' : 'hd');
/** How many of its pixels are one of the office's. */
const finer = (name: string) => (name.startsWith('hd/2x/') ? 2 : 1);

const sheetOf = (dir: string, person: number, pose: HdPose, when: When) => `${dir}/p${String(person).padStart(2, '0')}${WORK.has(pose) ? '' : '-x'}-${when}.webp`;
const LAND_BY_NIGHT = (style: Style) => style !== 'space';
const AURORA = new Set<Style>(['nordic', 'cabin']);
export const auroraIn = (i: Pick<SceneInput, 'style' | 'light' | 'sky' | 'paintSky'>) => i.paintSky && AURORA.has(i.style) && nightStep(i.light.night) > 0.8 && i.sky.clouds < 0.4;

/** How strong the sun comes in, 0..1. */
export function sunIn(i: Pick<SceneInput, 'style' | 'light' | 'sky' | 'paintSky'>): number {
  const up = Math.max(0, Math.min(1, (i.light.elevation + 1) / 9)) * (1 - nightStep(i.light.night));
  if (!i.paintSky) return up;
  const wet = i.style === 'space' ? 0 : Math.max(i.sky.clouds > 0.3 ? (i.sky.clouds - 0.3) / 0.6 : 0, i.sky.fog, i.sky.rain, i.sky.storm ? 1 : 0);
  return Math.round(up * Math.max(0, 1 - wet) * 12) / 12;
}

export function hdNeeds(input: NeedsInput): Needs {
  const night = nightStep(input.light.night), style = input.style;
  const whens: When[] = [...(night < 1 ? (['day'] as const) : []), ...(night > 0 ? (['night'] as const) : [])];
  const dir = hdDir(input), files = new Set<string>([`${dir}/${style}-lights.webp`]);
  for (const w of whens) {
    files.add(`${dir}/${style}-${w}.webp`).add(`${dir}/things-${w}.webp`);
    files.add(`${dir}/${style}-land-${LAND_BY_NIGHT(style) ? w : 'day'}.webp`);
  }
  if (sunIn(input) > 0) files.add(`${dir}/${style}-sun.webp`);
  if (auroraIn(input)) files.add(`hd/${style}-aurora.webp`);
  for (const f of hdFigures(input)) for (const w of whens) files.add(sheetOf(dir, f.person, f.pose, w));
  return { style, day: night < 1, night: night > 0, sky: false, people: [], files: [...files] };
}

// ---------- The layers (kept) ----------

interface Layers {
  skyKey: string;
  roomKey: string;
  glowKey: string;
  sky: Canvas;
  room: Canvas;
  glow: Canvas;
  /** The three together, for when nothing falls between the sky and the room: one picture a frame. */
  flat: Canvas;
  flatKey: string;
  stale?: boolean;
}
const kept = new Map<string, Layers>();
/** Tiles kept (each with its floors): with fewer than the screens there are, each would compose its layers again every frame. */
const MAX_KEPT = 4;

/** Forget the layers (tests). */
export function forgetLayers(): void {
  kept.clear();
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where the windows are, top and bottom (office pixels): the view's strip. */
const VIEW = { y: 84, h: 260 } as const;

export function glowSpot(g: Graphics, x: number, y: number, r: number, color: string, a: number): void {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, alpha(color, a));
  q.addColorStop(0.35, alpha(color, a * 0.4));
  q.addColorStop(1, alpha(color, 0));
  g.fillStyle = q;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** What glows on the horizon by night. */
const HORIZON: Partial<Record<Style, string>> = { loft: '#c4705c', modern: '#7a5cb8', nordic: '#2f7f96', tropical: '#b0527a', cabin: '#40639c' };

/**
 * The sky and the view, in office pixels (the context is already scaled).
 * `tall`: how much of the sky is seen, when it is more than the windows'
 * (over the roof): stars and clouds go on down there.
 */
export function paintView(g: Graphics, input: SceneInput, land: { day: Image | null; night: Image | null; aurora: Image | null }, tall = 0): void {
  const { sky, light, style } = input;
  const deep = Math.max(VIEW.h, tall);
  const all = () => g.fillRect(-WORLD.w, 0, WORLD.w * 3, WORLD.h + tall);
  const night = nightStep(light.night);
  if (style === 'space') {
    const img = land.day ?? land.night;
    if (img) g.drawImage(img, 0, VIEW.y, WORLD.w, VIEW.h);
    return;
  }
  const clouds = input.paintSky ? sky.clouds : 0.15;
  let [top, bottom] = skyColors(input.paintSky ? light.elevation : 35, clouds);
  if (style === 'retro') {
    // Always a bit of a synthwave evening.
    top = mix(mix(top, '#5b2f9e', 0.55), '#0b0524', night * 0.8);
    bottom = mix(mix(bottom, '#ff9cc0', 0.6), '#5a1a6e', night * 0.75);
  }
  const grad = g.createLinearGradient(0, VIEW.y, 0, VIEW.y + deep * 0.85);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  all();
  // By night the horizon glows with what is under it: the city, the last of the dusk.
  const horizon = (a: number) => {
    const c = HORIZON[style];
    if (!c || night <= 0) return;
    const q = g.createLinearGradient(0, VIEW.y + 90, 0, VIEW.y + deep * 0.85);
    q.addColorStop(0, alpha(c, 0));
    q.addColorStop(0.5, alpha(c, a * 0.3 * night));
    q.addColorStop(1, alpha(c, a * night));
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = q;
    all();
    g.globalCompositeOperation = 'source-over';
  };
  horizon(0.5);
  const r = rng(hashString(style) ^ 0x51ed);
  const dark = Math.max(0, (night - 0.5) * 2) * Math.max(0, 1 - clouds * 1.6);
  if (dark > 0) {
    for (let i = 0; i < 260; i++) {
      const x = r() * WORLD.w, y = VIEW.y + Math.pow(r(), 1.4) * 190, m = r();
      g.fillStyle = `rgba(${m > 0.8 ? '190,210,255' : '255,250,238'},${(dark * (0.25 + m * 0.7)).toFixed(3)})`;
      g.beginPath();
      g.arc(x, y, 0.45 + m * m * 0.85, 0, Math.PI * 2);
      g.fill();
      if (m > 0.965) glowSpot(g, x, y, 7, '#cfdcff', dark * 0.5);
    }
    // More of them where there is more sky.
    const more = rng(977);
    for (let i = 0; i < (tall > 200 ? tall * 0.9 : 0); i++) {
      const m = more();
      g.fillStyle = `rgba(255,250,238,${(dark * (0.2 + m * 0.6)).toFixed(3)})`;
      g.beginPath();
      g.arc(more() * WORLD.w, VIEW.y + 150 + more() * tall, 0.45 + m * m * 0.85, 0, Math.PI * 2);
      g.fill();
    }
    if (land.aurora) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = dark;
      g.drawImage(land.aurora, 0, VIEW.y, WORLD.w, VIEW.h);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    const mx = style === 'retro' ? -500 : 872, my = 128;
    glowSpot(g, mx, my, 130, '#b9c9ff', dark * 0.42);
    g.fillStyle = alpha('#f4f1e4', dark);
    g.beginPath();
    g.arc(mx, my, 16, 0, Math.PI * 2);
    g.fill();
    for (const [x, y, q] of [[-6, -3, 3.8], [4, 4, 4.6], [6, -7, 2.4]] as const) {
      g.fillStyle = alpha('#cfcab8', dark * 0.7);
      g.beginPath();
      g.arc(mx + x, my + y, q, 0, Math.PI * 2);
      g.fill();
    }
  } else if (light.elevation > -3 && clouds < 0.75 && style !== 'retro') {
    const h = Math.max(0, Math.min(1, light.elevation / 32)), x = 700, y = VIEW.y + 165 - h * 150, k = 1 - clouds;
    glowSpot(g, x, y, 260, mix('#ffb25e', '#fff3d2', h), 0.75 * k);
    g.fillStyle = alpha('#fffbea', 0.95 * k);
    g.beginPath();
    g.arc(x, y, 11, 0, Math.PI * 2);
    g.fill();
  }
  if (clouds > 0) {
    const wet = Math.max(sky.rain, sky.snow * 0.6, sky.storm ? 1 : 0);
    const warm = input.paintSky ? light.warmth : 0;
    const lit = mix(mix(mix('#ffffff', '#a7afbd', wet), '#ffc9a0', warm * 0.6), mix('#4a546c', '#2a303d', wet), night);
    const shade = mix(mix(mix('#b9c6d8', '#6c7584', wet), '#c07c78', warm * 0.6), mix('#262e40', '#161a24', wet), night);
    const puff = (x: number, y: number, q: number, color: string, a: number) => {
      const c = g.createRadialGradient(x, y, 0, x, y, q);
      c.addColorStop(0, alpha(color, a));
      c.addColorStop(0.55, alpha(color, a * 0.62));
      c.addColorStop(1, alpha(color, 0));
      g.fillStyle = c;
      g.fillRect(x - q, y - q, q * 2, q * 2);
    };
    const n = Math.round(4 + clouds * 20);
    for (let i = 0; i < n; i++) {
      // A cumulus: a flat base, heaped in the middle; many small puffs, the shaded side first, the lit tops last.
      const far = r(), cx = ((i + r() * 0.9) / n) * WORLD.w, cy = VIEW.y + 26 + (1 - far) * 52 + r() * 26 + clouds * 20, w = (34 + r() * 62) * (0.7 + clouds * 0.7) * (0.6 + far * 0.6), tall = w * (0.34 + r() * 0.2), a = 0.2 + clouds * 0.22;
      const heaps = Array.from({ length: 3 }, () => (r() - 0.5) * 1.1);
      const puffs = Array.from({ length: 46 }, () => {
        const x = (r() + r() - 1) * 1.05, top = Math.max(...heaps.map((h) => 1 - Math.abs(x - h) * 1.7), 0.16) * Math.sqrt(Math.max(0, 1 - x * x)), y = r();
        return { x: x * w, y: y * top * tall, q: w * (0.1 + 0.13 * (1 - Math.abs(x)) * (1 - y * 0.45)) + 4, y1: y };
      }).sort((p, q) => p.y - q.y);
      for (const p of puffs) puff(cx + p.x, cy - p.y + 5, p.q * 1.15, shade, a * 0.8);
      for (const p of puffs) puff(cx + p.x - p.q * 0.12, cy - p.y - p.q * 0.22, p.q, mix(shade, lit, 0.45 + 0.55 * p.y1), a * 1.25);
    }
    if (clouds > 0.7) {
      g.fillStyle = alpha(mix(lit, shade, 0.5), (clouds - 0.7) * 1.4);
      all();
    }
  }
  if (land.day && night < 1) g.drawImage(land.day, 0, VIEW.y, WORLD.w, VIEW.h);
  if (land.night && night > 0) {
    g.globalAlpha = night;
    g.drawImage(land.night, 0, VIEW.y, WORLD.w, VIEW.h);
    g.globalAlpha = 1;
    horizon(0.1);
  }
  if (!input.paintSky) return;
  // Under clouds the view loses its colour; at dusk it turns golden.
  if (clouds > 0.5 || light.warmth > 0) {
    const h = g.createLinearGradient(0, VIEW.y + 70, 0, VIEW.y + VIEW.h);
    const c = light.warmth > 0 && clouds < 0.6 ? mix('#ff9a4a', '#7a3a4e', night) : mix('#8e98a6', '#141924', night);
    const a = light.warmth > 0 && clouds < 0.6 ? light.warmth * 0.3 : (clouds - 0.5) * 0.55;
    h.addColorStop(0, alpha(c, a * 0.4));
    h.addColorStop(1, alpha(c, a));
    g.fillStyle = h;
    all();
  }
  const fog = Math.max(sky.fog, sky.snow * 0.45, sky.rain * 0.35);
  if (fog > 0) {
    const veil = mix('#d3d9e0', '#3d4452', night);
    const f = g.createLinearGradient(0, VIEW.y, 0, VIEW.y + VIEW.h);
    f.addColorStop(0, alpha(veil, 0.35 * fog));
    f.addColorStop(1, alpha(veil, 0.94 * fog));
    g.fillStyle = f;
    all();
  }
}

/** `at`: the seats with someone at them (their screens and lamps are on). */
function layersFor(input: SceneInput, box: Box, tr: Transform, at: readonly number[]): Layers | null {
  const w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h)), size = input.floor?.key ?? `${w}x${h}`;
  const { style, light, sky } = input, dir = hdDir(input);
  const night = nightStep(light.night), sun = sunIn(input), warm = Math.round(light.warmth * 12) / 12;
  const day = night < 1 ? pictureOf(`${dir}/${style}-day.webp`) : null, dark = night > 0 ? pictureOf(`${dir}/${style}-night.webp`) : null;
  const landDay = night < 1 || style === 'space' ? pictureOf(`${dir}/${style}-land-day.webp`) : null, landNight = night > 0 && LAND_BY_NIGHT(style) ? pictureOf(`${dir}/${style}-land-night.webp`) : null;
  const lights = pictureOf(`${dir}/${style}-lights.webp`), rays = sun > 0 ? pictureOf(`${dir}/${style}-sun.webp`) : null, aurora = auroraIn(input) ? pictureOf(`hd/${style}-aurora.webp`) : null;
  let k = kept.get(size);
  /** Another light's picture isn't there yet: the layers composed before stand in. */
  const missing = (night < 1 && !day) || (night > 0 && !dark) || !lights || (sun > 0 && !rays) || !(landDay || landNight);
  if (missing) return k && k.roomKey.startsWith(`${style}|`) ? { ...k, stale: true } : null;
  if (!k || k.sky.width !== w || k.sky.height !== h) k = { skyKey: '', roomKey: '', glowKey: '', sky: createCanvas(w, h), room: createCanvas(w, h), glow: createCanvas(w, h), flat: createCanvas(w, h), flatKey: '' };
  kept.delete(size);
  kept.set(size, k);
  keepTiles(kept, MAX_KEPT);
  const x = tr.ox - box.x, y = tr.oy - box.y;
  const start = (c: Canvas) => {
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, w, h);
    g.setTransform(tr.s, 0, 0, tr.s, x, y);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    return g;
  };
  const skyKey = `${style}|${night}|${warm}|${input.paintSky}|${Math.round(light.elevation)}|${sky.kind}|${Math.round(sky.clouds * 10)}|${Math.round(sky.fog * 10)}|${!!aurora}`;
  if (k.skyKey !== skyKey) {
    paintView(start(k.sky), input, { day: landDay, night: landNight, aurora });
    k.skyKey = skyKey;
  }
  const roomKey = `${style}|${night}|${warm}`;
  if (k.roomKey !== roomKey) {
    const g = start(k.room);
    if (day) g.drawImage(day, 0, 0, WORLD.w, WORLD.h);
    if (dark) {
      g.globalAlpha = night;
      g.drawImage(dark, 0, 0, WORLD.w, WORLD.h);
      g.globalAlpha = 1;
    }
    if (warm > 0 && style !== 'space') {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(255,130,60,${(0.13 * warm * (1 - night * 0.6)).toFixed(3)})`;
      g.fillRect(0, 0, WORLD.w, WORLD.h);
    }
    k.roomKey = roomKey;
  }
  const boss = !!input.you && input.you.state !== 'out', rack = input.rack === 'failed' ? 'red' : input.rack === 'running' ? 'green' : '';
  const glowKey = `${style}|${night}|${sun}|${warm}|${at.join(',')}|${boss}|${rack}`;
  if (k.glowKey !== glowKey) {
    const g = start(k.glow);
    g.fillStyle = '#000';
    g.fillRect(-WORLD.w, -WORLD.h, WORLD.w * 3, WORLD.h * 3);
    if (rays) {
      g.globalAlpha = sun;
      g.drawImage(rays, 0, 0, WORLD.w, WORLD.h);
      g.globalAlpha = 1;
      if (warm > 0) {
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = mix('#ffffff', '#ff9a50', warm);
        g.fillRect(0, 0, WORLD.w, WORLD.h);
      }
    }
    g.globalCompositeOperation = 'lighter';
    const q = input.fine ? 2 : 1;
    const lamp = (name: string, a: number) => {
      const l = HD.lights[style]?.[name];
      if (!l) return;
      g.globalAlpha = a;
      g.drawImage(lights!, l[0]! * q, l[1]! * q, l[2]! * q, l[3]! * q, l[4]!, l[5]!, l[2]!, l[3]!);
    };
    const on = 0.35 + 0.65 * night;
    for (const s of at) lamp(`seat${s}`, on);
    if (boss) lamp('boss', on);
    if (rack) lamp(rack, 0.45 + 0.55 * night);
    g.globalAlpha = 1;
    k.glowKey = glowKey;
  }
  return k;
}

// ---------- Rain, snow, lightning: between the sky and the room ----------

interface Drop {
  x: number;
  y: number;
  z: number;
  laps: number;
}
const drops = new Map<string, Drop[]>();
function dropsOf(kind: 'rain' | 'snow'): Drop[] {
  let d = drops.get(kind);
  if (!d) {
    const r = rng(hashString(kind));
    d = Array.from({ length: 900 }, () => {
      const z = r();
      return { x: r(), y: r(), z, laps: kind === 'rain' ? 5 + Math.round(z * 4) : 1 + Math.round(z) };
    });
    drops.set(kind, d);
  }
  return d;
}

/** Falling at this frame? */
export const fallKind = (i: Pick<SceneInput, 'paintSky' | 'style' | 'sky'>): 'rain' | 'snow' | null => (!i.paintSky || i.style === 'space' ? null : i.sky.snow > 0 ? 'snow' : i.sky.rain > 0 ? 'rain' : null);

export function paintFallHd(g: Graphics, input: SceneInput, tr: Transform, t: number): void {
  const kind = fallKind(input);
  if (!kind) return;
  const amount = kind === 'snow' ? input.sky.snow : input.sky.rain, list = dropsOf(kind), n = Math.round(180 + amount * (list.length - 180));
  const X = (v: number) => tr.ox + v * tr.s, Y = (v: number) => tr.oy + v * tr.s, H = VIEW.h + 30;
  const dark = input.light.night > 0.5;
  // Far to near, in three goes: thinner and fainter behind.
  for (const [lo, hi] of [[0, 0.34], [0.34, 0.7], [0.7, 1.01]] as const) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const d = list[i]!;
      if (d.z < lo || d.z >= hi) continue;
      const y = VIEW.y - 15 + ((d.y + d.laps * t) % 1) * H;
      if (kind === 'rain') {
        const len = 7 + d.z * 15, x = d.x * (WORLD.w + 40) - (y - VIEW.y) * 0.16;
        g.moveTo(X(x), Y(y));
        g.lineTo(X(x - len * 0.16), Y(y + len));
      } else {
        const x = d.x * WORLD.w + Math.sin((t * (1 + (i % 2)) + d.y) * Math.PI * 2) * 6, q = (0.7 + d.z * 1.7) * tr.s;
        g.moveTo(X(x) + q, Y(y));
        g.arc(X(x), Y(y), q, 0, Math.PI * 2);
      }
    }
    const a = 0.25 + hi * 0.4;
    if (kind === 'rain') {
      g.strokeStyle = `rgba(${dark ? '150,172,210' : '225,234,246'},${(a * 0.8).toFixed(3)})`;
      g.lineWidth = Math.max(0.6, (0.6 + hi * 0.7) * tr.s);
      g.stroke();
    } else {
      g.fillStyle = `rgba(${dark ? '205,214,235' : '255,255,255'},${Math.min(1, a + 0.25).toFixed(3)})`;
      g.fill();
    }
  }
}

function paintBolt(g: Graphics, tr: Transform, i: number, seed: number): number {
  const f = flashAt(i);
  if (!f.sky) return 0;
  g.fillStyle = `rgba(206,216,255,${(f.sky * 0.8).toFixed(3)})`;
  g.fillRect(tr.ox, tr.oy + VIEW.y * tr.s, WORLD.w * tr.s, VIEW.h * tr.s);
  if (f.bolt) {
    const r = rng(seed);
    const path = (x: number, y: number, end: number, w: number) => {
      const pts: [number, number][] = [[x, y]];
      while (y < end) {
        x += (r() - 0.5) * 34;
        y += 8 + r() * 14;
        pts.push([x, y]);
        if (w > 2 && r() < 0.22) path(x, y, Math.min(end, y + 40 + r() * 40), w * 0.45);
      }
      for (const [k, c] of [[4, 'rgba(150,170,255,0.35)'], [1, '#ffffff']] as const) {
        g.strokeStyle = c;
        g.lineWidth = Math.max(1, w * k * tr.s);
        g.lineJoin = 'round';
        g.beginPath();
        pts.forEach(([px, py], q) => (q ? g.lineTo(tr.ox + px * tr.s, tr.oy + py * tr.s) : g.moveTo(tr.ox + px * tr.s, tr.oy + py * tr.s)));
        g.stroke();
      }
    };
    path(560 + r() * 460, VIEW.y - 4, VIEW.y + 170, 2.2);
  }
  return f.room;
}

// ---------- On the desks ----------

/** The screens' corners from the seat, feet's line: top left, top right, bottom left. */
const MONITOR = [[41.4, -87.9], [68, -84.6], [42.2, -64]] as const;
const LAPTOP = [[42.4, -69.3], [52.1, -67], [39.9, -55.1]] as const;
const CODE = ['#7dd3fc', '#c4b5fd', '#86efac', '#fcd34d', '#f9a8d4', '#cbd5e1'] as const;

/** What a screen shows: code going by at work, a few thoughts, or a red error when stuck. */
function paintScreen(g: Graphics, tr: Transform, x: number, flip: boolean, laptop: boolean, what: 'code' | 'think' | 'error' | 'call', color: string, seed: number, i: number): void {
  const q = laptop ? LAPTOP : MONITOR, k = flip ? -1 : 1, s = tr.s;
  const P = q.map(([px, py]) => [tr.ox + (x + px * k) * s, tr.oy + (FLOOR + py) * s] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
  g.save();
  g.transform((P[1][0] - P[0][0]) / 100, (P[1][1] - P[0][1]) / 100, (P[2][0] - P[0][0]) / 60, (P[2][1] - P[0][1]) / 60, P[0][0], P[0][1]);
  g.beginPath();
  g.rect(4, 4, 92, 52);
  g.clip();
  g.fillStyle = what === 'error' ? '#3a0d14' : '#101a30';
  g.fillRect(0, 0, 100, 60);
  g.fillStyle = what === 'error' ? '#ff4d4d' : color;
  g.fillRect(4, 4, 92, 7);
  if (what === 'error') {
    g.beginPath();
    g.moveTo(50, 17);
    g.lineTo(66, 45);
    g.lineTo(34, 45);
    g.closePath();
    g.fill();
    g.fillStyle = '#3a0d14';
    g.fillRect(48, 26, 4, 10);
    g.fillRect(48, 39, 4, 3.5);
  } else if (what === 'think') {
    for (let d = 0; d < 3; d++) {
      g.fillStyle = Math.floor(i / 4) % 4 > d ? '#e2e8f0' : 'rgba(226,232,240,0.35)';
      g.beginPath();
      g.arc(32 + d * 18, 34, 6, 0, Math.PI * 2);
      g.fill();
    }
  } else if (what === 'call') {
    for (const [cx, c] of [[30, '#f2b89a'], [70, '#9c6b4e']] as const) {
      g.fillStyle = '#26365c';
      g.fillRect(cx - 17, 16, 34, 34);
      g.fillStyle = c;
      g.beginPath();
      g.arc(cx, 30, 8, 0, Math.PI * 2);
      g.fill();
      g.fillRect(cx - 11, 41, 22, 9);
    }
  } else {
    const scroll = Math.floor(i / 6);
    for (let l = 0; l < 6; l++) {
      const h = hashString(`${seed}:${l + (scroll % 4)}`), indent = (h % 4) * 7;
      let cx = 9 + indent;
      for (let w = 0; w < 3 && cx < 86; w++) {
        const len = 7 + ((h >>> (4 + w * 5)) % 17);
        g.fillStyle = CODE[(h >>> (w * 3)) % CODE.length]!;
        g.fillRect(cx, 15 + l * 7, Math.min(len, 92 - cx), 3.6);
        cx += len + 4;
      }
    }
  }
  g.restore();
}

function paintDesk(g: Graphics, tr: Transform, a: Actor): void {
  const papers = paperStep(a.session), cups = cupStep(a.session);
  if (!papers && !cups) return;
  const k = a.slot === 7 ? -1 : 1, s = tr.s, top = FLOOR - 49;
  const X = (v: number) => tr.ox + (a.x + v * k) * s, Y = (v: number) => tr.oy + v * s;
  if (papers) {
    const n = [0, 2, 4, 7, 11, 15][papers]!;
    for (let q = 0; q < n; q++) {
      const y = top - q * 1.35, dx = ((hashString(`${a.id}${q}`) % 5) - 2) * 0.5;
      g.fillStyle = q === n - 1 ? '#ffffff' : q % 2 ? '#d8d4c9' : '#f3efe4';
      g.beginPath();
      g.moveTo(X(50 + dx), Y(y));
      g.lineTo(X(65 + dx), Y(y));
      g.lineTo(X(65.6 + dx), Y(y - 2.6));
      g.lineTo(X(51.6 + dx), Y(y - 2.6));
      g.closePath();
      g.fill();
    }
  }
  for (let q = 0; q < cups; q++) {
    const x = 31 + q * 5.4, y = top + (q % 2 ? 0.6 : -1.2), w = 4.6 * s, h = 7 * s;
    const c = g.createLinearGradient(X(x) - w / 2, 0, X(x) + w / 2, 0);
    c.addColorStop(0, '#fffdf8');
    c.addColorStop(1, '#b9b0a2');
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(X(x) - w / 2, Y(y) - h);
    g.lineTo(X(x) + w / 2, Y(y) - h);
    g.lineTo(X(x) + w * 0.36, Y(y));
    g.lineTo(X(x) - w * 0.36, Y(y));
    g.closePath();
    g.fill();
    g.fillStyle = '#4a2c19';
    g.beginPath();
    g.ellipse(X(x), Y(y) - h, w / 2, w * 0.17, 0, 0, Math.PI * 2);
    g.fill();
  }
}

/** The coffee pot by the machine, with what is left of your allowance. */
function paintPotHd(g: Graphics, input: SceneInput, tr: Transform): void {
  const c = input.coffee;
  if (!c) return;
  const s = tr.s, X = (v: number) => tr.ox + v * s, Y = (v: number) => tr.oy + v * s, x = 21, b = 319, h = 21, w = 9.5;
  const body = (y0: number) => {
    g.beginPath();
    const at = (y: number) => w * (0.72 + 0.28 * Math.sin(Math.min(1, ((b - y) / h) * 1.15) * Math.PI));
    g.moveTo(X(x - at(b)), Y(b));
    for (let y = b; y >= y0; y -= 1.5) g.lineTo(X(x - at(y)), Y(y));
    for (let y = y0; y <= b; y += 1.5) g.lineTo(X(x + at(y)), Y(y));
    g.closePath();
  };
  g.strokeStyle = '#15171c';
  g.lineWidth = 2.2 * s;
  g.beginPath();
  g.arc(X(x + w), Y(b - h * 0.52), 5.5 * s, -1.3, 1.3);
  g.stroke();
  body(b - h);
  g.fillStyle = 'rgba(214,232,242,0.5)';
  g.fill();
  if (c.level > 0.02) {
    body(b - 1.5 - (h - 4) * Math.min(1, c.level));
    const q = g.createLinearGradient(X(x - w), 0, X(x + w), 0);
    q.addColorStop(0, '#7a4524');
    q.addColorStop(0.5, '#3a1d0e');
    q.addColorStop(1, '#221008');
    g.fillStyle = q;
    g.fill();
  }
  g.fillStyle = '#15171c';
  g.fillRect(X(x - 7), Y(b - h - 2.5), 14 * s, 3.4 * s);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillRect(X(x - 6), Y(b - h + 4), 1.3 * s, 11 * s);
  if (!c.out) return;
  const { theme, kit } = input, size = Math.max(8, Math.round(9 * s)), f = { size, family: theme.fonts.sansBold, color: '#c62828', ink: true }, text = input.t(WORDS.noCoffee);
  const tw = kit.measureTracked(g, text, f) + size, th = size * 1.6;
  g.save();
  g.translate(X(12) + tw / 2, Y(284));
  g.rotate(-0.05);
  g.fillStyle = '#fbf8ef';
  g.beginPath();
  g.roundRect(-tw / 2, -th / 2, tw, th, size * 0.25);
  g.fill();
  kit.drawTracked(g, text, 0, Math.round(size * 0.36), { ...f, align: 'center' });
  g.restore();
}

// ---------- People and things ----------

/** Draws a frame by day, by night or in between, standing at (x, feet). */
function put(g: Graphics, tr: Transform, night: number, name: (w: When) => string, c: Frame, x: number, feet: number, o: { flip?: boolean; scale?: number; alpha?: number } = {}): boolean {
  const day = night < 1 ? pictureOf(name('day')) : null, dark = night > 0 ? pictureOf(name('night')) : null;
  if ((night < 1 && !day) || (night > 0 && !dark)) return false;
  const k = tr.s * (o.scale ?? 1), X = tr.ox + x * tr.s, Y = Math.round(tr.oy + feet * tr.s + c[5]! * k), w = c[2]! * k, h = c[3]! * k;
  const a = o.alpha ?? 1, q = finer(name(day ? 'day' : 'night'));
  g.save();
  if (o.flip) {
    g.translate(Math.round(X - c[4]! * k), Y);
    g.scale(-1, 1);
  } else g.translate(Math.round(X + c[4]! * k), Y);
  if (day) {
    g.globalAlpha = a;
    g.drawImage(day, c[0]! * q, c[1]! * q, c[2]! * q, c[3]! * q, 0, 0, w, h);
  }
  if (dark) {
    g.globalAlpha = a * (day ? night : 1);
    g.drawImage(dark, c[0]! * q, c[1]! * q, c[2]! * q, c[3]! * q, 0, 0, w, h);
  }
  g.restore();
  return true;
}

/** On top of a desk's screen, from its chair and the floor. */
const TROPHY = { x: 56, up: 82 };
/** At the meeting table, with laptops: in its middle. */
const TABLE = { x: 57, up: 48 };

/** Something finished: little stars around it. */
function paintTwinkles(g: Graphics, tr: Transform, x: number, y: number, i: number): void {
  g.save();
  g.fillStyle = '#fff3b0';
  for (let k = 0; k < 5; k++) {
    // Each comes and goes three times in the loop, a moment after the last.
    const p = ((i + k * 1.6) % 8) / 8, r = Math.sin(p * Math.PI) * (3.4 + (k % 2) * 1.6) * tr.s, a = k * 1.2566 - 0.6;
    if (r < 0.4) continue;
    const X = tr.ox + (x + Math.cos(a) * 31) * tr.s, Y = tr.oy + (y + Math.sin(a) * 33) * tr.s;
    g.beginPath();
    for (let q = 0; q < 8; q++) {
      const b = (q * Math.PI) / 4, d = q % 2 ? r * 0.28 : r;
      if (q) g.lineTo(X + Math.sin(b) * d, Y - Math.cos(b) * d);
      else g.moveTo(X, Y - d);
    }
    g.closePath();
    g.fill();
  }
  g.restore();
}

const BALLS = ['#ff4d5e', '#ffd23f', '#3ec1ff'] as const;
function paintBalls(g: Graphics, tr: Transform, f: HdFigure, i: number): void {
  for (let b = 0; b < 3; b++) {
    // Up from one hand and down in the other, a third of the way apart; back in place every 12 frames.
    const p = (i / 12 + b / 3) % 1, there = p < 0.5, q = there ? p * 2 : p * 2 - 1;
    const x = f.x + 9 + (there ? -13 + 26 * q : 13 - 26 * q), y = FLOOR - 70 - Math.sin(q * Math.PI) * 74, r = 4 * tr.s;
    const X = tr.ox + x * tr.s, Y = tr.oy + y * tr.s, c = g.createRadialGradient(X - r * 0.35, Y - r * 0.4, 0, X, Y, r);
    c.addColorStop(0, '#ffffff');
    c.addColorStop(0.3, BALLS[b]!);
    c.addColorStop(1, mix(BALLS[b]!, '#000000', 0.45));
    g.fillStyle = c;
    g.beginPath();
    g.arc(X, Y, r, 0, Math.PI * 2);
    g.fill();
  }
}

/** Beside the head: what the person is about, readable from afar. */
function paintSign(g: Graphics, input: SceneInput, tr: Transform, f: HdFigure, i: number): void {
  const a = f.actor;
  if (!a || f.pose === 'walk' || f.alpha < 1) return;
  const r = hdRect(tr, f), s = Math.max(0.5, tr.s), side = f.flip ? -1 : 1;
  const x = r.x + r.w / 2 + side * 26 * tr.s, y = r.y + 9 * tr.s;
  if (f.pose === 'sleep' || f.pose === 'slumped') {
    g.lineJoin = 'round';
    for (let k = 0; k < 3; k++) {
      const up = ((i / 24 + k / 3) % 1), q = (2.6 + up * 3.6) * s, X = x + side * (up * 13 + Math.sin(up * 6) * 2) * s, Y = y - up * 24 * s;
      g.beginPath();
      g.moveTo(X - q, Y - q);
      g.lineTo(X + q, Y - q);
      g.lineTo(X - q, Y + q);
      g.lineTo(X + q, Y + q);
      for (const [w, c] of [[3.4, `rgba(15,20,34,${(0.65 * (1 - up)).toFixed(3)})`], [1.6, `rgba(255,255,255,${(1 - up * 0.75).toFixed(3)})`]] as const) {
        g.strokeStyle = c;
        g.lineWidth = w * s;
        g.stroke();
      }
    }
    if (!a.claim) return;
  }
  if (f.pose === 'dance') {
    for (let k = 0; k < 2; k++) {
      const up = (i / 24 + k / 2) % 1, X = x + side * (4 + k * 9 + Math.sin((up + k) * 6) * 3) * s, Y = y + 6 * s - up * 24 * s;
      g.fillStyle = `rgba(255,255,255,${(1 - up * 0.8).toFixed(3)})`;
      g.beginPath();
      g.ellipse(X, Y, 3 * s, 2.2 * s, -0.4, 0, Math.PI * 2);
      g.fill();
      g.fillRect(X + 1.8 * s, Y - 10 * s, 1.3 * s, 10 * s);
      g.fillRect(X + 1.8 * s, Y - 10 * s, 5 * s, 1.8 * s);
    }
    if (!a.claim) return;
  }
  const thinking = a.activity === 'thinking';
  if (!thinking && !a.claim) return;
  // At the head's other side when that one is taken.
  const bx = f.pose === 'sleep' || f.pose === 'dance' ? r.x + r.w / 2 - side * 27 * tr.s : x + side * 3 * tr.s, by = y + (thinking ? 2 : 0) * tr.s;
  const w = (thinking ? 25 : 16) * s, h = 16 * s;
  g.fillStyle = 'rgba(10,14,24,0.35)';
  g.beginPath();
  g.roundRect(bx - w / 2 + s, by - h / 2 + 1.6 * s, w, h, h / 2);
  g.fill();
  g.fillStyle = a.claim ? input.theme.colors.warn : '#ffffff';
  g.beginPath();
  g.roundRect(bx - w / 2, by - h / 2, w, h, h / 2);
  g.fill();
  if (thinking) {
    for (let d = 0; d < 3; d++) {
      g.fillStyle = Math.floor(i / 4) % 4 > d ? '#1e2942' : '#8b96ab';
      g.beginPath();
      g.arc(bx + (d - 1) * 6 * s, by, 2 * s, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    const size = Math.round(12 * s);
    input.kit.drawTracked(g, a.activity === 'permission' ? '!' : '?', Math.round(bx), Math.round(by + size * 0.36), { size, family: input.theme.fonts.sansBold, color: '#1a1408', align: 'center' });
  }
}

function paintRank(g: Graphics, tr: Transform, f: HdFigure): void {
  const rank = f.actor?.rank, c = cellOf(f);
  if (!rank || rank === 'normal' || !c || c.length < 10) return;
  const s = tr.s, k = f.flip ? -1 : 1, X = tr.ox + (f.x + c[6]! * k) * s, Y = tr.oy + (FLOOR + c[7]!) * s;
  g.globalAlpha = f.alpha;
  if (rank === 'senior') {
    for (const [w, a] of [[7, 0.16], [4, 0.35], [1.8, 1]] as const) {
      g.strokeStyle = w === 1.8 ? '#fff0b0' : `rgba(255,205,70,${a})`;
      g.lineWidth = Math.max(1, w * s);
      g.beginPath();
      g.ellipse(X, Y - 5 * s, Math.max(4, 12 * s), Math.max(1.5, 3.4 * s), 0, 0, Math.PI * 2);
      g.stroke();
    }
  } else {
    const nx = tr.ox + (f.x + c[8]! * k) * s, ny = tr.oy + (FLOOR + c[9]!) * s + 2 * s;
    g.strokeStyle = '#2fd07a';
    g.lineWidth = Math.max(1, 1.7 * s);
    g.beginPath();
    g.moveTo(nx - 4.5 * s, ny);
    g.lineTo(nx, ny + 12 * s);
    g.lineTo(nx + 4.5 * s, ny);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(nx - 3.6 * s, ny + 11 * s, 7.2 * s, 9 * s, 1.2 * s);
    g.fill();
    g.fillStyle = '#2fd07a';
    g.fillRect(nx - 3.6 * s, ny + 12.4 * s, 7.2 * s, 2.4 * s);
  }
  g.globalAlpha = 1;
}

/** The rack's small lights: see `paintRack` (pixel art) for what they say. */
function paintLeds(g: Graphics, input: SceneInput, tr: Transform, i: number | null): void {
  const state = input.rack ?? 'decor';
  if (state === 'idle') return;
  for (let r = 0; r < 9; r++) for (let c = 0; c < 4; c++) {
    const h = hashString(`${r}:${c}:${state === 'failed' || i === null ? 0 : Math.floor(i / 2)}`);
    const color = state === 'failed' ? (r % 2 ? null : '#ff4238') : state === 'running' ? (h % 3 ? '#5dff8a' : null) : h % 3 ? null : h % 2 ? '#5dff8a' : '#ffbe50';
    if (!color) continue;
    const x = tr.ox + (1321 + c * 4.6) * tr.s, y = tr.oy + (344 - r * 14) * tr.s;
    glowSpot(g, x, y, 5 * tr.s, color, 0.55);
    g.fillStyle = color;
    g.fillRect(x - 0.9 * tr.s, y - 0.9 * tr.s, Math.max(1, 1.8 * tr.s), Math.max(1, 1.8 * tr.s));
  }
}

// ---------- The cat ----------

/** Lets go of the tiles not used for longest, all their floors at once (keys: `<tile>` or `<tile>#<floor>`). */
export function keepTiles(map: Map<string, unknown>, max: number): void {
  const tileOf = (key: string) => key.split('#')[0]!;
  // The last used last.
  const tiles = [...new Set([...map.keys()].reverse().map(tileOf))];
  for (const old of tiles.slice(max)) for (const key of [...map.keys()]) if (tileOf(key) === old) map.delete(key);
}

const CAT_SPOTS = [[452, 389], [288, 388], [1126, 389], [1862, 392]] as const;

/** Where the office cat is and what it does: a new spot every quarter of an hour, a little walk now and then. */
export function catAt(now: number, m: Motion | undefined, seen: { x0: number; x1: number } = { x0: 0, x1: WORLD.w }): { x: number; y: number; pose: 'cat_walk' | 'cat_sit' | 'cat_sleep'; frame: number; flip: boolean } {
  const h = hashString(`cat:${Math.floor(now / (15 * 60_000))}`), spots = CAT_SPOTS.filter(([q]) => q - 25 > seen.x0 && q + 25 < seen.x1), [x, y] = (spots.length ? spots : CAT_SPOTS)[h % (spots.length || CAT_SPOTS.length)]!;
  const asleep = quiet(now) || (h >>> 5) % 3 === 0, i = stepOf(m, now), k = i % 24;
  if (asleep) return { x, y, pose: 'cat_sleep', frame: Math.floor(i / 12) % 2, flip: false };
  if (m?.kind === 'work' && hashString(`${m.seed ?? 0}~${Math.floor(i / 24)}`) % 3 === 0 && k > 0) {
    // Out for a few steps, and back where it was.
    const out = k <= 12, d = out ? k : 24 - k;
    return { x: x + d * 4, y, pose: 'cat_walk', frame: k % 6, flip: !out };
  }
  return { x, y, pose: 'cat_sit', frame: [0, 0, 1, 2][Math.floor(i / 6) % 4]!, flip: false };
}

// ---------- The whole picture ----------

/**
 * Paints the office and everyone in it, up to the labels: false when its
 * pictures are still being decoded (null: there is nothing to show yet).
 */
/** The clock on the loft's wall tells the time. */
function paintClock(g: Graphics, tr: Transform, now: number, night: number): void {
  const d = new Date(now), m = d.getMinutes() / 60, s = tr.s;
  g.save();
  g.translate(tr.ox + 769.3 * s, tr.oy + 169.5 * s);
  g.scale(s, s);
  g.strokeStyle = g.fillStyle = mix('#2c2622', '#17131a', night);
  g.lineCap = 'round';
  const line = (turn: number, from: number, to: number, w: number) => {
    const a = turn * Math.PI * 2, x = Math.sin(a), y = -Math.cos(a);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x * from, y * from);
    g.lineTo(x * to, y * to);
    g.stroke();
  };
  for (let h = 0; h < 12; h++) line(h / 12, h % 3 ? 17 : 15.5, 18, h % 3 ? 0.9 : 1.5);
  line(((d.getHours() % 12) + m) / 12, -2, 9.5, 2.4);
  line(m, -3, 14.5, 1.6);
  g.beginPath();
  g.arc(0, 0, 1.8, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export function paintHd(g: Graphics, box: Box, tr: Transform, input: SceneInput, figures: readonly HdFigure[]): boolean | null {
  const at = new Set(figures.filter((f) => f.actor?.place === 'desk' && f.pose !== 'walk').map((f) => f.actor!.slot));
  const k = layersFor(input, box, tr, [...at].sort());
  if (!k) return null;
  const m = input.motion, night = nightStep(input.light.night), s = tr.s;
  const i = stepOf(m, input.now), playing = !!m && m.kind !== 'walk' && m.t > 0 && m.t < 1;
  let room = 0;
  if (fallKind(input) || m?.kind === 'storm') {
    g.drawImage(k.sky, box.x, box.y);
    paintFallHd(g, input, tr, m && m.kind !== 'walk' ? m.t : 0);
    if (m?.kind === 'storm') room = paintBolt(g, tr, m.i, m.seed);
    g.drawImage(k.room, box.x, box.y);
    g.globalCompositeOperation = 'lighter';
    g.drawImage(k.glow, box.x, box.y);
  } else {
    const key = `${k.skyKey}/${k.roomKey}/${k.glowKey}`;
    if (k.flatKey !== key) {
      const f = k.flat.getContext('2d');
      f.globalCompositeOperation = 'source-over';
      f.clearRect(0, 0, k.flat.width, k.flat.height);
      f.drawImage(k.sky, 0, 0);
      f.drawImage(k.room, 0, 0);
      f.globalCompositeOperation = 'lighter';
      f.drawImage(k.glow, 0, 0);
      k.flatKey = key;
    }
    g.drawImage(k.flat, box.x, box.y);
    g.globalCompositeOperation = 'lighter';
  }
  if (input.style === 'cabin') glowSpot(g, tr.ox + 881 * s, tr.oy + 322 * s, (64 + (playing ? Math.sin(i * 1.9) * 7 + Math.sin(i * 0.8) * 5 : 0)) * s, '#ff7a24', 0.42 + (playing ? Math.sin(i * 1.3) * 0.07 : 0));
  if (room > 0) {
    g.fillStyle = `rgba(190,205,255,${room})`;
    g.fillRect(box.x, box.y, box.w, box.h);
  }
  g.globalCompositeOperation = 'source-over';
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  let whole = true;
  const dir = hdDir(input), things = (w: When) => `${dir}/things-${w}.webp`;
  const thing = (name: string, x: number, feet: number, o: Parameters<typeof put>[7] & { frame?: number } = {}) => {
    const c = HD.things[name]?.[o.frame ?? 0];
    if (c && !put(g, tr, night, things, c, x, feet, o)) whole = false;
  };
  if (input.seasons.includes('christmas')) {
    for (let q = 0; q < 8; q++) thing('thing_garland', 530 + q * 134, 208);
    thing('thing_tree', 1156, 366);
  }
  if (input.seasons.includes('halloween')) thing('thing_pumpkins', 474, 390);
  if (input.style === 'loft') paintClock(g, tr, input.now, night);
  paintLeds(g, input, tr, playing ? i : null);
  paintPotHd(g, input, tr);
  const you = input.you;
  if (you?.state === 'out') {
    // Out: your room in the dark.
    g.fillStyle = 'rgba(6,9,18,0.5)';
    g.beginPath();
    [[1562, 100], [1718, 93], [1920, 93], [1920, 393], [1718, 393], [1562, 352]].forEach(([x, y], q) => (q ? g.lineTo(tr.ox + x! * s, tr.oy + y! * s) : g.moveTo(tr.ox + x! * s, tr.oy + y! * s)));
    g.closePath();
    g.fill();
  }
  SEATS_HD.forEach((x, slot) => {
    if (!at.has(slot)) thing('chair_empty', x, FLOOR, { flip: slot === 7 });
  });
  if (!you || you.state === 'out') thing('chair_empty', BOSS.x, FLOOR, { flip: true, alpha: you ? 0.6 : 1 });
  for (const a of input.layout.actors) {
    if (a.place !== 'desk' || !at.has(a.slot)) continue;
    paintScreen(g, tr, a.x, a.slot === 7, a.slot > 5, a.activity === 'stuck' ? 'error' : a.activity === 'thinking' ? 'think' : 'code', lookOf(a.type, input.agents).color, hashString(a.id), i + a.slot);
    if (input.deskStuff) paintDesk(g, tr, a);
    // What they built while they waited for you, on top of their screen (at the meeting table, on it).
    const built = input.builds?.[a.id];
    if (built) thing(`set_${built}`, a.x + (a.slot === 7 ? -TABLE.x : a.slot > 5 ? TABLE.x : TROPHY.x), FLOOR - (a.slot > 5 ? TABLE.up : TROPHY.up), { frame: 7, scale: 0.42 });
  }
  if (you && you.state !== 'out') paintScreen(g, tr, BOSS.x, true, false, you.state === 'call' ? 'call' : 'code', '#ffb454', 7, i);
  for (const f of figures) {
    if (f.alpha <= 0) continue;
    const c = cellOf(f);
    if (!c) continue;
    const build = f.actor && f.pose !== 'walk' ? buildOf(f.actor, input.now) : null;
    // Done and on to something else: a bit out of the way (a beanbag leaves no room for it).
    if (build && f.pose !== 'sleep') {
      const mine = f.pose === 'bricks', x = f.x + (mine ? 30 : 33), scale = mine ? 0.95 : 0.7;
      thing(`set_${build.set}`, x, FLOOR + 3, { frame: build.step, scale });
      if (mine && build.step === 7) paintTwinkles(g, tr, x, FLOOR - 34, playing ? i : 2);
    }
    if (!put(g, tr, night, (w) => sheetOf(dir, f.person, f.pose, w), c, f.x, FLOOR + (f.intern ? INTERN_FLOOR : 0), { flip: f.flip, alpha: f.alpha, scale: f.intern ? INTERN_SCALE : 1 })) whole = false;
    if (f.pose === 'juggle') paintBalls(g, tr, f, i);
    paintRank(g, tr, f);
  }
  if (input.pizza) thing('thing_pizza', 1232, FLOOR - 49, { scale: 0.8 });
  if (input.floor?.cat !== false) {
    const cat = catAt(input.now, m, input.floor);
    thing(cat.pose, cat.x, cat.y, { frame: cat.frame, flip: cat.flip });
  }
  for (const f of figures) paintSign(g, input, tr, f, i);
  return whole && !k.stale;
}

