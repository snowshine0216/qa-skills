import { describe, expect, it } from 'vitest'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { buildHypothesisTables } from '../../lib/analytics/hypothesisTables.mjs'
import { HYPOTHESIS_IDS } from '../../lib/investigation/schema.mjs'

const AS_OF = '2026-06-30T00:00:00.000Z'
const DELIVERED_AT = '2026-01-01T00:00:00.000Z'
const OBSERVED_THROUGH = '2026-06-30T00:00:00.000Z'
const FACTORS = Object.freeze([
  ['contractBoundaryChanged', 'contractValidationCovered'],
  ['artifactDiffAfterTesting', 'applicableRevalidation'],
  ['migrationBehaviorChanged', 'upgradePathCovered'],
  ['priorIncompleteFix', 'crossLayerChecksBeforeRelease'],
])

function factorFields(value) {
  return Object.fromEntries(FACTORS.flatMap(([first, second]) => [
    [first, true],
    [second, value],
  ]))
}

function factorEvidence(id) {
  return Object.fromEntries(FACTORS.flatMap(([first, second]) => [
    [first, `${id}:${first}`],
    [second, `${id}:${second}`],
  ]))
}

function matureChange({ id, covered, outcome = 'no-known-escape', ...rest }) {
  return {
    id,
    ...factorFields(covered),
    factorEvidence: factorEvidence(id),
    outcome,
    deliveredAt: DELIVERED_AT,
    observedThrough: OBSERVED_THROUGH,
    outcomeSourcesComplete: true,
    attribution: outcome === 'escape' ? 'resolved' : 'none',
    proofCoverage: 'census',
    surface: 'Library',
    ancestryStatus: 'known',
    ...rest,
  }
}

const sources = Object.freeze({
  'contract-inventory': { present: true },
  'contract-validation-coverage': { present: true },
  'mature-outcomes': { present: true },
  'artifact-diff': { present: true },
  'revalidation-matrix': { present: true },
  'upgrade-inventory': { present: true },
  'upgrade-execution': { present: true },
  'cross-layer-checks': { present: true },
})

const comparisonPolicy = Object.freeze({
  familyId: 'stage-6-four-hypothesis-family',
  hypothesisIds: [...HYPOTHESIS_IDS],
  familywiseAlpha: 0.05,
  confirmatory: true,
})

function inputOf(overrides = {}) {
  const eligible = [
    matureChange({ id: 'change-1', covered: false, outcome: 'escape' }),
    matureChange({ id: 'change-2', covered: false }),
    matureChange({ id: 'change-3', covered: true }),
    matureChange({ id: 'change-4', covered: true }),
    matureChange({ id: 'change-5', covered: true }),
    matureChange({ id: 'change-6', covered: true }),
  ]
  const unknown = matureChange({
    id: 'unknown-factor',
    covered: null,
    contractValidationCovered: null,
  })
  const unresolved = matureChange({
    id: 'unresolved-outcome',
    covered: false,
    outcome: 'unresolved',
    attribution: 'unresolved',
  })
  const immature = matureChange({
    id: 'immature-window',
    covered: false,
    observedThrough: '2026-01-20T00:00:00.000Z',
  })
  const pilots = ['pilot-a', 'pilot-b'].map((id) => matureChange({
    id,
    covered: false,
    proofCoverage: 'selected-only',
  }))
  return {
    units: [...eligible, unknown, unresolved, immature, ...pilots],
    sources,
    comparisonPolicy,
    inspectedOutcomes: true,
    proofCoverage: 'census',
    windowDays: 90,
    asOf: AS_OF,
    cutoffAt: AS_OF,
    scope: { surface: 'Library' },
    ...overrides,
  }
}

describe('buildHypothesisTables', () => {
  it('four hypothesis tables exclude unknown factors unresolved outcomes immature windows and selected-only controls', () => {
    const input = inputOf()
    const before = JSON.stringify(input)
    const rows = buildHypothesisTables(input)
    expect(rows.map((row) => row.hypothesisId)).toEqual([...HYPOTHESIS_IDS])
    expect(rows).toHaveLength(4)
    const missingRepair = rows[3]
    expect(missingRepair.gate).toEqual({
      status: 'not-evaluable',
      reason: 'missing-source',
      missing: ['repair-history'],
    })
    expect(missingRepair.table).toBeNull()
    expect(missingRepair.exploratory).toBe(true)
    expect(missingRepair.uncertainty.eligibility.reason).toBe('inference-not-eligible')
    for (const row of rows.slice(0, 3)) {
      expect(row.exploratory).toBe(true)
      expect(row.uncertainty.eligibility).toMatchObject({
        status: 'not-evaluable',
        reason: 'inference-not-eligible',
      })
      expect(row.uncertainty).toMatchObject({ familySize: 4 })
      expect(row.excludedRows).toEqual(expect.arrayContaining([
        { id: 'unknown-factor', reason: 'unknown-factor' },
        { id: 'unresolved-outcome', reason: 'unresolved-outcome' },
        { id: 'immature-window', reason: 'immature-window' },
        { id: 'pilot-a', reason: 'selected-only-control' },
        { id: 'pilot-b', reason: 'selected-only-control' },
      ]))
      expect(Object.values(row.cells).flatMap((cell) => cell.ids).sort()).toEqual(
        ['change-1', 'change-2', 'change-3', 'change-4', 'change-5', 'change-6'],
      )
      expect(row.effects.riskRatio).toBeNull()
      expect(row.effects.riskRatioReason).toBe('zero-comparator-risk')
      expect(row.findingId).toBe(`association:${row.hypothesisId}:${row.scopeDigest}`)
      expect(row.policyDigest).toHaveLength(64)
    }
    expect(rows[2].outcomeDefinition).toBe('mature-change-escape-share')
    expect(rows[2].effects.pooledAttemptsDenominator).toBeNull()
    expect(computeAnalytics(input).hypothesisTables).toEqual(rows)
    expect(JSON.stringify(input)).toBe(before)
  })

  it('upgrade path hypothesis uses the labelled alternate outcome without pooling when exposure is absent', () => {
    const withoutExposure = buildHypothesisTables(inputOf())[2]
    expect(withoutExposure.outcomeDefinition).toBe('mature-change-escape-share')
    expect(withoutExposure.effects.denominatorBasis).toBe('mature-changes')
    expect(withoutExposure.effects.pooledAttemptsDenominator).toBeNull()

    const withExposure = buildHypothesisTables(inputOf({
      exposure: {
        sourceId: 'compatible-upgrade-attempts',
        present: true,
        attemptsByChange: {
          'change-1': 3,
          'change-2': 2,
          'change-3': 4,
          'change-4': 1,
          'change-5': 2,
          'change-6': 3,
        },
      },
    }))[2]
    expect(withExposure.outcomeDefinition).toBe('escapes-per-compatible-upgrade-attempt')
    expect(withExposure.effects.denominatorBasis).toBe('compatible-upgrade-attempts')
    expect(withExposure.effects.exposedDenominator).toBe(5)
    expect(withExposure.effects.comparatorDenominator).toBe(10)
    expect(withExposure.effects.pooledAttemptsDenominator).toBe(15)

    const confirmatory = buildHypothesisTables(inputOf({
      inspectedOutcomes: false,
      inferenceDesign: {
        independentBernoulli: true,
        samplingOrRepeatedProcess: true,
      },
    }))[2]
    expect(confirmatory.exploratory).toBe(false)
    expect(confirmatory.uncertainty.eligibility.status).toBe('eligible')
    expect(confirmatory.uncertainty.familySize).toBe(4)
    expect(confirmatory.uncertainty.perArmAlpha).toBe(0.00625)
  })
})
