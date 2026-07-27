// BCIN-8194 Phase 1c — the checkout-proof strategy-test run binding.
//
// A qa-browser-test run delegates all knowledge capture to a strategy-test run, and
// remembers where that run lives in run.json's `strategy_test_run_dir`. BCIN-8194 stored
// that path REPO-ROOT-RELATIVE. Stage 1 resolved it via resolveRepoRoot(), which inside a
// git worktree returns the WORKTREE root — so the run really lived under
// .claude/worktrees/bcin-8194-browser-test/output/strategy-test/runs/BCIN-8194. When that
// worktree was deleted the strategy-test run went with it, and every later stage (run from
// the main repo) resolved the same relative path to a directory that had never existed
// there. readRunState maps ENOENT to RUN_NOT_ACTIVE, capture-finding treats RUN_NOT_ACTIVE
// as "nothing to do", and so knowledge capture degraded SILENTLY for days.
//
// Two changes close that hole:
//   1. Store the ABSOLUTE run dir plus the checkout root it was created in, so a
//      cross-checkout resume is detectable instead of silently resolving somewhere else.
//   2. Verify the binding at every stage boundary that consumes it, failing with a typed
//      STRATEGY_TEST_RUN_UNUSABLE that names the repair, instead of degrading.
//
// Legacy relative values are still read (back-compat for in-flight runs) — they just have
// to actually resolve to a live run in the current checkout.

import { isAbsolute, join, resolve } from 'node:path'
import { readRunState, STATUSES } from './runStateStore.mjs'
import { fileExists, readJson, writeJsonAtomic } from '../json-io.mjs'

// Pure: the run.json fields that record a strategy-test binding. Never mutates `run`.
export function bindStrategyTestRun(run, { runDir, repoRoot }) {
  return {
    ...run,
    strategy_test_run_dir: isAbsolute(runDir) ? runDir : resolve(repoRoot, runDir),
    strategy_test_run_checkout: repoRoot,
  }
}

// Pure: the absolute run dir a stored binding points at, or null when unbound. An absolute
// stored value wins as-is; a LEGACY relative value resolves against the CURRENT checkout,
// which is exactly the behavior that stranded BCIN-8194 — hence assertStrategyTestRunUsable
// below, which refuses to let that resolution fail quietly.
export function resolveStrategyTestRunDir(run, repoRoot) {
  const stored = run?.strategy_test_run_dir
  if (typeof stored !== 'string' || stored === '') return null
  return isAbsolute(stored) ? stored : resolve(repoRoot, stored)
}

function unusable(stage, detail, remediation) {
  const error = new Error(
    `strategy-test run is unusable at stage "${stage}": ${detail}\n` +
    `  Knowledge capture (capture-finding, knowledge_save) would silently record nothing.\n` +
    `  ${remediation}`
  )
  error.code = 'STRATEGY_TEST_RUN_UNUSABLE'
  return error
}

const rebindHint = (runDirLabel) =>
  `Repair with: bin/strategy-test-run rebind <qa-run-dir> --run-dir <absolute-strategy-test-run-dir>\n` +
  `  (bound to: ${runDirLabel})`

// Verify a run's strategy-test binding is real and live: the directory exists, it carries a
// readable run_state.json, and that run is still `active`. Returns the resolved absolute
// dir. Throws typed STRATEGY_TEST_RUN_UNUSABLE otherwise — the stage boundary is where this
// must surface, because by the time a subagent's capture-finding no-ops it is too late.
export async function assertStrategyTestRunUsable(run, { repoRoot, stage }) {
  const resolved = resolveStrategyTestRunDir(run, repoRoot)
  if (resolved === null) {
    throw unusable(stage, 'run.json has no strategy_test_run_dir — Stage 1 must complete first', rebindHint('<unbound>'))
  }

  // A binding created in a DIFFERENT checkout is the BCIN-8194 signature; say so explicitly,
  // because "directory not found" alone sends the reader hunting in the wrong repo.
  const origin = run?.strategy_test_run_checkout
  const originNote = typeof origin === 'string' && origin !== '' && origin !== repoRoot
    ? ` The run was created in checkout "${origin}" but this stage is running from "${repoRoot}".`
    : ''

  if (!(await fileExists(resolved))) {
    throw unusable(stage, `directory does not exist: ${resolved}.${originNote}`, rebindHint(resolved))
  }

  const state = await readRunState(resolved)
  if (!state.ok) {
    throw unusable(stage, `${resolved} is not a usable strategy-test run (${state.code}).${originNote}`, rebindHint(resolved))
  }
  if (state.state?.status !== STATUSES.ACTIVE) {
    throw unusable(
      stage,
      `strategy-test run at ${resolved} has status "${state.state?.status}", not "${STATUSES.ACTIVE}".`,
      `If knowledge was already finalized this run is closed; start a fresh run rather than rebinding.`,
    )
  }
  return resolved
}

// Repair a stranded qa-browser-test run by re-pointing its run.json at a LIVE strategy-test
// run dir (the `strategy-test-run rebind` verb). Validates the target the same way a stage
// boundary would, so a rebind can never swap one dead path for another. Rewrites only the
// two binding fields; every other run.json field is preserved.
export async function rebindQaRun({ qaRunDir, runDir, repoRoot }) {
  const runJsonPath = join(qaRunDir, 'run.json')
  const run = await readJson(runJsonPath, null)
  if (run === null) {
    const error = new Error(`no readable run.json at ${runJsonPath}`)
    error.code = 'QA_RUN_NOT_FOUND'
    throw error
  }
  const target = isAbsolute(runDir) ? runDir : resolve(repoRoot, runDir)
  // Reuse the boundary check so "usable" means exactly one thing everywhere.
  await assertStrategyTestRunUsable({ strategy_test_run_dir: target }, { repoRoot, stage: 'rebind' })

  const previous = run.strategy_test_run_dir ?? null
  await writeJsonAtomic(runJsonPath, bindStrategyTestRun(run, { runDir: target, repoRoot }))
  return { run_dir: target, previous_run_dir: previous, checkout: repoRoot }
}
