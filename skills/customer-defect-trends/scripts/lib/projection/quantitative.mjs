import { partitionFamilies } from '../analytics/families.mjs'
import { summarizeOverlap } from '../analytics/ratios.mjs'
import { summarizeMetrics, summarizeOverlapForExport } from '../analytics/summarize.mjs'
import { summarizeBatch } from '../investigation/batch.mjs'
import { caseMechanismsOf } from '../investigation/assemble.mjs'
import { recommendDecision } from '../prevention/recommend.mjs'
import { listQueue } from '../prevention/trial.mjs'
import { projectFindings } from './findings.mjs'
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
    findingId: row.findingId ?? null,
    familyId: row.familyId ?? null,
    hypothesisId: row.hypothesisId ?? row.hypothesis?.hypothesisId ?? row.hypothesis?.id ?? null,
    claimKind: row.claimKind ?? 'association',
    proofStatus: row.proofStatus ?? null,
    status: row.status ?? table.status ?? null,
    nEligible: row.nEligible ?? null,
    riskDifference: effectSizes.riskDifference ?? table.riskDifference ?? null,
    riskRatio: effectSizes.riskRatio ?? table.riskRatio ?? null,
    uncertainty: comparison.uncertainty ?? row.uncertainty ?? null,
    comparison,
    exclusions: comparison.exclusions,
    cells: comparison.cells,
    memberRefs: [...(row.memberRefs ?? [])],
    limitations: [...(row.limitations ?? [])],
    nextDecision: row.nextDecision ?? row.nextAction ?? null,
  }
}

const legacyArtifactOf = (bundle) => bundle.investigation?.findings ?? bundle.findings

const projectedFindingsOf = (artifact) => projectFindings({ artifact }).findings

function analyticsFindingsOf(bundle) {
  const investigation = bundle.investigation ?? {}
  const dossiers = investigation.dossiers ?? bundle.dossiers ?? []
  return [
    ...projectedFindingsOf(investigation.findings ?? bundle.findings),
    ...projectedFindingsOf(investigation.hypothesisTables ?? bundle.hypothesisTables),
    ...dossiers.filter((row) => row?.comparison?.cells != null),
  ]
}

function projectedClaims(bundle, artifact) {
  const projected = projectFindings({ artifact: artifact ?? legacyArtifactOf(bundle) })
  const findings = projected.findings.length > 0 ? projected.findings : analyticsFindingsOf(bundle)
  if (artifact != null) return { ...projected, findings }
  const claims = bundle.investigation?.claims ?? bundle.investigation?.caseMechanisms
  return {
    ...projected,
    findings,
    caseMechanisms: caseMechanismsOf({
      claims,
      dossiers: bundle.investigation?.dossiers ?? bundle.dossiers,
    }),
  }
}

const findingsOf = (projected) => projected.findings.map(findingFields)

const overlapOf = (bundle) => {
  if (bundle?.overlap) return summarizeOverlapForExport(bundle.overlap)
  if (Array.isArray(bundle?.families)) {
    return summarizeOverlapForExport(summarizeOverlap(partitionFamilies(bundle.families)))
  }
  return summarizeOverlapForExport(null)
}

const hasBatchRows = (batch) => Array.isArray(batch?.cases) || Array.isArray(batch?.selected)

function investigationOf(bundle = {}, findings = []) {
  const investigation = bundle.investigation ?? null
  const batch = investigation?.batch ?? bundle.batch ?? null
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

function selectedObservations(bundle, claims) {
  const readiness = claims.claimReadiness.sourceObservations
  if (claims.sourceObservations.length === 0 && readiness.status !== 'captured') {
    return observationsOf(bundle)
  }
  return {
    rows: claims.sourceObservations,
    context: claims.sourceObservations[0]?.context ?? null,
    state: readiness.status,
    reason: readiness.reason,
  }
}

export function projectQuantitative(analyticsBundle = {}, findingsArtifact = null) {
  const claims = projectedClaims(analyticsBundle, findingsArtifact)
  const findings = findingsOf(claims)
  const observations = selectedObservations(analyticsBundle, claims)
  return {
    metrics: summarizeMetrics(Array.isArray(analyticsBundle.metrics) ? analyticsBundle.metrics : []),
    overlap: overlapOf(analyticsBundle),
    findings,
    caseMechanisms: claims.caseMechanisms,
    claimReadiness: claims.claimReadiness,
    investigation: investigationOf(analyticsBundle, findings),
    prevention: preventionOf(analyticsBundle),
    sourceObservations: observations.rows,
    sourceObservationContext: observations.context,
    sourceObservationState: { status: observations.state, reason: observations.reason },
  }
}
