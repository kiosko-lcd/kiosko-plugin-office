/**
 * The sample office the gallery, the editor and the pictures in docs/ show:
 * eight made-up sessions of several kinds of agent (Antigravity's `agy`
 * among them), two at your door, one stuck, one on a break; two with
 * subagents at work (interns), and tokens and cost for some (papers and
 * cups) but not all, as when a kind of agent doesn't say; models for
 * most (ranks: a senior, two juniors), none for the rest.
 */
import { skyOfCode, type Sky } from './weather.ts';
import type { SessionView } from './types.ts';
import { demoCoffee } from './coffee.ts';
import { demoHome } from './home.ts';
import { demoParty } from './party.ts';

const MIN = 60_000;

function session(now: number, id: string, provider: string, project: string, state: SessionView['state'], sinceMin: number, extra: Partial<SessionView> = {}): SessionView {
  return {
    schemaVersion: 1,
    session_id: id,
    provider,
    state,
    detail: '',
    project,
    cwd: `/home/dev/src/${project}`,
    repo: `/home/dev/src/${project}`,
    since: now - sinceMin * MIN,
    started: now - (sinceMin + 25) * MIN,
    updated: now - 15_000,
    event: 'PreToolUse',
    ...extra,
  };
}

/** Simplified Chinese reads mainland China, where Claude, Gemini and Antigravity are not offered: its sample uses agents offered there. */
const MAINLAND = /^zh-(hans|cn|sg)\b|^zh$/i;

export function demoSessions(now: number, locale = 'en'): SessionView[] {
  const cn = MAINLAND.test(locale);
  const a = (global: string, china: string) => (cn ? china : global);
  return [
    session(now, 'demo-infra-41c2', a('claude', 'qwen'), 'infra', 'permission', 7, { detail: 'AskUserQuestion: Which region should the staging cluster use?', event: 'PermissionRequest', model: a('claude-opus-5-5', 'qwen3-coder-plus') }),
    session(now, 'demo-web-7f3a', a('agy', 'opencode'), 'web-app', 'permission', 3, { detail: 'run_command: npm publish --tag next', event: 'PermissionRequest' }),
    session(now, 'demo-kiosko-1c9e', a('claude', 'kimi'), 'kiosko', 'active', 18, { detail: 'Edit: src/scene.ts', model: a('claude-sonnet-5-5', 'kimi-k2'), subagents: 2, tokens: 1_200_000, cost: 3.4 }),
    session(now, 'demo-api-8c07', 'codex', 'api', 'active', 11, { detail: 'shell: npm test', model: 'gpt-5-codex', tokens: 240_000, cost: 0.8 }),
    session(now, 'demo-docs-9d11', a('gemini', 'iflow'), 'docs', 'active', 2, { detail: 'Rewrite the install guide', event: 'UserPromptSubmit', model: a('gemini-3-pro', 'glm-4.6') }),
    session(now, 'demo-mobile-5e20', 'qwen', 'mobile', 'active', 24, { detail: 'run_shell_command: ./gradlew test', updated: now - 9 * MIN, failStreak: 3, model: 'qwen2.5-coder:7b', tokens: 3_100_000, cost: 12 }),
    session(now, 'demo-data-3b6f', a('kimi', 'kimi'), 'data', 'active', 6, { detail: 'Shell: python etl.py', model: a('claude-haiku-5-5', 'kimi-k2-mini'), subagents: 4, tokens: 60_000 }),
    session(now, 'demo-scripts-0a44', 'opencode', 'scripts', 'ready', 4, { detail: 'Done: the backup script runs nightly', event: 'Stop' }),
  ];
}

export const DEMO_BRANCHES: Record<string, string> = {
  '/home/dev/src/infra': 'staging-cluster',
  '/home/dev/src/web-app': 'release/2.4',
  '/home/dev/src/kiosko': 'feat/office',
  '/home/dev/src/api': 'fix/rate-limit',
  '/home/dev/src/docs': 'main',
  '/home/dev/src/mobile': 'feat/offline',
  '/home/dev/src/data': 'main',
  '/home/dev/src/scripts': 'main',
};

/** A few clouds over Madrid. */
export function demoSky(now: number): Sky {
  return { ...skyOfCode(2), latitude: 40.4168, longitude: -3.7038, fetched: now - 5 * MIN };
}

/**
 * The 0.2 sources for the sample office: you at your desk, two pipelines
 * running (the rack blinks green), the coffee pot a little over half full,
 * and the scripts session cheering, just finished.
 */
export function demoExtras(now: number): Record<string, unknown> {
  return { 'office/home': demoHome(now), 'office/rack': { gitlab: { running: 2, failedAt: null }, runners: null }, 'office/coffee': demoCoffee(now), 'office/party': demoParty(now) };
}
