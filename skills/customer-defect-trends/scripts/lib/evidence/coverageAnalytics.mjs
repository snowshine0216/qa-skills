import {
  evidenceScopeIdOf,
  freezeDeep,
  sourceIdentityRefOf,
} from './coverageCellIdentity.mjs'
import { triState } from './coverageCellStatus.mjs'
import { isCompletedOutcome, occurredAt, orderExecutionEvents } from './executionOrder.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function attemptByRef(attempts, attemptRef) {
  return listed(attempts).find((row) => row.attemptRef === attemptRef) ?? null
}

function contradictoryFailureAt(cellAttempts, cutoffAt) {
  const applicable = listed(cellAttempts).filter((attempt) => (
    attempt.applicability?.status === 'applicable' && isCompletedOutcome(attempt.result)
    && (cutoffAt == null || Date.parse(occurredAt(attempt) ?? '') <= Date.parse(cutoffAt))
  ))
  const ordered = orderExecutionEvents(applicable)
  if (ordered.conflict) return occurredAt(ordered.events.at(-1))
  const latest = ordered.events.at(-1)
  if (latest && ['fail', 'failed'].includes(String(latest.result))) return occurredAt(latest)
  return null
}

function executedChecksFor(cells, attempts, cutoffAt) {
  return cells.flatMap((cell) => listed(cell.attemptIds).map((attemptRef) => {
    const attempt = attemptByRef(attempts, attemptRef)
    if (!attempt || attempt.applicability?.status !== 'applicable') return null
    if (!isCompletedOutcome(attempt.result)) return null
    const availableAt = occurredAt(attempt)
    if (cutoffAt && Date.parse(availableAt ?? '') > Date.parse(cutoffAt)) return null
    return {
      id: attempt.attemptRef,
      scenarioId: cell.id,
      originalCheckId: attempt.checkId ?? null,
      assertionRef: cell.assertionIds[0] ?? null,
      result: attempt.result,
      applicable: true,
      availableAt,
      contradictoryFailureAt: contradictoryFailureAt(
        listed(cell.attemptIds).map((id) => attemptByRef(attempts, id)).filter(Boolean),
        cutoffAt,
      ),
    }
  }).filter(Boolean))
}

function matrixRow(cell, sourceIdentity, sourceRelease, completeness) {
  return {
    cellId: cell.id,
    changeId: sourceIdentityRefOf(sourceIdentity, sourceRelease),
    testedArtifact: cell.testedArtifact ?? null,
    deliveredArtifact: cell.deliveredArtifact ?? null,
    testedAt: cell.testedAt ?? null,
    deliveredAt: cell.deliveredAt ?? null,
    relevantDiff: cell.relevantDiff ?? null,
    equivalence: cell.equivalence ?? null,
    planned: triState(cell.planned),
    executed: triState(cell.executed),
    inventoryComplete: completeness.inventoryComplete === true,
    executionInventoryComplete: completeness.executionInventoryComplete === true,
    scenarioInInventory: cell.planned !== 'unknown',
    covered: triState(cell.planned),
    applicability: cell.applicability ?? { status: 'unknown' },
    evidenceIds: listed(cell.evidenceIds),
  }
}

function coverageOf(cells, attempts, cutoffAt, memberIds, caseKeys) {
  return {
    requirementCells: cells.map((cell) => ({
      id: cell.id,
      requirementCellId: cell.requirementCellId,
      caseCellIds: [cell.id],
      status: cell.status,
    })),
    executedChecks: executedChecksFor(cells, attempts, cutoffAt),
    cutoffAt,
    window: null,
    memberIds,
    caseKeys,
  }
}

function scopeRecord({ testEvidence, sourceIdentity, scope = {}, caseKey }) {
  const inventory = testEvidence.requirementInventory
  if (inventory?.kind !== 'behavioral-requirements') return null
  if ((inventory.requirements?.length ?? 0) === 0) return null
  const cells = listed(testEvidence.cells)
  if (cells.length === 0) return null
  const cutoffAt = scope.cutoffAt ?? testEvidence.cutoffAt
  const product = scope.product ?? testEvidence.product
  const configuration = scope.configuration ?? testEvidence.context?.configuration
  const sourceRelease = scope.sourceRelease ?? testEvidence.sourceRelease
  const inventoryIdentity = scope.inventoryIdentity ?? {
    id: inventory.sourceId, version: inventory.version, digest: inventory.digest,
  }
  const evidenceScopeId = evidenceScopeIdOf({
    sourceRelease, inventoryIdentity, product, configuration, cutoffAt,
  })
  const memberIds = cells.map((cell) => cell.id)
  const caseKeys = [caseKey ?? testEvidence.caseKey].filter(Boolean)
  return {
    evidenceScopeId,
    coverage: coverageOf(cells, testEvidence.attempts, cutoffAt, memberIds, caseKeys),
    memberIds,
    caseKeys,
    matrixCells: cells.map((cell) => matrixRow(cell, sourceIdentity, sourceRelease, {
      inventoryComplete: inventory.completeness === 'complete',
      executionInventoryComplete: testEvidence.executionSearch?.inventoryComplete === true,
    })),
  }
}

export function buildCoverageAnalyticsInput({ testEvidence = {}, scope, sourceIdentity } = {}) {
  const groups = listed(testEvidence.groups)
  const records = (groups.length > 0 ? groups : [{ testEvidence, caseKey: testEvidence.caseKey }])
    .map((group) => scopeRecord({
      testEvidence: group.testEvidence ?? group,
      sourceIdentity,
      scope: groups.length > 0 ? {
        cutoffAt: group.cutoffAt, product: group.product, sourceRelease: group.sourceRelease,
        configuration: group.configuration, inventoryIdentity: group.inventoryIdentity,
      } : scope,
      caseKey: group.caseKey,
    }))
    .filter(Boolean)
  const unique = []
  for (const record of records) {
    if (!unique.some((row) => row.evidenceScopeId === record.evidenceScopeId)) unique.push(record)
  }
  const matrixCells = unique.flatMap((row) => row.matrixCells)
  const coverageScopes = unique.map(({ matrixCells: _ignored, ...row }) => row)
  if (coverageScopes.length === 1) {
    return freezeDeep({
      coverage: coverageScopes[0].coverage,
      coverageScopes,
      aggregateCoverageStatus: 'single-scope',
      matrixCells,
      sourceDigests: { coverage: coverageScopes[0].evidenceScopeId },
    })
  }
  return freezeDeep({
    coverage: null,
    coverageScopes,
    aggregateCoverageStatus: coverageScopes.length === 0
      ? 'no-requirement-inventory'
      : 'multiple-incompatible-scopes',
    matrixCells,
    sourceDigests: { scopes: coverageScopes.map((row) => row.evidenceScopeId) },
  })
}
