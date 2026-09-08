import {
  resolveArtifactApplicability,
  resolveRevalidation,
} from '../delivery/artifact.mjs'
import { bindLink } from '../delivery/digest.mjs'
import { buildMetricRecord, withholdMetric } from './metric.mjs'
import { MATRIX_SCHEMA_VERSION } from './schema.mjs'

export const MATRIX_OUTCOMES = Object.freeze([
  'scenario_gap', 'coverage_absent', 'execution_gap', 'unvalidated_change',
  'artifact_gap', 'environment_gap', 'data_gap', 'upgrade_gap',
  'applicable_equivalent', 'signal_handling_gap', 'assertion_effectiveness_unknown',
  'applicable', 'unknown',
])

const MISMATCH_GAPS = Object.freeze({
  environment: 'environment_gap',
  data: 'data_gap',
  upgrade: 'upgrade_gap',
})
const NON_GAP = new Set(['applicable', 'applicable_equivalent', 'unknown'])
const VALIDATED = new Set(['applicable', 'applicable_equivalent'])
const REVAL_STATUSES = new Set(['unvalidated_change', 'unknown', 'artifact_gap'])

const hasArtifactInput = (input) =>
  input.testedArtifact !== undefined || input.deliveredArtifact !== undefined || input.manifest != null

const hasRelevantDiff = (relevantDiff) => {
  if (relevantDiff === true) return true
  if (!relevantDiff || typeof relevantDiff !== 'object') return false
  return relevantDiff.relevant === true || (Array.isArray(relevantDiff.paths) && relevantDiff.paths.length > 0)
}

const revalOf = (input) => resolveRevalidation({
  testedArtifact: input.testedArtifact, deliveredArtifact: input.deliveredArtifact,
  testedAt: input.testedAt, deliveredAt: input.deliveredAt, relevantDiff: input.relevantDiff,
  equivalence: input.equivalence, executionInventoryComplete: input.executionInventoryComplete,
})

const cellResult = (input, outcome, reason, extra = {}) => ({
  changeId: input.changeId ?? null,
  cellId: input.cellId ?? null,
  outcome,
  reason,
  evidenceDigest: extra.evidenceDigest ?? null,
  requiresValidation: extra.requiresValidation ?? hasRelevantDiff(input.relevantDiff),
  identityMissing: extra.identityMissing === true,
})

function classifyIdentityLayer(input) {
  if (hasArtifactInput(input)) {
    const reval = revalOf(input)
    if (reval.status === 'unknown' && reval.reason === 'absent-identity') {
      return cellResult(input, 'unknown', 'absent-identity', { identityMissing: true })
    }
  }
  if (input.equivalence?.equivalent === true) {
    return cellResult(input, 'applicable_equivalent', input.equivalence.kind ?? 'equivalent', {
      evidenceDigest: input.equivalence.evidenceDigest ?? null,
    })
  }
  const gap = MISMATCH_GAPS[input.mismatchKind]
  if (gap) return cellResult(input, gap, input.mismatchKind)
  if (!hasArtifactInput(input) || input.relevantDiff == null) return null
  const reval = revalOf(input)
  if (!REVAL_STATUSES.has(reval.status) || reval.reason === 'absent-identity') return null
  return cellResult(input, reval.status, reval.reason)
}

function classifySignalAbsence(input) {
  if (input.signalUnhandled === true) return cellResult(input, 'signal_handling_gap', 'signal-unhandled')
  if (input.executed && input.assertionEffectivenessKnown === false) {
    return cellResult(input, 'assertion_effectiveness_unknown', 'assertion-effectiveness-unknown')
  }
  if (input.inventoryComplete !== true || input.searchExhausted === true) return null
  if (input.planned && input.executed === false && input.executionInventoryComplete !== false) {
    return cellResult(input, 'execution_gap', 'planned-not-executed')
  }
  if (input.scenarioInInventory === false) return cellResult(input, 'scenario_gap', 'scenario-absent')
  if (input.covered === false) return cellResult(input, 'coverage_absent', 'no-behavior-coverage')
  return null
}

function classifyApplicable(input) {
  if (hasArtifactInput(input)) {
    const applicability = resolveArtifactApplicability({
      manifest: input.manifest, testedArtifact: input.testedArtifact,
      deliveredArtifact: input.deliveredArtifact, equivalence: input.equivalence,
    })
    if (applicability.status === 'applicable' || revalOf(input).status === 'applicable') {
      return cellResult(input, 'applicable', null)
    }
    return null
  }
  if (input.executed && input.planned !== false && input.covered !== false && input.scenarioInInventory !== false) {
    return cellResult(input, 'applicable', null)
  }
  return null
}

export function classifyMatrixCell(input = {}) {
  return classifyIdentityLayer(input)
    ?? classifySignalAbsence(input)
    ?? classifyApplicable(input)
    ?? cellResult(input, 'unknown', input.searchExhausted === true ? 'search-exhausted' : input.inventoryComplete !== true ? 'inventory-incomplete' : 'unknown')
}

const linkCell = (cell, snapshotId) => ({
  ...cell,
  link: bindLink({
    snapshotId,
    sourceIdentity: { changeId: cell.changeId, cellId: cell.cellId },
    content: { changeId: cell.changeId, cellId: cell.cellId, outcome: cell.outcome, reason: cell.reason, evidenceDigest: cell.evidenceDigest },
  }),
})

const countsByOutcome = (cells) => {
  const counts = Object.fromEntries(MATRIX_OUTCOMES.map((outcome) => [outcome, 0]))
  for (const cell of cells) counts[cell.outcome] += 1
  return counts
}

const changeShares = (cells) => {
  const byChange = new Map()
  for (const cell of cells) {
    const id = cell.changeId ?? 'unknown-change'
    const current = byChange.get(id) ?? { cellCount: 0, gapCount: 0 }
    byChange.set(id, {
      cellCount: current.cellCount + 1,
      gapCount: current.gapCount + (NON_GAP.has(cell.outcome) ? 0 : 1),
    })
  }
  return Object.fromEntries([...byChange.entries()].map(([changeId, row]) => [
    changeId,
    { ...row, share: row.cellCount === 0 ? null : row.gapCount / row.cellCount },
  ]))
}

function revalidationMetric(cells, snapshotId, sourceDigests) {
  const byChange = new Map()
  for (const cell of cells) {
    if (!cell.requiresValidation) continue
    const current = byChange.get(cell.changeId) ?? { identityMissing: false, outcomes: [] }
    byChange.set(cell.changeId, {
      identityMissing: current.identityMissing || cell.identityMissing,
      outcomes: [...current.outcomes, cell.outcome],
    })
  }
  const missingIds = []
  const requiringIds = []
  const validatedIds = []
  for (const id of [...byChange.keys()].sort()) {
    const row = byChange.get(id)
    if (row.identityMissing) missingIds.push(id)
    else {
      requiringIds.push(id)
      if (row.outcomes.every((outcome) => VALIDATED.has(outcome))) validatedIds.push(id)
    }
  }
  const context = {
    snapshotId,
    sourceDigests: { ...(sourceDigests ?? {}) },
    populationPolicy: 'released-change-census',
    attributionPolicy: 'global-unique',
    timeAnchor: 'artifact-delivery',
    unit: 'share',
    metricId: 'change-revalidation-completeness',
    missingness: { ids: missingIds, count: missingIds.length, reason: missingIds.length ? 'absent-identity' : null },
  }
  if (requiringIds.length === 0) return withholdMetric({ ...context, reason: 'no-denominator' })
  return buildMetricRecord({
    ...context,
    numerator: { ids: validatedIds, count: validatedIds.length },
    denominator: { ids: requiringIds, count: requiringIds.length },
    eligibility: 'eligible',
    status: 'computed',
    value: validatedIds.length / requiringIds.length,
    reason: null,
  })
}

export function buildValidationMatrix({ cells, snapshotId, sourceDigests } = {}) {
  const classified = (Array.isArray(cells) ? cells : []).map((cell) => linkCell(classifyMatrixCell(cell), snapshotId))
  const unknownCount = classified.filter((cell) => cell.outcome === 'unknown').length
  return {
    schemaVersion: MATRIX_SCHEMA_VERSION,
    snapshotId,
    sourceDigests: { ...(sourceDigests ?? {}) },
    cells: classified,
    countsByOutcome: countsByOutcome(classified),
    unknownCount,
    eligibleCount: classified.length - unknownCount,
    changeShares: changeShares(classified),
    revalidationMetric: revalidationMetric(classified, snapshotId, sourceDigests),
  }
}
