import { describe, expect, it } from 'vitest'
import { isGrokRow, originOf } from '../../lib/ledger/origin.mjs'

const source = (kind) => ({ kind, ref: 'r', hash: null, readAt: '2026-11-20T00:00:00Z' })
const tc = (facts, kind = 'grok-summary-json') => ({ id: 'pipeline-tc:2026-11-06:J:TC1', lane: 'pipeline-tc', facts, source: source(kind) })

describe('isGrokRow: the retired Grok bots rows stay stored but feed no number (SPEC-verify-areview-cost D6)', () => {
  it.each(['grok-summary-json', 'grok-review-html', 'grok-hand-report', 'grok-fix-artifacts'])('a %s row is Grok', (kind) => {
    expect(isGrokRow({ id: 'x', lane: 'fix', facts: {}, source: source(kind) })).toBe(true)
  })

  it('a pipeline-tc row with no origin is Grok; an automation-review row is not', () => {
    expect(isGrokRow(tc({ tc: 'TC1' }, 'areview-case'))).toBe(true)
    expect(isGrokRow(tc({ origin: 'grok' }, 'areview-case'))).toBe(true)
    expect(isGrokRow(tc({ origin: 'areview' }, 'areview-case'))).toBe(false)
  })

  it('a fix row a Fix Bot signal made Grok is Grok even with a fix-jobs source; a direct fix is not', () => {
    expect(isGrokRow({ id: 'fix:grok:TC1:2026-11-10', lane: 'fix', facts: { origin: 'grok' }, source: source('fixjobs-task') })).toBe(true)
    expect(isGrokRow({ id: 'fix:direct:TC1:2026-11-10', lane: 'fix', facts: { origin: 'direct' }, source: source('fixjobs-task') })).toBe(false)
  })

  it('a clearance on a Grok call is Grok; one on an automation-review call is not', () => {
    const clearance = (callOrigin) => ({ id: 'clearance:x', lane: 'clearance', facts: { callOrigin }, source: source('areview-outcome') })
    expect(isGrokRow(clearance('grok'))).toBe(true)
    expect(isGrokRow(clearance('areview'))).toBe(false)
  })

  it('a session that only ran Grok bots is Grok; a session with any other run is not', () => {
    const session = (skills) => ({ id: 's', lane: 'session-usage', facts: { runs: skills.map((skill) => ({ skill, runDir: 'd' })) }, source: source('usage-grok') })
    expect(isGrokRow(session(['grok-review-bot', 'grok-test-bot']))).toBe(true)
    expect(isGrokRow(session(['grok-review-bot', 'automation-review']))).toBe(false)
    expect(isGrokRow(session(['automation-review']))).toBe(false)
    expect(isGrokRow(session([]))).toBe(false)
  })

  it('a Jira defect is never Grok, whoever filed it (defect.count keeps every AI-filed defect)', () => {
    expect(isGrokRow({ id: 'defect:BCIN-1', lane: 'defect', facts: { labels: ['ai-filed'] }, source: source('jira-search') })).toBe(false)
  })
})

describe('originOf', () => {
  it('reads facts.origin and never defaults a row to Grok', () => {
    expect(originOf(tc({ origin: 'areview' }))).toBe('areview')
    expect(originOf(tc({}))).toBe(null)
  })
})
