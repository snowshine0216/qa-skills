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

// #1265: a later run's hand check settles an earlier run's open call (origin earlier, or an inherited sibling); the
// earlier run's page, re-rendered by that hand-resume, shows it. Its own run's hand-check outcomes are not read here
// (this run's hand results come from run.json).
describe('withPersonVerdict: a later run hand check of this call (#1265)', () => {
  const LATER = 'synth:2026-11-24'
  const handCheck = (caseId, verdict, when, runId, over = {}) => person(caseId, verdict, when, { source: { kind: 'hand-check', ref: `${runId} hand/x.json` }, ...over })

  it('shows as handCheck { by: hand, run } when as new or newer than the current hand result', () => {
    const kase = failed()
    expect(withPersonVerdict(kase, [handCheck(kase.caseId, 'PASS', '2026-11-24', LATER)]).handCheck).toEqual({ verdict: 'PASS', when: '2026-11-24', by: 'hand', run: LATER })
    const inherited = handCheck(kase.caseId, 'FAIL SCRIPT', '2026-11-24', LATER, { value: { verdict: 'FAIL SCRIPT', when: '2026-11-24', inherited: true, representative: 'x' } })
    expect(withPersonVerdict(kase, [inherited]).handCheck).toEqual({ verdict: 'FAIL SCRIPT', when: '2026-11-24', by: 'hand', run: LATER })
  })

  it('ignores the hand-check outcomes of the call\'s own run and of other calls', () => {
    const kase = failed()
    const ownRun = kase.caseId.split(':').slice(0, 2).join(':')
    expect(withPersonVerdict(kase, [handCheck(kase.caseId, 'PASS', '2026-11-24', ownRun)])).toBe(kase)
    expect(withPersonVerdict(kase, [handCheck('other:call', 'PASS', '2026-11-24', LATER)])).toBe(kase)
  })

  it('the newer of a person verdict and a later hand check wins', () => {
    const kase = failed()
    const p = person(kase.caseId, 'PASS', '2026-11-23')
    const h = handCheck(kase.caseId, 'FAIL PRODUCT', '2026-11-24', LATER)
    expect(withPersonVerdict(kase, [p, h]).handCheck.by).toBe('hand')
    expect(withPersonVerdict(kase, [h, person(kase.caseId, 'PASS', '2026-11-25')]).handCheck.by).toBe('person')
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
