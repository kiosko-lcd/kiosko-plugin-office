/**
 * The light of the office: how high the sun is at the user's place, and
 * from that how far the night has come in (the lit picture of the office
 * over the daytime one), how warm the light is around sunset and what
 * colour the sky in the windows has.
 *
 * The sun's position: NOAA's solar calculator equations (Jean Meeus,
 * "Astronomical Algorithms"), as kiosko-plugin-weather computes it.
 */
const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);
const norm360 = (d: number) => ((d % 360) + 360) % 360;
const wrap180 = (d: number) => norm360(d + 180) - 180;
const DAY = 86_400_000;

/** The sun's height over the horizon at a place and time, in degrees (no refraction). */
export function sunElevation(at: number, lat: number, lon: number): number {
  const T = (at / DAY + 2_440_587.5 - 2_451_545) / 36_525;
  const L0 = norm360(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + sin(2 * M) * (0.019993 - 0.000101 * T) + sin(3 * M) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * sin(omega);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * cos(omega);
  const decl = Math.asin(sin(eps) * sin(lambda)) / RAD;
  const y = Math.tan((eps / 2) * RAD) ** 2;
  const eqTime = (4 / RAD) * (y * sin(2 * L0) - 2 * e * sin(M) + 4 * e * y * sin(M) * cos(2 * L0) - 0.5 * y * y * sin(4 * L0) - 1.25 * e * e * sin(2 * M));
  const utcMin = (((at % DAY) + DAY) % DAY) / 60_000;
  const subLon = wrap180((720 - utcMin - eqTime) / 4);
  const v = sin(lat) * sin(decl) + cos(lat) * cos(decl) * cos(lon - subLon);
  return Math.asin(Math.max(-1, Math.min(1, v))) / RAD;
}

/**
 * Without a place: a sun by the clock, up at 7:00, highest at 13:00 and
 * down at 19:00 (about Europe's equinox), so night still falls.
 */
export function clockElevation(at: number): number {
  const d = new Date(at);
  const h = d.getHours() + d.getMinutes() / 60;
  return 45 * Math.sin((Math.PI * (h - 7)) / 12);
}

/** How much of the night picture shows: none with the sun 4° up, all of it 6° below the horizon. */
export function nightOf(elevation: number): number {
  return Math.max(0, Math.min(1, (4 - elevation) / 10));
}

/** The warm tint of sunrise and sunset: strongest with the sun just under the horizon, gone 7° away. */
export function warmthOf(elevation: number): number {
  return Math.max(0, 1 - Math.abs(elevation + 1) / 7);
}

type RGB = [number, number, number];

const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const parse = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mix = (a: string, b: string, t: number): string => {
  const x = parse(a), y = parse(b);
  return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};

/** Sky colours, top and horizon, by the sun's height: night, deep blue, dusk, golden hour, day. */
const STOPS: [number, string, string][] = [
  [-18, '#060a1a', '#121931'],
  [-10, '#0d1433', '#2b3366'],
  [-4, '#2a3463', '#c9705a'],
  [0, '#4b5f9a', '#f0a56e'],
  [6, '#4f86c6', '#f4d2a4'],
  [15, '#3f88d8', '#a9d4f5'],
  [90, '#2f7fd6', '#9fd0f6'],
];

/**
 * The sky's colours at the top and at the horizon for the sun's height,
 * turned grey under clouds (`clouds` 0..1: none to overcast).
 */
export function skyColors(elevation: number, clouds = 0): [string, string] {
  let i = 0;
  while (i < STOPS.length - 2 && elevation > STOPS[i + 1]![0]) i++;
  const [e0, t0, b0] = STOPS[i]!;
  const [e1, t1, b1] = STOPS[i + 1]!;
  const f = Math.max(0, Math.min(1, (elevation - e0) / (e1 - e0)));
  let top = mix(t0, t1, f), bottom = mix(b0, b1, f);
  if (clouds > 0) {
    // Overcast: a grey as light as the sky behind it.
    const grey = (c: string) => {
      const [r, g, b] = parse(c);
      const y = 0.3 * r + 0.59 * g + 0.11 * b;
      return hex([y * 0.95, y * 0.97, y * 1.02]);
    };
    const k = Math.min(1, clouds) * 0.8;
    top = mix(top, grey(top), k);
    bottom = mix(bottom, grey(bottom), k);
  }
  return [top, bottom];
}
