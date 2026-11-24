// A feature's spans and loop-backs (SPEC-feature-delivery §5): measured, pending or left out, each
// with its one-line reason. Pure.
import { describe, expect, it } from 'vitest'
import { LEAD, STAGES, loopBacks, spanOf } from '../../../lib/metrics/delivery/spans.mjs'
import { BCIN_6386, LEAD_6386, ROWS } from './deliveryFixtures.mjs'

const byKey = (key) => ROWS.find((r) => r.facts.key === key).facts
const stage = (id) => STAGES.find((s) => s.id === id)

describe('spanOf: lead time', () => {
  it('BCIN-6386: first In Progress → first Done, in days from the instants, with the reason', () => {
    const span = spanOf(BCIN_6386.facts, LEAD)
    expect(span.status).toBe('measured')
    expect(span.days).toBeCloseTo(LEAD_6386, 9)
    expect(span.reason).toEqual({ code: 'measured', text: 'In Progress 2026-11-13 → Done 2026-11-24: 10.8 days' })
  })

  it('names the end by the status it entered (Validated)', () => {
    expect(spanOf(byKey('BCIN-7002'), LEAD).reason.text).toBe('In Progress 2026-10-01 → Validated 2026-10-11: 10.0 days')
  })

  it('not yet Done or Validated is pending, with its status', () => {
    expect(spanOf(byKey('BCIN-7004'), LEAD)).toEqual({ status: 'pending', reason: { code: 'not-reached', text: 'not Done or Validated yet (status Ready For Validation)' } })
    expect(spanOf(byKey('BCIN-7008'), LEAD).status).toBe('pending')
  })

  it('left out, never estimated: no In Progress, rejected, unreadable transitions', () => {
    expect(spanOf(byKey('BCIN-7005'), LEAD)).toEqual({ status: 'left-out', reason: { code: 'no-start', text: 'no In Progress transition' } })
    expect(spanOf(byKey('BCIN-7006'), LEAD)).toEqual({ status: 'left-out', reason: { code: 'rejected', text: 'rejected, not delivered' } })
    expect(spanOf(byKey('BCIN-7007'), LEAD)).toEqual({ status: 'left-out', reason: { code: 'unreadable', text: 'transitions unreadable (CHANGELOG_UNREADABLE)' } })
  })

  it('an end before its start is left out', () => {
    const facts = { ...byKey('BCIN-7003'), firstInProgress: '2026-10-05T00:00:00.000Z' }
    expect(spanOf(facts, LEAD).reason).toEqual({ code: 'reversed', text: 'Done 2026-10-03 before In Progress 2026-10-05' })
  })
})

describe('spanOf: stages', () => {
  it('BCIN-6386: dev 4.0, waiting for QA 1.5 and validation from the first Validation In Progress', () => {
    expect(spanOf(BCIN_6386.facts, stage('dev')).days).toBeCloseTo(4, 9)
    expect(spanOf(BCIN_6386.facts, stage('wait')).reason.text).toBe('Ready For Validation 2026-11-17 → Validation In Progress 2026-11-18: 1.5 days')
    expect(spanOf(BCIN_6386.facts, stage('validation')).days).toBeCloseTo((LEAD_6386 * 86400000 - 5.5 * 86400000) / 86400000, 9)
  })

  it('a delivered feature that skipped a stage is left out of that stage only', () => {
    const facts = byKey('BCIN-7003')
    expect(spanOf(facts, stage('dev'))).toEqual({ status: 'left-out', reason: { code: 'no-end', text: 'delivered without a Ready For Validation transition' } })
    expect(spanOf(facts, stage('validation'))).toEqual({ status: 'left-out', reason: { code: 'no-start', text: 'no Validation In Progress transition' } })
    expect(spanOf(facts, LEAD).status).toBe('measured')
  })

  it('a stage not reached by an open feature is pending', () => {
    expect(spanOf(byKey('BCIN-7004'), stage('wait'))).toEqual({ status: 'pending', reason: { code: 'not-reached', text: 'no Validation In Progress yet (status Ready For Validation)' } })
    expect(spanOf(byKey('BCIN-7004'), stage('dev')).days).toBe(2)
  })
})

describe('loopBacks', () => {
  it('counts moves from Ready For Validation or Validation In Progress back to In Progress or To Do', () => {
    expect(loopBacks(BCIN_6386.facts.transitions)).toEqual([{ from: 'Validation In Progress', to: 'In Progress', at: '2026-11-19T10:33:38.483Z' }])
    expect(loopBacks(byKey('BCIN-7004').transitions)).toHaveLength(1)
    expect(loopBacks(byKey('BCIN-7002').transitions)).toEqual([])
    expect(loopBacks([{ from: 'ready for validation', to: 'To Do', at: 'x' }, { from: 'Done', to: 'In Progress', at: 'y' }])).toHaveLength(1)
  })
})
