import { selectApplicableVersion } from './applicability.mjs'
import { collectSources } from './collect.mjs'
import { joinPlanToAttempts, normalizeExecutionHistory, summarizeExecuted } from './execution.mjs'
import { isoNow, nonempty } from './identity.mjs'
import { buildAttemptLedger, buildRequirementLedger } from './ledger.mjs'
import { sanitizeLookup } from './sanitize.mjs'
import { DEFAULT_LIMITS, SCHEMA_VERSION } from './schema.mjs'
import { buildSearchRecord, collectExactKeys, expandSearchKeys } from './search.mjs'
import { parsePlanScenarios } from './xmind.mjs'

const limitsFrom = (budget = {}) => ({
  maxKeys: budget.maxKeys ?? DEFAULT_LIMITS.maxKeys,
  maxRuns: budget.maxRuns ?? DEFAULT_LIMITS.maxRuns,
  maxFolders: budget.maxFolders ?? DEFAULT_LIMITS.maxFolders,
})

const unique = (values) => [...new Set(values.filter(Boolean))]

function hasDiscoveryHint(complaint) {
  return Boolean(
    (complaint.planLinks ?? []).length
    || (complaint.qaKeys ?? []).length
    || (complaint.predecessors ?? []).length
    || (complaint.sharedSuites ?? []).length
    || complaint.confluence
    || complaint.xmind,
  )
}

function unknownRecord({ complaintKey, cutoffAt, limits, reason, nextAction }) {
  return {
    schemaVersion: SCHEMA_VERSION,
    complaintKey,
    cutoffAt,
    search: buildSearchRecord({ scope: 'exact-key', complete: true, limits, nextLookup: null }),
    sources: [],
    planned: { status: 'unknown', scenarios: [] },
    executed: { status: 'unknown', attempts: [] },
    applicability: { status: 'unknown', reason, selectedIdentity: null },
    evidenceStatus: 'unknown',
    unknown: { reason, nextAction },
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
  return [...fromPlan, ...(collected.xmind?.scenarios ?? [])]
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

function toPublicSource({ identity, completeness, text, scenarios }) {
  return {
    identity,
    completeness,
    ...(text != null ? { text } : {}),
    ...(scenarios ? { scenarios } : {}),
  }
}

function finishLookup({
  complaintKey, cutoffAt, limits, collected, applicability, planned, executed, executionLedger = null,
}) {
  const status = deriveEvidenceStatus({ applicability, planned, executed, collected })
  const exhausted = collected.exhausted
  return {
    schemaVersion: SCHEMA_VERSION,
    complaintKey,
    cutoffAt,
    search: buildSearchRecord({
      scope: exhausted ? 'exhausted' : collected.expansion.scope,
      complete: exhausted ? false : collected.expansion.complete,
      limits,
      nextLookup: exhausted?.nextLookup ?? collected.expansion.nextLookup ?? null,
    }),
    sources: collected.sources.map(toPublicSource),
    planned,
    executed,
    executionLedger,
    requirementLedger: buildRequirementLedger({ applicability, scenarios: planned.scenarios }),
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

async function assembleLookup({ complaint, cutoffAt, limits, collected, deps, complaintKey }) {
  const applicability = collected.exhausted
    ? { status: 'unknown', reason: 'exhausted-search', selectedIdentity: null }
    : resolveApplicability(collected, cutoffAt)
  const scenarios = collected.exhausted ? [] : collectScenarios(collected)
  const planned = { status: plannedStatus(applicability, scenarios, collected), scenarios }
  const history = collected.exhausted || !deps.listExecutions
    ? null
    : await Promise.resolve(deps.listExecutions({
      featureKey: complaint.featureKey,
      planId: collected.plannerSelection?.plan?.identity?.id ?? null,
      complaint,
    }))
  const executionLedger = normalizeExecutionHistory({
    history: Array.isArray(history) ? { attempts: history } : history ?? {},
    planIdentity: collected.plannerSelection?.plan?.identity ?? null,
    cutoffAt,
    deliveredArtifact: complaint.deliveredArtifact ?? null,
  })
  return finishLookup({
    complaintKey,
    cutoffAt,
    limits,
    collected,
    applicability,
    planned,
    executed: summarizeExecuted(joinPlanToAttempts({ scenarios, attempts: executionLedger.attempts })),
    executionLedger,
  })
}

export async function lookupHistoricalEvidence({
  complaint = {},
  cutoffAt,
  deps = {},
  budget = {},
} = {}) {
  const limits = limitsFrom(budget)
  const names = complaint.customerNames ?? complaint.names ?? []
  const complaintKey = complaint.key ?? complaint.complaintKey ?? ''
  const exactKeys = collectExactKeys(complaint)
  if (!nonempty(complaint.featureKey) && exactKeys.length === 0 && !hasDiscoveryHint(complaint)) {
    return sanitizeLookup(unknownRecord({
      complaintKey, cutoffAt, limits, reason: 'missing-feature-id', nextAction: 'supply-feature-id',
    }), names)
  }
  const expansion = expandSearchKeys({
    exactKeys,
    predecessors: complaint.predecessors ?? [],
    sharedSuites: complaint.sharedSuites ?? [],
    limits,
  })
  const collected = await collectSources({
    complaint,
    cutoffAt,
    deps,
    limits,
    now: isoNow(deps.now),
    keys: unique([nonempty(complaint.featureKey), ...expansion.keys]),
    expansion,
  })
  return sanitizeLookup(await assembleLookup({
    complaint, cutoffAt, limits, collected, deps, complaintKey,
  }), names)
}
