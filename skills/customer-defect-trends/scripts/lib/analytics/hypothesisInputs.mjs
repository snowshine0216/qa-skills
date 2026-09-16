import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import { selectEligibleContrastUnits } from './eligibility.mjs'
import { describeTwoByTwo } from './findings.mjs'
import { eligibleContrastRows } from '../investigation/assemble.mjs'
import { freezeRegistry, hypothesisRegistry } from '../investigation/hypotheses.mjs'

const INFERENCE_INELIGIBLE = Object.freeze({
  status: 'not-evaluable',
  reason: 'inference-not-eligible',
})

function listed(value) {
  return Array.isArray(value) ? value : []
}

function restrictionOf(hypothesisId) {
  const match = {
    'missing-contract-validation': (unit) => unit.contractBoundaryChanged === true,
    'late-change-without-revalidation': (unit) => unit.artifactDiffAfterTesting === true,
    'insufficient-upgrade-path-validation': (unit) => unit.migrationBehaviorChanged === true,
    'incomplete-cross-layer-repair-validation': (unit) => unit.priorIncompleteFix === true,
  }
  return match[hypothesisId] ?? (() => true)
}

function policyDigestOf(comparisonPolicy) {
  return sha256Hex(canonicalJson(comparisonPolicy ?? {}))
}

function inferenceEligibility({ proofCoverage, inferenceDesign, eligibility }) {
  if ((proofCoverage ?? 'selected-only') === 'selected-only') return INFERENCE_INELIGIBLE
  if (eligibility?.status !== 'eligible') return INFERENCE_INELIGIBLE
  if (inferenceDesign?.independentBernoulli !== true) return INFERENCE_INELIGIBLE
  if (inferenceDesign?.samplingOrRepeatedProcess !== true) return INFERENCE_INELIGIBLE
  return { status: 'eligible', reason: null }
}

function comparisonOf(rows, inference) {
  const finding = describeTwoByTwo({ rows })
  return {
    table: finding.table,
    uncertainty: {
      ...finding.uncertainty,
      eligibility: inference,
    },
  }
}

export function buildHypothesisInputs(input = {}) {
  const hypothesisId = input.hypothesisId ?? input.comparisonPolicy?.hypothesisId
  const known = hypothesisRegistry().some((row) => row.id === hypothesisId)
  const policyDigest = policyDigestOf(input.comparisonPolicy)
  const frozen = freezeRegistry({
    inspectedOutcomes: input.inspectedOutcomes,
    cohortId: input.cohortId,
    window: input.window,
  })
  const exploratory = input.inspectedOutcomes === true || frozen.frozen === false
  const inRestriction = restrictionOf(hypothesisId)
  const restricted = listed(input.units).filter(inRestriction)
  const eligibility = selectEligibleContrastUnits({
    units: restricted,
    factors: input.factors,
    windowDays: input.windowDays,
    asOf: input.asOf,
    cutoffAt: input.cutoffAt,
    proofCoverage: input.proofCoverage,
    overlapStatus: input.overlapStatus,
    scope: input.scope,
  })
  const rows = eligibleContrastRows(eligibility)
  const inference = inferenceEligibility({
    proofCoverage: input.proofCoverage,
    inferenceDesign: input.inferenceDesign,
    eligibility,
  })
  const selectedOnly = (input.proofCoverage ?? 'selected-only') === 'selected-only'
  return {
    hypothesisId: known ? hypothesisId : null,
    policyDigest,
    exploratory,
    eligibility,
    releaseDenominator: selectedOnly ? null : eligibility.eligible.length,
    comparison: comparisonOf(rows, inference),
  }
}
