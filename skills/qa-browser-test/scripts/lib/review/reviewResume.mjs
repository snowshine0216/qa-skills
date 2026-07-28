// skills/qa-browser-test/scripts/lib/review/reviewResume.mjs
// The v1 review stage's inbound half: what an in_progress review stage does when it
// re-enters and finds (or does not find) the reviewer's output on disk. Split out of
// review/reviewStage.mjs's runReview, which Slice 3 of the runStage.mjs
// decomposition had relocated verbatim (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/).
//
// The counterpart of reviewSpawnDispatch.mjs: that module throws spawnSignal and
// ends the invocation, this one is where the next invocation picks the run back up.
import { readFile } from 'node:fs/promises'
import { nowIso, fileExists } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { finishStageWithEvent } from '../run-context/workflowState.mjs'
import { parseReviewResult } from './reviewRubrics.mjs'
import { legacyReviewResultFile } from './shardedReviewStage.mjs'
import { handleReviewExhausted } from './reviewExhaustionHandlers.mjs'
import { resetForRewrite } from './reviewRewriteReset.mjs'

// The rewrite-round cap. Reaching it hands the run to the review_exhausted
// operator-choice flow (reviewExhaustionHandlers.mjs) instead of resetting for
// another round. Named here because this is the only place the comparison is made;
// the "/3" the operator sees in reviewRewriteReset.mjs's log lines is the same cap.
const MAX_REVIEW_ITERATIONS = 3

// Pure: what a resumed review stage should do with the reviewer's output.
//
// `reviewResult` is parseReviewResult's answer — null means the reviewer's response
// could not be parsed at all. That case is deliberately NOT a pass: it is treated
// exactly like a FAIL, subject to the same retry/exhaustion flow (the Task 5
// fail-closed fix; unparseable output used to complete the stage silently). It is
// distinguished from a real FAIL only so the run can say so, which is what
// `unparseable` is for.
export function decideResumeAction(reviewResult, iteration) {
  if (reviewResult?.verdict === 'PASS') return { action: 'complete', unparseable: false }
  const unparseable = !reviewResult
  return iteration >= MAX_REVIEW_ITERATIONS
    ? { action: 'exhausted', unparseable }
    : { action: 'rewrite', unparseable }
}

// I/O: resume an in_progress review stage from the reviewer's output file. Returns
// the next state, or null to mean "no output on disk yet" — the caller then charges
// a spawn attempt and re-dispatches. Returning null rather than branching here is
// what keeps runReview's resume step three lines.
export async function resumeFromReviewOutput(state, opts, { iteration, manifest, gate }) {
  const { task, run } = state
  const reviewPath = legacyReviewResultFile(opts.runDir)
  if (!(await fileExists(reviewPath))) return null

  const reviewText = await readFile(reviewPath, 'utf8')
  const reviewResult = parseReviewResult(reviewText)
  const { action, unparseable } = decideResumeAction(reviewResult, iteration)

  if (unparseable) {
    console.log('[review:parse] Could not extract scores from review output. Treating as an ERROR, not PASS.')
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      'Could not parse review result — treated as an error, not PASS.',
      'Reviewer must return a ```json block with "scores" and "findings".',
    ))
  }

  if (action === 'complete') {
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'review', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  // `gate` is null on a v1 run and, whenever it is non-null here, already ok —
  // runReview returns on a failing gate before this module is ever reached, so a
  // structural violation can never arrive at the operator-choice flow.
  if (action === 'exhausted') {
    return await handleReviewExhausted(state, opts, { reviewText, reviewResult, manifest, gateOk: gate ? gate.ok : true })
  }

  return await resetForRewrite(state, opts, { reviewResult, iteration })
}
