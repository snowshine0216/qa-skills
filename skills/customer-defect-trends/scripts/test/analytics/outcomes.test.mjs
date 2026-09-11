import { describe, expect, it } from 'vitest'
import { joinDefectFamilies } from '../../lib/analytics/families.mjs'
import { buildOutcomeMetrics } from '../../lib/analytics/outcomes.mjs'
import {
  AS_OF,
  COHORT_ID,
  OUTCOME_CHANGE_IDS,
  SNAPSHOT_ID,
  WINDOW_DAYS,
  customerFinding,
  freezeCensus,
  freezeFamilies,
  outcomeCensus,
  uncertifiedCensus,
} from './fixtures/cohorts.mjs'

const CAUSAL_WORDS = /caused|causal|driver-ranked/i

const byMetricId = (metrics) => Object.fromEntries(metrics.map((row) => [row.metricId, row]))

const outcomeContext = {
  snapshotId: SNAPSHOT_ID,
  cohortId: COHORT_ID,
  sourceDigests: { inventory: 'aa', outcomeSources: 'bb' },
  window: { days: WINDOW_DAYS, asOf: AS_OF, mature: true },
  asOf: AS_OF,
  windowDays: WINDOW_DAYS,
}

const linkedFamilies = () => freezeFamilies(joinDefectFamilies([
  customerFinding({
    id: 'C-ESC',
    linkedChangeIds: [OUTCOME_CHANGE_IDS.escape],
    firstDetectedAt: '2026-02-20T00:00:00.000Z',
  }),
  customerFinding({
    id: 'C-IMMATURE',
    linkedChangeIds: [OUTCOME_CHANGE_IDS.immature],
    firstDetectedAt: '2026-05-28T00:00:00.000Z',
  }),
]))

describe('buildOutcomeMetrics', () => {
  it('INT-05 unknown exposure withholds exposure-normalized-incident-rate and retains descriptive changes-with-observed-escapes', () => {
    const census = freezeCensus(outcomeCensus())
    const families = linkedFamilies()
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families,
    })
    const rows = byMetricId(metrics)
    const exposureRate = rows['exposure-normalized-incident-rate']
    const escapeShare = rows['changes-with-observed-escapes']
    expect(exposureRate.status).toBe('withheld')
    expect(exposureRate.reason).toBe('unknown-exposure')
    expect(exposureRate.value).toBeNull()
    expect(exposureRate.value).not.toBe(0)
    expect(exposureRate.value).not.toBe(Infinity)
    expect(escapeShare.status).toBe('computed')
    expect(escapeShare.value).toBe(1 / 3)
    expect(escapeShare.denominator.count).toBe(3)
    expect(JSON.stringify(metrics)).not.toMatch(CAUSAL_WORDS)
    expect(census.changes).toHaveLength(5)
    expect(families[0].linkedChangeIds).toEqual([OUTCOME_CHANGE_IDS.escape])
  })

  it('QNT-01 uncertified census does not invent zero-escape rates', () => {
    const census = freezeCensus(uncertifiedCensus())
    const families = freezeFamilies(joinDefectFamilies([
      customerFinding({ id: 'C-ONLY', linkedChangeIds: ['chg-missing'] }),
    ]))
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families,
    })
    const rows = byMetricId(metrics)
    for (const metricId of [
      'changes-with-observed-escapes',
      'customer-defect-burden-per-100-changes',
    ]) {
      expect(rows[metricId].status).toBe('uncertified')
      expect(rows[metricId].reason).toBe('defect-only-input')
      expect(rows[metricId].value).toBeNull()
      expect(rows[metricId].value).not.toBe(0)
    }
    expect(census.status).toBe('uncertified')
    expect(families).toHaveLength(1)
  })

  it('QNT-07 immature change excluded from N so it cannot create a no-escape in the escape-share denominator', () => {
    const census = freezeCensus(outcomeCensus())
    const families = linkedFamilies()
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families,
    })
    const escapeShare = byMetricId(metrics)['changes-with-observed-escapes']
    expect(escapeShare.denominator.ids).not.toContain(OUTCOME_CHANGE_IDS.immature)
    expect(escapeShare.denominator.ids).toEqual([
      OUTCOME_CHANGE_IDS.escape,
      OUTCOME_CHANGE_IDS.matureOk,
      OUTCOME_CHANGE_IDS.repair,
    ])
    expect(escapeShare.denominator.count).toBe(3)
    expect(escapeShare.numerator.ids).toEqual([OUTCOME_CHANGE_IDS.escape])
    expect(escapeShare.value).toBe(1 / 3)
    expect(escapeShare.value).not.toBe(1 / 4)
    expect(census.changes.find((row) => row.changeId === OUTCOME_CHANGE_IDS.immature).outcome)
      .toBe('no-known-escape')
  })

  it('burden uses C_N linked into exact N; a customer family linked only to an immature change is not in C_N', () => {
    const census = freezeCensus(outcomeCensus())
    const families = linkedFamilies()
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families,
    })
    const burden = byMetricId(metrics)['customer-defect-burden-per-100-changes']
    expect(burden.status).toBe('computed')
    expect(burden.unit).toBe('per-100-changes')
    expect(burden.numerator.ids).toEqual(['C-ESC'])
    expect(burden.numerator.ids).not.toContain('C-IMMATURE')
    expect(burden.numerator.count).toBe(1)
    expect(burden.denominator.count).toBe(3)
    expect(burden.value).toBe(100 * 1 / 3)
    expect(families.map((row) => row.familyId).sort()).toEqual(['C-ESC', 'C-IMMATURE'])
  })

  it('freezes inputs and does not mutate census or families', () => {
    const census = freezeCensus(outcomeCensus())
    const families = linkedFamilies()
    const exposure = Object.freeze({ quantity: 50, unit: 'tenant-days', occurrences: 2 })
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families,
      exposure,
    })
    const rows = byMetricId(metrics)
    expect(rows['exposure-normalized-incident-rate'].status).toBe('computed')
    expect(rows['exposure-normalized-incident-rate'].value).toBe(2 / 50)
    rows['changes-with-observed-escapes'].numerator.ids.push('mutated')
    expect(census.changes.map((row) => row.changeId)).toEqual([
      OUTCOME_CHANGE_IDS.escape,
      OUTCOME_CHANGE_IDS.matureOk,
      OUTCOME_CHANGE_IDS.immature,
      OUTCOME_CHANGE_IDS.unresolved,
      OUTCOME_CHANGE_IDS.repair,
    ])
    expect(families[0].linkedChangeIds).toEqual([OUTCOME_CHANGE_IDS.escape])
    expect(exposure.quantity).toBe(50)
  })

  it('withholds proven-introduction-share as not-cda-proof when selected-only has customer families', () => {
    const census = freezeCensus(outcomeCensus())
    const families = linkedFamilies()
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families,
    })
    const proven = byMetricId(metrics)['proven-introduction-share']
    expect(proven.status).toBe('withheld')
    expect(proven.eligibility).toBe('not-evaluable')
    expect(proven.value).toBeNull()
    expect(proven.value).not.toBe(0)
    expect(proven.reason).toBe('not-cda-proof')
  })

  it('computes proven-introduction-share under census proofCoverage', () => {
    const census = freezeCensus(outcomeCensus())
    const families = linkedFamilies()
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families,
      proofCoverage: 'census',
    })
    const proven = byMetricId(metrics)['proven-introduction-share']
    expect(proven.status).toBe('computed')
    expect(proven.eligibility).toBe('eligible')
    expect(proven.reason).toBeNull()
  })

  it('withholds proven-introduction-share when there are no customer families', () => {
    const census = freezeCensus(outcomeCensus())
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families: [],
    })
    const proven = byMetricId(metrics)['proven-introduction-share']
    expect(proven.status).toBe('withheld')
    expect(proven.reason).toBe('zero-customer-denominator')
    expect(proven.value).toBeNull()
    expect(proven.value).not.toBe(0)
  })
})
