// skills/qa-browser-test/scripts/lib/review/reviewStage.mjs
// The review stage driver, runReview. Slice 3 of the runStage.mjs decomposition
// (see docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated it here
// verbatim from runStage.mjs, which made this module "relocation-born" oversized:
// byte-identical movement forbade splitting a 176-line function, so it arrived over
// both ratchet thresholds. It has since been decomposed on its own terms and both
// baseline entries are gone.
//
// What is left here is the ORDER, which is the part that carries the invariants.
// The collaborators, in the order the driver reaches them:
//   reviewV3Completion.mjs   the enforced-v3 short-circuit — no prose to review
//   coverageGate.mjs         the deterministic v2 structural gate, and its
//                            v1/transitional whole-document violation handler
//   shardedGateRouting.mjs   the same gate's ownership-routed handler, for a
//                            genuinely canonical/sharded progress store
//   reviewDispatch.mjs       the v2 sharded qualitative review dispatch
//   reviewSpawnBudget.mjs    the per-run reviewer spawn-attempt budget
//   reviewResume.mjs         re-entry from the reviewer's output file, which in
//                            turn owns reviewRewriteReset.mjs and
//                            reviewExhaustionHandlers.mjs
//   reviewSpawnDispatch.mjs  a fresh reviewer dispatch (always throws spawnSignal)
//
// coverage-contract/v3RolloutGuard.mjs was hoisted in this same slice for the same
// reason spawnSignal.mjs and stageLimits.mjs were — see its own header. It is
// reached through reviewV3Completion.mjs now, not from here.
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { runCoverageGate, handleGateViolation } from './coverageGate.mjs'
import { routeShardedGateViolation } from './shardedGateRouting.mjs'
import { dispatchShardedReview } from './reviewDispatch.mjs'
import { completeV3ReviewIfEnforced } from './reviewV3Completion.mjs'
import { reviewSpawnAttempts, assertReviewSpawnBudget } from './reviewSpawnBudget.mjs'
import { resumeFromReviewOutput } from './reviewResume.mjs'
import { dispatchReviewSpawn } from './reviewSpawnDispatch.mjs'
import { applyCopiedReviewSkip } from '../test-plan/planReuseReviewSkip.mjs'

// Exported for in-process regression coverage of the review loop's failure paths
// (reviewExhaustion.test.mjs), matching the existing runProfileCollection /
// runObjectCreation stage handlers. STAGE_HANDLERS (stageDispatch.mjs) is the
// production caller.
//
// Two orderings here are load-bearing and must not be rearranged:
//   1. The deterministic structural gate is ALWAYS checked first, on every entry
//      (fresh dispatch or resume), before any qualitative review logic runs. That
//      is what makes a coverage violation unwaivable — reviewResume.mjs can only
//      be reached once the gate is null (a v1 run) or ok, so no operator choice in
//      the review_exhausted flow ever sees a failing gate to waive.
//   2. The spawn-attempt count is read BEFORE the resume branch, because the same
//      number is both the retry guard for a missing output file and the attempt
//      number a fresh dispatch records.
export async function runReview(state, opts) {
  const { task } = state
  if (task.stages.review.status === 'completed') return state
  if (opts.runDir) await applyCopiedReviewSkip(opts.runDir)

  const v3Completed = await completeV3ReviewIfEnforced(state, opts)
  if (v3Completed) return v3Completed

  const iteration = task.review_iteration ?? 0
  const { manifest, gate, qaPlanText, progress } = await runCoverageGate(opts.runDir)

  // Task 15: only a genuinely canonical/sharded progress store gets the
  // ownership-routed treatment (scoped shard rewrite, or a typed STOP for a source
  // blocker/internal defect). v1 (no manifest) and the TRANSITIONAL shape (a v2
  // manifest whose progress has not yet migrated off the legacy monolith —
  // progressRepository.mjs's documented coexistence case) both stay on the
  // pre-existing whole-document handleGateViolation path, unchanged.
  if (gate && !gate.ok) {
    return progress?.format === 'sharded'
      ? await routeShardedGateViolation(state, opts, gate, progress)
      : await handleGateViolation(state, opts, gate)
  }

  // Coverage-contract v2 (Task 14, Increment 3): the ENTIRE per-target
  // dispatch/settle/promote state machine lives in shardedReviewStage.mjs, reached
  // through reviewDispatch.mjs — a narrow call, not a second copy of it here. A
  // manifest alone is not sufficient; the transitional shape above falls through to
  // the v1 Markdown review loop below, untouched.
  if (manifest && progress?.format === 'sharded') {
    return await dispatchShardedReview(state, opts)
  }

  const attempts = reviewSpawnAttempts(await readEvents(opts.runDir))

  if (task.stages.review.status === 'in_progress') {
    const resumed = await resumeFromReviewOutput(state, opts, { iteration, manifest, gate })
    if (resumed) return resumed
    await assertReviewSpawnBudget(opts.runDir, attempts)
  }

  return await dispatchReviewSpawn(state, opts, { manifest, qaPlanText, iteration, attempts })
}
