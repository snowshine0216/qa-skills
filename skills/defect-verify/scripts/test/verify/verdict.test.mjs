import { describe, it, expect } from 'vitest'
import { VERDICT_LABELS, buildApplyPlan } from '../../lib/verify/verdict.mjs'

describe('VERDICT_LABELS', () => {
  it('maps each verdict to its ai-verify label', () => {
    expect(VERDICT_LABELS).toEqual({
      pass: 'ai-verify-pass',
      failed: 'ai-verify-failed',
      blocked: 'ai-verify-blocked',
    })
  })
})

describe('buildApplyPlan', () => {
  it('pass: label, then close', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'pass', closeTransition: 'Done' })
    expect(plan.map((s) => s.kind)).toEqual(['label', 'close'])
    expect(plan[0].args).toEqual(['issue', 'edit', 'BCIN-1', '--label', 'ai-verify-pass', '--no-input'])
    expect(plan[1].args).toEqual(['issue', 'move', 'BCIN-1', 'Done'])
  })
  it('failed: label only, ticket stays open', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'failed', closeTransition: 'Done' })
    expect(plan.map((s) => s.kind)).toEqual(['label'])
    expect(plan[0].args).toContain('ai-verify-failed')
  })
  it('blocked: label only, ticket stays open', () => {
    const plan = buildApplyPlan({ key: 'BCIN-1', verdict: 'blocked', closeTransition: 'Done' })
    expect(plan.map((s) => s.kind)).toEqual(['label'])
    expect(plan[0].args).toContain('ai-verify-blocked')
  })
  it('rejects an unknown verdict', () => {
    expect(() => buildApplyPlan({ key: 'BCIN-1', verdict: 'maybe', closeTransition: 'Done' })).toThrow(/verdict/)
  })
  it('rejects a malformed issue key', () => {
    expect(() => buildApplyPlan({ key: 'bcin 1; rm', verdict: 'pass', closeTransition: 'Done' })).toThrow(/issue key/)
  })
})
