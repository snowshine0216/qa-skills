// Unit tests for review/reviewScoring.mjs — the shared pass/fail boundary and the
// shared failing-criteria selection. Both were extracted while decomposing
// review/reviewStage.mjs's runReview, from four sites that each re-spelled `7` and
// two that disagreed about which criteria count as failing.
import { describe, it, expect } from 'vitest'
import { PASSING_SCORE, failingRubricIds } from '../../lib/review/reviewScoring.mjs'
import { buildRubrics, scoreReview, buildRewriteFeedback } from '../../lib/review/reviewRubrics.mjs'
import { extractFailingFindings } from '../../lib/review/reviewExhaustion.mjs'

const RUBRICS = [
  { id: 'alpha', name: 'Alpha', weight: 50, description: 'a', appliesTo: ['local'] },
  { id: 'beta', name: 'Beta', weight: 50, description: 'b', appliesTo: ['local'] },
]

const resultWith = (scores, findings = {}) => ({ scores, findings, rawScore: 5, verdict: 'FAIL' })

describe('PASSING_SCORE', () => {
  it('is 7 — the number the reviewer is told in the prompt', () => {
    expect(PASSING_SCORE).toBe(7)
  })

  it('is the boundary scoreReview uses: exactly PASSING_SCORE passes, one step below fails', () => {
    const atBoundary = Object.fromEntries(buildRubrics().map((r) => [r.id, PASSING_SCORE]))
    const belowBoundary = Object.fromEntries(buildRubrics().map((r) => [r.id, PASSING_SCORE - 0.01]))
    expect(scoreReview(atBoundary).verdict).toBe('PASS')
    expect(scoreReview(belowBoundary).verdict).toBe('FAIL')
  })

  it('is the boundary failingRubricIds uses: exactly PASSING_SCORE is not failing', () => {
    expect(failingRubricIds(resultWith({ alpha: PASSING_SCORE, beta: PASSING_SCORE }), RUBRICS)).toEqual([])
    expect(failingRubricIds(resultWith({ alpha: PASSING_SCORE - 0.01, beta: PASSING_SCORE }), RUBRICS)).toEqual(['alpha'])
  })
})

describe('failingRubricIds', () => {
  it('selects over the SUPPLIED rubric list, so a rubric the reviewer omitted scores 0 and is failing', () => {
    // The strongest possible failure signal: the reviewer never judged this
    // criterion at all. Iterating the reported scores cannot see it.
    expect(failingRubricIds(resultWith({ alpha: 9 }), RUBRICS)).toEqual(['beta'])
  })

  it('ignores an id the reviewer invented that matches no rubric, however low it scores', () => {
    expect(failingRubricIds(resultWith({ alpha: 9, beta: 9, made_up: 0 }), RUBRICS)).toEqual([])
  })

  it('preserves the rubric list order rather than the reported-scores insertion order', () => {
    expect(failingRubricIds(resultWith({ beta: 1, alpha: 1 }), RUBRICS)).toEqual(['alpha', 'beta'])
  })

  it('treats a null review result (unparseable output) as every rubric failing', () => {
    expect(failingRubricIds(null, RUBRICS)).toEqual(['alpha', 'beta'])
  })

  it('tolerates a result with no scores object at all', () => {
    expect(failingRubricIds({ findings: {} }, RUBRICS)).toEqual(['alpha', 'beta'])
  })
})

describe('the two consumers agree with failingRubricIds', () => {
  // The point of the shared seam: a waiver record, the planner's feedback, and the
  // debug log can never name different failing criteria for one review result.
  const rubrics = buildRubrics()
  const partial = resultWith({ [rubrics[0].id]: 9, [rubrics[1].id]: 2 })

  it('extractFailingFindings returns exactly the failing ids, in rubric order', () => {
    expect(extractFailingFindings(partial, rubrics).map((f) => f.criterion_id))
      .toEqual(failingRubricIds(partial, rubrics))
  })

  it('buildRewriteFeedback names exactly the failing ids and no passing one', () => {
    const feedback = buildRewriteFeedback(partial)
    const failing = failingRubricIds(partial, rubrics)
    for (const id of failing) expect(feedback).toContain(id)
    for (const r of rubrics) {
      if (!failing.includes(r.id)) expect(feedback).not.toContain(`**${r.id}**`)
    }
  })
})
