import { describe, it, expect } from 'vitest'
import { VERDICT_LABELS, buildApplyPlan, assertApplyInputs } from '../../lib/verify/verdict.mjs'

const RESOLVE = Object.freeze({ id: '31', name: 'Resolve', to: 'Done' })

describe('VERDICT_LABELS', () => {
  it('maps each verdict to its ai-verify label', () => {
    expect(VERDICT_LABELS).toEqual({
      pass: 'ai-verify-pass',
      failed: 'ai-verify-failed',
      blocked: 'ai-verify-blocked',
      'not-testable': 'ai-verify-not-testable',
    })
  })
})

describe('buildApplyPlan', () => {
  it('pass: label, then close with the chosen transition', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'pass', transition: RESOLVE })
    expect(plan.map((s) => s.kind)).toEqual(['label', 'close'])
    expect(plan[0].args).toEqual(['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-pass', '--no-input'])
    expect(plan[1].args).toEqual(['issue', 'move', 'BCIN-1', 'Resolve'])
    expect(plan[1].transition).toEqual(RESOLVE)
  })
  it('pass without a transition is an error', () => {
    expect(() => buildApplyPlan({ key: 'BCIN-1', verdict: 'pass' })).toThrow(/transition/)
  })
  it('pass with close disabled labels only and needs no transition', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'pass', close: false })
    expect(plan.map((s) => s.kind)).toEqual(['label'])
    expect(plan[0].args).toContain('ai-verify-pass')
  })
  it('failed: label only, ticket stays open', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'failed' })
    expect(plan.map((s) => s.kind)).toEqual(['label'])
    expect(plan[0].args).toContain('ai-verify-failed')
  })
  it('blocked: label only, ticket stays open', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'blocked' })
    expect(plan.map((s) => s.kind)).toEqual(['label'])
    expect(plan[0].args).toContain('ai-verify-blocked')
  })
  it('not-testable: label only, never a transition, even with close on (V3.1)', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'not-testable', close: true })
    expect(plan).toEqual([{ kind: 'label', args: ['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-not-testable', '--no-input'] }])
  })
  it('rejects an unknown verdict, naming the four', () => {
    expect(() => assertApplyInputs('BCIN-1', 'maybe')).toThrow(/pass, failed, blocked or not-testable/)
  })
  it('rejects an unknown verdict', () => {
    expect(() => buildApplyPlan({ key: 'BCIN-1', verdict: 'maybe' })).toThrow(/verdict/)
  })
  it('rejects a malformed issue key', () => {
    expect(() => buildApplyPlan({ key: 'bcin 1; rm', verdict: 'pass' })).toThrow(/issue key/)
  })
})

describe('assertApplyInputs', () => {
  it('accepts a valid key and verdict', () => {
    expect(() => assertApplyInputs('BCVE-1', 'failed')).not.toThrow()
  })
  it('rejects a bad key or verdict', () => {
    expect(() => assertApplyInputs('', 'pass')).toThrow(/issue key/)
    expect(() => assertApplyInputs('BCVE-1', 'maybe')).toThrow(/verdict/)
  })
})
