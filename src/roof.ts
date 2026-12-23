/**
 * Over the top floor and under the ground one, on a screen taller than its
 * offices (see building.ts): the roof, with the sky of the windows (the sun,
 * the clouds, the stars, the same view) and what each world keeps up there,
 * and the street. Drawn once per light and weather; the rain and the snow
 * fall on it each frame.
 *
 * The same drawing for both looks: in pixel art it is drawn small, a block
 * for every three office pixels, and enlarged without smoothing.
 */
import type { Canvas, Graphics, Image } from '@kiosko/sdk';
import { pictureOf, type Style } from './art.ts';
import type { Box } from './building.ts';
import { createCanvas } from './canvas.ts';
import { hashString } from './hash.ts';
import { auroraIn, glowSpot, hdDir, paintFallHd, paintView, rng } from './hd.ts';
import { WORLD } from './layout.ts';
import { mix } from './light.ts';
import { alpha, flashAt, nightStep, type SceneInput } from './scene.ts';

/** Office pixels to a block of the pixel-art roof. */
const BLOCK = 3;
/** The landscapes' own size. */
const VIEW_H = 260;

interface Kept {
  key: string;
  canvas: Canvas;
}
const kept = new Map<string, Kept>();
const MAX_KEPT = 6;

/** Forget what is kept (tests). */
export function forgetRoofs(): void {
  kept.clear();
}

type Look = Pick<SceneInput, 'fine' | 'graphics' | 'style' | 'light' | 'sky' | 'paintSky'>;

/** The pictures the roof needs: what is seen from it. */
export function roofFiles(i: Look): string[] {
  const night = nightStep(i.light.night);
  const dir = hdDir({ fine: i.fine && i.graphics === 'hd' });
  if (i.style === 'space') return [`${dir}/space-land-day.webp`];
  return [...(night < 1 ? [`${dir}/${i.style}-land-day.webp`] : []), ...(night > 0 ? [`${dir}/${i.style}-land-night.webp`] : []), ...(auroraIn(i) ? [`hd/${i.style}-aurora.webp`] : [])];
}

const keyOf = (i: Look) => `${i.style}|${nightStep(i.light.night)}|${Math.round(i.light.warmth * 12)}|${i.paintSky}|${Math.round(i.light.elevation)}|${i.sky.kind}|${Math.round(i.sky.clouds * 10)}|${Math.round(i.sky.fog * 10)}|${i.sky.snow > 0}`;

/** A layer of the tile's size kept by its key; `draw` paints in office pixels, y 0 at its bottom (`fromTop`: at its top). */
function layer(id: string, box: Box, s: number, hd: boolean, key: string, fromTop: boolean, draw: (g: Graphics, h: number) => void): Canvas {
  const full = `${key}|${hd}|${box.w}x${box.h}`;
  let k = kept.get(id);
  if (k?.key === full) {
    kept.delete(id);
    kept.set(id, k);
    return k.canvas;
  }
  const q = hd ? s : 1 / BLOCK, h = box.h / s;
  const w = Math.max(1, hd ? box.w : Math.ceil((box.w / s) * q)), hh = Math.max(1, hd ? box.h : Math.ceil(h * q));
  const c = createCanvas(w, hh), g = c.getContext('2d');
  g.setTransform(q, 0, 0, q, 0, fromTop ? 0 : hh);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  draw(g, h);
  k = { key: full, canvas: c };
  kept.delete(id);
  kept.set(id, k);
  while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!);
  return c;
}

function lay(g: Graphics, c: Canvas, box: Box, hd: boolean): void {
  g.imageSmoothingEnabled = hd;
  g.drawImage(c, box.x, box.y, box.w, box.h);
  g.imageSmoothingEnabled = true;
}

/** The big striped sun of the arcade's evenings, setting behind the palms. */
function sunset(g: Graphics, x: number, y: number, r: number, night: number): void {
  const v = g.createLinearGradient(0, y - r, 0, y + r);
  v.addColorStop(0, '#ffd56b');
  v.addColorStop(0.55, '#ff9a5c');
  v.addColorStop(1, '#ff5fa8');
  g.save();
  g.globalAlpha = 1 - night * 0.15;
  g.fillStyle = v;
  g.beginPath();
  // Cut into bands, wider the lower.
  for (let k = 0, at = y - r; at < y + r; k++) {
    const band = k ? r * 0.17 : r * 0.95, gap = r * (0.025 + k * 0.012);
    g.rect(x - r, at, r * 2, band);
    at += band + gap;
  }
  g.clip();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// ---------- Drawing things ----------

const INK = '#141220';

/** What things are drawn with: colours in the hour's light, an ink line round each. */
class Pen {
  readonly g: Graphics;
  readonly night: number;
  private readonly warm: number;
  constructor(g: Graphics, night: number, warm: number) {
    this.g = g;
    this.night = night;
    this.warm = warm;
  }
  c(color: string): string {
    return mix(mix(color, '#ff9a56', this.warm * 0.22), mix(color, '#141a34', 0.72), this.night);
  }
  shape(color: string, pts: readonly (readonly [number, number])[], ink = 1.5): void {
    const g = this.g;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    this.end(color, ink);
  }
  /** A box lit from the left, by its bottom left corner. */
  box(color: string, x: number, y: number, w: number, h: number, r = 1.5, ink = 1.5): void {
    const g = this.g;
    g.beginPath();
    g.roundRect(x, y - h, w, h, Math.min(r, w / 2, h / 2));
    this.end(color, ink);
    if (w < 8 || h < 6 || w > 200) return;
    g.fillStyle = 'rgba(12,14,34,0.2)';
    g.fillRect(x + w * 0.68, y - h + 1, w * 0.32 - 1, h - 2);
    g.fillStyle = `rgba(255,255,255,${0.2 * (1 - this.night * 0.7)})`;
    g.fillRect(x + 1, y - h + 1, w - 2, Math.min(2, h * 0.2));
  }
  disc(color: string, x: number, y: number, r: number, ink = 1.5, ry = r): void {
    this.g.beginPath();
    this.g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
    this.end(color, ink);
  }
  line(color: string, w: number, ...pts: (readonly [number, number])[]): void {
    const g = this.g;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = this.c(color);
    g.lineWidth = w;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke();
  }
  /** Something with a light of its own. */
  glow(x: number, y: number, r: number, color: string, a = 0.6): void {
    if (this.night <= 0) return;
    this.g.globalCompositeOperation = 'lighter';
    glowSpot(this.g, x, y, r, color, a * this.night);
    this.g.globalCompositeOperation = 'source-over';
  }
  /** A colour that shines by night instead of going dark. */
  lit(day: string, night: string): string {
    return mix(mix(day, '#ff9a56', this.warm * 0.2), night, this.night);
  }
  raw(color: string, x: number, y: number, w: number, h: number): void {
    this.g.fillStyle = color;
    this.g.fillRect(x, y - h, w, h);
  }
  private end(color: string, ink: number): void {
    this.g.fillStyle = this.c(color);
    this.g.fill();
    if (!ink) return;
    this.g.strokeStyle = INK;
    this.g.lineWidth = ink;
    this.g.lineJoin = 'round';
    this.g.stroke();
  }
}

type Thing = (p: Pen, x: number, r: () => number) => void;

const tank: Thing = (p, x) => {
  for (const dx of [-17, -6, 6, 17]) p.line('#4a4048', 2.6, [x + dx, 0], [x + dx * 0.9, -34]);
  p.line('#4a4048', 1.6, [x - 17, -4], [x + 16, -30]);
  p.line('#4a4048', 1.6, [x + 17, -4], [x - 16, -30]);
  p.box('#9a6a48', x - 22, -32, 44, 34, 2);
  for (const y of [-40, -50, -60]) p.line('#5e3f30', 1.3, [x - 21, y], [x + 21, y]);
  p.shape('#6b5560', [[x - 25, -66], [x, -86], [x + 25, -66]]);
};
/** The way up to the roof: a door with a lamp over it. */
const hut = (wall: string, roof: string): Thing => (p, x) => {
  p.box(wall, x - 34, 0, 68, 56);
  p.shape(roof, [[x - 39, -56], [x - 33, -65], [x + 40, -65], [x + 39, -56]]);
  p.box('#3f4f5c', x - 21, 0, 20, 37, 1);
  p.raw(p.lit('#a9c4d2', '#ffd98a'), x - 17, -21, 12, 11);
  p.raw(p.lit('#e8d6a8', '#ffe2a0'), x - 14, -42, 7, 4);
  p.glow(x - 11, -40, 44, '#ffb65c', 0.55);
  p.box('#51626e', x + 9, -20, 17, 18, 1);
  p.raw(p.lit('#bcd6e2', '#ffcf7e'), x + 11, -22, 13, 14);
};
const cooler: Thing = (p, x) => {
  p.box('#a7b0b8', x - 19, -3, 38, 24, 2);
  p.disc('#4e5862', x - 6, -15, 9, 1.2);
  p.line('#828d97', 1.6, [x - 13, -15], [x + 1, -15]);
  p.line('#828d97', 1.6, [x - 6, -22], [x - 6, -8]);
  for (const y of [-10, -14, -18, -22]) p.line('#737d86', 1.2, [x + 7, y], [x + 16, y]);
};
const mast: Thing = (p, x) => {
  p.line('#5c6470', 2.6, [x, 0], [x, -92]);
  p.line('#5c6470', 1.2, [x - 16, 0], [x, -56], [x + 16, 0]);
  for (const [y, w] of [[-58, 15], [-68, 12], [-78, 9]] as const) p.line('#7a8390', 1.8, [x - w, y], [x + w, y]);
  p.disc('#d8402f', x, -94, 2.6, 1);
  p.glow(x, -94, 20, '#ff4a3a', 0.8);
};
const dish: Thing = (p, x) => {
  p.line('#6d7682', 3.2, [x, 0], [x, -18]);
  p.shape('#dfe5ea', [[x - 21, -44], [x - 15, -23], [x + 3, -13], [x + 20, -17], [x + 2, -26]]);
  p.line('#8a94a0', 1.6, [x - 1, -27], [x + 10, -40]);
  p.disc('#c8503c', x + 10, -41, 2.6, 1);
};
const panels: Thing = (p, x) => {
  for (let k = 0; k < 3; k++) {
    const X = x - 44 + k * 31;
    p.line('#5c6470', 2, [X + 22, 0], [X + 22, -18]);
    p.shape('#2f5688', [[X, -2], [X + 9, -23], [X + 33, -23], [X + 24, -2]]);
    p.line('#86a9d4', 0.9, [X + 4.5, -12.5], [X + 28.5, -12.5]);
    p.line('#86a9d4', 0.9, [X + 12, -2], [X + 21, -23]);
  }
};
const leaf = (p: Pen, x: number, y: number, r: number, color: string, k: () => number): void => {
  for (let i = 0; i < 7; i++) p.disc(mix(color, i % 2 ? '#16402e' : '#a9d47c', 0.16), x + (k() - 0.5) * r * 1.7, y - k() * r * 0.9, r * (0.4 + k() * 0.28), 1.2);
};
const planter: Thing = (p, x, r) => {
  leaf(p, x - 13, -16, 12, '#4f8f4a', r);
  leaf(p, x + 13, -16, 14, '#5c9d4c', r);
  p.box('#8a5a3c', x - 30, 0, 60, 13, 2);
};
const terrace: Thing = (p, x) => {
  // A table for two, and a parasol.
  p.line('#e8e2d4', 2.4, [x, 0], [x, -58]);
  p.shape('#e2654d', [[x - 36, -46], [x - 15, -62], [x, -66], [x + 15, -62], [x + 36, -46]]);
  p.shape('#f6ecd9', [[x - 12, -46], [x - 5, -63], [x + 5, -63], [x + 12, -46]], 1);
  p.box('#b98a5e', x - 15, -17, 30, 4);
  for (const d of [-1, 1]) {
    p.line('#3d5a66', 2.6, [x + d * 32, -28], [x + d * 28, -12], [x + d * 18, -12]);
    p.line('#3d5a66', 2, [x + d * 28, -12], [x + d * 29, 0]);
    p.line('#3d5a66', 2, [x + d * 19, -12], [x + d * 18, 0]);
  }
};
const chimney = (color: string): Thing => (p, x) => {
  p.box(color, x - 13, 0, 26, 50, 1);
  for (const [dx, y] of [[-9, -12], [2, -20], [-7, -29], [3, -38]] as const) p.line('#3c3436', 1.1, [x + dx, y], [x + dx + 7, y]);
  p.box('#6d6468', x - 17, -48, 34, 7, 1);
  const g = p.g;
  for (let i = 0; i < 7; i++) {
    g.fillStyle = `rgba(${p.night > 0.5 ? '140,146,170' : '244,246,250'},${(0.42 - i * 0.05).toFixed(2)})`;
    g.beginPath();
    g.arc(x + 4 + i * i * 1.2, -62 - i * 10, 5 + i * 2.1, 0, Math.PI * 2);
    g.fill();
  }
};
const fir: Thing = (p, x, r) => {
  const k = 0.8 + r() * 0.35;
  p.box('#5b4030', x - 3, 0, 6, 10 * k, 0);
  for (const [y, w] of [[-7, 21], [-24, 17], [-40, 12]] as const) p.shape('#2f6a4e', [[x - w * k, y * k], [x, (y - 27) * k], [x + w * k, y * k]]);
};
const palm: Thing = (p, x) => {
  p.line('#7a5a3e', 5, [x, 0], [x + 3, -26], [x + 9, -52]);
  for (const [dx, dy] of [[-31, 11], [-25, -6], [-9, -17], [13, -17], [29, -5], [31, 13]] as const) p.shape('#3f9a58', [[x + 9, -53], [x + 9 + dx * 0.5, -60 + dy * 0.45], [x + 9 + dx, -52 + dy], [x + 9 + dx * 0.55, -51 + dy * 0.5]], 1.1);
};
const deckchair: Thing = (p, x) => {
  p.line('#9a6b44', 2.4, [x - 21, 0], [x + 9, -27]);
  p.line('#9a6b44', 2.4, [x + 17, 0], [x - 9, -13]);
  p.shape('#f0b13c', [[x - 21, -8], [x - 7, -10], [x + 12, -29], [x + 7, -31], [x - 9, -15], [x - 21, -13]], 1.2);
};
/** Letters of light over the arcade. */
const neon: Thing = (p, x) => {
  for (const dx of [-34, 0, 34]) p.line('#3c3558', 2.4, [x + dx, 0], [x + dx, -34]);
  p.box('#241c44', x - 46, -30, 92, 34, 3);
  const g = p.g;
  p.glow(x, -46, 74, '#ff4fc3', 0.5);
  for (const [w, a] of [[6, 0.25], [2.4, 1]] as const) {
    g.lineWidth = w;
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = alpha('#ff7ad9', a);
    g.beginPath();
    // A little visitor from space, and a heart.
    for (const [a0, b0, a1, b1] of [[-34, -38, -34, -50], [-34, -50, -28, -56], [-28, -56, -18, -56], [-18, -56, -12, -50], [-12, -50, -12, -38], [-12, -38, -17, -42], [-17, -42, -23, -38], [-23, -38, -29, -42], [-29, -42, -34, -38]] as const) g.moveTo(x + a0, b0), g.lineTo(x + a1, b1);
    g.stroke();
    g.strokeStyle = alpha('#6fe9ff', a);
    g.beginPath();
    g.moveTo(x + 21, -37);
    g.bezierCurveTo(x + 2, -49, x + 11, -60, x + 21, -52);
    g.bezierCurveTo(x + 31, -60, x + 40, -49, x + 21, -37);
    g.stroke();
  }
};
const dome: Thing = (p, x) => {
  p.box('#8d98a8', x - 34, 0, 68, 12, 2);
  const g = p.g;
  g.beginPath();
  g.arc(x, -12, 29, Math.PI, 0);
  g.closePath();
  g.fillStyle = 'rgba(130,200,235,0.3)';
  g.fill();
  g.strokeStyle = '#c9d6e4';
  g.lineWidth = 2;
  g.stroke();
  leaf(p, x - 8, -13, 9, '#58b06a', rng(5));
  leaf(p, x + 9, -13, 8, '#7cc46a', rng(9));
};

const ROOF: Record<Style, { edge: string; lamps: string; things: readonly Thing[] }> = {
  modern: { edge: '#59646f', lamps: '', things: [cooler, mast, panels, hut('#8d97a1', '#5b6670'), cooler, planter, dish, panels, cooler] },
  nordic: { edge: '#b8a88e', lamps: '#ffd98a', things: [fir, terrace, planter, hut('#d8cbb0', '#8a7a62'), chimney('#b9aa94'), planter, deckchair, fir, panels] },
  loft: { edge: '#8a4a3c', lamps: '#ffcf7a', things: [planter, tank, terrace, hut('#a2584a', '#4c3a40'), planter, chimney('#96503f'), mast, deckchair, tank] },
  retro: { edge: '#4a3a86', lamps: '#ff7ad9', things: [palm, neon, cooler, hut('#6a4fae', '#35285e'), dish, palm, neon, mast, palm] },
  tropical: { edge: '#b98a58', lamps: '#ffdc8c', things: [palm, deckchair, terrace, hut('#d9b382', '#a8763e'), palm, planter, deckchair, terrace, palm] },
  cabin: { edge: '#6b4630', lamps: '#ffcf7a', things: [fir, fir, chimney('#8b8480'), hut('#8a5a3a', '#4a3024'), fir, planter, mast, fir, fir] },
  space: { edge: '#71809a', lamps: '', things: [dish, panels, dome, hut('#a8b4c6', '#5e6c86'), panels, mast, dome, dish, panels] },
};

/** What stands on the roof, along it (`w` office pixels). */
function furnish(p: Pen, style: Style, w: number, size: number, snow: boolean): void {
  const { things, lamps, edge } = ROOF[style], g = p.g, r = rng(hashString(`roof:${style}`));
  const step = w / things.length;
  things.forEach((draw, i) => {
    g.save();
    g.translate((i + 0.5 + (r() - 0.5) * 0.36) * step, -9);
    g.scale(size, size);
    draw(p, 0, r);
    g.restore();
  });
  if (lamps) {
    // A string of bulbs from pole to pole.
    const y = -54 * size, n = 5, x0 = w * 0.09, span = (w * 0.44) / n;
    for (let k = 0; k <= n; k++) p.line('#3a3440', 2, [x0 + k * span, -9], [x0 + k * span, y - 3]);
    for (let k = 0; k < n; k++) {
      const at = (t: number) => [x0 + (k + t) * span, y + Math.sin(t * Math.PI) * 13 * size] as const;
      p.line('#2a2630', 1.1, ...Array.from({ length: 9 }, (_, q) => at(q / 8)));
      for (let q = 1; q < 8; q++) {
        const [x, by] = at(q / 8);
        p.glow(x, by + 3, 13, lamps, 0.5);
        g.fillStyle = p.lit('#f6e6c2', lamps);
        g.beginPath();
        g.arc(x, by + 3, 2.1, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // The parapet.
  p.box(edge, -4, 3, w + 8, 14, 0);
  p.box(mix(edge, '#ffffff', 0.18), -4, -8, w + 8, 5, 0, 1.2);
  for (let x = 40; x < w; x += 80) p.line(mix(edge, '#000000', 0.35), 1, [x, -7], [x, 2]);
  if (snow) p.raw(mix('#f4f8ff', '#8593bd', p.night), -4, -11, w + 8, 4);
}

/** The sky over the roof and what is seen from it: false while its pictures are being decoded. */
export function paintRoof(g: Graphics, input: SceneInput, box: Box, s: number, id: string): boolean {
  const pics = new Map(roofFiles(input).map((f) => [f, pictureOf(f)]));
  if ([...pics.values()].some((p) => !p)) return false;
  const { style, light, sky } = input, night = nightStep(light.night), hd = input.graphics === 'hd';
  const of = (what: string): Image | null => [...pics].find(([f]) => f.endsWith(`/${style}-${what}.webp`))?.[1] ?? null;
  const c = layer(`${id}^`, box, s, hd, keyOf(input), false, (q, h) => {
    const w = box.w / s;
    if (style === 'space') {
      const f = Math.max(1, h / VIEW_H, w / WORLD.w);
      q.drawImage(of('land-day')!, (w - WORLD.w * f) / 2, -VIEW_H * f, WORLD.w * f, VIEW_H * f);
    } else {
      // The windows' sky, from its top; its horizon, as far down as the roof.
      q.save();
      q.translate(0, -h - 84);
      paintView(q, input, { day: null, night: null, aurora: of('aurora') }, h);
      q.restore();
      // The view, smaller the less of it there is room for, over and over.
      // The arcade's has a sun behind each window: here, a stretch without any, and one sun.
      const [from, long] = style === 'retro' ? [1068, 326] : [0, WORLD.w];
      const k = Math.max(style === 'retro' ? 0.6 : 0.42, Math.min(1.15, (h * 0.96) / VIEW_H)), lw = long * k, lh = VIEW_H * k;
      if (style === 'retro') sunset(q, w * 0.68, -lh * 0.3, Math.max(34, lh * 0.42), night);
      const strip = (img: Image, a: number) => {
        q.globalAlpha = a;
        for (let i = 0; i * lw < w; i++) {
          q.save();
          // Every other one mirrored: no seams.
          if (i % 2) q.translate((i + 1) * lw, 0), q.scale(-1, 1);
          else q.translate(i * lw, 0);
          const f = img.width / WORLD.w;
          q.drawImage(img, from * f, 0, long * f, img.height, 0, -lh + 6, lw + 0.5, lh);
          q.restore();
        }
        q.globalAlpha = 1;
      };
      if (night < 1) strip(of('land-day')!, 1);
      if (night > 0) strip(of('land-night')!, night);
      const fog = input.paintSky ? Math.max(sky.fog, sky.snow * 0.45, sky.rain * 0.35, (sky.clouds - 0.5) * 0.3) : 0;
      if (fog > 0) {
        const v = q.createLinearGradient(0, -h, 0, 0), veil = mix('#d3d9e0', '#2f3646', night);
        v.addColorStop(0, alpha(veil, 0.2 * fog));
        v.addColorStop(1, alpha(veil, 0.8 * fog));
        q.fillStyle = v;
        q.fillRect(0, -h, w, h);
      }
    }
    furnish(new Pen(q, style === 'space' ? 0.35 : night, input.paintSky ? light.warmth : 0), style, w, Math.max(0.62, Math.min(1.25, h / 118)), input.paintSky && sky.snow > 0 && style !== 'space');
  });
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  lay(g, c, box, hd);
  const m = input.motion;
  if (style !== 'space' && input.paintSky) {
    const q = Math.max(1, box.h / s / 285);
    paintFallHd(g, input, { s: s * q, ox: box.x, oy: box.y - 84 * s * q, door: false }, m && m.kind !== 'walk' ? m.t : 0);
    const flash = m?.kind === 'storm' ? flashAt(m.i).sky : 0;
    if (flash > 0) {
      g.fillStyle = `rgba(206,216,255,${(flash * 0.6).toFixed(3)})`;
      g.fillRect(box.x, box.y, box.w, box.h);
    }
  }
  g.restore();
  return true;
}

// ---------- The street ----------

const GROUND: Record<Style, { wall: string; walk: string; road: string; mark: string }> = {
  modern: { wall: '#5d6873', walk: '#a9b0b6', road: '#4a4f59', mark: '#e6e2d4' },
  nordic: { wall: '#a3937a', walk: '#c2b9a6', road: '#6f8a5c', mark: '' },
  loft: { wall: '#7a4438', walk: '#b0a596', road: '#4d4a52', mark: '#ecd9a4' },
  retro: { wall: '#3a2d70', walk: '#7a62b4', road: '#241b48', mark: '#ff7ad9' },
  tropical: { wall: '#a87c50', walk: '#c99b62', road: '#ecd29a', mark: '' },
  cabin: { wall: '#5a3b2a', walk: '#8b8078', road: '#54744c', mark: '' },
  space: { wall: '#5b6880', walk: '#8794aa', road: '#39445a', mark: '#7fd8ff' },
};

/** A car parked, seen from its side. */
const car = (p: Pen, x: number, color: string): void => {
  p.shape(color, [[x - 34, -5], [x - 35, -14], [x - 22, -17], [x - 13, -27], [x + 11, -27], [x + 21, -17], [x + 34, -14], [x + 34, -5]]);
  p.shape(p.night > 0.5 ? '#6f7fa8' : '#bfe0ec', [[x - 18, -17], [x - 11, -25], [x - 2, -25], [x - 2, -17]], 1);
  p.shape(p.night > 0.5 ? '#6f7fa8' : '#bfe0ec', [[x + 1, -17], [x + 1, -25], [x + 9, -25], [x + 16, -17]], 1);
  for (const d of [-20, 20]) p.disc('#22222c', x + d, -5, 6.5), p.disc('#b9bfc8', x + d, -5, 2.6, 0);
  p.raw(p.lit('#fff2c4', '#ffe9a8'), x + 31, -10, 3, 3);
  p.glow(x + 38, -11, 24, '#ffe0a0', 0.5);
};
const bike = (p: Pen, x: number, color: string): void => {
  for (const d of [-12, 12]) {
    p.g.beginPath();
    p.g.arc(x + d, -8, 7.5, 0, Math.PI * 2);
    p.g.strokeStyle = p.c('#2b2b34');
    p.g.lineWidth = 1.8;
    p.g.stroke();
  }
  p.line(color, 2.2, [x - 12, -8], [x - 5, -19], [x + 8, -19], [x + 1, -8], [x - 12, -8]);
  p.line(color, 2.2, [x + 12, -8], [x + 7, -23], [x + 12, -24]);
  p.line('#2b2b34', 2.6, [x - 9, -21], [x - 2, -21]);
};

/** Down on the street: the foot of the building, the pavement, and what goes by. */
export function paintStreet(g: Graphics, input: SceneInput, box: Box, s: number, id: string): void {
  const { style, light, sky } = input, night = nightStep(light.night), hd = input.graphics === 'hd';
  const c = layer(`${id}_`, box, s, hd, keyOf(input), true, (q, h) => {
    const w = box.w / s, G = GROUND[style], r = rng(hashString(`street:${style}`)), snow = input.paintSky && sky.snow > 0 && style !== 'space';
    const p = new Pen(q, style === 'space' ? 0.35 : night, input.paintSky ? light.warmth : 0);
    const foot = h * 0.34, kerb = h * 0.58, k = Math.max(0.55, Math.min(1.2, h / 56));
    p.box(G.wall, -4, foot, w + 8, foot + 4, 0, 0);
    for (let x = 60; x < w; x += 116) {
      // Cellar windows, someone still down there by night.
      const on = r() < 0.6;
      p.box('#2a2c38', x, foot - 3, 34, Math.max(4, foot - 7), 1, 1.2);
      p.raw(on ? p.lit('#8fb0c0', '#ffc873') : p.c('#7c97a6'), x + 2, foot - 5, 30, Math.max(2, foot - 11));
      if (on) p.glow(x + 17, foot, 30, '#ffb65c', 0.35);
    }
    p.box(snow ? '#eef3fb' : G.walk, -4, kerb, w + 8, kerb - foot, 0, 1.2);
    for (let x = 24; x < w; x += 48) p.line(mix(snow ? '#eef3fb' : G.walk, '#1a1626', 0.22), 1, [x, foot + 1], [x - 6, kerb - 1]);
    p.box(snow ? '#dfe7f4' : G.road, -4, h + 4, w + 8, h - kerb + 4, 0, 1.2);
    if (G.mark && !snow) for (let x = 10; x < w; x += 74) p.raw(p.lit(G.mark, mix(G.mark, '#20203a', style === 'retro' || style === 'space' ? 0 : 0.55)), x, kerb + (h - kerb) * 0.72, 38, 2.4);
    const at = (x: number, y: number, draw: () => void) => {
      q.save();
      q.translate(x, y);
      q.scale(k, k);
      draw();
      q.restore();
    };
    const green = style === 'space' ? '#58b0a0' : '#4c8a4a';
    for (let x = 30 + r() * 40; x < w; x += 150 + r() * 110) at(x, foot + 5, () => leaf(p, 0, -3, 9, green, r));
    const colors = ['#d8553f', '#3f7fae', '#e0a83a', '#5a9a78'];
    if (G.mark && style !== 'space') for (let i = 0, x = 150 + r() * 120; x < w - 60; x += 380 + r() * 260, i++) at(x, kerb + (h - kerb) * 0.5, () => car(p, 0, colors[i % 4]!));
    else if (style !== 'space') for (let x = 120; x < w; x += 210 + r() * 150) at(x, h * 0.93, () => (style === 'tropical' ? deckchair : fir)(p, 0, () => 0));
    for (let i = 0, x = 330 + r() * 80; x < w - 40; x += 520 + r() * 200, i++) if (style !== 'space') at(x, kerb - 1, () => bike(p, 0, colors[(i + 2) % 4]!));
  });
  lay(g, c, box, hd);
}
