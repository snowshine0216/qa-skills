import { partitionFamilies } from '../analytics/families.mjs'
import { summarizeOverlap } from '../analytics/ratios.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../analytics/summarize.mjs'
import { summarizeBatch } from '../investigation/batch.mjs'
import { recommendDecision } from '../prevention/recommend.mjs'
import { listQueue } from '../prevention/trial.mjs'
import { projectSourceObservations } from './sourceObservations.mjs'

const listed = (value) => (Array.isArray(value) ? value.map((row) => (
  row != null && typeof row === 'object' ? { ...row } : row
)) : [])

const copyCell = (cell) => (
  cell == null ? cell : { ...cell, ids: Array.isArray(cell.ids) ? [...cell.ids] : cell.ids }
)

const copyCells = (cells) => (
  cells == null ? null : {
    n11: copyCell(cells.n11), n10: copyCell(cells.n10),
    n01: copyCell(cells.n01), n00: copyCell(cells.n00),
  }
)

const comparisonOf = (row = {}) => {
  const comparison = row.comparison ?? {}
  const missingness = comparison.missingness ?? row.missingness ?? null
  return {
    ...comparison,
    cells: copyCells(comparison.cells),
    exclusions: listed(comparison.exclusions ?? row.exclusions),
    missingness: missingness == null ? null : { ...missingness, ids: [...(missingness.ids ?? [])] },
    scopeDigest: comparison.scopeDigest ?? row.scopeDigest ?? null,
    eligibility: comparison.eligibility ?? comparison.uncertainty?.eligibility ?? null,
    uncertainty: comparison.uncertainty ?? row.uncertainty ?? null,
  }
}

const findingFields = (row = {}) => {
  const table = row.table ?? {}
  const effectSizes = row.effectSizes ?? {}
  const comparison = comparisonOf(row)
  return {
    familyId: row.familyId ?? null,
    hypothesisId: row.hypothesisId ?? row.hypothesis?.hypothesisId ?? row.hypothesis?.id ?? null,
    claimKind: row.claimKind ?? 'association',
    proofStatus: row.proofStatus ?? null,
    nEligible: row.nEligible ?? 0,
    riskDifference: effectSizes.riskDifference ?? table.riskDifference ?? null,
    riskRatio: effectSizes.riskRatio ?? table.riskRatio ?? null,
    uncertainty: comparison.uncertainty ?? row.uncertainty ?? null,
    comparison,
    exclusions: comparison.exclusions,
    cells: comparison.cells,
  }
}

const objectFindings = (findings) => Object.values(findings)
  .filter((row) => row != null && typeof row === 'object')
  .map(findingFields)

function findingsOf(bundle = {}) {
  const dossiers = bundle.investigation?.dossiers ?? bundle.dossiers
  if (Array.isArray(dossiers) && dossiers.length > 0) return dossiers.map(findingFields)
  const findings = bundle.investigation?.findings ?? bundle.findings
  if (Array.isArray(findings)) return findings.map(findingFields)
  if (findings && typeof findings === 'object') return objectFindings(findings)
  return []
}

const overlapOf = (bundle) => {
  if (bundle?.overlap) return summarizeOverlapForExport(bundle.overlap)
  if (Array.isArray(bundle?.families)) {
    return summarizeOverlapForExport(summarizeOverlap(partitionFamilies(bundle.families)))
  }
  return summarizeOverlapForExport(null)
}

const hasBatchRows = (batch) => Array.isArray(batch?.cases) || Array.isArray(batch?.selected)

function investigationOf(bundle = {}) {
  const investigation = bundle.investigation ?? null
  const batch = investigation?.batch ?? bundle.batch ?? null
  const findings = findingsOf(bundle)
  if (batch == null && findings.length === 0) return null
  return hasBatchRows(batch) ? summarizeBatch(batch) : batch
}

const trialOf = (prevention) => {
  const trials = prevention.trials ?? prevention.trial ?? listQueue({ actions: prevention.actions })
  const backlogIds = trials.backlogIds
    ?? (trials.backlog ?? []).map((row) => row?.actionId ?? row)
  return {
    activeId: trials.activeId ?? trials.active?.actionId ?? null,
    backlogIds: (backlogIds ?? []).filter(Boolean),
  }
}

function recommendationsOf(prevention) {
  if (Array.isArray(prevention.recommendations)) return prevention.recommendations
  const actions = prevention.actions ?? []
  const queue = prevention.trials ?? prevention.trial ?? listQueue({ actions })
  return actions.map((action) => recommendDecision({
    action,
    queue,
    verification: action.verification,
    adoption: action.adoption ?? prevention.adoption,
    outcomes: action.outcomes ?? prevention.outcomes,
    costs: action.costs ?? prevention.costs,
    budget: action.budget ?? prevention.budget,
  }))
}

function preventionOf(bundle = {}) {
  const prevention = bundle.prevention
  if (prevention == null) return null
  const actions = prevention.actions ?? []
  const metrics = Array.isArray(prevention.metrics) ? prevention.metrics : []
  const trial = trialOf(prevention)
  const recommendations = recommendationsOf(prevention)
  if (actions.length === 0 && metrics.length === 0 && trial.activeId == null
    && trial.backlogIds.length === 0 && recommendations.length === 0) {
    return null
  }
  return {
    trial,
    metrics: summarizeMetrics(metrics),
    recommendations,
    automaticReleaseClearance: false,
  }
}

function observationsOf(bundle = {}) {
  return projectSourceObservations({
    sourceObservations: bundle.sourceObservations,
    sourceObservation: bundle.investigation?.sourceObservation ?? bundle.sourceObservation,
    origins: bundle.origins,
  })
}

export function projectQuantitative(analyticsBundle = {}) {
  const observations = observationsOf(analyticsBundle)
  return {
    metrics: summarizeMetrics(Array.isArray(analyticsBundle.metrics) ? analyticsBundle.metrics : []),
    overlap: overlapOf(analyticsBundle),
    findings: findingsOf(analyticsBundle),
    investigation: investigationOf(analyticsBundle),
    prevention: preventionOf(analyticsBundle),
    sourceObservations: observations.rows,
    sourceObservationContext: observations.context,
    sourceObservationState: { status: observations.state, reason: observations.reason },
  }
}
