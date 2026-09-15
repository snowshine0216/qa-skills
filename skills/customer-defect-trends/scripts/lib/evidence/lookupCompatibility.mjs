import { selectApplicableVersion } from './applicability.mjs'
import { freezeDeep } from './coverageCellIdentity.mjs'
import { joinPlanToAttempts, normalizeExecutionHistory, summarizeExecuted } from './execution.mjs'
import { historicalScenarios, toPublicSource } from './historicalSource.mjs'
import { laterPlannerEvidence, projectLaterEvidence } from './laterEvidence.mjs'
import { buildAttemptLedger, buildRequirementLedger } from './ledger.mjs'
import { LOOKUP_SCHEMA_V2, SCHEMA_VERSION } from './schema.mjs'
import { projectExecutionSearch } from './sanitize.mjs'
import { buildSearchRecord } from './search.mjs'
import { parsePlanScenarios } from './xmind.mjs'

function listed(value) { return Array.isArray(value) ? value : [] }

export function unknownRecord({ complaintKey, cutoffAt, limits, reason, nextAction }) {
  return {
    schemaVersion: LOOKUP_SCHEMA_V2,
    complaintKey,
    cutoffAt,
    search: buildSearchRecord({ scope: 'exact-key', complete: false, limits, nextLookup: null }),
    sources: [],
    planned: { status: 'unknown', scenarios: [] },
    executed: { status: 'unknown', attempts: [] },
    applicability: { status: 'unknown', reason, selectedIdentity: null },
    evidenceStatus: 'unknown',
    unknown: { reason, nextAction },
    laterEvidence: [],
    discoveredAttempts: [],
    executionSearch: projectExecutionSearch(null),
  }
}

function resolveApplicability(collected, cutoffAt) {
  if (collected.plannerSelection) return collected.plannerSelection.applicability
  if (collected.confluence.length > 0) {
    const candidates = collected.confluence.map((page) => ({
      identity: collected.sources.find((row) => row.identity.id === page.id)?.identity,
      createdAt: page.createdAt ?? null,
    })).filter((row) => row.identity)
    return selectApplicableVersion({ candidates, cutoffAt })
  }
  if (collected.portal.length > 0) {
    return selectApplicableVersion({
      candidates: collected.portal.map((row) => ({ identity: row.identity, mtime: row.mtime })),
      cutoffAt,
    })
  }
  return { status: 'unknown', reason: 'missing-historical-identity', selectedIdentity: null }
}

function collectScenarios(collected) {
  const plan = collected.plannerSelection?.plan
  const fromPlan = plan
    ? parsePlanScenarios(plan.text, {
      planId: plan.identity.id,
      featureKey: plan.run?.runKey ?? null,
      kind: 'planner',
    })
    : []
  return [...fromPlan, ...(collected.xmind?.scenarios ?? []), ...historicalScenarios(collected)]
}

function searchIsComplete(collected) {
  if (collected.truncated) return false
  if (collected.plannerCompleteness && collected.plannerCompleteness.status !== 'complete') return false
  if (collected.plannerScope?.complete === false) return false
  const rows = collected.historicalSources ?? []
  if (rows.some((row) => row.acquisitionStatus === 'not-attempted' || row.scope?.complete === false)) {
    return false
  }
  return collected.expansion.complete
}

function plannedStatus(applicability, scenarios, collected) {
  if (collected.truncated && scenarios.length === 0) return 'unknown'
  if (applicability.status === 'not-applicable') return 'unavailable'
  if (applicability.status === 'applicable' && scenarios.length > 0) return 'supported'
  if (scenarios.length > 0) return 'partial'
  return 'unknown'
}

function deriveEvidenceStatus({ applicability, planned, executed, collected }) {
  if (collected.exhausted || collected.failedEvidence) return 'unknown'
  if (collected.truncated && planned.status !== 'supported') return 'unknown'
  if (applicability.status !== 'applicable') {
    return planned.scenarios.length > 0 ? 'partial' : 'unknown'
  }
  if (planned.status === 'supported' && executed.status === 'supported') return 'supported'
  if (planned.status === 'supported') return 'partial'
  return 'unknown'
}

export function finishLookup({
  complaintKey, cutoffAt, limits, collected, applicability, planned, executed, executionLedger = null,
  requirementInventory = null, laterEvidence = null, executionSearch = null,
}) {
  const status = deriveEvidenceStatus({ applicability, planned, executed, collected })
  const exhausted = collected.exhausted
  return {
    schemaVersion: LOOKUP_SCHEMA_V2,
    complaintKey,
    cutoffAt,
    search: buildSearchRecord({
      scope: exhausted ? 'exhausted' : collected.expansion.scope,
      complete: exhausted ? false : searchIsComplete(collected),
      limits,
      nextLookup: exhausted?.nextLookup ?? collected.expansion.nextLookup ?? null,
    }),
    sources: collected.sources.map(toPublicSource),
    historicalSources: collected.historicalSources ?? [],
    planned,
    executed,
    executionLedger,
    laterEvidence: laterEvidence ?? executionLedger?.laterEvidence ?? [],
    discoveredAttempts: executionLedger?.discoveredAttempts ?? [],
    executionSearch: projectExecutionSearch(executionSearch),
    requirementLedger: buildRequirementLedger({
      applicability, scenarios: planned.scenarios, requirementInventory,
    }),
    attemptLedger: buildAttemptLedger({ execution: executionLedger ?? executed }),
    applicability,
    evidenceStatus: status,
    unknown: status === 'unknown'
      ? {
        reason: exhausted?.completeness?.reason ?? applicability.reason ?? 'unknown',
        nextAction: exhausted?.nextLookup ?? 'acquire-historical-source',
      }
      : null,
  }
}

export async function assembleLookup({ complaint, cutoffAt, limits, collected, deps, complaintKey }) {
  const applicability = collected.exhausted
    ? { status: 'unknown', reason: 'exhausted-search', selectedIdentity: null }
    : resolveApplicability(collected, cutoffAt)
  const scenarios = collected.exhausted ? [] : collectScenarios(collected)
  const planned = { status: plannedStatus(applicability, scenarios, collected), scenarios }
  const listedExecutions = collected.exhausted || !deps.listExecutions
    ? null
    : await Promise.resolve(deps.listExecutions({
      featureKey: complaint.featureKey,
      planId: collected.plannerSelection?.plan?.identity?.id ?? null,
      planIdentity: collected.plannerSelection?.plan?.identity ?? null,
      complaint,
    }))
  const history = Array.isArray(listedExecutions) ? { attempts: listedExecutions } : listedExecutions ?? {}
  const executionSearch = listedExecutions == null
    ? null
    : (Array.isArray(listedExecutions) ? {} : listedExecutions.executionSearch ?? {})
  const executionLedger = normalizeExecutionHistory({
    history,
    planIdentity: collected.plannerSelection?.plan?.identity ?? null,
    cutoffAt,
    deliveredArtifact: complaint.deliveredArtifact ?? null,
  })
  return finishLookup({
    complaintKey, cutoffAt, limits, collected, applicability, planned,
    executed: summarizeExecuted(joinPlanToAttempts({ scenarios, attempts: executionLedger.attempts })),
    executionLedger,
    executionSearch,
    laterEvidence: projectLaterEvidence([
      ...listed(executionLedger.laterEvidence),
      ...laterPlannerEvidence({ candidates: collected.planner, cutoffAt }),
    ], { sourceId: complaint.featureKey ?? complaint.sourceId ?? null }),
    requirementInventory: collected.requirementInventory ?? deps.requirementInventory ?? null,
  })
}

export function adaptLookupV1(lookup = {}) {
  if (lookup.schemaVersion !== LOOKUP_SCHEMA_V2) return interpretLegacyLookup(lookup)
  const attempts = listed(lookup.executed?.attempts)
  return {
    ...lookup,
    schemaVersion: SCHEMA_VERSION,
    executed: { ...lookup.executed, attempts },
    laterEvidence: undefined,
    discoveredAttempts: undefined,
    testEvidence: undefined,
  }
}

export function interpretLegacyLookup(record = {}) {
  const unknownDim = { status: 'unknown', reason: 'legacy-missing-dimensions' }
  return freezeDeep({
    ...record,
    schemaVersion: record.schemaVersion,
    revision: record.revision ?? null,
    raw: record.raw ?? null,
    applicability: {
      ...(record.applicability ?? {}),
      productIdentity: unknownDim,
      behavior: unknownDim,
      surface: unknownDim,
      configuration: unknownDim,
      dataUpgrade: unknownDim,
    },
    structuredApplicability: { productIdentity: 'unknown' },
    supportInferred: false,
    testEvidence: { cells: [{ planned: 'unknown', executed: 'unknown', passing: 'unknown' }] },
  })
}
