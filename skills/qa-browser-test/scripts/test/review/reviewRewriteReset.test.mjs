// Unit tests for review/reviewRewriteReset.mjs's pure core, buildRewriteRound —
// the single derivation behind everything one rewrite round says about itself
// (the operator's console line, the planner's feedback file, the debug entry).
// Extracted from review/reviewStage.mjs's runReview, where the three were derived
// separately and the debug entry disagreed with the feedback.
import { describe, it, expect } from 'vitest'
import { buildRewriteRound } from '../../lib/review/reviewRewriteReset.mjs'
import { buildRubrics, buildRewriteFeedback } from '../../lib/review/reviewRubrics.mjs'
import { failingRubricIds } from '../../lib/review/reviewScoring.mjs'

const RUBRICS = buildRubrics()
const allScored = (value) => Object.fromEntries(RUBRICS.map((r) => [r.id, value]))
const resultWith = (scores, { rawScore = 4.2, verdict = 'FAIL' } = {}) => ({
  scores, findings: {}, rawScore, verdict,
})

describe('buildRewriteRound — a parsed FAIL', () => {
  const result = resultWith(allScored(3))

  it('reports the 1-based round being STARTED, from the 0-based iteration on entry', () => {
    expect(buildRewriteRound(result, 0).logLine).toContain('iteration 1/3')
    expect(buildRewriteRound(result, 2).logLine).toContain('iteration 3/3')
    expect(buildRewriteRound(result, 0).debugPayload.iteration).toBe(1)
    expect(buildRewriteRound(result, 2).debugPayload.iteration).toBe(3)
  })

  it('names the score and the FAIL in the operator-facing line', () => {
    expect(buildRewriteRound(result, 0).logLine).toBe('[review] FAIL (score 4.2, iteration 1/3). Resetting for rewrite.')
  })

  it('hands the planner buildRewriteFeedback verbatim', () => {
    expect(buildRewriteRound(result, 0).feedback).toBe(buildRewriteFeedback(result))
  })

  it('records the score and verdict the reviewer actually returned', () => {
    const { debugPayload } = buildRewriteRound(resultWith(allScored(3), { rawScore: 6.5 }), 1)
    expect(debugPayload.score).toBe(6.5)
    expect(debugPayload.verdict).toBe('FAIL')
  })
})

describe('buildRewriteRound — unparseable reviewer output', () => {
  it('says so in the operator-facing line, with no score to report', () => {
    expect(buildRewriteRound(null, 1).logLine).toBe('[review] Unparseable output (iteration 2/3). Resetting for rewrite.')
  })

  it('records a null score and the UNPARSEABLE verdict, never a numeric stand-in', () => {
    const { debugPayload } = buildRewriteRound(null, 0)
    expect(debugPayload.score).toBeNull()
    expect(debugPayload.verdict).toBe('UNPARSEABLE')
    expect(debugPayload.failingCriteria).toBe('(unparseable)')
  })

  it('hands the planner the output-contract instruction instead of per-criterion feedback', () => {
    const { feedback } = buildRewriteRound(null, 0)
    expect(feedback).toContain('## Review Feedback (Error: unparseable reviewer output)')
    expect(feedback).toContain('```json')
    expect(feedback).toContain('"scores"')
    expect(feedback).toContain('"findings"')
  })
})

describe('buildRewriteRound — the debug entry agrees with the feedback', () => {
  // This is the behavior that changed. The debug entry used to iterate the scores
  // the reviewer HAPPENED TO REPORT, which disagreed with the rubric-based
  // selection buildRewriteFeedback hands the planner, in both directions.

  it('names a rubric the reviewer OMITTED — it scores 0, the strongest failure signal', () => {
    const omitted = RUBRICS[3].id
    const scores = allScored(9)
    delete scores[omitted]
    const { debugPayload, feedback } = buildRewriteRound(resultWith(scores), 0)
    expect(debugPayload.failingCriteria).toBe(omitted)
    expect(feedback).toContain(`**${omitted}**`)
  })

  it('does NOT name an id the reviewer invented that matches no rubric', () => {
    const { debugPayload } = buildRewriteRound(resultWith({ ...allScored(9), not_a_rubric: 0 }), 0)
    expect(debugPayload.failingCriteria).toBe('')
    expect(debugPayload.failingCriteria).not.toContain('not_a_rubric')
  })

  it('lists exactly failingRubricIds, comma-separated, in rubric order', () => {
    const scores = { ...allScored(9), [RUBRICS[1].id]: 2, [RUBRICS[0].id]: 1 }
    const result = resultWith(scores)
    expect(buildRewriteRound(result, 0).debugPayload.failingCriteria)
      .toBe(failingRubricIds(result, RUBRICS).join(', '))
    expect(buildRewriteRound(result, 0).debugPayload.failingCriteria)
      .toBe(`${RUBRICS[0].id}, ${RUBRICS[1].id}`)
  })
})
