// skills/qa-browser-test/scripts/lib/pipeline/stageResumeGuards.mjs
// The two guards that stand between a loaded state and its stage handler,
// extracted from pipeline/stageDispatch.mjs's main during its decomposition
// (see docs/2026-07-27-qa-browser-test-runstage-decomposition/). Both are pure
// predicates over state; the driver owns the console output and the exit code
// each one implies.

import { isRunCompleted } from '../run-context/workflowState.mjs'

export { invalidatedRunMessage } from '../run-context/runInvalidation.mjs'

export const UNRESUMABLE_RUN_MESSAGE =
  `runStage: this run was created before the strategy-test delegation refactor (run.json.strategy_test_run_dir is null).\n` +
  `  Resuming is not supported. Start a fresh run with: bash skills/qa-browser-test/scripts/run.sh --qa-plan <path> ...\n`

/**
 * Pure. Runs created before the strategy-test delegation refactor carry
 * strategy_test_run_dir=null and cannot be resumed: every stage handler needs the
 * value the init stage sets. init itself is exempt because it is what sets it.
 *
 * "Absent" means exactly three values — null, undefined, and the empty string —
 * not every falsy one. That is the original spelling, preserved deliberately. It
 * agrees with a bare `!dir` on every string a run.json actually carries, so the
 * difference is a contract statement rather than a production scenario: this
 * predicate answers a question about presence, not about truthiness.
 *
 * The 'write-meta' exemption is unreachable through stageDispatch's main:
 * directVerbs.mjs serves that verb and returns first. It is kept because this
 * predicate is also the standalone answer to "may this stage resume?", and
 * directVerbs.test.mjs pins the reachability claim so removing 'write-meta' from
 * the direct-verb table fails a test instead of quietly arming this arm.
 */
export function isUnresumableRun(state, stage) {
  if (stage === 'init' || stage === 'write-meta') return false
  const dir = state.run.strategy_test_run_dir
  return dir == null || dir === ''
}

/**
 * The untracked post-completion stages. They are rebuilt unconditionally from
 * whatever the run already produced, so a completed run must still admit them —
 * that is the entire point of the exception. Hoisted to module scope: the Set was
 * previously rebuilt on every single invocation of main.
 */
export const POST_COMPLETION_STAGES = Object.freeze(new Set(['repro_report', 'suggestion_generation', 'github_issues']))

/**
 * Pure. True when the run is finished and this stage must not re-run — the driver
 * then prints the "already completed" line and returns 0, because a completed run
 * asked to re-run a tracked stage is a no-op, not an error.
 */
export function isCompletedShortCircuit(task, stage) {
  return isRunCompleted(task) && !POST_COMPLETION_STAGES.has(stage)
}

export function isInvalidatedRun(classification) {
  return classification?.state === 'invalidated' || classification?.state === 'invalidated_legacy'
}
