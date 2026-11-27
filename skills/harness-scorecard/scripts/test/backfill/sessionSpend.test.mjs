// Which session-usage readings are spend (D1, SPEC-verify-areview-cost §4.8): reported and priced ones. Only the
// backfill reconciliation reads session rows since T41 (the scorecard totals read task-metric records).
import { describe, expect, it } from 'vitest'
import { hasSessionUsd } from '../../lib/backfill/sessionSpend.mjs'

describe('hasSessionUsd', () => {
  it('reported and priced sessions have USD; tokens-only and not-covered do not', () => {
    expect(hasSessionUsd({ status: 'reported', costUsd: 1 })).toBe(true)
    expect(hasSessionUsd({ status: 'priced', costUsd: 2 })).toBe(true)
    expect(hasSessionUsd({ status: 'priced', costUsd: null })).toBe(false)
    expect(hasSessionUsd({ status: 'tokens-only', costUsd: null })).toBe(false)
  })
})
