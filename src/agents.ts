/**
 * Kinds of agent. The `agents/sessions` source says which CLI wrote each
 * session in `provider`: `claude`, `gemini`, `codex`, `qwen`, `kimi`… and
 * whatever a hook or a status file names (`agy`, `opencode`). The office
 * takes it as open text: the ones it knows get a name and a colour of their
 * own, any other its own id and a colour from its name, and the user can
 * give each (or `*`, all the rest) a name, a colour, the people who may sit
 * for it, whether it is shown and whether it sits apart.
 */
import { hashString } from './hash.ts';
import type { PersonId } from './people.ts';

export interface KnownAgent {
  id: string;
  name: string;
  color: string;
}

/** The agents Kiosko's agents plugin reads, or that users have told it about. */
export const KNOWN_AGENTS: readonly KnownAgent[] = [
  { id: 'claude', name: 'Claude Code', color: '#d97757' },
  { id: 'agy', name: 'Antigravity', color: '#4c8df6' },
  { id: 'gemini', name: 'Gemini CLI', color: '#a27cf2' },
  { id: 'codex', name: 'Codex', color: '#3fb68b' },
  { id: 'qwen', name: 'Qwen Code', color: '#7b6cf6' },
  { id: 'kimi', name: 'Kimi', color: '#5ab0d8' },
  { id: 'opencode', name: 'OpenCode', color: '#e0b341' },
  { id: 'iflow', name: 'iFlow', color: '#e46aa5' },
  { id: 'cursor', name: 'Cursor', color: '#c9ced6' },
  { id: 'copilot', name: 'Copilot', color: '#9aa7b8' },
  { id: 'aider', name: 'Aider', color: '#62c26b' },
];

/** What the user set for a kind of agent (`agents` option). */
export interface AgentSetting {
  /** The provider id, or `*` for every one not listed. */
  type: string;
  hide: boolean;
  /** Empty: its usual name. */
  name: string;
  /** Empty: its usual colour. */
  color: string;
  /** Who may sit for it; empty: anyone. One: always that person. */
  people: PersonId[];
  zone: 'mixed' | 'island';
}

/** How the office treats one kind of agent, settings and defaults together. */
export interface AgentLook {
  type: string;
  hide: boolean;
  name: string;
  color: string;
  people: PersonId[];
  zone: 'mixed' | 'island';
}

/** A provider id as the office compares it: trimmed, lower case; none is `unknown`. */
export function typeOf(provider: string | undefined): string {
  const t = (provider ?? '').trim().toLowerCase();
  return t || 'unknown';
}

/** A colour of its own for an agent the office doesn't know, from its id: the same every time. */
export function colorFor(type: string): string {
  const hue = hashString(type) % 360;
  // A light, fairly saturated colour, readable on dark and light labels.
  const s = 0.55, l = 0.62;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

const COLOR = /^#[0-9a-f]{6}$/i;

/**
 * How a kind of agent looks: what the user set for it, else what they set
 * for `*` (all the others), else the office's own defaults. Unknown kinds
 * work as known ones do: `agy` before the agents plugin learnt it, or
 * anything a status file names.
 */
export function lookOf(type: string, settings: readonly AgentSetting[]): AgentLook {
  const t = typeOf(type);
  const mine = settings.find((s) => typeOf(s.type) === t);
  const rest = settings.find((s) => s.type.trim() === '*');
  const known = KNOWN_AGENTS.find((k) => k.id === t);
  const pick = <K extends keyof AgentSetting>(k: K, ok: (v: AgentSetting[K]) => boolean): AgentSetting[K] | undefined => {
    if (mine && ok(mine[k])) return mine[k];
    if (rest && ok(rest[k])) return rest[k];
    return undefined;
  };
  return {
    type: t,
    hide: mine ? !!mine.hide : !!rest?.hide,
    name: pick('name', (v) => typeof v === 'string' && v.trim() !== '')?.trim() ?? known?.name ?? t,
    color: pick('color', (v) => typeof v === 'string' && COLOR.test(v)) ?? known?.color ?? colorFor(t),
    people: pick('people', (v) => Array.isArray(v) && v.length > 0) ?? [],
    zone: mine?.zone ?? rest?.zone ?? 'mixed',
  };
}
