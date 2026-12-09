/**
 * Ranks by model: senior (the big models: opus, fable, "pro"…), normal
 * (sonnet, flash…, and any model the lists don't name, or none) and junior
 * (haiku, "mini", "nano", local models). Seniors wear a discreet gold halo,
 * juniors a trainee's lanyard; never a different size (small people are the
 * interns). From the session's `model`, so a change of model mid-session
 * changes the badge.
 */
import type { SessionView } from './types.ts';

export type Rank = 'senior' | 'normal' | 'junior';

export const DEFAULT_SENIOR = 'opus, fable, pro, ultra, max';
export const DEFAULT_JUNIOR = 'haiku, mini, nano, lite, small, ollama, local, llama*, gemma*, phi*, *:*b';

/** A list as the option holds it: comma-separated, trimmed, lower case. */
export function patternsOf(text: string | undefined): string[] {
  return (text ?? '').split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
}

const WORDS = /[-_./:@\s]+/;

/**
 * Whether a model's name matches a pattern: a pattern with `*` is a
 * wildcard over the whole name (`llama*`, `*:*b`); one without, a word of
 * the name (split at - _ . / : @), so `pro` matches `gemini-3-pro` but not
 * `prompt-model`.
 */
export function matches(model: string, pattern: string): boolean {
  const m = model.trim().toLowerCase();
  const p = pattern.trim().toLowerCase();
  if (!m || !p) return false;
  if (p.includes('*')) {
    const re = new RegExp(`^${p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    return re.test(m) || m.split('/').some((part) => re.test(part));
  }
  return m.split(WORDS).includes(p);
}

/** A session's rank: senior and junior by their lists (senior first), else normal. */
export function rankOf(s: Pick<SessionView, 'model'>, lists: { senior: readonly string[]; junior: readonly string[] }): Rank {
  const model = typeof s.model === 'string' ? s.model : '';
  if (!model.trim()) return 'normal';
  if (lists.senior.some((p) => matches(model, p))) return 'senior';
  if (lists.junior.some((p) => matches(model, p))) return 'junior';
  return 'normal';
}
