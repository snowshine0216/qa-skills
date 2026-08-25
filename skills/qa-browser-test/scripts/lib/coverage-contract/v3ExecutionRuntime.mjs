import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { unitResultPath, unitMetaPath, scenarioContainerDir } from '../unit-commit/unitContainer.mjs'
import { buildV3ExecutionView } from './executionContractV3.mjs'
import { assertV3ManifestIntegrity } from './v3ManifestIntegrity.mjs'
import { appendUnitEvent, journaledAttempt, V3_SCHEDULING_TERMINAL } from './checkJournal.mjs'
import { deriveUnitStatuses, aggregateV3Run } from './statusAggregate.mjs'
import {
  activationEventsAfterMasterPass,
  batchStateCompatible,
  selectRunnableUnits,
} from './campaignScheduler.mjs'
import {
  AMPLIFICATION_GATES,
  computeAmplificationMetrics,
  checkAmplificationGates,
} from './amplificationMetrics.mjs'
import { normalizedResult, applyFailurePropagation } from './failureConsequences.mjs'
import { waivedGateIds } from './gateWaiver.mjs'
import { eventsForView } from './scopedJournal.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { filterCurrentGenerationResults } from '../unit-commit/currentGenerationFence.mjs'

export const V3_JOURNAL_FILENAME = 'coverage_v3_unit_journal.json'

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

function activateCanariesWithinBudget(view, events, masterId) {
  const unitById = new Map(view.units.map((unit) => [unit.unit_id, unit]))
  const candidates = activationEventsAfterMasterPass(view, masterId, { withinBudget: true })
  return candidates.reduce((accepted, event) => {
    const unit = unitById.get(event.unit_id)
    if (unit?.canary_kind === 'mandatory') return appendUnitEvent(accepted, event)
    const tentative = appendUnitEvent(accepted, event)
    return computeAmplificationMetrics(view, eventsForView(view, tentative)).realizedAmplification <= AMPLIFICATION_GATES.realizedMax
      ? tentative
      : accepted
  }, events)
}

function appendOwnResult(view, document, unit, result, attempt) {
  const { status, failureKind } = normalizedResult(result)
  let events = appendUnitEvent(document.events, {
    unit_id: unit.unit_id,
    status,
    reason: failureKind,
    attempt,
    evidence: evidenceOf(result),
  })
  if (status === 'pass' && unit.role === 'master') {
    events = activateCanariesWithinBudget(view, events, unit.unit_id)
  }
  return { ...document, events }
}

export async function loadV3Runtime(runDir, manifest) {
  const view = buildV3ExecutionView(assertV3ManifestIntegrity(manifest))
  const document = await readJson(join(runDir, V3_JOURNAL_FILENAME), { events: [], paused: false })
  return { view, document }
}

// The attempt a unit's on-disk artifacts claim. meta.json is written by the unit-commit
// boundary (atomicUnitCommit) and is the authoritative per-unit attempt counter; a unit
// whose meta.json predates that field, or has none at all, counts as attempt 1.
async function onDiskAttempt(unitDir) {
  const meta = await readJson(unitMetaPath(unitDir), null)
  return Number.isInteger(meta?.attempt) ? meta.attempt : 1
}

// A unit is re-ingested when its on-disk attempt EXCEEDS the attempt its latest journal
// event claims. Before Phase 1b the gate was "not already terminal", which meant a
// corrected executor could write a new result.json, bump the attempt and run write-meta —
// all exiting 0 — and the correction never reached the journal; the only remedy was to
// hand-edit coverage_v3_unit_journal.json. The journal is append-only last-event-wins, so
// a corrective event was always legal; only this gate was wrong.
//
// Equal or lower attempt is a no-op, which keeps an ordinary resume idempotent and makes a
// stale restored copy of result.json unable to overwrite newer journaled truth.
function supersedes(document, unitId, attempt) {
  return attempt > journaledAttempt(document.events, unitId)
}

export async function ingestV3Results(runDir, runtime, { reingestUnitIds = [] } = {}) {
  const forced = new Set(reingestUnitIds)
  const rows = await Promise.all(runtime.view.units.map(async (unit) => {
    const unitDir = scenarioContainerDir(runDir, unit.unit_id)
    const result = await readJson(unitResultPath(unitDir), null)
    return { id: unit.unit_id, unit, result, attempt: result ? await onDiskAttempt(unitDir) : 1 }
  }))
  const events = await readEvents(runDir)
  const admittedRows = await filterCurrentGenerationResults({
    kind: 'scenario', results: rows.filter(({ result }) => result), events,
  })
  const initialStatuses = deriveUnitStatuses(runtime.view, eventsForView(runtime.view, runtime.document.events))
  const fresh = admittedRows.filter(({ unit, attempt }) => (
    !V3_SCHEDULING_TERMINAL.has(initialStatuses.get(unit.unit_id))
    || forced.has(unit.unit_id)
    || supersedes(runtime.document, unit.unit_id, attempt)
  ))
  const recorded = fresh.reduce(
    (document, { unit, result, attempt }) => appendOwnResult(runtime.view, document, unit, result, attempt),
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
    return { id: unit.unit_id, result }
  }))
  const events = await readEvents(runDir)
  const admittedRows = await filterCurrentGenerationResults({
    kind: 'scenario', results: rows.filter(({ result }) => result), events,
  })
  const attempts = admittedRows.flatMap(({ result }) => (
    Array.isArray(result.knowledge_feedback_attempts) ? result.knowledge_feedback_attempts : []
  ))
  return attempts.reduce((byProbe, attempt) => {
    const probeId = String(attempt?.probe_id ?? '').trim()
    return probeId === ''
      ? byProbe
      : { ...byProbe, [probeId]: [...(byProbe[probeId] ?? []), attempt] }
  }, {})
}

export function syncV3TaskScenarios(scenarios, runtime) {
  const statuses = deriveUnitStatuses(runtime.view, eventsForView(runtime.view, runtime.document.events))
  return (scenarios ?? []).map((scenario) => ({
    ...scenario,
    status: statuses.get(scenario.id) ?? scenario.status,
    testable: statuses.get(scenario.id) === 'pending',
  }))
}

export function runnableV3Scenarios(scenarios, runtime) {
  const statuses = deriveUnitStatuses(runtime.view, eventsForView(runtime.view, runtime.document.events))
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

// `waiverDocument` is the parsed coverage_v3_gate_waiver.json (read at the I/O boundary by
// the caller, so this stays pure). Absent/empty means no waiver, which is today's behavior
// exactly. A waived gate does not fail the run, but it is never silent: it comes back in
// `gates.waived` and the caller records the full attributed entries in the metrics artifact.
export function v3Completion(runtime, waiverDocument) {
  const events = eventsForView(runtime.view, runtime.document.events)
  const aggregate = aggregateV3Run(runtime.view, events)
  const metrics = computeAmplificationMetrics(runtime.view, events)
  return { aggregate, metrics, gates: checkAmplificationGates(metrics, waivedGateIds(waiverDocument)) }
}

// Pure: the attributed waiver entries that actually waived a real violation — what belongs
// in coverage_v3_metrics.json. A waiver for a gate that did not violate is not reported,
// because nothing was waived.
export function appliedGateWaivers(waiverDocument, gates) {
  const waived = new Set(gates?.waived ?? [])
  return (waiverDocument?.waivers ?? []).filter((entry) => waived.has(entry?.gate))
}
