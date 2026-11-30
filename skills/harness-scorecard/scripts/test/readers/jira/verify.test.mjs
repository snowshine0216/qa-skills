// Verify-label mapping (SPEC-verify-labels): pass / block / fail, the label added last wins,
// and without dates the cautious reading (fail over block over pass). Pure.
import { describe, expect, it } from 'vitest'
import { verifyLabel } from '../../../lib/readers/jira/verify.mjs'

describe('verifyLabel: one verify label', () => {
  it.each([
    ['ai-verify-pass', 'pass'],
    ['ai-fix-confirmation', 'pass'],
    ['ai-verify-blocked', 'block'],
    ['ai-verify-block', 'block'],
    ['ai-verify-failed', 'fail'],
    ['ai-verify-not-testable', 'not-testable'],
  ])('%s = %s, named by that label', (name, label) => {
    expect(verifyLabel(['ai-discovered', name])).toEqual({ label, labelName: name })
  })

  it('no verify label = null', () => {
    expect(verifyLabel(['ai-discovered'])).toEqual({ label: null, labelName: null })
  })
})

describe('verifyLabel: several verify labels', () => {
  const dates = { 'ai-verify-pass': '2026-11-02T00:00:00Z', 'ai-verify-blocked': '2026-11-01T00:00:00Z', 'ai-verify-failed': '2026-11-03T00:00:00Z' }

  it('the label added last wins', () => {
    expect(verifyLabel(['ai-verify-pass', 'ai-verify-blocked'], dates)).toEqual({ label: 'pass', labelName: 'ai-verify-pass' })
    expect(verifyLabel(['ai-verify-pass', 'ai-verify-blocked', 'ai-verify-failed'], dates)).toEqual({ label: 'fail', labelName: 'ai-verify-failed' })
    expect(verifyLabel(['ai-verify-pass', 'ai-verify-blocked'], { ...dates, 'ai-verify-blocked': '2026-11-05T00:00:00Z' }))
      .toEqual({ label: 'block', labelName: 'ai-verify-blocked' })
  })

  it('without dates: fail over block over pass', () => {
    expect(verifyLabel(['ai-verify-pass', 'ai-verify-blocked'])).toEqual({ label: 'block', labelName: 'ai-verify-blocked' })
    expect(verifyLabel(['ai-verify-blocked', 'ai-verify-failed'])).toEqual({ label: 'fail', labelName: 'ai-verify-failed' })
    expect(verifyLabel(['ai-fix-confirmation', 'ai-verify-failed'])).toEqual({ label: 'fail', labelName: 'ai-verify-failed' })
  })

  it('without dates: not-testable comes first (SPEC defect-verify-verdicts V1.4)', () => {
    expect(verifyLabel(['ai-verify-failed', 'ai-verify-not-testable'])).toEqual({ label: 'not-testable', labelName: 'ai-verify-not-testable' })
  })

  it('a dated label does not beat an undated one: the cautious reading holds', () => {
    expect(verifyLabel(['ai-verify-pass', 'ai-verify-blocked'], { 'ai-verify-pass': '2026-11-02T00:00:00Z' }))
      .toEqual({ label: 'block', labelName: 'ai-verify-blocked' })
  })

  it('the legacy alias and the real label are one kind: the dated one names it', () => {
    expect(verifyLabel(['ai-verify-block', 'ai-verify-blocked'], { 'ai-verify-blocked': '2026-11-01T00:00:00Z' }))
      .toEqual({ label: 'block', labelName: 'ai-verify-blocked' })
    expect(verifyLabel(['ai-verify-pass', 'ai-fix-confirmation'], { 'ai-fix-confirmation': '2026-11-01T00:00:00Z' }))
      .toEqual({ label: 'pass', labelName: 'ai-fix-confirmation' })
  })
})
