import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { unitResultPath, unitMetaPath, scenarioContainerDir } from '../unit-commit/unitContainer.mjs'
import { buildV3ExecutionView } from './executionContractV3.mjs'
import { assertV3ManifestIntegrity } from './v3ManifestIntegrity.mjs'
import { appendUnitEvent, journaledAttempt } from './checkJournal.mjs'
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
import { waivedGateIds } from './gateWaiver.mjs'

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

// A derived event is recorded at attempt 0 — it is not an execution attempt of the
// unit it lands on, so the unit's own later result (attempt >= 1) supersedes it and
// ingestV3Results will re-ingest. That is what makes a falsely-propagated block
// self-correcting instead of permanent.
function appendDerived(events, event, sourceUnitId) {
  return appendUnitEvent(events, {
    ...event,
    attempt: 0,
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

function applyFailurePropagation(view, document, unit, result) {
  const { status, failureKind } = normalizedResult(result)
  if (status === 'fail' || status === 'blocked') {
    const statuses = deriveUnitStatuses(view, document.events)
    const propagated = propagationEventsForFailure(view, statuses, {
      unit_id: unit.unit_id,
      failure_kind: failureKind,
      // Opt-in escape hatch: a result may declare `fixture_block_scope: "global"` to
      // fan a fixture failure out across every surface, as the scheduler did
      // unconditionally before Phase 1a. Absent means surface-scoped.
      fixture_block_scope: result.fixture_block_scope,
    })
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
    return { unit, result, attempt: result ? await onDiskAttempt(unitDir) : 1 }
  }))
  const initialStatuses = deriveUnitStatuses(runtime.view, runtime.document.events)
  const fresh = rows.filter(({ unit, result, attempt }) => result && (
    !TERMINAL.has(initialStatuses.get(unit.unit_id))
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

// `waiverDocument` is the parsed coverage_v3_gate_waiver.json (read at the I/O boundary by
// the caller, so this stays pure). Absent/empty means no waiver, which is today's behavior
// exactly. A waived gate does not fail the run, but it is never silent: it comes back in
// `gates.waived` and the caller records the full attributed entries in the metrics artifact.
export function v3Completion(runtime, waiverDocument) {
  const aggregate = aggregateV3Run(runtime.view, runtime.document.events)
  const metrics = computeAmplificationMetrics(runtime.view, runtime.document.events)
  return { aggregate, metrics, gates: checkAmplificationGates(metrics, waivedGateIds(waiverDocument)) }
}

// Pure: the attributed waiver entries that actually waived a real violation — what belongs
// in coverage_v3_metrics.json. A waiver for a gate that did not violate is not reported,
// because nothing was waived.
export function appliedGateWaivers(waiverDocument, gates) {
  const waived = new Set(gates?.waived ?? [])
  return (waiverDocument?.waivers ?? []).filter((entry) => waived.has(entry?.gate))
}
