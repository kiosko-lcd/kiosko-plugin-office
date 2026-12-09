/**
 * The sessions the office shows: the records of the `agents/sessions`
 * source (the agents plugin), as the hook or the agents' own logs write
 * them, plus what git says about their folder.
 */
import { matchFilter } from '@kiosko/sdk';
import type { EnrichedSession } from '@loksly/agent-sessions/git';

export type { SessionState } from '@loksly/agent-sessions';

export interface SessionView extends EnrichedSession {
  /** A calendar meeting travelling as a session: the office leaves it out. */
  startsAt?: number;
  endsAt?: number;
  /** The branch, if the agents plugin ever gives it (0.4.0 doesn't: the office asks git, see branch.ts). */
  branch?: string;
  /**
   * Subagents at work for it (a count, or their list), tokens spent and
   * cost in US dollars: kiosko-plugin-agents gives them from 0.4.0 (with
   * `model`), for the kinds of agent whose logs say so. The office shows
   * them when they come (interns at its desk, papers and cups), and nothing
   * when they don't.
   */
  subagents?: number | unknown[];
  /** The model it runs on (`claude-opus-5-5`, `gpt-5-codex`…), if the source says; it can change mid-session. */
  model?: string;
  tokens?: number;
  cost?: number;
}

/** Data of the `agents/sessions` source. */
export interface SessionsData {
  sessions: SessionView[];
  /** A working session silent this long is dropped by the source (default 15 min). */
  zombieMs?: number;
}

export const SESSIONS = 'agents/sessions';
export const DEFAULT_ZOMBIE_MS = 15 * 60_000;

/** The sessions of the shared source (meetings left out), or none yet. */
export function sessionsOf(sources: Record<string, unknown>): SessionView[] {
  const d = sources[SESSIONS] as Partial<SessionsData> | undefined;
  return Array.isArray(d?.sessions) ? d.sessions.filter((s) => s && typeof s.session_id === 'string' && s.startsAt === undefined) : [];
}

export function zombieMsOf(sources: Record<string, unknown>): number {
  const ms = (sources[SESSIONS] as Partial<SessionsData> | undefined)?.zombieMs;
  return typeof ms === 'number' && ms > 0 ? ms : DEFAULT_ZOMBIE_MS;
}

/** The sessions that pass a `projects` filter, matched by project name, repository or folder. */
export function filterProjects<S extends Pick<SessionView, 'project' | 'repo' | 'cwd'>>(sessions: S[], projects: readonly string[]): S[] {
  return sessions.filter((s) => matchFilter([s.project, s.repo, s.cwd].filter((v): v is string => !!v), projects));
}
