// Repo-wide guard against a failure mode that reads exactly like success.
//
// Node resolves `import.meta.url` to the file's REAL path, while
// `process.argv[1]` keeps the path as the caller typed it. So a main guard
// written as
//
//     if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
//
// never fires when the script is reached through a symlink -- and this repo
// ships exactly such a symlink: `.claude/skills/<name>` -> `skills/<name>`.
// The process then exits 0 having printed nothing and done nothing, which is
// indistinguishable from a successful no-op. That cost real debugging time on
// `skills/qa-summary/scripts/lib/phase1.mjs` before it was root-caused.
//
// Every CLI entry point below is invoked with NO arguments through a symlinked
// path. Each was verified by hand to be read-only and to print a usage or
// error line in that case, so the assertion is simply: it must actually RUN.
// Silence plus exit 0 is the bug.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Repo-relative paths of every module carrying a main guard.
const ENTRY_POINTS = [
  'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/scripts/coverageRepair.mjs',
  'skills/qa-plan-orchestrator/scripts/lib/generateFixture.mjs',
  'skills/defects-analysis/scripts/check_runtime_env.mjs',
  'skills/single-defects-analysis/scripts/lib/build_plan_spawn_manifest.mjs',
  'skills/single-defects-analysis/scripts/lib/build_review_spawn_manifest.mjs',
  'skills/qa-summary/scripts/lib/build_summary_draft_spawn_manifest.mjs',
  'skills/qa-summary/scripts/lib/build_feature_context_spawn_manifest.mjs',
  'skills/qa-summary/scripts/lib/build_defect_summary_spawn_manifest.mjs',
  'skills/qa-summary/scripts/lib/build_summary_review_spawn_manifest.mjs',
  'skills/qa-summary/scripts/lib/validate_summary_review.mjs',
  'skills/fix-script-failure/scripts/lib/validate-plan.mjs',
];

// These two are NOT in the list above: with no arguments they run their real
// (expensive, though read-only) analysis over the tree. They are driven with a
// help flag instead, which still proves the guard fired and main() was entered.
const HELP_DRIVEN = [
  'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs',
  'test-support/qpo-ratchet/cli.mjs',
];

let linkRoot;
let scratchCwd;

beforeAll(async () => {
  // A symlink to the repo, standing in for `.claude/skills/<name>`.
  const base = await mkdtemp(join(tmpdir(), 'main-guard-symlink-'));
  linkRoot = join(base, 'linked-repo');
  await symlink(REPO_ROOT, linkRoot, 'dir');
  // Run from a scratch cwd so nothing can write into the repo.
  scratchCwd = await mkdtemp(join(tmpdir(), 'main-guard-cwd-'));
});

afterAll(async () => {
  if (linkRoot) await rm(dirname(linkRoot), { recursive: true, force: true });
  if (scratchCwd) await rm(scratchCwd, { recursive: true, force: true });
});

function runThroughSymlink(relPath, args = []) {
  const result = spawnSync(process.execPath, [join(linkRoot, relPath), ...args], {
    encoding: 'utf8',
    cwd: scratchCwd,
    timeout: 60_000,
  });
  return { ...result, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

describe('main guards fire when the module is reached through a symlink', () => {
  for (const relPath of ENTRY_POINTS) {
    it(`${relPath} runs instead of silently exiting 0`, () => {
      const result = runThroughSymlink(relPath);

      // The precise code varies by script (1 or 2); what must never happen is
      // the silent success that a non-firing guard produces.
      expect(result.status).not.toBe(0);
      expect(result.output.trim()).not.toBe('');
    });
  }

  for (const relPath of HELP_DRIVEN) {
    it(`${relPath} runs instead of silently exiting 0`, () => {
      const result = runThroughSymlink(relPath, ['--help']);
      // Exit code is not asserted here: --help legitimately exits 0 for some of
      // these, so OUTPUT is the signal that main() was actually entered.
      expect(result.output.trim()).not.toBe('');
    });
  }
});
