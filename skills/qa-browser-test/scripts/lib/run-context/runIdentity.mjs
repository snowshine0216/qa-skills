// Run IDENTITY and run LIFECYCLE — the fields lib/run-trace reads to tell one
// run of a feature from another, and a finished run from a live one.
//
// Split out of workflowState.mjs, which owns a different concern: how a task's
// stages and scenarios transition. Identity is what the shared run-trace layer
// consumes; stage state is what the pipeline consumes.
//
// THE TWO IDS ARE NOT THE SAME THING, and conflating them is what erased
// qa-browser-test's history:
//
//   run_id    the FEATURE key — a Jira issue. Shared by EVERY run of that
//             feature, so it can never identify one.
//   run_key   this run's own identity. runRegistry.listRuns derives a run id
//             from (started_at, run_key). qa-browser-test minted none, so all
//             20 of its existing output directories fall back to a
//             directory-name id at migration.
//
// finalized_at starts null rather than absent because two shared predicates key
// on it. `grep -rn finalized_at skills/qa-browser-test` returned ZERO hits
// before this module: classifyRunStatus would have called every run in_progress
// or abandoned, checkCompleteness would have returned not_yet_evaluated forever
// so the completeness gate could never fire, and writeLatestPointer was never
// reached — the migration dry run said so directly, `LATEST POINTERS (0)`.
import { randomUUID } from 'node:crypto'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { stampFinalizeProvenance, stampStartProvenance } from '../../../../../lib/run-trace/stampProvenance.mjs'
import { resolveRepoRoot } from './repoRoot.mjs'

/** Pure-ish: a fresh run record. Impure only in the clock and the key. */
export function defaultRun(runId) {
  return {
    run_id: runId,
    run_key: randomUUID(),
    strategy_test_run_dir: null,
    started_at: nowIso(),
    finalized_at: null,
  }
}

/**
 * Pure: stamp finalized_at when a run closes, and only the first time.
 *
 * Keyed on the run being CLOSED rather than on which stage just finished, so a
 * SKIPPED final_report finalizes too (finishStage treats both as terminal) and
 * a post-completion stage backfills a run that predates this field.
 *
 * It never moves an existing stamp: a resume that re-runs final_report would
 * otherwise silently reorder a feature's run history.
 */
export function stampFinalization(run, taskStatus, timestamp) {
  if (taskStatus !== 'completed' || run?.finalized_at) return run
  return { ...run, finalized_at: timestamp }
}

/** I/O boundary: stamp the shared start provenance once, without mutating `run`. */
export function stampRunStartProvenance(run, { mainRoot = resolveRepoRoot(), argv = [], flags } = {}) {
  if (run?.version_at_start !== undefined) return run
  return stampStartProvenance({ ...run }, { mainRoot, argv, flags })
}

/** I/O boundary: stamp the shared finalize provenance without mutating `run`. */
export function stampRunFinalizeProvenance(run, { mainRoot = resolveRepoRoot() } = {}) {
  return stampFinalizeProvenance({ ...run }, { mainRoot })
}
