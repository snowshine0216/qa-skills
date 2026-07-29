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
import { spawnResilient } from '../spawnResilient.mjs'
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Every module carrying a main guard.
//
//   args      what to drive it with. Default [] -- no arguments, which every
//             entry below was verified BY HAND to answer with a usage or
//             validation message, read-only. A few need a specific flag
//             instead, and each says why: driving them bare would either run
//             real work or block, and a script that blocks is silent for a
//             reason unrelated to the guard, so it could not tell a guard that
//             fired from one that was skipped.
//   exitsZero the driving flag legitimately succeeds, so output is the only
//             signal that main() was entered.
const ENTRY_POINTS = [
  // --- fixed in the first sweep -------------------------------------------
  { path: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/scripts/coverageRepair.mjs' },
  { path: 'skills/qa-plan-orchestrator/scripts/lib/fixtureGeneration/generateFixture.mjs' },
  { path: 'skills/defects-analysis/scripts/check_runtime_env.mjs' },
  { path: 'skills/single-defects-analysis/scripts/lib/build_plan_spawn_manifest.mjs' },
  { path: 'skills/single-defects-analysis/scripts/lib/build_review_spawn_manifest.mjs' },
  { path: 'skills/qa-summary/scripts/lib/draft-generation/build_summary_draft_spawn_manifest.mjs' },
  { path: 'skills/qa-summary/scripts/lib/context-seeds/build_feature_context_spawn_manifest.mjs' },
  { path: 'skills/qa-summary/scripts/lib/defects/build_defect_summary_spawn_manifest.mjs' },
  { path: 'skills/qa-summary/scripts/lib/review/build_summary_review_spawn_manifest.mjs' },
  { path: 'skills/qa-summary/scripts/lib/review/validate_summary_review.mjs' },
  { path: 'skills/fix-script-failure/scripts/lib/validate-plan.mjs' },
  // Bare, these run their real (read-only but expensive) analysis of the tree.
  { path: 'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs', args: ['--help'] },
  { path: 'test-support/qpo-ratchet/cli.mjs', args: ['--help'], exitsZero: true },

  // --- the `file://${argv[1]}` template form -------------------------------
  { path: 'lib/confluence/markdown.mjs' },
  { path: 'skills/analyze-job-report/scripts/analyze-job-report.mjs' },
  { path: 'skills/analyze-job-report/scripts/regenerate-report.mjs' },
  { path: 'skills/analyze-job-report/scripts/update-spectre-baselines.mjs' },
  { path: 'skills/android-jobs-analyze/scripts/orchestrate.mjs' },
  { path: 'skills/ci-batch-report/scripts/orchestrate.mjs' },
  { path: 'skills/fix-tracker/scripts/cli.mjs' },
  { path: 'skills/jenkins/scripts/analyze-job.mjs' },
  { path: 'skills/jenkins/scripts/analyze.mjs' },
  { path: 'skills/jenkins/scripts/generate-manifest.mjs' },
  { path: 'skills/jenkins/scripts/generate-report.mjs' },
  { path: 'skills/qa-plan-gap-miner/scripts/runPhase.mjs' },
  { path: 'skills/qa-plan-orchestrator/scripts/lib/notify/notify.mjs' },
  { path: 'skills/qa-plan-orchestrator/scripts/lib/workflowState/phaseLifecycle.mjs' },
  { path: 'skills/rca-orchestrator/scripts/lib/generate-rcas.mjs' },
  { path: 'skills/rca-orchestrator/scripts/lib/notify.mjs' },
  { path: 'skills/rca-orchestrator/scripts/lib/publish-jira.mjs' },
  { path: 'skills/strategy-knowledge/scripts/lib/promote/cmd-promote.mjs' },
  { path: 'skills/strategy-object-inventory/scripts/cli.mjs' },
  { path: 'skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs' },

  // --- `argv[1] === new URL(import.meta.url).pathname` ---------------------
  { path: 'skills/defects-analysis/scripts/lib/gap-bundle/gap_bundle_phase.mjs' },
  { path: 'skills/ready-defects/scripts/lib/build_aggregate_report.mjs' },
  { path: 'skills/ready-defects/scripts/lib/compute_defect_plan.mjs' },
  { path: 'skills/ready-defects/scripts/lib/build_feishu_summary.mjs' },

  // --- `argv[1] === fileURLToPath(import.meta.url)` ------------------------
  { path: 'skills/ocu-sanity-test/scripts/run.mjs' },
  { path: 'skills/ready-defects/scripts/lib/fetch_defects.mjs' },

  // --- resolve()-wrapped ---------------------------------------------------
  { path: 'skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs' },
  // Bare, this runs a real eval (LLM calls). `--validators-only` without
  // `--run-dir` is refused immediately, which is all this test needs.
  {
    path: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs',
    args: ['--validators-only'],
  },
  // Same hazard; this one has a real --help, which exits 0.
  { path: 'lib/eval-harness/run-eval.mjs', args: ['--help'], exitsZero: true },

  // --- `file://${realpathSync(argv[1])}`, the hand-rolled symlink fix -------
  // This one was already symlink-correct when found -- it realpath'd argv[1]
  // itself rather than comparing the raw string. What it lacked was a test:
  // the 2026-07-27 decomposition rewrote every other line of the file around a
  // guard nothing exercised, and `run.sh` calls this path at 8 sites where a
  // silent exit 0 would look like eight successful no-op stages. Now on
  // lib/isMainModule.mjs like the rest, and listed here so it stays that way.
  { path: 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs' },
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
  const result = spawnResilient(process.execPath, [join(linkRoot, relPath), ...args], {
    encoding: 'utf8',
    cwd: scratchCwd,
    timeout: 60_000,
  });
  return { ...result, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

describe('main guards fire when the module is reached through a symlink', () => {
  for (const { path: relPath, args = [], exitsZero = false } of ENTRY_POINTS) {
    it(`${relPath} runs instead of silently exiting 0`, { timeout: 120000 }, () => {
      const result = runThroughSymlink(relPath, args);

      // Output is the signal that main() was entered. A guard that does not
      // fire produces NOTHING on either stream.
      expect(result.output.trim(), `exit=${result.status}`).not.toBe('');

      // ...but output alone would pass VACUOUSLY for a module that dies before
      // the guard is ever reached: a load-time crash also prints and exits
      // non-zero. Two scripts in this list were in exactly that state
      // (jenkins/analyze.mjs imported a name jenkins.mjs never exported;
      // generate-rcas.mjs imported `dirname` from 'fs'), so without this the
      // test would have certified two scripts that could not run at all.
      expect(result.output).not.toMatch(
        /SyntaxError|ReferenceError|ERR_MODULE_NOT_FOUND|Cannot find module|does not provide an export/
      );

      // Where the driving arguments are meant to be refused, the exit code is
      // a second, independent witness. The precise code varies by script
      // (1 or 2); what must never happen is the silent success.
      if (!exitsZero) expect(result.status).not.toBe(0);
    });
  }
});
