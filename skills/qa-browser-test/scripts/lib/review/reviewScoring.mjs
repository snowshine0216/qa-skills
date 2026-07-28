// skills/qa-browser-test/scripts/lib/review/reviewScoring.mjs
// The two facts every reader of a review score needs: where PASS stops and FAIL
// starts, and which rubrics a given result leaves failing. Both were previously
// re-spelled at each site that needed them.
//
// Deliberately import-free, and deliberately NOT part of reviewRubrics.mjs: the
// rubric table imports this, so the dependency runs one way only and no cycle is
// possible. That is also why failingRubricIds takes its rubric list as an argument
// instead of defaulting to buildRubrics() — the default would be the back edge.

// The single pass/fail boundary for BOTH readings of a score: the weighted average
// (reviewRubrics.mjs's scoreReview verdict) and each individual criterion
// (failingRubricIds below). It was spelled as a bare `7` at four separate sites —
// scoreReview, buildRewriteFeedback, reviewExhaustion.mjs's extractFailingFindings,
// and the review-loop debug entry now in reviewRewriteReset.mjs — which is four
// places to miss if it ever moves. The reviewer is told this same number in prose by
// formatReviewPrompt's scoring instructions and by reviewPromptBuilder.mjs.
export const PASSING_SCORE = 7

// Pure: the ids of the rubrics a parsed review result leaves FAILING, selected over
// the SUPPLIED rubric list rather than over the scores the reviewer happened to
// report. The distinction is load-bearing in two directions: a rubric the reviewer
// OMITTED scores 0 and is therefore failing (the strongest possible signal, and
// invisible if you iterate the reported scores), while an id the reviewer INVENTED
// matches no rubric and names nothing anyone can act on. buildRewriteFeedback and
// extractFailingFindings already selected this way; the review-loop debug entry did
// not, and so disagreed with the feedback the planner actually received in exactly
// those two cases.
export function failingRubricIds(reviewResult, rubrics) {
  return rubrics
    .filter((r) => (reviewResult?.scores?.[r.id] ?? 0) < PASSING_SCORE)
    .map((r) => r.id)
}
