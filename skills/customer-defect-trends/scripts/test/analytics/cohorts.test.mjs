import { describe, expect, it } from 'vitest'
import {
  DESCRIPTIVE_WINDOWS,
  cohortAgeDays,
  selectMatureMembers,
  splitCensusForWindow,
} from '../../lib/analytics/cohorts.mjs'
import {
  AS_OF,
  CHANGE_IDS,
  WINDOW_DAYS,
  certifiedMixedCensus,
  freezeCensus,
  freezeUnits,
  outcomeCensus,
  shiftIso,
  uncertifiedCensus,
  unit,
} from './fixtures/cohorts.mjs'

const idsOf = (rows) => rows.map((row) => row.id)

describe('DESCRIPTIVE_WINDOWS', () => {
  it('is [30, 60, 90] frozen', () => {
    expect(DESCRIPTIVE_WINDOWS).toEqual([30, 60, 90])
    expect(Object.isFrozen(DESCRIPTIVE_WINDOWS)).toBe(true)
    expect(() => {
      DESCRIPTIVE_WINDOWS.push(120)
    }).toThrow()
  })
})

describe('selectMatureMembers QNT-07', () => {
  it('QNT-07 immature 10-day-old unit at asOf cannot join 90-day mature N and cannot be no-known-escape', () => {
    const deliveredAt = shiftIso(AS_OF, -10)
    const units = freezeUnits([
      unit({
        id: 'young-1',
        deliveredAt,
        observedThrough: AS_OF,
        outcomeSourcesComplete: true,
        attribution: 'none',
        outcome: 'no-known-escape',
      }),
      unit({
        id: 'mature-1',
        deliveredAt: '2026-01-15T00:00:00.000Z',
        observedThrough: AS_OF,
        outcomeSourcesComplete: true,
        attribution: 'none',
      }),
    ])
    expect(cohortAgeDays({ deliveredAt, asOf: AS_OF })).toBe(10)
    const result = selectMatureMembers({ units, windowDays: WINDOW_DAYS, asOf: AS_OF })
    expect(idsOf(result.mature)).toEqual(['mature-1'])
    expect(idsOf(result.immature)).toEqual(['young-1'])
    expect(idsOf(result.unresolved)).toEqual([])
    expect(result.immature[0].outcome).not.toBe('no-known-escape')
    expect(result.mature.map((row) => row.outcome)).not.toContain('no-known-escape')
    expect(result.immature[0]).not.toBe(units[0])
    expect(units[0].outcome).toBe('no-known-escape')
    expect(units).toHaveLength(2)
  })

  it('QNT-07 incomplete surveillance (missing observedThrough) is unresolved, not a negative outcome', () => {
    const units = freezeUnits([
      unit({
        id: 'unobserved-1',
        deliveredAt: '2026-01-15T00:00:00.000Z',
        observedThrough: null,
        outcomeSourcesComplete: true,
        attribution: 'none',
        outcome: 'no-known-escape',
      }),
    ])
    const result = selectMatureMembers({ units, windowDays: WINDOW_DAYS, asOf: AS_OF })
    expect(idsOf(result.unresolved)).toEqual(['unobserved-1'])
    expect(idsOf(result.mature)).toEqual([])
    expect(idsOf(result.immature)).toEqual([])
    expect(result.unresolved[0].outcome).not.toBe('no-known-escape')
    expect(units[0].observedThrough).toBeNull()
    expect(units[0].outcome).toBe('no-known-escape')
  })

  it('freezes input units and returns copies', () => {
    const units = freezeUnits([
      unit({
        id: 'copy-1',
        deliveredAt: '2026-01-15T00:00:00.000Z',
        attribution: 'resolved',
      }),
    ])
    const result = selectMatureMembers({ units, windowDays: WINDOW_DAYS, asOf: AS_OF })
    expect(result.mature[0]).not.toBe(units[0])
    result.mature[0].id = 'mutated'
    expect(units[0].id).toBe('copy-1')
    expect(units).toHaveLength(1)
  })
})

describe('splitCensusForWindow', () => {
  it('QNT-01 uncertified census volume is uncertified / defect-only-input', () => {
    const census = freezeCensus(uncertifiedCensus())
    const split = splitCensusForWindow({
      census,
      windowDays: WINDOW_DAYS,
      asOf: AS_OF,
    })
    expect(split.nAll).toBe(0)
    expect(split.n).toBe(0)
    expect(split.matureChangeIds).toEqual([])
    expect(split.volumeMetric.metricId).toBe('released-change-volume')
    expect(split.volumeMetric.status).toBe('uncertified')
    expect(split.volumeMetric.reason).toBe('defect-only-input')
    expect(split.volumeMetric.value).toBeNull()
    expect(split.volumeMetric.value).not.toBe(0)
    expect(census.status).toBe('uncertified')
    expect(census.changes).toEqual([])
  })

  it('QNT-07 re-evaluates a 10-day-old prelabelled no-known-escape out of mature N', () => {
    const census = freezeCensus(outcomeCensus())
    const split = splitCensusForWindow({
      census,
      windowDays: WINDOW_DAYS,
      asOf: AS_OF,
    })
    expect(split.immatureChangeIds).toContain('chg-immature')
    expect(split.matureChangeIds).not.toContain('chg-immature')
    expect(split.nAll).toBe(5)
    expect(split.n).toBe(split.matureChangeIds.length)
    expect(split.n).toBeLessThan(split.nAll)
    expect(split.volumeMetric.numerator.ids).toEqual([
      'chg-escape',
      'chg-immature',
      'chg-mature-ok',
      'chg-repair',
      'chg-unresolved',
    ].sort())
    expect(split.volumeMetric.numerator.count).toBe(5)
    expect(split.volumeMetric.status).toBe('computed')
    expect(split.volumeMetric.value).toBe(5)
    expect(census.changes.find((row) => row.changeId === 'chg-immature').outcome).toBe('no-known-escape')
  })

  it('maps a Stage 3 mixed census without mutating frozen inventory-backed rows', () => {
    const census = freezeCensus(certifiedMixedCensus())
    const split = splitCensusForWindow({
      census,
      windowDays: WINDOW_DAYS,
      asOf: AS_OF,
    })
    expect(split.nAll).toBe(4)
    expect(split.matureChangeIds).toEqual(
      [CHANGE_IDS.escape, CHANGE_IDS.noEscape, CHANGE_IDS.repair].sort(),
    )
    expect(split.unresolvedChangeIds).toEqual([CHANGE_IDS.unresolved])
    expect(split.exclusions).toEqual([
      { changeId: CHANGE_IDS.carried, reason: 'carried-forward' },
    ])
    expect(split.volumeMetric.missingness.ids).toEqual([CHANGE_IDS.unresolved])
    expect(census.changes).toHaveLength(4)
    expect(census.changes[0].changeId).toBe(CHANGE_IDS.escape)
  })
})
