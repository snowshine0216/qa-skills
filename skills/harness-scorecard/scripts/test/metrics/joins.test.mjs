// unit(row, hit, hitOf): "corrected" means the owner's answer changed the outcome
// (SPEC-data-accuracy §4.4, decision 5). Pure.
import { describe, expect, it } from 'vitest'
import { unit } from '../../lib/metrics/joins.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'

const row = (facts = {}) => ({ id: 'x:1', lane: 'defect', facts: { step: 'plan', ...facts }, corrections: [], verdictOverride: null })
const answer = (to) => ({ id: 'c1', rowId: 'x:1', field: 'facts.step', from: null, to, reason: 'r', actor: 'owner', at: '2026-11-18T00:00:00Z' })
const corrected = (base, to) => applyCorrections([base], [answer(to)])[0]
const hitOf = (r) => (r.facts.step === 'run' ? false : r.facts.step === 'found' ? true : undefined)   // undefined = left out

describe('unit without hitOf keeps the old rule (any answer on file)', () => {
  it('corrected when the row has corrections, else not', () => {
    expect(unit(row(), true).corrected).toBe(false)
    expect(unit(corrected(row(), 'run'), false).corrected).toBe(true)
  })
})

describe('unit with hitOf: corrected only when the answer changed the outcome', () => {
  it('an answer that leaves the hit unchanged is not corrected', () => {
    const r = corrected(row({ step: 'run' }), 'run')
    expect(unit(r, hitOf(r), hitOf).corrected).toBe(false)
  })
  it('an answer that flips the hit is corrected', () => {
    const r = corrected(row({ step: 'found' }), 'run')
    expect(unit(r, hitOf(r), hitOf).corrected).toBe(true)
  })
  it('left out before the answer, counted after: corrected', () => {
    const r = corrected(row({ step: 'plan' }), 'run')
    expect(unit(r, hitOf(r), hitOf).corrected).toBe(true)
  })
  it('a row with no corrections is never corrected, and hitOf is not consulted', () => {
    expect(unit(row({ step: 'run' }), true, () => { throw new Error('called') }).corrected).toBe(false)
  })
  it('a hand-built row with corrections but no base is compared against itself', () => {
    const r = { ...row({ step: 'run' }), corrections: [answer('run')] }
    expect(unit(r, false, hitOf).corrected).toBe(false)
  })
})

describe('unit carries an optional reason (SPEC-data-accuracy §4.5)', () => {
  it('the fourth argument is the reason; without it the reason is null', () => {
    const reason = { code: 'x', text: 'why' }
    expect(unit(row(), true, undefined, reason).reason).toEqual(reason)
    expect(unit(row(), true).reason).toBeNull()
  })
})
