import { describe, expect, it } from 'vitest'
import { completeMetricSet } from '../../lib/analytics/assemble.mjs'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { METRIC_IDS } from '../../lib/analytics/schema.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { freezeContrastRows, goldenTwoByTwoRows } from './fixtures/contrasts.mjs'
import {
  AS_OF,
  OUTCOME_CHANGE_IDS,
  SNAPSHOT_ID,
  WINDOW_DAYS,
  freezeCensus,
  outcomeCensus,
  shiftIso,
  uncertifiedCensus,
  unit,
} from './fixtures/cohorts.mjs'
import {
  GOLDEN_CUTOFF_AT,
  freezeFindings,
  goldenFamilies,
} from './fixtures/families.mjs'
import {
  AFTER_CUTOFF,
  BEFORE_CUTOFF,
  CUTOFF_AT,
  factorMeasure,
  freezeFactors,
  freezeUnits,
  matureUnit,
} from './fixtures/eligibility.mjs'
import { failedCounterfactualLedger } from '../investigation/fixtures/cda.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const CAUSAL = /caused|causal|driver-ranked/i
const SNAPSHOT = 'snap-a2-1'
const SOURCE_DIGESTS = Object.freeze({ findings: 'abc' })

const byMetricId = (metrics) => Object.fromEntries(metrics.map((row) => [row.metricId, row]))

const goldenInput = (extra = {}) => ({
  findings: freezeFindings(goldenFamilies()),
  snapshotId: SNAPSHOT,
  cutoffAt: GOLDEN_CUTOFF_AT,
  sourceDigests: SOURCE_DIGESTS,
  ...extra,
})

const UNUSED_WHEN_ABSENT = Object.freeze([
  Object.freeze(['delivered-code-churn', 'missing-churn-input', 'loc']),
  Object.freeze(['relative-delivered-churn', 'missing-predecessor-loc', 'ratio']),
  Object.freeze(['development-activity-churn', 'undefined-until-diffs', 'loc']),
  Object.freeze(['change-spread', 'undefined-until-diffs', null]),
  Object.freeze(['late-change-share', 'undefined-until-diffs', 'share']),
  Object.freeze(['repeated-modification-share', 'undefined-until-diffs', 'share']),
  Object.freeze(['behavioral-plan-coverage', 'no-requirement-inventory', 'share']),
  Object.freeze(['applicable-execution-coverage', 'no-requirement-inventory', 'share']),
  Object.freeze(['applicable-pass-coverage', 'no-requirement-inventory', 'share']),
  Object.freeze(['changed-code-coverage', 'missing-instrumentation', 'share']),
  Object.freeze(['change-revalidation-completeness', 'no-denominator', 'share']),
  Object.freeze(['confirmed-test-detection-yield', 'missing-execution-input', 'share']),
  Object.freeze(['test-infrastructure-failure-share', 'missing-execution-input', 'share']),
])

const metricIdsOf = (metrics) => metrics.map((metric) => metric.metricId)

describe('computeAnalytics same-snapshot pin', () => {
  it('QNT-02 same-snapshot pin keeps golden T=20 C=5 O=2 as ratio 4 and escape share 5/23 with no leakage', () => {
    const findings = freezeFindings(goldenFamilies())
    const before = JSON.stringify(findings)
    const result = computeAnalytics(goldenInput({ findings }))
    expect(result.overlap.tCount).toBe(20)
    expect(result.overlap.cCount).toBe(5)
    expect(result.overlap.oCount).toBe(2)
    expect(result.overlap.unionCount).toBe(23)
    const rows = byMetricId(result.metrics)
    expect(rows['test-customer-defect-ratio'].value).toBe(4)
    expect(rows['observed-escape-share'].value).toBe(5 / 23)
    expect(rows['observed-escape-share'].value).not.toBe(0.217)
    expect(rows['known-before-release-escape-share'].value).toBe(2 / 5)
    expect(result.metrics.every((metric) => metric.snapshotId === SNAPSHOT)).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(LEAKAGE)
    expect(JSON.stringify(findings)).toBe(before)
  })

  it('QNT-02 customer-first-discovery-share remains deferred on the same snapshot and is never computed', () => {
    const result = computeAnalytics(goldenInput())
    const metric = byMetricId(result.metrics)['customer-first-discovery-share']
    expect(metric.status).toBe('deferred')
    expect(metric.value).toBeNull()
    expect(metric.reason).toBe('customer-first-discovery-deferred')
    expect(metric.snapshotId).toBe(SNAPSHOT)
    expect(JSON.stringify(metric)).not.toMatch(/"value":[0-9]/)
  })

  it('QNT-01 uncertified census does not invent a zero-escape rate while findings still compute ratios', () => {
    const census = freezeCensus(uncertifiedCensus())
    const before = JSON.stringify(census)
    const result = computeAnalytics(goldenInput({ census }))
    const rows = byMetricId(result.metrics)
    expect(rows['released-change-volume'].status).toBe('uncertified')
    expect(rows['released-change-volume'].reason).toBe('defect-only-input')
    expect(rows['released-change-volume'].value).toBeNull()
    expect(rows['released-change-volume'].value).not.toBe(0)
    expect(rows['changes-with-observed-escapes'].status).toBe('uncertified')
    expect(rows['changes-with-observed-escapes'].value).toBeNull()
    expect(rows['test-customer-defect-ratio'].value).toBe(4)
    expect(JSON.stringify(census)).toBe(before)
  })

  it('QNT-03 omitted census is analytics-input-absent while empty findings are empty-union, not a computed 0 quality rate', () => {
    const result = computeAnalytics({ snapshotId: SNAPSHOT, sourceDigests: SOURCE_DIGESTS })
    const rows = byMetricId(result.metrics)
    expect(rows['released-change-volume'].status).toBe('uncertified')
    expect(rows['released-change-volume'].reason).toBe('analytics-input-absent')
    expect(rows['released-change-volume'].value).toBeNull()
    expect(rows['released-change-volume'].value).not.toBe(0)
    expect(rows['observed-escape-share'].status).toBe('withheld')
    expect(rows['observed-escape-share'].reason).toBe('empty-union')
    expect(rows['observed-escape-share'].value).toBeNull()
    expect(rows['test-customer-defect-ratio'].status).toBe('withheld')
    expect(rows['test-customer-defect-ratio'].reason).toBe('zero-customer-denominator')
    expect(rows['test-customer-defect-ratio'].value).toBeNull()
    expect(rows['customer-first-discovery-share'].status).toBe('deferred')
    expect(result.census).toBeUndefined()
  })

  it('QNT-07 same-snapshot volume keeps immature units in nAll but not N', () => {
    const census = freezeCensus(outcomeCensus())
    const result = computeAnalytics({
      census,
      findings: [],
      snapshotId: SNAPSHOT_ID,
      asOf: AS_OF,
      windowDays: WINDOW_DAYS,
      sourceDigests: SOURCE_DIGESTS,
    })
    const rows = byMetricId(result.metrics)
    const volume = rows['released-change-volume']
    expect(volume.snapshotId).toBe(SNAPSHOT_ID)
    expect(volume.status).toBe('computed')
    expect(volume.value).toBe(5)
    expect(volume.numerator.count).toBe(5)
    expect(volume.numerator.ids).toEqual([
      OUTCOME_CHANGE_IDS.escape,
      OUTCOME_CHANGE_IDS.immature,
      OUTCOME_CHANGE_IDS.matureOk,
      OUTCOME_CHANGE_IDS.repair,
      OUTCOME_CHANGE_IDS.unresolved,
    ].sort())
    const escape = rows['changes-with-observed-escapes']
    expect(escape.denominator.ids).not.toContain(OUTCOME_CHANGE_IDS.immature)
    expect(escape.denominator.count).toBe(2)
    expect(escape.denominator.count).toBeLessThan(volume.numerator.count)
  })

  it('QNT-12 same-snapshot metrics copy sourceDigests and large memberships match digestOf(sorted ids)', () => {
    const result = computeAnalytics(goldenInput())
    for (const metric of result.metrics) {
      expect(metric.snapshotId).toBe(SNAPSHOT)
      expect(metric.sourceDigests).toMatchObject(SOURCE_DIGESTS)
    }
    const ratio = byMetricId(result.metrics)['test-customer-defect-ratio']
    const membership = result.memberships['test-customer-defect-ratio']
    expect(ratio.numerator.ids).toBeUndefined()
    expect(membership.numeratorIds).toHaveLength(20)
    expect(ratio.numerator.count).toBe(20)
    expect(ratio.numerator.membershipDigest).toBe(digestOf([...membership.numeratorIds].sort()))
    expect(ratio.numerator.path).toBe('analytics/memberships/test-customer-defect-ratio.json')
  })

  it('INT-05 QNT-11 same-snapshot contrasts stay descriptive and missing exposure is withheld, not a causal rate', () => {
    const census = freezeCensus(outcomeCensus())
    const result = computeAnalytics({
      census,
      findings: [],
      snapshotId: SNAPSHOT_ID,
      asOf: AS_OF,
      windowDays: WINDOW_DAYS,
      contrastRows: goldenTwoByTwoRows(),
      sourceDigests: SOURCE_DIGESTS,
    })
    const exposure = byMetricId(result.metrics)['exposure-normalized-incident-rate']
    expect(exposure.status).toBe('withheld')
    expect(exposure.reason).toBe('unknown-exposure')
    expect(exposure.value).toBeNull()
    expect(result.contrasts.twoByTwo.status).toBe('computed')
    expect(result.contrasts.twoByTwo.riskRatio).toBe(6)
    expect(result.metrics.some((metric) => metric.metricId === 'risk-ratio')).toBe(false)
    expect(JSON.stringify(result.contrasts)).not.toMatch(CAUSAL)
    expect(JSON.stringify(result)).not.toMatch(LEAKAGE)
  })

  it('QNT-08 post-cutoff coverage executedChecks do not emit applicable-pass-coverage value > 0', () => {
    const requirementCells = Object.freeze([
      Object.freeze({ id: 'p1', status: 'covered' }),
    ])
    const executedChecks = Object.freeze([
      Object.freeze({
        scenarioId: 'p1',
        result: 'passed',
        availableAt: '2026-03-01T00:00:00.000Z',
      }),
    ])
    const beforeCells = JSON.stringify(requirementCells)
    const beforeChecks = JSON.stringify(executedChecks)
    const result = computeAnalytics(goldenInput({
      coverage: { requirementCells, executedChecks },
    }))
    const metric = byMetricId(result.metrics)['applicable-pass-coverage']
    expect(metric).toBeDefined()
    expect(metric.status).toBe('computed')
    expect(metric.reason).not.toBe('no-requirement-inventory')
    expect(metric.value).not.toBeGreaterThan(0)
    expect(JSON.stringify(requirementCells)).toBe(beforeCells)
    expect(JSON.stringify(executedChecks)).toBe(beforeChecks)
  })
})

describe('computeAnalytics METRIC_IDS completeness', () => {
  it('emits each METRIC_IDS row exactly once on goldenInput', () => {
    const result = computeAnalytics(goldenInput())
    const ids = metricIdsOf(result.metrics)
    expect(new Set(ids)).toEqual(new Set(METRIC_IDS))
    expect(ids).toEqual([...METRIC_IDS])
    expect(ids).toHaveLength(new Set(ids).size)
  })

  it('emits each METRIC_IDS row exactly once when census is omitted', () => {
    const result = computeAnalytics({ snapshotId: SNAPSHOT, sourceDigests: SOURCE_DIGESTS })
    const ids = metricIdsOf(result.metrics)
    expect(new Set(ids)).toEqual(new Set(METRIC_IDS))
    expect(ids).toEqual([...METRIC_IDS])
    expect(ids).toHaveLength(new Set(ids).size)
  })

  it('withholds unused schema ids with honest reasons and null values, not 0', () => {
    const result = computeAnalytics(goldenInput())
    const rows = byMetricId(result.metrics)
    for (const [metricId, reason, unit] of UNUSED_WHEN_ABSENT) {
      expect(rows[metricId].status).toBe('withheld')
      expect(rows[metricId].value).toBeNull()
      expect(rows[metricId].value).not.toBe(0)
      expect(rows[metricId].reason).toBe(reason)
      if (unit != null) expect(rows[metricId].unit).toBe(unit)
    }
    expect(rows['customer-first-discovery-share'].status).toBe('deferred')
    expect(rows['customer-first-discovery-share'].reason).toBe('customer-first-discovery-deferred')
    expect(rows['customer-first-discovery-share'].value).toBeNull()
  })

  it('withholds proven-introduction-share as not-cda-proof on selected-only goldenInput', () => {
    const result = computeAnalytics(goldenInput())
    const metric = byMetricId(result.metrics)['proven-introduction-share']
    expect(metric.status).toBe('withheld')
    expect(metric.eligibility).toBe('not-evaluable')
    expect(metric.value).toBeNull()
    expect(metric.value).not.toBe(0)
    expect(metric.reason).toBe('not-cda-proof')
  })

  it('computes proven-introduction-share when proofCoverage is census', () => {
    const result = computeAnalytics(goldenInput({ proofCoverage: 'census' }))
    const metric = byMetricId(result.metrics)['proven-introduction-share']
    expect(metric.status).toBe('computed')
    expect(metric.eligibility).toBe('eligible')
    expect(metric.reason).toBeNull()
  })
})

const twoFactorRows = () => freezeContrastRows([
  ...Array.from({ length: 2 }, () => ({ a: false, b: false, outcome: true })),
  ...Array.from({ length: 6 }, () => ({ a: false, b: false, outcome: false })),
  ...Array.from({ length: 8 }, () => ({ a: false, b: true, outcome: false })),
  ...Array.from({ length: 4 }, () => ({ a: true, b: false, outcome: true })),
  ...Array.from({ length: 4 }, () => ({ a: true, b: false, outcome: false })),
  ...Array.from({ length: 6 }, () => ({ a: true, b: true, outcome: true })),
  ...Array.from({ length: 2 }, () => ({ a: true, b: true, outcome: false })),
])

describe('computeAnalytics investigation findings', () => {
  it('QNT-07 future leakage blocked when computeAnalytics is given immature units via eligibility', () => {
    const units = freezeUnits([
      unit({
        id: 'young-1',
        deliveredAt: shiftIso(AS_OF, -10),
        observedThrough: AS_OF,
        outcomeSourcesComplete: true,
        attribution: 'none',
        outcome: 'no-known-escape',
        factor: false,
      }),
      matureUnit({
        id: 'mature-1',
        outcome: 'escape',
        factor: true,
      }),
    ])
    const factors = freezeFactors([
      factorMeasure({ id: 'young-1' }),
      factorMeasure({ id: 'mature-1' }),
    ])
    const beforeUnits = JSON.stringify(units)
    const beforeFactors = JSON.stringify(factors)
    const result = computeAnalytics({
      snapshotId: SNAPSHOT,
      asOf: AS_OF,
      windowDays: WINDOW_DAYS,
      cutoffAt: CUTOFF_AT,
      eligibility: { units, factors, proofCoverage: 'census' },
    })
    expect(result.investigation.eligibility.status).toBe('eligible')
    expect(result.investigation.eligibility.eligible.map((row) => row.id)).toEqual(['mature-1'])
    expect(result.findings.twoByTwo.nEligible).toBe(1)
    expect(result.contrasts.twoByTwo.n11).toBe(1)
    expect(JSON.stringify(result.findings)).not.toMatch(/young-1/)
    expect(JSON.stringify(result.contrasts)).not.toMatch(/young-1/)
    expect(JSON.stringify(units)).toBe(beforeUnits)
    expect(JSON.stringify(factors)).toBe(beforeFactors)
  })

  it('QNT-08 post-cutoff predictors are excluded from computeAnalytics contrast tables', () => {
    const units = freezeUnits([
      matureUnit({ id: 'cov-before', factor: true, outcome: 'escape' }),
      matureUnit({ id: 'reg-after', factor: true, outcome: 'escape' }),
    ])
    const factors = freezeFactors([
      factorMeasure({ id: 'cov-before', kind: 'coverage-check', availableAt: BEFORE_CUTOFF }),
      factorMeasure({ id: 'reg-after', kind: 'regression-test', availableAt: AFTER_CUTOFF }),
    ])
    const beforeUnits = JSON.stringify(units)
    const beforeFactors = JSON.stringify(factors)
    const result = computeAnalytics({
      snapshotId: SNAPSHOT,
      asOf: AS_OF,
      windowDays: WINDOW_DAYS,
      cutoffAt: CUTOFF_AT,
      eligibility: { units, factors, proofCoverage: 'census' },
    })
    expect(result.investigation.eligibility.eligible.map((row) => row.id)).toEqual(['cov-before'])
    expect(result.findings.twoByTwo.nEligible).toBe(1)
    expect(JSON.stringify(result.findings)).not.toMatch(/reg-after/)
    expect(JSON.stringify(units)).toBe(beforeUnits)
    expect(JSON.stringify(factors)).toBe(beforeFactors)
  })

  it('QNT-07 QNT-08 selected-only denominator blocked when computeAnalytics eligibility omits census proofCoverage', () => {
    const units = freezeUnits([
      matureUnit({ id: 'census-1', factor: true, outcome: 'escape' }),
    ])
    const factors = freezeFactors([
      factorMeasure({ id: 'census-1', availableAt: BEFORE_CUTOFF }),
    ])
    const result = computeAnalytics({
      snapshotId: SNAPSHOT,
      asOf: AS_OF,
      windowDays: WINDOW_DAYS,
      cutoffAt: CUTOFF_AT,
      eligibility: { units, factors },
    })
    expect(result.investigation.eligibility.status).toBe('not-evaluable')
    expect(result.investigation.eligibility.reason).toBe('selected-only-denominator')
    expect(result.investigation.eligibility.eligible).toEqual([])
    expect(result.findings.twoByTwo.nEligible).toBe(0)
    expect(result.contrasts.twoByTwo.n11).toBe(0)
    expect(result.contrasts.twoByTwo.status).toBe('not-estimable')
  })

  it('fitDriverModel result on computeAnalytics.investigation.models is deferred / fitted-models-disabled', () => {
    const result = computeAnalytics(goldenInput({
      modelInput: Object.freeze({
        coefficients: Object.freeze({ intercept: 1.2 }),
        riskScores: Object.freeze([0.9, 0.1]),
      }),
    }))
    expect(result.investigation.models).toEqual({
      status: 'deferred',
      reason: 'fitted-models-disabled',
      model: null,
    })
  })

  it('INT-05 contrastRows populate findings.twoByTwo as association without causal wording', () => {
    const result = computeAnalytics(goldenInput({
      contrastRows: goldenTwoByTwoRows(),
      contrastRowsTwoFactor: twoFactorRows(),
    }))
    expect(result.findings.twoByTwo.claimKind).toBe('association')
    expect(result.findings.twoByTwo.table.riskRatio).toBe(6)
    expect(result.contrasts.twoByTwo.riskRatio).toBe(6)
    expect(result.findings.twoFactor.claimKind).toBe('association')
    expect(result.contrasts.twoFactor.status).toBe('computed')
    expect(JSON.stringify(result.findings)).not.toMatch(CAUSAL)
    expect(JSON.stringify(result.investigation.findings)).not.toMatch(CAUSAL)
  })

  it('classifies failed-counterfactual ledgers as association claims on the investigation object', () => {
    const linkedChanges = Object.freeze([Object.freeze({ id: 'pr-99', kind: 'repair' })])
    const ledger = failedCounterfactualLedger()
    const result = computeAnalytics(goldenInput({
      contrastRows: goldenTwoByTwoRows(),
      investigation: {
        ledgers: Object.freeze([
          Object.freeze({ ledger, linkedChanges }),
        ]),
      },
    }))
    expect(result.investigation.claims).toHaveLength(1)
    expect(result.investigation.claims[0].claimKind).toBe('association')
    expect(result.investigation.claims[0].proofStatus).toBe('failed-counterfactual')
    expect(JSON.stringify(result.investigation.claims)).not.toMatch(CAUSAL)
  })
})

const churnRows = (captured, n, loc = 10) => [
  ...Array.from({ length: captured }, (_, i) => ({ key: `C-${i + 1}`, loc })),
  ...Array.from({ length: n - captured }, (_, i) => ({ key: `M-${i + 1}` })),
]

describe('computeAnalytics delivered-code-churn', () => {
  it('withholds delivered-code-churn and relative-delivered-churn when churnFeatures is absent', () => {
    const result = computeAnalytics(goldenInput())
    const rows = byMetricId(result.metrics)
    expect(rows['delivered-code-churn'].status).toBe('withheld')
    expect(rows['delivered-code-churn'].value).toBeNull()
    expect(rows['delivered-code-churn'].value).not.toBe(0)
    expect(rows['delivered-code-churn'].reason).toBe('missing-churn-input')
    expect(rows['relative-delivered-churn'].status).toBe('withheld')
    expect(rows['relative-delivered-churn'].value).toBeNull()
    expect(rows['relative-delivered-churn'].value).not.toBe(0)
    expect(rows['relative-delivered-churn'].reason).toBe('missing-predecessor-loc')
  })

  it('computes the captured loc sum when 16/31 features have diffs', () => {
    const result = computeAnalytics(goldenInput({ churnFeatures: churnRows(16, 31, 10) }))
    const metric = byMetricId(result.metrics)['delivered-code-churn']
    expect(metric.status).toBe('computed')
    expect(metric.value).toBe(160)
    expect(metric.reason).toBeNull()
    expect(metric.unit).toBe('loc')
    expect(metric.numerator.count).toBe(16)
    expect(metric.denominator.count).toBe(31)
    expect(metric.missingness.ids).toEqual(
      Array.from({ length: 15 }, (_, i) => `M-${i + 1}`).sort(),
    )
    expect(metric.missingness.count).toBe(15)
    const relative = byMetricId(result.metrics)['relative-delivered-churn']
    expect(relative.status).toBe('withheld')
    expect(relative.reason).toBe('missing-predecessor-loc')
    expect(relative.value).toBeNull()
    expect(relative.value).not.toBe(0)
  })

  it('withholds minority-prs-captured with value null, not 0', () => {
    const result = computeAnalytics(goldenInput({ churnFeatures: churnRows(15, 31, 10) }))
    const metric = byMetricId(result.metrics)['delivered-code-churn']
    expect(metric.status).toBe('withheld')
    expect(metric.reason).toBe('minority-prs-captured')
    expect(metric.value).toBeNull()
    expect(metric.value).not.toBe(0)
    expect(metric.missingness.ids).toEqual(
      Array.from({ length: 16 }, (_, i) => `M-${i + 1}`).sort(),
    )
  })

  it('adapts delivered, activity, spread, and repeated-change evidence with exact members', () => {
    const result = computeAnalytics(goldenInput({
      deliveryChurn: {
        roleEvidence: { linkedChanges: [{ id: 'pr-20507', kind: 'feature' }], cdaProof: { status: 'unproven' } },
        artifactEvidence: {
          manifest: { coverage_contract_version: 2, env_build_identity: { digest: 'build-25.12' } },
          deliveredArtifact: { digest: 'build-25.12' },
        },
        predecessorStatus: 'available',
        predecessor: {
          memberIds: ['build-24.11'],
          files: [{ path: 'src/a.js', kind: 'source', loc: 100 }],
        },
        delivered: {
          memberIds: ['build-25.12'],
          files: [{ path: 'src/a.js', kind: 'source', added: 12, deleted: 3 }],
        },
        development: {
          memberIds: ['pr-20507', 'pr-20508'],
          changes: [
            { canonicalId: 'pr-20507', files: [{ path: 'src/a.js', kind: 'source', added: 12, deleted: 3 }] },
            { canonicalId: 'pr-20508', files: [{ path: 'src/b.js', kind: 'source', added: 4, deleted: 1 }] },
          ],
        },
        spread: {
          memberIds: ['pr-20507', 'pr-20508'],
          files: ['src/a.js', 'src/b.js'],
          components: ['Library'],
          contracts: ['report-api'],
        },
        repeated: {
          memberIds: ['pr-20507', 'pr-20508'],
          files: [
            { path: 'src/a.js', kind: 'source' },
            { path: 'src/b.js', kind: 'source' },
          ],
          canonicalChangeIdsByFile: { 'src/a.js': ['pr-20507', 'pr-20508'] },
        },
        acquisitionReason: 'fixture-release-receipt',
      },
    }))
    const rows = byMetricId(result.metrics)
    expect(rows['delivered-code-churn']).toMatchObject({
      status: 'computed', value: 15, unit: 'loc',
      numerator: { ids: ['build-25.12'], count: 1 },
      denominator: { ids: ['build-24.11'], count: 1 },
      acquisitionReason: 'fixture-release-receipt',
    })
    expect(rows['relative-delivered-churn']).toMatchObject({
      status: 'computed', value: 0.15, unit: 'ratio',
      numerator: { ids: ['build-25.12'], count: 1 },
      denominator: { ids: ['build-24.11'], count: 1 },
    })
    expect(rows['development-activity-churn']).toMatchObject({
      status: 'computed', value: 20, unit: 'loc',
      numerator: { ids: ['pr-20507', 'pr-20508'], count: 2 },
      denominator: { ids: ['pr-20507', 'pr-20508'], count: 2 },
    })
    expect(rows['change-spread']).toMatchObject({
      status: 'computed', value: { fileCount: 2, componentCount: 1, contractCount: 1 }, unit: 'typed-counts',
      dimensions: { fileIds: ['src/a.js', 'src/b.js'], componentIds: ['Library'], contractIds: ['report-api'] },
    })
    expect(rows['repeated-modification-share']).toMatchObject({
      status: 'computed', value: 0.5, unit: 'share',
      numerator: { ids: ['src/a.js'], count: 1 },
      denominator: { ids: ['src/a.js', 'src/b.js'], count: 2 },
    })
  })

  it('withholds delivered delta when role, artifact, or predecessor evidence is ineligible', () => {
    const base = { predecessor: { files: [{ path: 'a', loc: 10 }], memberIds: ['old'] }, delivered: { files: [{ path: 'a', added: 2 }], memberIds: ['new'] } }
    const unknownRole = byMetricId(computeAnalytics(goldenInput({ deliveryChurn: { ...base, roleEvidence: {} } })).metrics)
    const missingArtifact = byMetricId(computeAnalytics(goldenInput({ deliveryChurn: { ...base, roleEvidence: { linkedChanges: [{ kind: 'feature' }] }, artifactEvidence: {}, predecessorStatus: 'available' } })).metrics)
    const missingPredecessor = byMetricId(computeAnalytics(goldenInput({ deliveryChurn: { ...base, roleEvidence: { linkedChanges: [{ kind: 'feature' }] }, predecessorStatus: 'unknown' } })).metrics)
    expect(unknownRole['delivered-code-churn'].reason).toBe('role-unknown')
    expect(missingArtifact['delivered-code-churn'].reason).toBe('artifact-missing')
    expect(missingPredecessor['delivered-code-churn'].reason).toBe('predecessor-unknown')
  })

  it('canonical delivered churn cannot be replaced by a captured PR proxy', () => {
    const deliveryChurn = Object.freeze({
      predecessor: Object.freeze({ files: Object.freeze([{ path: 'a', loc: 10 }]), memberIds: Object.freeze(['old']) }),
      delivered: Object.freeze({ files: Object.freeze([{ path: 'a', added: 2 }]), memberIds: Object.freeze(['new']) }),
      roleEvidence: Object.freeze({}),
    })
    const churnFeatures = Object.freeze([
      Object.freeze({ key: 'PR-1', loc: 60 }),
      Object.freeze({ key: 'PR-2', loc: 40 }),
    ])
    const result = computeAnalytics(goldenInput({ deliveryChurn, churnFeatures }))
    const canonical = byMetricId(result.metrics)['delivered-code-churn']
    expect(canonical.value).toBeNull()
    expect(canonical.status).toBe('withheld')
    expect(canonical.measurementKind).not.toBe('captured-pr-sum')
    const proxy = (result.inventoryFacts ?? []).find((row) => row.measurementKind === 'captured-pr-sum')
    expect(proxy).toMatchObject({ status: 'computed', value: 100, measurementKind: 'captured-pr-sum' })
    expect(canonical.metricId).toBe('delivered-code-churn')
    const duplicate = completeMetricSet([
      { metricId: 'delivered-code-churn', status: 'computed', value: 15, unit: 'loc' },
      { metricId: 'delivered-code-churn', status: 'computed', value: 100, unit: 'loc' },
    ], { snapshotId: SNAPSHOT, sourceDigests: SOURCE_DIGESTS })
    const conflict = duplicate.find((row) => row.metricId === 'delivered-code-churn')
    expect(conflict.status).toBe('withheld')
    expect(conflict.value).toBeNull()
    expect(conflict.reason).toBe('duplicate-canonical-metric')
  })
})
