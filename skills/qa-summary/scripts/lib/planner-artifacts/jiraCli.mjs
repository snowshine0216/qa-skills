/**
 * Jira CLI seam for qa-summary.
 *
 * Two reasons this exists rather than calling `jira` directly:
 *   1. Auth — the bare binary needs JIRA_API_TOKEN in the environment. The
 *      jira-cli skill's wrapper loads it from .env, so we go through that.
 *   2. Visibility — a failed lookup used to be indistinguishable from an issue
 *      with no summary, so a renamed flag silently degraded page titles for
 *      every run. `interpretJiraResult` makes the failure reportable.
 */

import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILLS_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

export const JIRA_RUN = join(SKILLS_ROOT, 'jira-cli', 'scripts', 'jira-run.sh');

/**
 * Pure: classify a spawn result into { ok, stdout, reason }.
 * `reason` is a human-readable failure cause, or null on success.
 */
export function interpretJiraResult(result) {
  if (!result) {
    return { ok: false, stdout: '', reason: 'jira CLI produced no result' };
  }
  if (result.error) {
    return {
      ok: false,
      stdout: '',
      reason: `jira CLI failed to spawn: ${result.error.message ?? result.error}`,
    };
  }
  if (result.status !== 0) {
    const stderr = (result.stderr || '').trim();
    // A killed process reports status null; without the signal that renders as
    // the useless "exited null".
    const how = result.status === null && result.signal
      ? `was killed by ${result.signal}`
      : `exited ${result.status}`;
    return {
      ok: false,
      stdout: '',
      reason: `jira CLI ${how}${stderr ? `: ${stderr}` : ''}`,
    };
  }
  if (!result.stdout) {
    return { ok: false, stdout: '', reason: 'jira CLI returned empty output' };
  }
  return { ok: true, stdout: result.stdout, reason: null };
}

/**
 * Effect: run the jira CLI through the jira-cli skill wrapper.
 * Never throws — callers branch on `.ok` and report `.reason`.
 */
export function runJiraCli(args, deps = {}) {
  const spawn = deps.spawnSync || spawnSync;
  try {
    const result = spawn('bash', [JIRA_RUN, ...args], {
      encoding: 'utf8',
      env: { ...process.env },
      maxBuffer: 16 * 1024 * 1024,
    });
    return interpretJiraResult(result);
  } catch (err) {
    return { ok: false, stdout: '', reason: `jira CLI threw: ${err.message ?? err}` };
  }
}
