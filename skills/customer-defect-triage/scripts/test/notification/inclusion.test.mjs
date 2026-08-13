import { describe, expect, it } from 'vitest'
import { recordInclusionReceipt } from '../../lib/notification/inclusion.mjs'

describe('recordInclusionReceipt', () => {
  it('creates a receipt only after confirmed delivery', () => {
    expect(recordInclusionReceipt({
      actionId: 'act-1', channel: 'teams', receipt: { status: 'pending' }, now: 1,
    })).toBeNull()
    expect(recordInclusionReceipt({
      actionId: 'act-1', channel: 'teams', receipt: { status: 'success' }, now: 1,
    })).toMatchObject({ actionId: 'act-1', channel: 'teams', status: 'success' })
  })
})
