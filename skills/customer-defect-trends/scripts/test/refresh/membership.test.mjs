import { describe, expect, it } from 'vitest'
import { reconcileMembership } from '../../lib/refresh/membership.mjs'

describe('reconcileMembership', () => {
  it('re-enters a previous inactive key as a single active record', () => {
    const result = reconcileMembership({
      previousActiveKeys: ['BCFR-S001', 'BCIN-S001'],
      previousInactiveKeys: ['BCED-S001', 'BCED-S001'],
      currentKeys: ['BCFR-S001', 'BCED-S001', 'BCED-S001'],
    })
    expect(result.activeKeys).toEqual(['BCFR-S001', 'BCED-S001'])
    expect(result.inactive).toEqual([
      { key: 'BCIN-S001', reason: 'absent-from-current-query' },
    ])
    expect(result.reenteredKeys).toEqual(['BCED-S001'])
  })

  it('does not duplicate keys that appear in both previous active and inactive', () => {
    const result = reconcileMembership({
      previousActiveKeys: ['BCIN-S001'],
      previousInactiveKeys: ['BCIN-S001', 'BCFR-S001'],
      currentKeys: [],
    })
    expect(result.activeKeys).toEqual([])
    expect(result.inactive).toEqual([
      { key: 'BCIN-S001', reason: 'absent-from-current-query' },
      { key: 'BCFR-S001', reason: 'absent-from-current-query' },
    ])
    expect(result.reenteredKeys).toEqual([])
  })

  it('does not mutate membership inputs', () => {
    const previousActiveKeys = ['BCFR-S001']
    const previousInactiveKeys = ['BCIN-S001']
    const currentKeys = ['BCFR-S001', 'BCIN-S001']
    reconcileMembership({ previousActiveKeys, previousInactiveKeys, currentKeys })
    expect(previousActiveKeys).toEqual(['BCFR-S001'])
    expect(previousInactiveKeys).toEqual(['BCIN-S001'])
    expect(currentKeys).toEqual(['BCFR-S001', 'BCIN-S001'])
  })
})
