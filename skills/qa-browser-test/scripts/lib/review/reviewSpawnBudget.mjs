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
// Matches the per-stage counting every other stage does (testPlanSpawnBudget.mjs,
// depClassifierSpawnBudget.mjs, run-reporting/finalReportDispatch.mjs):
// `kind === 'spawn'` scoped to the stage name.
//
// The review stage is the only one with TWO emitters under that stage name — the
// reviewer dispatch itself, and reviewExhaustionHandlers.mjs's
// promptReviewExhaustion, which records `subagent: 'orchestrator'` when it asks the
// operator what to do about an exhausted review. Counting both made an operator
// prompt consume reviewer retry budget, which contradicts the header above: an
// attempt counted here is "the reviewer not answering at all", and an operator
// answering a prompt is not that. Narrowed to the reviewer subagent by the
// 2026-07-30 product decision (docs/decisions/2026-07-30-six-open-product-questions.md,
// #448); other stages need no such narrowing because they have a single emitter.
export function reviewSpawnAttempts(events) {
  return events.filter(
    (e) => e.kind === 'spawn' && e.stage === 'review' && e.subagent === 'qa-test-reviewer'
  ).length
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
