import { describe, expect, it } from 'vitest'
import { personVerdictOf, withPersonVerdict } from '../../lib/actions/personVerdict.mjs'
import { withIndicators } from '../../lib/actions/indicators.mjs'
import { decidedCase, handResult } from '../handoff/fixtures.mjs'

const DRAFT = Object.freeze({ id: 'synth', handoff: { fix: { mode: 'approved-draft', maxPerRun: 3 } } })
const person = (caseId, verdict, when, over = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'k', settles: caseId, event: 'hand-verdict',
  value: { verdict, when, note: 'baseline updated' }, observedAt: `${when}T09:00:00Z`, source: { kind: 'person', ref: 'outcome add' }, ...over,
})
const failed = () => ({ ...decidedCase({ hand: handResult('INCONCLUSIVE (x)') }), handCheck: { verdict: 'FAIL PRODUCT', when: '2026-11-21' } })

describe('personVerdictOf', () => {
  it('the newest hand verdict a person reported for exactly this call', () => {
    const kase = failed()
    const outcomes = [person(kase.caseId, 'FAIL PRODUCT', '2026-11-22'), person(kase.caseId, 'PASS', '2026-11-23'), person('other:call', 'PASS', '2026-11-24')]
    expect(personVerdictOf(kase.caseId, outcomes).value.verdict).toBe('PASS')
  })

  it('ignores hand-check (agent) outcomes and other events', () => {
    const kase = failed()
    const agent = person(kase.caseId, 'PASS', '2026-11-23', { source: { kind: 'hand-check', ref: 'run hand/x.json' } })
    const linked = { ...person(kase.caseId, 'PASS', '2026-11-23'), event: 'jira-linked' }
    expect(personVerdictOf(kase.caseId, [agent, linked])).toBeNull()
  })
})

describe('withPersonVerdict', () => {
  it('a person verdict as new as or newer than the run hand check replaces it as handCheck (by: person)', () => {
    const kase = failed()
    expect(withPersonVerdict(kase, [person(kase.caseId, 'PASS', '2026-11-23')]).handCheck).toEqual({ verdict: 'PASS', when: '2026-11-23', by: 'person' })
    expect(withPersonVerdict(kase, [person(kase.caseId, 'PASS', '2026-11-21')]).handCheck.by).toBe('person')
  })

  it('an older person verdict, or none, leaves the case as it is (same object)', () => {
    const kase = failed()
    expect(withPersonVerdict(kase, [person(kase.caseId, 'PASS', '2026-11-20')])).toBe(kase)
    expect(withPersonVerdict(kase, [])).toBe(kase)
  })

  it('an inconclusive person verdict replaces the hand check only when strictly newer (review 5)', () => {
    const kase = failed()
    expect(withPersonVerdict(kase, [person(kase.caseId, 'BLOCKED (account locked)', '2026-11-21')])).toBe(kase)
    expect(withPersonVerdict(kase, [person(kase.caseId, 'INCONCLUSIVE (page timeout)', '2026-11-21')])).toBe(kase)
    expect(withPersonVerdict(kase, [person(kase.caseId, 'BLOCKED (account locked)', '2026-11-22')]).handCheck)
      .toEqual({ verdict: 'BLOCKED (account locked)', when: '2026-11-22', by: 'person' })
  })

  it('two same-day person verdicts: the later observedAt wins (conclusive or not)', () => {
    const kase = failed()
    const early = person(kase.caseId, 'PASS', '2026-11-23', { observedAt: '2026-11-23T08:00:00Z' })
    const late = person(kase.caseId, 'FAIL SCRIPT', '2026-11-23', { observedAt: '2026-11-23T10:00:00Z' })
    expect(withPersonVerdict(kase, [late, early]).handCheck.verdict).toBe('FAIL SCRIPT')
    expect(withPersonVerdict(kase, [early, late]).handCheck.verdict).toBe('FAIL SCRIPT')
    const blocked = person(kase.caseId, 'BLOCKED (login)', '2026-11-23', { observedAt: '2026-11-23T11:00:00Z' })
    expect(personVerdictOf(kase.caseId, [early, blocked]).value.verdict).toBe('BLOCKED (login)')
  })
})

describe('withIndicators with a person verdict', () => {
  it('PASS reported by the owner after the agent FAIL PRODUCT: no ticket needed, and the case shows the PASS', () => {
    const kase = failed()
    const [before] = withIndicators([kase], { outcomes: [] }, DRAFT)
    expect(before.indicators.ticket).toEqual({ state: 'awaiting-approval' })
    const [out] = withIndicators([kase], { outcomes: [person(kase.caseId, 'PASS', '2026-11-23')] }, DRAFT)
    expect(out.indicators.ticket).toEqual({ state: 'not-needed' })
    expect(out.handCheck).toEqual({ verdict: 'PASS', when: '2026-11-23', by: 'person' })
  })
})
