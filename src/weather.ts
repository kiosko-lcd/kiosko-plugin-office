/**
 * The weather in the office's windows, from the `weather/current` source of
 * the weather plugin (Open-Meteo), read once there for every panel: this
 * plugin's `office/sky` source derives what the windows show from it
 * (Kiosko's "sources that read other sources"), so nothing is asked of
 * Open-Meteo twice. Without the weather plugin the windows show a clear sky.
 */
import type { Weather } from '@loksly/weather-astro';

export type SkyKind = 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

/** What the windows show. Amounts go from 0 (none) to 1 (as much as it gets). */
export interface Sky {
  kind: SkyKind;
  /** WMO code it came from, or -1 with no weather. */
  code: number;
  clouds: number;
  rain: number;
  snow: number;
  fog: number;
  /** Thunder: lightning now and then. */
  storm: boolean;
  /** Where the reading is from, when it says (for the sun if Settings have no place). */
  latitude?: number;
  longitude?: number;
  /** When the weather was read, ms epoch; 0 with no weather. */
  fetched: number;
}

export const NO_WEATHER: Sky = { kind: 'clear', code: -1, clouds: 0, rain: 0, snow: 0, fog: 0, storm: false, fetched: 0 };

/** What a WMO weather code looks like through a window. */
export function skyOfCode(code: number): Omit<Sky, 'fetched' | 'latitude' | 'longitude'> {
  const s = (kind: SkyKind, clouds: number, extra: Partial<Sky> = {}) => ({ ...NO_WEATHER, kind, code, clouds, ...extra });
  switch (code) {
    case 0: return s('clear', 0);
    case 1: return s('clear', 0.2);
    case 2: return s('cloudy', 0.5);
    case 3: return s('cloudy', 0.9);
    case 45: case 48: return s('fog', 0.7, { fog: code === 48 ? 0.8 : 0.6 });
    case 51: return s('drizzle', 0.8, { rain: 0.18 });
    case 53: return s('drizzle', 0.85, { rain: 0.28 });
    case 55: return s('drizzle', 0.9, { rain: 0.38 });
    case 56: case 57: return s('drizzle', 0.9, { rain: code === 57 ? 0.38 : 0.25 });
    case 61: return s('rain', 0.85, { rain: 0.4 });
    case 63: return s('rain', 0.9, { rain: 0.65 });
    case 65: return s('rain', 1, { rain: 0.9 });
    case 66: case 67: return s('rain', 0.95, { rain: code === 67 ? 0.85 : 0.5 });
    case 71: return s('snow', 0.85, { snow: 0.35 });
    case 73: return s('snow', 0.9, { snow: 0.6 });
    case 75: return s('snow', 1, { snow: 0.9 });
    case 77: return s('snow', 0.85, { snow: 0.3 });
    case 80: return s('rain', 0.75, { rain: 0.5 });
    case 81: return s('rain', 0.85, { rain: 0.7 });
    case 82: return s('rain', 1, { rain: 0.95 });
    case 85: return s('snow', 0.85, { snow: 0.5 });
    case 86: return s('snow', 1, { snow: 0.85 });
    case 95: return s('storm', 1, { rain: 0.7, storm: true });
    case 96: case 99: return s('storm', 1, { rain: 0.85, storm: true });
    default: return s('cloudy', 0.6);
  }
}

/** The sky of a weather reading, or none (no weather plugin, nothing read yet). */
export function skyOf(w: Weather | null | undefined): Sky {
  if (!w || typeof w.code !== 'number') return NO_WEATHER;
  return {
    ...skyOfCode(w.code),
    ...(typeof w.latitude === 'number' && typeof w.longitude === 'number' ? { latitude: w.latitude, longitude: w.longitude } : {}),
    fetched: typeof w.fetched === 'number' ? w.fetched : 0,
  };
}

/** A sky as the scene takes it: the source's data if it is one, else none. */
export function asSky(v: unknown): Sky {
  const s = v as Partial<Sky> | null | undefined;
  return s && typeof s.kind === 'string' && typeof s.clouds === 'number' ? { ...NO_WEATHER, ...s } : NO_WEATHER;
}
