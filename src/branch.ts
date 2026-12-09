/**
 * The branch each repository is on, for labels that show it: `git branch
 * --show-current` in the repositories the sessions work in, once a minute
 * at most per repository. Only when the labels show branches.
 */
import { execFile } from 'node:child_process';

const TTL_MS = 60_000;
const known = new Map<string, { branch: string; at: number }>();

function run(cwd: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve) => {
    execFile('git', ['branch', '--show-current'], { cwd, timeout: 2000, signal, windowsHide: true }, (err, out) => resolve(err ? '' : String(out).trim()));
  });
}

/** Branch by repository (or folder) for the ones given; a detached HEAD or a folder outside git has none. */
export async function readBranches(repos: readonly string[], now: number, signal?: AbortSignal, exec: (cwd: string, signal?: AbortSignal) => Promise<string> = run): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  await Promise.all(
    [...new Set(repos.filter(Boolean))].slice(0, 24).map(async (repo) => {
      const hit = known.get(repo);
      const branch = hit && now - hit.at < TTL_MS ? hit.branch : await exec(repo, signal);
      if (!hit || now - hit.at >= TTL_MS) known.set(repo, { branch, at: now });
      if (branch) out[repo] = branch;
    }),
  );
  return out;
}

export function forgetBranches(): void {
  known.clear();
}
