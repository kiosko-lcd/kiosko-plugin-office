/**
 * You, in your glass office: at your desk, on the phone, or out.
 *
 * What says so, each only if its plugin is installed (nothing otherwise):
 *
 *   calls/active             the calls plugin: an app holds the microphone
 *                            open (a call, even muted). You are on the phone.
 *   homeassistant/states     Home Assistant: a person (person.*) at home or
 *                            away, or an occupancy sensor or a tracker.
 *   switchbot/devices        SwitchBot motion and presence sensors heard over
 *                            Bluetooth: no one seen for a while, you are out.
 *
 * The `office/home` source reads them and keeps only what the office needs
 * (a few names, states and times: Home Assistant's whole house stays
 * where it is); the widget's options choose from it.
 */
import { matchFilter } from '@kiosko/sdk';

export const CALLS = 'calls/active';
export const HA = 'homeassistant/states';
export const SWITCHBOT = 'switchbot/devices';

/** The calls plugin's reading (calls/active). */
export interface CallReading {
  available: boolean;
  active: boolean;
  app?: string;
  since?: number;
}

/** A SwitchBot motion or presence sensor, as the office keeps it. */
export interface Sensor {
  name: string;
  key: string;
  kind: 'motion' | 'presence';
  /** Someone there now. */
  motion?: boolean;
  /** When there was someone last. */
  lastMotion?: number;
  /** Not heard for a while: its reading is old. */
  stale: boolean;
}

/** A Home Assistant entity that can say whether you are home. */
export interface Presence {
  id: string;
  name: string;
  domain: string;
  /** Raw state: `home`, `not_home`, `Work`, `on`, `off`, `unavailable`. */
  state: string;
  changedAt: number;
}

export interface HomeData {
  /** Null: no calls plugin, or no reading yet. */
  call: CallReading | null;
  /** Null: no SwitchBot plugin (or no sensor of the kind). */
  switchbot: Sensor[] | null;
  /** Null: no Home Assistant plugin, or not connected. */
  ha: Presence[] | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** What the office keeps of the calls plugin's reading. */
export function callOf(v: unknown): CallReading | null {
  if (!isObj(v) || typeof v.active !== 'boolean') return null;
  const since = num(v.since);
  return { available: v.available !== false, active: v.active, ...(typeof v.app === 'string' && v.app ? { app: v.app } : {}), ...(since !== undefined ? { since } : {}) };
}

/** The motion and presence sensors of the SwitchBot plugin's reading. */
export function sensorsOf(v: unknown): Sensor[] | null {
  if (!isObj(v) || !Array.isArray(v.devices)) return null;
  const out: Sensor[] = [];
  for (const d of v.devices as unknown[]) {
    if (!isObj(d) || (d.kind !== 'motion' && d.kind !== 'presence') || typeof d.key !== 'string') continue;
    const last = num(d.lastMotion);
    out.push({
      name: typeof d.name === 'string' ? d.name : '',
      key: d.key,
      kind: d.kind,
      ...(typeof d.motion === 'boolean' ? { motion: d.motion } : {}),
      ...(last !== undefined ? { lastMotion: last } : {}),
      stale: d.stale === true,
    });
  }
  return out;
}

/** Home Assistant's domains that can say you are home. */
const PRESENCE_DOMAINS = new Set(['person', 'device_tracker']);
const OCCUPANCY = new Set(['occupancy', 'presence', 'motion']);

/** The entities of Home Assistant's reading that can say whether you are home: people, trackers, occupancy sensors. */
export function presencesOf(v: unknown): Presence[] | null {
  if (!isObj(v) || !isObj(v.entities)) return null;
  if (v.state === 'unconfigured' || v.state === 'connecting') return null;
  const out: Presence[] = [];
  for (const e of Object.values(v.entities)) {
    if (!isObj(e) || typeof e.id !== 'string' || typeof e.domain !== 'string' || typeof e.state !== 'string') continue;
    const occupancy = e.domain === 'binary_sensor' && OCCUPANCY.has(String(e.deviceClass ?? ''));
    if (!PRESENCE_DOMAINS.has(e.domain) && !occupancy) continue;
    out.push({ id: e.id, name: typeof e.name === 'string' ? e.name : e.id, domain: e.domain, state: e.state, changedAt: num(e.changedAt) ?? 0 });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** What `office/home` says, from the sources it reads. */
export function readHome(sources: Record<string, unknown>): HomeData {
  return { call: callOf(sources[CALLS]), switchbot: sensorsOf(sources[SWITCHBOT]), ha: presencesOf(sources[HA]) };
}

export type PresenceFrom = 'auto' | 'homeassistant' | 'switchbot' | 'off';

export interface YouOptions {
  showYou: boolean;
  showCall: boolean;
  presence: PresenceFrom;
  /** Which sensors or entities, by name or id; empty: every SwitchBot sensor, every person of Home Assistant. */
  presenceFilter: readonly string[];
  /** SwitchBot: no one seen this long (ms), you are out. */
  awayAfterMs: number;
}

export type YouState = 'in' | 'call' | 'out';

export interface You {
  state: YouState;
  /** Since when (a call's start, when you left), if known. */
  since?: number;
  /** The app of the call. */
  app?: string;
}

/** Whether Home Assistant says you are home: true, false, or null (it can't tell). */
export function homeByHa(list: readonly Presence[] | null | undefined, filter: readonly string[]): { home: boolean; since?: number } | null {
  if (!list) return null;
  const chosen = list.filter((p) => (filter.length ? matchFilter([p.id, p.name], filter) : p.domain === 'person'));
  const known = chosen.filter((p) => p.state !== 'unavailable' && p.state !== 'unknown' && p.state !== '');
  if (!known.length) return null;
  const isHome = (p: Presence) => (p.domain === 'binary_sensor' ? p.state === 'on' : p.state === 'home');
  if (known.some(isHome)) return { home: true };
  const since = Math.max(...known.map((p) => p.changedAt));
  return { home: false, ...(since > 0 ? { since } : {}) };
}

/** Whether SwitchBot's sensors saw you lately: true, false, or null (no sensor heard lately). */
export function homeBySwitchbot(list: readonly Sensor[] | null | undefined, filter: readonly string[], awayAfterMs: number, now: number): { home: boolean; since?: number } | null {
  if (!list) return null;
  const chosen = list.filter((s) => !s.stale && (!filter.length || matchFilter([s.name, s.key].filter(Boolean), filter)));
  if (!chosen.length) return null;
  if (chosen.some((s) => s.motion === true)) return { home: true };
  const last = Math.max(0, ...chosen.map((s) => s.lastMotion ?? 0));
  if (last && now - last < awayAfterMs) return { home: true };
  return last ? { home: false, since: last } : { home: false };
}

/**
 * Where you are: on a call (the microphone wins: you are where the
 * computer is), out (the presence chosen says so), else in. Null when the
 * office doesn't show you.
 */
export function youOf(home: Partial<HomeData> | undefined, o: YouOptions, now: number): You | null {
  if (!o.showYou) return null;
  const call = home?.call;
  if (o.showCall && call?.active) return { state: 'call', ...(call.since !== undefined ? { since: call.since } : {}), ...(call.app ? { app: call.app } : {}) };
  if (o.presence === 'off') return { state: 'in' };
  const filter = o.presenceFilter ?? [];
  const ha = o.presence === 'switchbot' ? null : homeByHa(home?.ha, filter);
  const sb = o.presence === 'homeassistant' || (o.presence === 'auto' && ha) ? null : homeBySwitchbot(home?.switchbot, filter, Math.max(60_000, o.awayAfterMs), now);
  const said = ha ?? sb;
  if (said && !said.home) return { state: 'out', ...(said.since !== undefined ? { since: said.since } : {}) };
  return { state: 'in' };
}

export function demoHome(now: number): HomeData {
  return {
    call: { available: true, active: false },
    switchbot: [{ name: 'Study', key: 'B0:E9:FE:00:00:01', kind: 'presence', motion: true, lastMotion: now - 20_000, stale: false }],
    ha: [{ id: 'person.alex', name: 'Alex', domain: 'person', state: 'home', changedAt: now - 3 * 3_600_000 }],
  };
}
