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
  it('withholds a whole-release escape share when accepted escapes coexist with unresolved outcomes', () => {
    const census = freezeCensus(outcomeCensus())
    const metrics = buildOutcomeMetrics({ ...outcomeContext, census, families: linkedFamilies() })
    const escapeShare = byMetricId(metrics)['changes-with-observed-escapes']
    expect(escapeShare.status).toBe('withheld')
    expect(escapeShare.reason).toBe('unresolved-outcomes')
    expect(escapeShare.value).toBeNull()
    expect(escapeShare.numerator.ids).toEqual([OUTCOME_CHANGE_IDS.escape])
    expect(escapeShare.missingness.ids).toEqual([
      OUTCOME_CHANGE_IDS.repair,
      OUTCOME_CHANGE_IDS.unresolved,
    ])
    expect(escapeShare.value).not.toBe(1 / 3)
  })

  it('records time to first observed customer escape in days', () => {
    const metrics = buildOutcomeMetrics({
      ...outcomeContext,
      census: freezeCensus(outcomeCensus()),
      families: linkedFamilies(),
    })
    expect(byMetricId(metrics)['time-to-first-observed-customer-escape'].unit).toBe('days')
  })

  it('does not certify a zero escape rate from repair or unknown-role changes', () => {
    const census = freezeCensus({
      ...outcomeCensus(),
      changes: outcomeCensus().changes
        .filter((row) => row.changeId !== OUTCOME_CHANGE_IDS.unresolved)
        .map((row) => ({
          ...row,
          outcome: 'no-known-escape',
          attribution: 'none',
          role: row.changeId === OUTCOME_CHANGE_IDS.repair ? 'repair' : 'unknown',
        })),
    })
    const metrics = buildOutcomeMetrics({ ...outcomeContext, census, families: [] })
    const escapeShare = byMetricId(metrics)['changes-with-observed-escapes']
    expect(escapeShare.status).toBe('withheld')
    expect(escapeShare.reason).toBe('unresolved-outcomes')
    expect(escapeShare.value).toBeNull()
    expect(escapeShare.missingness.ids).toContain(OUTCOME_CHANGE_IDS.repair)
  })

  it('INT-05 unknown exposure and unresolved outcomes withhold unsupported rates', () => {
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
    expect(escapeShare.status).toBe('withheld')
    expect(escapeShare.reason).toBe('unresolved-outcomes')
    expect(escapeShare.value).toBeNull()
    expect(escapeShare.denominator.count).toBe(2)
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
    ])
    expect(escapeShare.denominator.count).toBe(2)
    expect(escapeShare.numerator.ids).toEqual([OUTCOME_CHANGE_IDS.escape])
    expect(escapeShare.value).toBeNull()
    expect(escapeShare.reason).toBe('unresolved-outcomes')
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
    expect(burden.status).toBe('withheld')
    expect(burden.unit).toBe('per-100-changes')
    expect(burden.numerator.ids).toEqual(['C-ESC'])
    expect(burden.numerator.ids).not.toContain('C-IMMATURE')
    expect(burden.numerator.count).toBe(1)
    expect(burden.denominator.count).toBe(2)
    expect(burden.value).toBeNull()
    expect(burden.reason).toBe('unresolved-outcomes')
    expect(families.map((row) => row.familyId).sort()).toEqual(['C-ESC', 'C-IMMATURE'])
  })

  it('withholds direct rework when any delivered change has an unknown role', () => {
    const census = freezeCensus({
      ...outcomeCensus(),
      changes: outcomeCensus().changes.map((row) => (
        row.changeId === OUTCOME_CHANGE_IDS.matureOk ? { ...row, role: 'unknown' } : row
      )),
    })
    const rework = byMetricId(buildOutcomeMetrics({ ...outcomeContext, census, families: [] }))['direct-rework']
    expect(rework.status).toBe('withheld')
    expect(rework.eligibility).toBe('not-evaluable')
    expect(rework.reason).toBe('unknown-change-roles')
    expect(rework.value).toBeNull()
    expect(rework.missingness.ids).toContain(OUTCOME_CHANGE_IDS.matureOk)
  })

  it('computes zero direct rework only from a fully classified eligible change census', () => {
    const census = freezeCensus({
      ...outcomeCensus(),
      changes: outcomeCensus().changes.filter((row) => (
        row.changeId !== OUTCOME_CHANGE_IDS.repair && row.changeId !== OUTCOME_CHANGE_IDS.unresolved
      )),
    })
    const rework = byMetricId(buildOutcomeMetrics({ ...outcomeContext, census, families: [] }))['direct-rework']
    expect(rework.status).toBe('computed')
    expect(rework.eligibility).toBe('eligible')
    expect(rework.reason).toBeNull()
    expect(rework.value).toBe(0)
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

  it('accepted introducing label without valid CDA receipt contributes no proven family', () => {
    const introducingId = OUTCOME_CHANGE_IDS.escape
    const census = freezeCensus({
      ...outcomeCensus(),
      changes: outcomeCensus().changes.map((row) => (
        row.changeId === introducingId ? { ...row, role: 'introducing' } : row
      )),
    })
    const labelOnlyFindings = freezeFamilies(joinDefectFamilies([
      customerFinding({
        id: 'C-LABEL',
        linkedChangeIds: [introducingId],
        firstDetectedAt: '2026-02-20T00:00:00.000Z',
      }),
    ]))
    const labelOnly = byMetricId(buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families: labelOnlyFindings,
      proofCoverage: 'census',
    }))['proven-introduction-share']
    expect(labelOnly.numerator.count).toBe(0)
    expect(labelOnly.numerator.ids).toEqual([])
    expect(labelOnly.reason ?? labelOnly.missingness.reason).toBe('not-cda-proof')

    const proofFindings = [
      customerFinding({
        id: 'C-ALIAS',
        aliases: ['C-PROOF'],
        aliasEvidence: 'supported',
        linkedChangeIds: [introducingId],
      }),
      {
        ...customerFinding({
          id: 'C-PROOF',
          aliases: ['C-ALIAS'],
          aliasEvidence: 'supported',
          linkedChangeIds: [introducingId],
        }),
        cdaProof: {
          status: 'proven',
          claim: 'introduction',
          applicable: true,
          receiptId: 'cda-scoped-1',
          scope: { artifact: 'Library', product: 'Library' },
        },
      },
    ]
    const joined = joinDefectFamilies(proofFindings)
    expect(joined).toHaveLength(1)
    expect(joined[0].cdaProof).toMatchObject({
      status: 'proven',
      claim: 'introduction',
      receiptId: 'cda-scoped-1',
    })
    const proven = byMetricId(buildOutcomeMetrics({
      ...outcomeContext,
      census,
      families: freezeFamilies(joined),
      proofCoverage: 'census',
    }))['proven-introduction-share']
    expect(proven.status).toBe('computed')
    expect(proven.numerator.count).toBe(1)
    expect(proven.numerator.ids).toEqual([joined[0].familyId])
    expect(proven.value).toBe(1)
  })
})
