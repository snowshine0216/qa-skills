// skills/qa-browser-test/scripts/lib/review/reviewRewriteReset.mjs
// What the v1 review loop does with a FAIL (or an unparseable reviewer response)
// while rewrite rounds remain: write the planner's feedback, log the round, and
// reset test_plan + review so the next dispatch regenerates the plan. Split out of
// review/reviewStage.mjs's runReview, which Slice 3 of the runStage.mjs
// decomposition had relocated verbatim (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/).
//
// The whole round — the operator-facing console line, the feedback Markdown, and
// the debug payload — is derived by ONE pure function (buildRewriteRound) so the
// three can never describe different failures; resetForRewrite is the I/O that
// persists it.
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { resetStage, saveState } from '../run-context/workflowState.mjs'
import { buildRubrics, buildRewriteFeedback } from './reviewRubrics.mjs'
import { failingRubricIds } from './reviewScoring.mjs'

// The feedback handed to the planner when the reviewer's own output could not be
// parsed at all. There is no score and no per-criterion finding to report — the
// only actionable instruction is the output contract itself. Kept beside
// buildRewriteRound rather than inline in it so the prose is greppable from the
// planner side.
const UNPARSEABLE_FEEDBACK = '## Review Feedback (Error: unparseable reviewer output)\n\n' +
  'Your previous review response could not be parsed. Return a ```json code block ' +
  'containing "scores" (per rubric id) and "findings".'

// Pure: everything one rewrite round says about itself, from the parsed review
// result (or null, for unparseable output) and the review_iteration this round
// started from. `iteration` is 0-based on entry and every human-facing number here
// is the 1-based round being STARTED, which is why each reads `iteration + 1`.
//
// failingCriteria comes from reviewScoring.mjs's shared failingRubricIds, the same
// selection buildRewriteFeedback uses, so the debug log and the planner's feedback
// always name the same criteria. The previous spelling iterated the scores the
// reviewer happened to REPORT, which silently disagreed with the feedback in both
// directions — an omitted rubric (scores 0, the strongest failure signal) never
// appeared in the log, and a reviewer-invented id that matches no rubric did.
export function buildRewriteRound(reviewResult, iteration) {
  const round = `${iteration + 1}/3`
  return {
    logLine: reviewResult
      ? `[review] FAIL (score ${reviewResult.rawScore}, iteration ${round}). Resetting for rewrite.`
      : `[review] Unparseable output (iteration ${round}). Resetting for rewrite.`,
    feedback: reviewResult ? buildRewriteFeedback(reviewResult) : UNPARSEABLE_FEEDBACK,
    debugPayload: {
      score: reviewResult?.rawScore ?? null,
      verdict: reviewResult?.verdict ?? 'UNPARSEABLE',
      iteration: iteration + 1,
      failingCriteria: reviewResult ? failingRubricIds(reviewResult, buildRubrics()).join(', ') : '(unparseable)',
    },
  }
}

// I/O: persist the rewrite round and reset the two stages that produce a new plan.
// Both resets are required and ordered as a pair: test_plan regenerates the
// projection, review re-reads it. review_iteration is advanced here — it is the
// counter handleReviewExhausted's 3-round cap reads on the next entry.
export async function resetForRewrite(state, opts, { reviewResult, iteration }) {
  const { task, run } = state
  const { logLine, feedback, debugPayload } = buildRewriteRound(reviewResult, iteration)

  console.log(logLine)
  await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:loop', debugPayload))

  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  resetTask = { ...resetTask, review_iteration: iteration + 1 }

  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}
