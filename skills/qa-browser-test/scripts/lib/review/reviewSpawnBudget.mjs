// skills/qa-browser-test/scripts/lib/review/reviewSpawnBudget.mjs
// The review stage's spawn-attempt budget: how many times this run has already
// dispatched the review stage, and what to do when the reviewer produced no output
// file after one of those dispatches. Split out of review/reviewStage.mjs's
// runReview, which Slice 3 of the runStage.mjs decomposition had relocated verbatim
// (see docs/2026-07-27-qa-browser-test-runstage-decomposition/).
//
// This budget is entirely separate from review_iteration's 3-round REWRITE cap
// (reviewExhaustion.mjs): a rewrite round is the reviewer answering and failing the
// plan, whereas an attempt counted here is the reviewer not answering at all.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'

// Pure: how many spawn attempts this run has already charged to the review stage.
// Matches the per-stage counting every other stage does (testPlanStage.mjs,
// finalReportStage.mjs, dependencyClassificationStage.mjs, finalReportStage.mjs):
// `kind === 'spawn'` scoped to the stage name.
//
// The review stage is the only one with TWO emitters under that stage name — the
// reviewer dispatch itself, and reviewExhaustionHandlers.mjs's
// promptReviewExhaustion, which records `subagent: 'orchestrator'` when it asks the
// operator what to do about an exhausted review. Both are counted here, so an
// operator prompt consumes reviewer retry budget. That is the long-standing
// behavior and is pinned as such by this module's tests rather than left implicit —
// it is deliberately NOT narrowed to `subagent === 'qa-test-reviewer'` here, because
// tightening a retry budget is a product decision, not a refactor.
export function reviewSpawnAttempts(events) {
  return events.filter((e) => e.kind === 'spawn' && e.stage === 'review').length
}

// Pure: what a missing review output file means at `attempts` prior attempts —
// either the budget is spent (a hard failure) or another dispatch is owed. Both
// carry the operator-facing problem/remedy prose that the debug log records, so the
// wording lives beside the decision that selects it.
export function reviewSpawnBudgetOutcome(attempts) {
  if (attempts >= MAX_SPAWN_ATTEMPTS) {
    return {
      exhausted: true,
      problem: `review stage failed after ${attempts} spawn attempts. Missing: review_result.md`,
      remedy: 'Subagent failed to write output file — check absolute path and directory permissions.',
    }
  }
  return {
    exhausted: false,
    problem: `review output missing after spawn attempt ${attempts}. Missing: review_result.md`,
    remedy: `Re-emitting spawn manifest (attempt ${attempts + 1}/${MAX_SPAWN_ATTEMPTS}).`,
  }
}

// I/O: record the missing-output problem, and throw once the budget is spent. The
// thrown message is the SAME string written to the debug log — a run that dies here
// says the same thing on stderr and on disk. Returning normally means the caller
// should re-dispatch.
export async function assertReviewSpawnBudget(runDir, attempts) {
  const { exhausted, problem, remedy } = reviewSpawnBudgetOutcome(attempts)
  await debugAppend(runDir, formatProblemEntry(nowIso(), problem, remedy))
  if (exhausted) throw new Error(problem)
}
