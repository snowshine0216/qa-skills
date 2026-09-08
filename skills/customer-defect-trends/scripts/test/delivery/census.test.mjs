import { describe, expect, it } from 'vitest'
import { buildReleasedChangeCensus } from '../../lib/delivery/census.mjs'
import { SCHEMA_VERSION } from '../../lib/delivery/schema.mjs'
import {
  CHANGE_IDS,
  COMPLETE_OUTCOME_SOURCES,
  MATURE_WINDOW,
  mixedCensusInput,
  mixedDefects,
} from './fixtures/census.mjs'

const byChangeId = (changes) => Object.fromEntries(changes.map((row) => [row.changeId, row]))

describe('buildReleasedChangeCensus', () => {
  it('QNT-01 inventory with no-escape and no-feature-ticket change is in the census', () => {
    const input = mixedCensusInput()
    const frozenInventory = input.inventory.map((row) => Object.freeze({ ...row }))
    const frozenDefects = input.defects.map((row) => Object.freeze({ ...row }))
    const census = buildReleasedChangeCensus({
      ...input,
      inventory: frozenInventory,
      defects: frozenDefects,
    })

    expect(census.schemaVersion).toBe('customer-defect-trends-delivery-census/v1')
    expect(census.schemaVersion).toBe(SCHEMA_VERSION)
    expect(census.snapshotId).toBe('snap-delivery-1')
    expect(census.status).toBe('certified')
    expect(census.reason).toBeNull()
    expect(census.sourceDigests.inventory).toMatch(/^[a-f0-9]{64}$/)
    expect(census.sourceDigests.outcomeSources).toMatch(/^[a-f0-9]{64}$/)
    expect(census.membership).toEqual({
      nAll: 4,
      nWithoutFeatureTicket: 1,
      nEscape: 1,
      nNoKnownEscape: 2,
      nUnresolved: 1,
      nImmature: 0,
      nExcludedCarriedForward: 1,
    })
    expect(census.exclusions).toEqual([
      { changeId: CHANGE_IDS.carried, reason: 'carried-forward' },
    ])
    expect(census.changes.map((row) => row.changeId)).toEqual([
      CHANGE_IDS.escape,
      CHANGE_IDS.noEscape,
      CHANGE_IDS.repair,
      CHANGE_IDS.unresolved,
    ])

    const rows = byChangeId(census.changes)
    expect(rows[CHANGE_IDS.escape]).toMatchObject({
      featureKey: 'BCFR-1001',
      category: 'feature',
      knownCustomerEscape: true,
      outcome: 'escape',
      role: 'candidate',
      deliveredAt: '2026-01-15T00:00:00.000Z',
    })
    expect(rows[CHANGE_IDS.noEscape]).toMatchObject({
      featureKey: null,
      category: 'maintenance',
      knownCustomerEscape: false,
      outcome: 'no-known-escape',
      role: 'candidate',
    })
    expect(rows[CHANGE_IDS.repair]).toMatchObject({
      category: 'repair',
      outcome: 'no-known-escape',
      role: 'repair',
    })
    expect(rows[CHANGE_IDS.unresolved]).toMatchObject({
      category: 'dependency',
      knownCustomerEscape: 'unresolved',
      outcome: 'unresolved',
      role: 'candidate',
    })
    expect(census.changes.some((row) => row.role === 'introducing')).toBe(false)
    expect(census.changes.every((row) => row.source.digest && row.source.inventoryId)).toBe(true)
    expect(frozenInventory).toHaveLength(5)
    expect(frozenDefects).toEqual(mixedDefects())
  })

  it('QNT-01 defect-only input cannot certify a population denominator', () => {
    const census = buildReleasedChangeCensus({
      inventory: [],
      defects: mixedDefects(),
      outcomeSources: COMPLETE_OUTCOME_SOURCES,
      window: MATURE_WINDOW,
      snapshotId: 'snap-delivery-1',
    })

    expect(census.status).toBe('uncertified')
    expect(census.reason).toBe('defect-only-input')
    expect(census.changes).toEqual([])
    expect(census.membership.nAll).toBe(0)
    expect(census.membership.nEscape).toBe(0)
    expect(census.exclusions).toEqual([])
    expect(mixedDefects()).toHaveLength(2)

    const missing = buildReleasedChangeCensus({
      defects: mixedDefects(),
      outcomeSources: COMPLETE_OUTCOME_SOURCES,
      window: MATURE_WINDOW,
      snapshotId: 'snap-delivery-1',
    })
    expect(missing.status).toBe('uncertified')
    expect(missing.reason).toBe('defect-only-input')
    expect(missing.changes).toEqual([])
  })
})
