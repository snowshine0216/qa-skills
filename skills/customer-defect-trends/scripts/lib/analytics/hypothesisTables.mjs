import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import { gateHypothesis, hypothesisRegistry } from '../investigation/hypotheses.mjs'
import { HYPOTHESIS_IDS, HYPOTHESIS_REGISTRY_VERSION } from '../investigation/schema.mjs'
import { simultaneousRiskBounds } from './uncertainty.mjs'
const INFERENCE_INELIGIBLE = Object.freeze({ status: 'not-evaluable', reason: 'inference-not-eligible' })
const CELL_KEYS = Object.freeze(['n11', 'n10', 'n01', 'n00'])
const MS_PER_DAY = 86_400_000
function listed(value) { return Array.isArray(value) ? value : [] }
function policyDigestOf(policy) { return sha256Hex(canonicalJson(policy ?? {})) }
function idOf(unit) { return unit?.changeId ?? unit?.id ?? null }
function knownBoolean(value) { return value === true || value === false }
function scopeMatches(unit, scope) {
  if (scope?.surface != null && unit.surface !== scope.surface) return false
  if (scope?.artifact != null && unit.artifact !== scope.artifact) return false
  if (scope?.product != null && unit.product !== scope.product) return false
  return true
}
function maturityReason(unit, input) {
  const delivered = Date.parse(unit.deliveredAt)
  const observed = Date.parse(unit.observedThrough)
  const asOf = Date.parse(input.asOf)
  if (![delivered, observed, asOf].every(Number.isFinite)) return 'unresolved-outcome'
  const matureAt = delivered + (input.windowDays ?? 90) * MS_PER_DAY
  if (asOf < matureAt || observed < matureAt) return 'immature-window'
  if (unit.outcomeSourcesComplete !== true || unit.attribution === 'unresolved') return 'unresolved-outcome'
  if (!['escape', 'no-known-escape', true, false].includes(unit.outcome)) return 'unresolved-outcome'
  return null
}
function exclusionReason(unit, hypothesis, input) {
  if ((unit.proofCoverage ?? input.proofCoverage) === 'selected-only') return 'selected-only-control'
  const [cohortFactor, comparisonFactor] = hypothesis.factors
  if (!knownBoolean(unit[cohortFactor]) || !knownBoolean(unit[comparisonFactor])) return 'unknown-factor'
  if (unit[cohortFactor] !== true || !scopeMatches(unit, input.scope)) return 'non-comparable-scope'
  if (unit.ancestryStatus === 'missing' || unit.ancestryKnown === false) return 'missing-ancestry'
  return maturityReason(unit, input)
}
function evidenceRef(unit, factor) {
  return unit.factorEvidence?.[factor]
    ?? unit[`${factor}EvidenceRef`]
    ?? unit.evidenceRefs?.[factor]
    ?? null
}
function eligibleRow(unit, hypothesis, input) {
  const [cohortFactor, comparisonFactor] = hypothesis.factors
  return {
    id: idOf(unit),
    factor: unit[comparisonFactor] === false,
    factorEvidence: {
      exposure: { factor: cohortFactor, ref: evidenceRef(unit, cohortFactor) },
      comparator: { factor: comparisonFactor, ref: evidenceRef(unit, comparisonFactor) },
    },
    outcomeStatus: unit.outcome,
    outcome: unit.outcome === 'escape' || unit.outcome === true,
    window: { deliveredAt: unit.deliveredAt, observedThrough: unit.observedThrough,
      days: input.windowDays ?? 90, asOf: input.asOf ?? null },
    surface: unit.surface ?? input.scope?.surface ?? null,
  }
}
function partitionRows(input, hypothesis) {
  return listed(input.units).reduce((result, unit) => {
    const id = idOf(unit)
    const reason = exclusionReason(unit, hypothesis, input)
    if (reason != null || id == null) {
      const excluded = { id, reason: reason ?? 'missing-ancestry' }
      return { ...result, excludedRows: [...result.excludedRows, excluded] }
    }
    return { ...result, eligibleRows: [...result.eligibleRows, eligibleRow(unit, hypothesis, input)] }
  }, { eligibleRows: [], excludedRows: [] })
}
function cellsOf(rows) {
  const empty = Object.fromEntries(CELL_KEYS.map((key) => [key, { count: 0, ids: [] }]))
  return rows.reduce((cells, row) => {
    const key = `n${row.factor ? '1' : '0'}${row.outcome ? '1' : '0'}`
    const ids = [...cells[key].ids, row.id]
    return { ...cells, [key]: { count: ids.length, ids } }
  }, empty)
}
function numericTable(cells) { return Object.fromEntries(CELL_KEYS.map((key) => [key, cells[key].count])) }
function inferenceEligibility(input, exploratory) {
  if (exploratory || input.comparisonPolicy?.confirmatory !== true) return INFERENCE_INELIGIBLE
  if (input.inferenceDesign?.independentBernoulli !== true) return INFERENCE_INELIGIBLE
  if (input.inferenceDesign?.samplingOrRepeatedProcess !== true) return INFERENCE_INELIGIBLE
  if ((input.proofCoverage ?? 'selected-only') === 'selected-only') return INFERENCE_INELIGIBLE
  return { status: 'eligible', reason: null }
}
function uncertaintyOf(table, input, exploratory) {
  const eligibility = inferenceEligibility(input, exploratory)
  const familySize = input.comparisonPolicy?.hypothesisIds?.length ?? HYPOTHESIS_IDS.length
  const isConfirmatory = eligibility.status === 'eligible'
  const bounds = simultaneousRiskBounds(table, {
    familywiseAlpha: input.comparisonPolicy?.familywiseAlpha ?? 0.05,
    armCount: isConfirmatory ? familySize * 2 : 2,
  })
  return { ...bounds, globalAlpha: bounds.familywiseAlpha, familySize, eligibility, exploratory }
}
function compatibleExposure(input) {
  const exposure = input.exposure ?? input.sources?.['upgrade-exposure']
  if (exposure?.present !== true || exposure.compatible === false) return null
  return exposure
}
function attemptDenominator(rows, exposure) {
  const values = rows.map((row) => exposure.attemptsByChange?.[row.id])
  if (!values.every((value) => Number.isFinite(value) && value >= 0)) return null
  return values.reduce((sum, value) => sum + value, 0)
}
function effectsOf(cells, rows, input, isUpgrade) {
  const exposure = isUpgrade ? compatibleExposure(input) : null
  const exposedRows = rows.filter((row) => row.factor)
  const comparatorRows = rows.filter((row) => !row.factor)
  const exposedDenominator = exposure ? attemptDenominator(exposedRows, exposure) : exposedRows.length
  const comparatorDenominator = exposure ? attemptDenominator(comparatorRows, exposure) : comparatorRows.length
  const exposedRisk = exposedDenominator ? cells.n11.count / exposedDenominator : null
  const comparatorRisk = comparatorDenominator ? cells.n01.count / comparatorDenominator : null
  const riskDifference = exposedRisk == null || comparatorRisk == null
    ? null
    : (exposedRisk - comparatorRisk) * 100
  const riskRatio = exposedRisk == null || comparatorRisk == null || comparatorRisk === 0 ? null : exposedRisk / comparatorRisk
  return {
    exposedDenominator,
    comparatorDenominator,
    denominatorBasis: exposure ? 'compatible-upgrade-attempts' : 'mature-changes',
    pooledAttemptsDenominator: exposure && exposedDenominator != null && comparatorDenominator != null
      ? exposedDenominator + comparatorDenominator
      : null,
    riskDifference,
    riskRatio,
    riskRatioReason: comparatorRisk === 0 ? 'zero-comparator-risk' : (exposedRisk == null || comparatorRisk == null ? 'unknown-risk' : null),
  }
}
function gapsOf(excludedRows) {
  const ids = excludedRows.map((row) => row.id).filter(Boolean)
  return { missingness: { count: ids.length, ids },
    acquisitionGaps: excludedRows.map((row) => ({ ...row })) }
}
function gatedRow(input, hypothesis, gate, common) {
  if (gate.status === 'evaluable') return null
  const familySize = input.comparisonPolicy?.hypothesisIds?.length ?? HYPOTHESIS_IDS.length
  return {
    ...common,
    hypothesisId: hypothesis.id,
    gate,
    table: null,
    eligibleRows: [],
    excludedRows: [],
    cells: null,
    effects: null,
    uncertainty: { status: 'not-evaluable', reason: gate.reason, familySize,
      globalAlpha: input.comparisonPolicy?.familywiseAlpha ?? 0.05, perArmAlpha: null, eligibility: INFERENCE_INELIGIBLE, exploratory: common.exploratory },
    outcomeDefinition: hypothesis.id === 'insufficient-upgrade-path-validation'
      ? (compatibleExposure(input) ? 'escapes-per-compatible-upgrade-attempt' : 'mature-change-escape-share')
      : hypothesis.outcome,
  }
}
function tableRow(input, hypothesis, common) {
  const gate = gateHypothesis({ hypothesisId: hypothesis.id, sources: input.sources })
  const blocked = gatedRow(input, hypothesis, gate, common)
  if (blocked) return blocked
  const { eligibleRows, excludedRows } = partitionRows(input, hypothesis)
  const cells = cellsOf(eligibleRows)
  const table = numericTable(cells)
  const isUpgrade = hypothesis.id === 'insufficient-upgrade-path-validation'
  const exposure = isUpgrade ? compatibleExposure(input) : null
  return {
    ...common,
    hypothesisId: hypothesis.id,
    gate,
    table,
    eligibleRows,
    excludedRows,
    cells,
    effects: effectsOf(cells, eligibleRows, input, isUpgrade),
    counterexamples: {
      factorPresentNoEscape: cells.n10.ids,
      factorAbsentEscape: cells.n01.ids,
    },
    ...gapsOf(excludedRows),
    uncertainty: uncertaintyOf(table, input, common.exploratory),
    outcomeDefinition: isUpgrade
      ? (exposure ? 'escapes-per-compatible-upgrade-attempt' : 'mature-change-escape-share')
      : hypothesis.outcome,
  }
}
export function buildHypothesisTables(input = {}) {
  const scopeDigest = sha256Hex(canonicalJson({
    cohortId: input.cohortId ?? null, scope: input.scope ?? null,
    windowDays: input.windowDays ?? 90, asOf: input.asOf ?? null,
  }))
  const common = {
    schemaVersion: 'customer-defect-trends-hypothesis-table/v1',
    registryVersion: HYPOTHESIS_REGISTRY_VERSION,
    claimKind: 'association',
    scopeDigest,
    policyDigest: policyDigestOf(input.comparisonPolicy),
    exploratory: input.inspectedOutcomes === true,
  }
  return hypothesisRegistry().map((hypothesis) => ({ ...tableRow(input, hypothesis, common),
    findingId: `association:${hypothesis.id}:${scopeDigest}` }))
}
export function hypothesisTablesOf(input = {}) { return buildHypothesisTables(input) }
