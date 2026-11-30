// The owner settle of a pass from the defect's stored Jira status (SPEC defect-verify-verdicts V1.4). Pure.
import { describe, expect, it } from 'vitest'
import { ownerSettleOf } from '../../lib/metrics/verifySettle.mjs'

describe('ownerSettleOf', () => {
  it('reads either validation status as awaiting-owner, in any case', () => {
    expect(ownerSettleOf({ status: 'Ready For Validation', statusCategory: 'indeterminate' })).toBe('awaiting-owner')
    expect(ownerSettleOf({ status: 'ready for validation', statusCategory: 'indeterminate' })).toBe('awaiting-owner')
    expect(ownerSettleOf({ status: 'Validation In Progress', statusCategory: 'indeterminate' })).toBe('awaiting-owner')
    expect(ownerSettleOf({ status: ' validation in progress ', statusCategory: null })).toBe('awaiting-owner')
  })

  it('reads any other non-done status with a known category as owner-rejected', () => {
    expect(ownerSettleOf({ status: 'In Progress', statusCategory: 'indeterminate' })).toBe('owner-rejected')
    expect(ownerSettleOf({ status: 'To Do', statusCategory: 'new' })).toBe('owner-rejected')
  })

  it('leaves a done status, or one stored without a category, to the 30-day rules', () => {
    expect(ownerSettleOf({ status: 'Done', statusCategory: 'done' })).toBeNull()
    expect(ownerSettleOf({ status: 'In Progress', statusCategory: null })).toBeNull()
    expect(ownerSettleOf(undefined)).toBeNull()
  })
})
