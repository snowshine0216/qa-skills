import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PHASE1 = join(SKILL_ROOT, 'scripts', 'lib', 'planner-artifacts', 'phase1.mjs');

/**
 * The main guard must fire when phase1.mjs is reached through a symlinked
 * path. `.claude/skills/qa-summary` is a symlink to `skills/qa-summary`, and
 * node resolves import.meta.url to the REAL path while process.argv[1] keeps
 * the path as typed -- so a strict equality guard never matches and the
 * process exits 0 having done nothing and printed nothing.
 */
describe('phase1.mjs main guard', () => {
  it('runs when invoked through its real path', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-guard-real-'));
    try {
      const result = spawnSync(process.execPath, [PHASE1, 'FEAT-1', root], {
        encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
      });
      // No task.json in the run dir, so phase 1 must BLOCK -- the point is that
      // it produced output and a non-zero exit rather than silently doing nothing.
      expect(result.status).toBe(2);
      expect(`${result.stdout}${result.stderr}`).toContain('BLOCKED');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs when invoked through a symlinked path', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase1-guard-link-'));
    try {
      const linkDir = join(root, 'linked-skill');
      await symlink(SKILL_ROOT, linkDir, 'dir');
      const linkedPhase1 = join(linkDir, 'scripts', 'lib', 'planner-artifacts', 'phase1.mjs');
      const runDir = join(root, 'run');
      await mkdir(runDir, { recursive: true });

      const result = spawnSync(process.execPath, [linkedPhase1, 'FEAT-1', runDir], {
        encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
      });
      expect(result.status).toBe(2);
      expect(`${result.stdout}${result.stderr}`).toContain('BLOCKED');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('prints usage when required arguments are missing', async () => {
    const result = spawnSync(process.execPath, [PHASE1], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS });
    expect(result.status).toBe(1);
    expect(`${result.stdout}${result.stderr}`).toContain('Usage:');
  });
});
