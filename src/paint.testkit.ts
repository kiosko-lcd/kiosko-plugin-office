/** For the tests: paints the widget as Kiosko does and compares pictures. */
import { createCanvas, loadImage } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById, validate, type AnimationFrame } from '@kiosko/sdk';
import { DEMO_BRANCHES, demoSessions } from './demo.ts';
import { office } from './index.ts';
import { skyOfCode } from './weather.ts';
import type { SessionView } from './types.ts';

export const MIN = 60_000;
/** A clear noon. */
export const DAYLIGHT = { night: 0, warmth: 0, elevation: 30 };
export const MADRID = { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' };
export const DEFAULTS = validate(office.options!, {}).value as Record<string, unknown>;

export function sourcesAt(now: number, code = 2, sessions: SessionView[] = demoSessions(now, 'en')) {
  return {
    'agents/sessions': { sessions, zombieMs: 15 * MIN },
    'office/sky': { ...skyOfCode(code), latitude: MADRID.latitude, longitude: MADRID.longitude, fetched: now - 5 * MIN },
    'office/types': { types: ['agy', 'claude'] },
  };
}

export function paint(o: { now: number; code?: number; sessions?: SessionView[]; options?: Record<string, unknown>; anim?: AnimationFrame; w?: number; h?: number; builds?: Record<string, string> }): Uint8ClampedArray {
  const w = o.w ?? 1920, h = o.h ?? 462;
  const theme = themeById('midnight');
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  office.render(g, {
    ...createBaseContext({ now: o.now, locale: 'en' }),
    location: MADRID,
    options: { ...DEFAULTS, ...o.options } as never,
    data: { staff: {}, branches: DEMO_BRANCHES, builds: o.builds ?? {} },
    sources: sourcesAt(o.now, o.code, o.sessions),
    working: true,
    box: { x: 0, y: 0, w, h },
    theme,
    fonts: theme.fonts,
    kit,
    canvas: { createCanvas, loadImage },
    preview: false,
    ...(o.anim ? { anim: o.anim } : {}),
  });
  return g.getImageData(0, 0, w, h).data;
}

/** Pixels that differ between two pictures of width `w`, where `where` says. */
export function changed(a: Uint8ClampedArray, b: Uint8ClampedArray, where: (x: number, y: number) => boolean = () => true, w = 1920): number {
  let k = 0;
  for (let p = 0; p < a.length; p += 4) {
    if (a[p] === b[p] && a[p + 1] === b[p + 1] && a[p + 2] === b[p + 2]) continue;
    if (where((p / 4) % w, Math.floor(p / 4 / w))) k++;
  }
  return k;
}
