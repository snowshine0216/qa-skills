import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { unitResultPath, scenarioContainerDir } from '../unit-commit/unitContainer.mjs'
import { buildV3ExecutionView } from './executionContractV3.mjs'
import { assertV3ManifestIntegrity } from './v3ManifestIntegrity.mjs'
import { appendUnitEvent } from './checkJournal.mjs'
import { deriveUnitStatuses, aggregateV3Run } from './statusAggregate.mjs'
import {
  activationEventsAfterMasterPass,
  batchStateCompatible,
  propagationEventsForFailure,
  selectRunnableUnits,
} from './campaignScheduler.mjs'
import {
  AMPLIFICATION_GATES,
  computeAmplificationMetrics,
  checkAmplificationGates,
} from './amplificationMetrics.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'

export const V3_JOURNAL_FILENAME = 'coverage_v3_unit_journal.json'
const TERMINAL = new Set(['pass', 'fail', 'blocked', 'unsupported', 'cancelled', 'deferred'])
const FAILURE_KINDS = new Set(['product_assertion', 'fixture', 'reset', 'auth', 'environment', 'build_health'])

function isSubstantive(value) {
  if (typeof value === 'string') return value.trim() !== ''
  if (Array.isArray(value)) return value.some(isSubstantive)
  if (value && typeof value === 'object') return Object.values(value).some(isSubstantive)
  return value != null
}

const evidenceOf = (result) => (
  isSubstantive(result.evidence)
    ? result.evidence
    : (isSubstantive(result.observations) ? { observations: result.observations } : null)
)

function normalizedResult(result) {
  const { status, reason } = resolveScenarioStatus(result.status)
  if (status === 'pass') return { status, failureKind: null }
  if (status === 'fail') {
    const failureKind = result.failure_kind
    if (!FAILURE_KINDS.has(failureKind)) {
      throw new Error('coverage-contract v3 fail result requires a typed failure_kind')
    }
    return { status, failureKind }
  }
  const failureKind = result.failure_kind
  if (!FAILURE_KINDS.has(failureKind)) {
    const detail = reason ? ` (${reason})` : ''
    throw new Error(`coverage-contract v3 blocked result requires a typed failure_kind${detail}`)
  }
  return { status, failureKind }
}

function appendDerived(events, event, sourceUnitId) {
  return appendUnitEvent(events, {
    ...event,
    ...(TERMINAL.has(event.status) && event.evidence == null
      ? { evidence: { derived_from: sourceUnitId, reason: event.reason } }
      : {}),
  })
}

function activateCanariesWithinBudget(view, events, masterId) {
  const unitById = new Map(view.units.map((unit) => [unit.unit_id, unit]))
  const candidates = activationEventsAfterMasterPass(view, masterId, { withinBudget: true })
  return candidates.reduce((accepted, event) => {
    const unit = unitById.get(event.unit_id)
    if (unit?.canary_kind === 'mandatory') return appendUnitEvent(accepted, event)
    const tentative = appendUnitEvent(accepted, event)
    return computeAmplificationMetrics(view, tentative).realizedAmplification <= AMPLIFICATION_GATES.realizedMax
      ? tentative
      : accepted
  }, events)
}

function appendOwnResult(view, document, unit, result) {
  const { status, failureKind } = normalizedResult(result)
  let events = appendUnitEvent(document.events, {
    unit_id: unit.unit_id,
    status,
    reason: failureKind,
    evidence: evidenceOf(result),
  })
  if (status === 'pass' && unit.role === 'master') {
    events = activateCanariesWithinBudget(view, events, unit.unit_id)
  }
  return { ...document, events }
}

function applyFailurePropagation(view, document, unit, result) {
  const { status, failureKind } = normalizedResult(result)
  if (status === 'fail' || status === 'blocked') {
    const statuses = deriveUnitStatuses(view, document.events)
    const propagated = propagationEventsForFailure(view, statuses, { unit_id: unit.unit_id, failure_kind: failureKind })
    const events = propagated.events.reduce(
      (all, event) => appendDerived(all, event, unit.unit_id),
      document.events,
    )
    return { ...document, events, paused: document.paused || propagated.pauseRun }
  }
  return document
}

export async function loadV3Runtime(runDir, manifest) {
  const view = buildV3ExecutionView(assertV3ManifestIntegrity(manifest))
  const document = await readJson(join(runDir, V3_JOURNAL_FILENAME), { events: [], paused: false })
  return { view, document }
}

export async function ingestV3Results(runDir, runtime) {
  const rows = await Promise.all(runtime.view.units.map(async (unit) => {
    const result = await readJson(unitResultPath(scenarioContainerDir(runDir, unit.unit_id)), null)
    return { unit, result }
  }))
  const initialStatuses = deriveUnitStatuses(runtime.view, runtime.document.events)
  const fresh = rows.filter(({ unit, result }) => result && !TERMINAL.has(initialStatuses.get(unit.unit_id)))
  const recorded = fresh.reduce(
    (document, { unit, result }) => appendOwnResult(runtime.view, document, unit, result),
    runtime.document,
  )
  const document = fresh.reduce(
    (current, { unit, result }) => applyFailurePropagation(runtime.view, current, unit, result),
    recorded,
  )
  await writeJsonAtomic(join(runDir, V3_JOURNAL_FILENAME), document)
  return { ...runtime, document }
}

export async function collectV3FeedbackAttempts(runDir, view) {
  const rows = await Promise.all((view?.units ?? []).map(async (unit) => {
    const result = await readJson(unitResultPath(scenarioContainerDir(runDir, unit.unit_id)), null)
    return Array.isArray(result?.knowledge_feedback_attempts) ? result.knowledge_feedback_attempts : []
  }))
  return rows.flat().reduce((byProbe, attempt) => {
    const probeId = String(attempt?.probe_id ?? '').trim()
    return probeId === ''
      ? byProbe
      : { ...byProbe, [probeId]: [...(byProbe[probeId] ?? []), attempt] }
  }, {})
}

export function syncV3TaskScenarios(scenarios, runtime) {
  const statuses = deriveUnitStatuses(runtime.view, runtime.document.events)
  return (scenarios ?? []).map((scenario) => ({
    ...scenario,
    status: statuses.get(scenario.id) ?? scenario.status,
    testable: statuses.get(scenario.id) === 'pending',
  }))
}

export function runnableV3Scenarios(scenarios, runtime) {
  const statuses = deriveUnitStatuses(runtime.view, runtime.document.events)
  const byId = new Map((scenarios ?? []).map((scenario) => [scenario.id, scenario]))
  return selectRunnableUnits(runtime.view, statuses, { paused: runtime.document.paused })
    .map((unit) => byId.get(unit.unit_id))
    .filter(Boolean)
}

export function stateCompatibleV3Scenarios(scenarios, runtime) {
  if ((scenarios ?? []).length < 2) return scenarios ?? []
  const campaignById = new Map(runtime.view.campaigns.map((campaign) => [campaign.id, campaign]))
  const campaigns = [...new Set(scenarios.map((scenario) => scenario.v3?.campaign_id))]
    .map((id) => campaignById.get(id))
    .filter(Boolean)
  const firstCampaignId = scenarios[0]?.v3?.campaign_id
  const batch = batchStateCompatible(campaigns).find((group) => group.some((campaign) => campaign.id === firstCampaignId)) ?? []
  const allowed = new Set(batch.map((campaign) => campaign.id))
  return scenarios.filter((scenario) => allowed.has(scenario.v3?.campaign_id))
}

export function v3Completion(runtime) {
  const aggregate = aggregateV3Run(runtime.view, runtime.document.events)
  const metrics = computeAmplificationMetrics(runtime.view, runtime.document.events)
  return { aggregate, metrics, gates: checkAmplificationGates(metrics) }
}
