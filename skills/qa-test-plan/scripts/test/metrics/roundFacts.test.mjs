// roundFacts.mjs: which plan facts a round record carries (SPEC-plan-run-metrics M2). Pure.
// Today's counts go on the last closed round only; an earlier round keeps what its own record said.
import { describe, expect, it } from 'vitest'
import { existingRoundRecords, roundFactsOf } from '../../lib/metrics/roundFacts.mjs'

const FOLDER = 'BCIN-1-formal'
const record = (n, context, extra = {}) => ({ task_id: `plan_round:${FOLDER}:r${n}`, task_type: 'plan_round', product_area: 'unknown', context, ...extra })
const CURRENT = Object.freeze({ cases: 7, questions: null, hasModel: true })

describe('roundFactsOf', () => {
  it('gives the last closed round the facts read now', () => {
    expect(roundFactsOf({ n: 2, lastN: 2, current: CURRENT, existing: record(2, { cases: 3, questions: 1, has_model: 0 }) })).toEqual(CURRENT)
  })

  it('keeps an earlier round on the counts of its existing record', () => {
    const existing = record(1, { cases: 3, questions: 1, has_model: 0 }, { product_area: 'dossier' })
    expect(roundFactsOf({ n: 1, lastN: 2, current: CURRENT, existing })).toEqual({ cases: 3, questions: 1, hasModel: false, productArea: 'dossier' })
  })

  it('maps has_model 1 to true and a missing count to null', () => {
    const existing = record(1, { has_model: 1 })
    expect(roundFactsOf({ n: 1, lastN: 2, current: CURRENT, existing })).toEqual({ cases: null, questions: null, hasModel: true, productArea: 'unknown' })
  })

  it('never back-dates today\'s counts onto an earlier round without a record', () => {
    expect(roundFactsOf({ n: 1, lastN: 2, current: CURRENT, existing: null })).toEqual({ cases: null, questions: null, hasModel: null })
  })

  it('does not change its inputs', () => {
    const existing = Object.freeze(record(1, Object.freeze({ cases: 3, questions: 1, has_model: 0 })))
    expect(() => roundFactsOf({ n: 1, lastN: 2, current: CURRENT, existing })).not.toThrow()
  })
})

describe('existingRoundRecords', () => {
  it('maps round number to this folder\'s valid plan_round records only', () => {
    const one = record(1, {})
    const results = [
      { record: one, errors: [] },
      { record: record(2, {}), errors: ['bad'] },
      { record: { ...record(3, {}), task_id: 'plan_round:OTHER-1:r3' }, errors: [] },
      { record: { task_id: 'test_run:x', task_type: 'test_run' }, errors: [] },
      { record: null, errors: ['(file): not valid JSON'] },
    ]
    expect(existingRoundRecords(results, FOLDER)).toEqual({ 1: one })
  })
})
