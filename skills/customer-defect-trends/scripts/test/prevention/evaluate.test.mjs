import { describe, expect, it } from 'vitest'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import {
  compareOutcomes,
  evaluateOutcomes,
  freezeEvaluation,
  labelEffectiveness,
  measureRecurrence,
  withholdCausalSavings,
} from '../../lib/prevention/evaluate.mjs'
import { EVALUATION_SCHEMA_VERSION } from '../../lib/prevention/schema.mjs'
import {
  ADOPTION_START,
  CHECKPOINT,
  DAY_30,
  DAY_90,
  OBSERVATION_HORIZON,
  evaluationSpec,
  freeze,
  occurrence,
  verifiedAdoption,
} from './fixtures/evaluation.mjs'

const snapshot = (value) => JSON.stringify(value)
const FORBIDDEN = /causal-savings|prevented-defect|caused|100%-prevented/i
const ALLOWED_REASONS = [
  'causal-savings-not-estimated',
  'prevented-defect-totals-not-estimated',
]

const withoutAllowedReasons = (value) =>
  ALLOWED_REASONS.reduce((text, token) => text.replaceAll(token, ''), snapshot(value))

const expectNoForbiddenWording = (value) => {
  expect(withoutAllowedReasons(value)).not.toMatch(FORBIDDEN)
}

const splitGoldenRows = () => {
  const rows = goldenTwoByTwoRows()
  return {
    rows,
    adoptedRows: freeze(rows.filter((row) => row.factor === true)),
    comparisonRows: freeze(rows.filter((row) => row.factor === false)),
  }
}

describe('QNT-16 Adoption denominator includes every eligible subsequent artifact; evaluation scope/exposure/window frozen before outcomes; incomparable exposure/composition and causal savings are withheld', () => {
  it('QNT-16 freeze refuses inspected outcomes and missing horizon, exposure unit, or adoptionStart', () => {
    const spec = evaluationSpec()
    const before = snapshot(spec)
    expect(freezeEvaluation({ ...spec, inspectedOutcomes: true })).toEqual({
      frozen: false,
      reason: 'outcomes-already-inspected',
    })
    expect(freezeEvaluation({ ...spec, observationHorizon: undefined })).toEqual({
      frozen: false,
      reason: 'evaluation-prerequisites-missing',
    })
    expect(freezeEvaluation({ ...spec, exposureUnit: undefined })).toEqual({
      frozen: false,
      reason: 'evaluation-prerequisites-missing',
    })
    expect(freezeEvaluation({ ...spec, adoptionStart: undefined })).toEqual({
      frozen: false,
      reason: 'evaluation-prerequisites-missing',
    })
    expect(snapshot(spec)).toBe(before)
  })

  it('QNT-16 evaluate without a frozen evaluation is not-evaluable', () => {
    const evaluation = freeze({ ...evaluationSpec(), frozen: false })
    const before = snapshot(evaluation)
    expect(evaluateOutcomes({ evaluation })).toEqual({
      status: 'not-evaluable',
      reason: 'evaluation-not-frozen',
    })
    expect(snapshot(evaluation)).toBe(before)
  })

  it('QNT-16 frozen 60-day horizon is not retuned when a recurrence arrives at day 90', () => {
    const spec = evaluationSpec()
    const frozen = freezeEvaluation(spec)
    expect(frozen.frozen).toBe(true)
    expect(frozen.schemaVersion).toBe(EVALUATION_SCHEMA_VERSION)
    expect(frozen.evaluation.observationHorizon).toBe(OBSERVATION_HORIZON)
    expect(frozen.evaluation.cutoffAt).toBe(ADOPTION_START)
    expect(frozen.evaluation.checkpoint).toBe(CHECKPOINT)
    const occurrences = freeze([occurrence({ occurredAt: DAY_90 })])
    const beforeOccurrences = snapshot(occurrences)
    const result = evaluateOutcomes({
      evaluation: frozen.evaluation,
      occurrences,
      ...verifiedAdoption(),
    })
    expect(result.evaluation.observationHorizon).toBe(60)
    expect(result.evaluation.observationHorizon).not.toBe(90)
    expect(snapshot(occurrences)).toBe(beforeOccurrences)
    expect(snapshot(spec)).toBe(JSON.stringify(evaluationSpec()))
  })

  it('QNT-16 post-cutoff later tests and RCA measures are excluded via filterPreReleasePredictors', () => {
    const frozen = freezeEvaluation(evaluationSpec())
    const measures = freeze([
      { id: 'cov-before', kind: 'coverage-check', availableAt: ADOPTION_START },
      { id: 'rca-after', kind: 'rca-label', availableAt: DAY_90 },
      { id: 'repair-after', kind: 'repair-pr', availableAt: DAY_90 },
      { id: 'mtime-only', kind: 'coverage-check', retrievedAt: ADOPTION_START, mtime: ADOPTION_START },
    ])
    const adoptedRows = freeze([
      { id: 'adopted-1', recurrence: false },
      { id: 'rca-after', kind: 'rca-label', availableAt: DAY_90, recurrence: true },
    ])
    const comparisonRows = freeze([{ id: 'cmp-1', recurrence: true }])
    const beforeMeasures = snapshot(measures)
    const result = evaluateOutcomes({
      evaluation: frozen.evaluation,
      measures,
      adoptedRows,
      comparisonRows,
      ...verifiedAdoption(),
    })
    expect(result.predictors.map((row) => row.id)).toEqual(['cov-before'])
    expect(result.comparison.table.n11).toBe(0)
    expect(result.comparison.table.n10).toBe(1)
    expect(result.comparison.table.n01).toBe(1)
    expect(result.comparison.table.n00).toBe(0)
    expect(snapshot(measures)).toBe(beforeMeasures)
  })

  it('QNT-16 incomparable exposure or composition withholds causal savings and stays not-evaluable', () => {
    const { adoptedRows, comparisonRows } = splitGoldenRows()
    const frozen = freezeEvaluation(evaluationSpec())
    const composition = compareOutcomes({
      evaluation: frozen.evaluation,
      adoptedRows,
      comparisonRows,
      compositionChange: true,
    })
    const exposure = compareOutcomes({
      evaluation: frozen.evaluation,
      adoptedRows,
      comparisonRows,
      exposureComparable: false,
    })
    for (const result of [composition, exposure]) {
      expect(result.status).toBe('not-evaluable')
      expect(result.reason).toBe('incomparable-exposure-or-composition')
      expect(result.claimKind).toBe('association')
      expect(result.table.n11).toBe(6)
      expect(result.table.n10).toBe(14)
      expect(result.table.n01).toBe(4)
      expect(result.table.n00).toBe(76)
      expect(result.causalSavings).toEqual({
        status: 'withheld',
        reason: 'causal-savings-not-estimated',
        value: null,
      })
      expect(result.preventedDefects.value).toBeNull()
      expectNoForbiddenWording(result)
    }
  })

  it('QNT-16 golden 6/20 vs 4/80 is association RR=6 RD=25pp with withheld causal savings', () => {
    const { rows, adoptedRows, comparisonRows } = splitGoldenRows()
    const before = snapshot(rows)
    const frozen = freezeEvaluation(evaluationSpec())
    const result = compareOutcomes({
      evaluation: frozen.evaluation,
      adoptedRows,
      comparisonRows,
    })
    const evaluated = evaluateOutcomes({
      evaluation: frozen.evaluation,
      adoptedRows,
      comparisonRows,
      occurrences: freeze([occurrence()]),
      ...verifiedAdoption(),
    })
    expect(result.claimKind).toBe('association')
    expect(result.table.riskRatio).toBe(6)
    expect(result.table.riskDifference).toBe(25)
    expect(result.causalSavings.value).toBeNull()
    expect(result.causalSavings.status).toBe('withheld')
    expect(evaluated.comparison.table.riskRatio).toBe(6)
    expect(evaluated.comparison.claimKind).toBe('association')
    expect(evaluated.causalSavings.value).toBeNull()
    expectNoForbiddenWording(result)
    expectNoForbiddenWording(evaluated)
    expect(snapshot(rows)).toBe(before)
  })
})

describe('QNT-15 Completion and zero recurrence with insufficient exposure/immaturity cannot be labelled effective', () => {
  it('verified action with an empty adoption denominator labels inconclusive adoption-denominator-empty', () => {
    const result = labelEffectiveness({
      verification: { status: 'verified' },
      adoption: {
        eligibleIds: [],
        adoptedIds: [],
        denominator: { ids: [], count: 0 },
      },
      recurrence: { status: 'computed', value: 1 },
    })

    expect(result).toEqual({
      label: 'inconclusive',
      reason: 'adoption-denominator-empty',
    })
    expect(result.label).not.toBe('observed-association')
  })

  it('QNT-15 missing exposure and immature observation stay inconclusive, never effective or prevented', () => {
    const frozen = freezeEvaluation(evaluationSpec())
    const occurrences = freeze([])
    const missingExposure = measureRecurrence({
      evaluation: frozen.evaluation,
      occurrences,
      asOf: DAY_90,
    })
    const immature = measureRecurrence({
      evaluation: frozen.evaluation,
      occurrences,
      exposure: { quantity: 12, unit: 'change' },
      asOf: DAY_30,
    })
    expect(missingExposure.status).toBe('inconclusive')
    expect(missingExposure.value).toBeNull()
    expect(missingExposure.reason).toBe('insufficient-exposure')
    expect(immature.status).toBe('inconclusive')
    expect(immature.reason).toBe('immature-observation')
    const missingLabel = labelEffectiveness({
      ...verifiedAdoption(),
      recurrence: missingExposure,
    })
    const immatureLabel = labelEffectiveness({
      ...verifiedAdoption(),
      recurrence: immature,
    })
    expect(missingLabel.label).toBe('inconclusive')
    expect(immatureLabel.label).toBe('inconclusive')
    expect(missingLabel.label).not.toBe('effective')
    expect(missingLabel.label).not.toBe('prevented')
    expect(immatureLabel.label).not.toMatch(/effective|prevented/)
  })

  it('QNT-15 mature zero recurrence is a computed 0 and still inconclusive', () => {
    const frozen = freezeEvaluation(evaluationSpec())
    const occurrences = freeze([])
    const recurrence = measureRecurrence({
      evaluation: frozen.evaluation,
      occurrences,
      exposure: { quantity: 12, unit: 'change' },
      asOf: DAY_90,
    })
    expect(recurrence.status).toBe('computed')
    expect(recurrence.value).toBe(0)
    expect(recurrence.metricId).toBe('recurrence')
    const labeled = labelEffectiveness({
      ...verifiedAdoption(),
      recurrence,
    })
    expect(labeled.label).toBe('inconclusive')
    expect(labeled.label).not.toBe('effective')
  })

  it('QNT-15 historical reuse and pre-adoption episodes are excluded; later independent same-mechanism counts', () => {
    const frozen = freezeEvaluation(evaluationSpec())
    const occurrences = freeze([
      occurrence({
        id: 'hist-reuse',
        historicalReuse: true,
        occurredAt: DAY_90,
      }),
      occurrence({
        id: 'before-start',
        occurredAt: '2025-12-01T00:00:00.000Z',
      }),
      occurrence({
        id: 'other-mech',
        mechanismId: 'mech-other',
      }),
      occurrence({
        id: 'not-independent',
        independentlyObserved: false,
      }),
      occurrence({ id: 'later-same' }),
    ])
    const before = snapshot(occurrences)
    const recurrence = measureRecurrence({
      evaluation: frozen.evaluation,
      occurrences,
      exposure: { quantity: 12, unit: 'change' },
      asOf: DAY_90,
    })
    expect(recurrence.numerator.ids).toEqual(['later-same'])
    expect(recurrence.value).toBe(1)
    expect(recurrence.status).toBe('computed')
    expect(recurrence.exclusions.map((row) => row.id).sort()).toEqual([
      'before-start',
      'hist-reuse',
      'other-mech',
    ])
    expect(recurrence.numerator.ids).not.toContain('hist-reuse')
    expect(recurrence.numerator.ids).not.toContain('before-start')
    expect(snapshot(occurrences)).toBe(before)
  })

  it('QNT-15 completion without verification or adoption is not-evaluable', () => {
    const labeled = labelEffectiveness({
      verification: null,
      adoption: null,
      recurrence: { status: 'computed', value: 0 },
    })
    expect(labeled.label).toBe('not-evaluable')
    expect(labeled.reason).toBe('completion-is-not-effectiveness')
    expect(labeled.label).not.toBe('effective')
  })

  it('QNT-15 withholdCausalSavings is always a null withheld estimate', () => {
    const ignored = freeze({ value: 12, caused: true })
    const before = snapshot(ignored)
    const withheld = withholdCausalSavings(ignored)
    expect(withheld).toEqual({
      status: 'withheld',
      reason: 'causal-savings-not-estimated',
      value: null,
    })
    expect(withholdCausalSavings()).toEqual(withheld)
    expect(snapshot(ignored)).toBe(before)
  })
})
