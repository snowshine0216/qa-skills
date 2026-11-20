import { describe, expect, it } from 'vitest'
import { withIndicators } from '../../lib/actions/indicators.mjs'
import { approval, decidedCase, handResult } from '../handoff/fixtures.mjs'

const DRAFT = Object.freeze({ id: 'synth', handoff: { fix: { mode: 'approved-draft', maxPerRun: 3 } } })

describe('withIndicators: every case gets { ticket, fix, evidence }', () => {
  it('reads this run\'s hand check before the decide-time hand result', () => {
    const kase = { ...decidedCase({ hand: handResult('INCONCLUSIVE (x)') }), handCheck: { verdict: 'FAIL PRODUCT', when: '2026-11-18' } }
    const [out] = withIndicators([kase], {}, DRAFT)
    expect(out.indicators).toEqual({ ticket: { state: 'awaiting-approval' }, fix: { state: 'not-needed' }, evidence: null })
  })

  it('uses the inputs: approvals, the case\'s own result files and the REPRO.md path by caseKey', () => {
    const kase = decidedCase({ hand: handResult('FAIL PRODUCT') })
    const inputs = {
      approvals: [approval(kase.caseId, 'jira')],
      outcomes: [],
      results: { [kase.caseId]: { jira: { status: 'failed', at: '2026-11-18T07:00:00Z', reason: 'jira down' }, fix: null } },
      repro: { [kase.caseKey]: 'hand/synth-tc1001-01/REPRO.md' },
    }
    const [out] = withIndicators([kase], inputs, DRAFT)
    expect(out.indicators).toEqual({ ticket: { state: 'failed', reason: 'jira down' }, fix: { state: 'not-needed' }, evidence: 'hand/synth-tc1001-01/REPRO.md' })
  })

  it('returns new cases and leaves the input untouched', () => {
    const cases = Object.freeze([Object.freeze(decidedCase({ cls: 'SCRIPT', d: { couldBeProduct: false } }))])
    const out = withIndicators(cases, {}, DRAFT)
    expect(out[0]).not.toBe(cases[0])
    expect(out[0].indicators.fix).toEqual({ state: 'awaiting-approval' })
    expect(cases[0].indicators).toBeUndefined()
  })
})
