import { FINDING_SCHEMA_VERSION } from '../investigation/schema.mjs'
import { twoByTwo, twoFactorInteraction } from './contrasts.mjs'

export { FINDING_SCHEMA_VERSION }

const WILSON_Z = 1.96
const GROUP_KEYS = ['00', '01', '10', '11']

const hasId = (row) => row != null && row.id != null && row.id !== ''

const idsWhere = (rows, predicate) =>
  (rows ?? []).filter((row) => hasId(row) && predicate(row)).map((row) => row.id)

function wilsonScore(events, n, z = WILSON_Z) {
  if (!Number.isFinite(events) || !Number.isFinite(n) || n <= 0) return null
  const z2 = z * z
  const p = events / n
  const denom = 1 + z2 / n
  const centre = p + z2 / (2 * n)
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)
  return { lo: (centre - margin) / denom, hi: (centre + margin) / denom }
}

const censusUncertainty = () => ({
  method: 'none-exact-census',
  p1: null,
  p0: null,
  riskDifference: null,
  riskRatio: null,
})

const INFERENCE_INELIGIBLE = Object.freeze({
  status: 'not-evaluable',
  reason: 'inference-not-eligible',
})

function inferenceEligibility(inferenceDesign) {
  if (inferenceDesign?.independentBernoulli === true && inferenceDesign?.samplingOrRepeatedProcess === true) {
    return { status: 'eligible', reason: null }
  }
  return INFERENCE_INELIGIBLE
}

function withEligibility(uncertainty, inferenceDesign) {
  const eligibility = inferenceEligibility(inferenceDesign)
  const decorated = { ...uncertainty, eligibility }
  return { uncertainty: decorated, comparison: { uncertainty: decorated } }
}

const differenceInterval = (left, right, scale = 1) => {
  if (left == null || right == null) return null
  return { lo: (left.lo - right.hi) * scale, hi: (left.hi - right.lo) * scale }
}

const ratioInterval = (p1, p0, riskRatio) => {
  if (p1 == null || p0 == null || p0.lo === 0 || riskRatio == null) return null
  return { lo: p1.lo / p0.hi, hi: p1.hi / p0.lo }
}

function twoByTwoUncertainty(table, interval) {
  if (interval !== 'wilson') return censusUncertainty()
  const p1 = wilsonScore(table.n11, table.n11 + table.n10)
  const p0 = wilsonScore(table.n01, table.n01 + table.n00)
  return {
    method: 'wilson-score',
    p1,
    p0,
    riskDifference: differenceInterval(p1, p0, 100),
    riskRatio: ratioInterval(p1, p0, table.riskRatio),
  }
}

const counterexamplesOf = (rows) => ({
  factorPresentNoEscape: idsWhere(rows, (row) => row.factor === true && row.outcome !== true),
  factorAbsentEscape: idsWhere(rows, (row) => row.factor !== true && row.outcome === true),
})

export function describeTwoByTwo({ rows, interval, inferenceDesign } = {}) {
  const table = twoByTwo({ rows })
  const { uncertainty, comparison } = withEligibility(twoByTwoUncertainty(table, interval), inferenceDesign)
  return {
    schemaVersion: FINDING_SCHEMA_VERSION,
    claimKind: 'association',
    table,
    nEligible: (rows ?? []).length,
    counterexamples: counterexamplesOf(rows),
    uncertainty,
    comparison,
  }
}

const additiveInterval = (groups) => {
  const g00 = groups['00']
  const g01 = groups['01']
  const g10 = groups['10']
  const g11 = groups['11']
  if (g00 == null || g01 == null || g10 == null || g11 == null) return null
  return {
    lo: (g11.lo - g10.hi) - (g01.hi - g00.lo),
    hi: (g11.hi - g10.lo) - (g01.lo - g00.hi),
  }
}

function twoFactorUncertainty(table, interval) {
  if (interval !== 'wilson') {
    return { method: 'none-exact-census', groups: null, additiveContrast: null }
  }
  const groups = Object.fromEntries(
    GROUP_KEYS.map((key) => [key, wilsonScore(table.groups[key].events, table.groups[key].n)]),
  )
  return { method: 'wilson-score', groups, additiveContrast: additiveInterval(groups) }
}

export function describeTwoFactor({ rows, interval, inferenceDesign } = {}) {
  const table = twoFactorInteraction({ rows })
  const { uncertainty, comparison } = withEligibility(twoFactorUncertainty(table, interval), inferenceDesign)
  return {
    schemaVersion: FINDING_SCHEMA_VERSION,
    claimKind: 'association',
    table,
    nEligible: (rows ?? []).length,
    uncertainty,
    comparison,
  }
}
