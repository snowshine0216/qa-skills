import { describe, expect, it } from 'vitest'
import { authorizeBaselineUpdate } from '../lib/baselineGovernance.mjs'

const approval = {
  adjudication_id: 'a-1', decision: 'approve_baseline', reviewer: 'operator',
  approval_digest: `sha256:${'a'.repeat(64)}`, case_ids: ['BCIN-1'], accept_all_supported: false,
}

describe('authorizeBaselineUpdate', () => {
  it('authorizes only the exact adjudicated case set', () => {
    expect(authorizeBaselineUpdate(approval, ['BCIN-1'])).toEqual({ authorized: true, adjudication_id: 'a-1' })
  })

  it.each([
    [{ ...approval, decision: 'pending' }, ['BCIN-1'], 'adjudication_not_approved'],
    [{ ...approval, reviewer: '' }, ['BCIN-1'], 'missing_reviewer'],
    [{ ...approval, approval_digest: '' }, ['BCIN-1'], 'missing_approval_digest'],
    [{ ...approval, accept_all_supported: true }, ['BCIN-1'], 'accept_all_forbidden'],
    [approval, ['BCIN-2'], 'case_set_mismatch'],
  ])('rejects an invalid baseline update contract', (record, caseIds, reason) => {
    expect(() => authorizeBaselineUpdate(record, caseIds)).toThrow(reason)
  })
})
