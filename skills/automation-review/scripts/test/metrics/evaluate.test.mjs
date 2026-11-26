import { describe, expect, it } from 'vitest'
import { settle, withSettlement } from '../../lib/metrics/evaluate.mjs'

const CASE = 'p:2026-11-26:wdio-jenkins:J:TC1'
const hand = (verdict, source = 'hand-check', over = {}) => ({ event: 'hand-verdict', settles: CASE, value: { verdict, when: '2026-11-26' }, observedAt: '2026-11-26T01:00:00Z', source: { kind: source, ref: 'p:2026-11-26 hand/x.json' }, ...over })
const base = { caseId: CASE, call: 'POSSIBLE PROD', decidedBy: 'llm:c', fieldsComplete: true, outcomes: [], handResult: null }

describe('settle', () => {
  it('is unsettled with no event', () => {
    expect(settle(base)).toMatchObject({ settled: false, reference_verdict: null, outcome_correct: null, evidence_sufficient: null, failure_category: null })
  })

  it('maps a conclusive own hand verdict to the reference class and judges the call', () => {
    expect(settle({ ...base, outcomes: [hand('FAIL PRODUCT')] })).toMatchObject({ settled: true, reference_verdict: 'POSSIBLE PROD', outcome_correct: true, evidence_sufficient: true, failure_category: 'POSSIBLE PROD' })
    expect(settle({ ...base, outcomes: [hand('FAIL SCRIPT')] })).toMatchObject({ reference_verdict: 'SCRIPT', outcome_correct: false })
    expect(settle({ ...base, call: 'IMAGE', outcomes: [hand('PASS')] })).toMatchObject({ reference_verdict: 'IMAGE', outcome_correct: true })
  })

  it('ignores an inconclusive verdict', () => {
    expect(settle({ ...base, outcomes: [hand('BLOCKED (login)')] }).settled).toBe(false)
  })

  it('settle order: a person beats the own hand check, which beats jira-linked, fix-opened and clearance', () => {
    const person = hand('PASS', 'person', { observedAt: '2026-11-26T09:00:00Z' })
    const jira = { event: 'jira-linked', settles: CASE, value: { jira: 'BCIN-1' }, observedAt: '2026-11-26T02:00:00Z', source: { kind: 'file', ref: 'x' } }
    const fix = { event: 'fix-opened', settles: CASE, value: { pr: 'https://github.com/o/r/pull/1' }, observedAt: '2026-11-26T03:00:00Z', source: { kind: 'fix', ref: 'x' } }
    const clear = { event: 'clearance', settles: CASE, value: { call: CASE, callClass: 'POSSIBLE PROD', attribution: 'test-changed-only' }, observedAt: '2026-11-26T04:00:00Z', source: { kind: 'review-run', ref: 'x' } }
    expect(settle({ ...base, outcomes: [hand('FAIL PRODUCT'), person, jira, fix, clear] }).reference_verdict).toBe('SCRIPT')
    expect(settle({ ...base, outcomes: [jira, fix, clear] }).reference_verdict).toBe('POSSIBLE PROD')
    expect(settle({ ...base, call: 'SCRIPT', outcomes: [fix, clear] }).reference_verdict).toBe('SCRIPT')
    expect(settle({ ...base, outcomes: [clear] })).toMatchObject({ reference_verdict: 'SCRIPT', outcome_correct: false })
  })

  it('ignores events of another call', () => {
    expect(settle({ ...base, outcomes: [hand('PASS', 'person', { settles: `${CASE}2` })] }).settled).toBe(false)
  })

  it('evidence_sufficient is fieldsComplete or a conclusive own hand verdict; failure_category names a rule id', () => {
    const open = { ...base, fieldsComplete: false, decidedBy: 'rule:R-ENV-TRIGGER', outcomes: [hand('FAIL SCRIPT', 'person')] }
    expect(settle(open)).toMatchObject({ evidence_sufficient: false, failure_category: 'R-ENV-TRIGGER' })
    expect(settle({ ...open, outcomes: [hand('FAIL SCRIPT')] }).evidence_sufficient).toBe(true)
  })
})

describe('withSettlement', () => {
  const record = { reference_verdict: null, evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null }, x: 1 }
  it('refuses to set verdict fields without a settling event', () => {
    const out = withSettlement(record, { settled: false, reference_verdict: 'SCRIPT', outcome_correct: true, evidence_sufficient: true, failure_category: 'SCRIPT' })
    expect(out).toEqual(record)
  })
  it('sets them with one, without mutating the record', () => {
    const out = withSettlement(record, { settled: true, reference_verdict: 'SCRIPT', outcome_correct: true, evidence_sufficient: true, failure_category: 'SCRIPT' })
    expect(out.reference_verdict).toBe('SCRIPT')
    expect(out.evaluation).toEqual({ outcome_correct: true, evidence_sufficient: true, failure_category: 'SCRIPT' })
    expect(record.reference_verdict).toBeNull()
  })
})
