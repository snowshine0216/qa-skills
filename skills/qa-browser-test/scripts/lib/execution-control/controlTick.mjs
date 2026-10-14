import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { auxiliaryIdentity, auxiliaryProposalDigest } from './auxiliaryIdentity.mjs'
import { replayPendingDiagnoses } from './diagnosisReplay.mjs'
import { drainCheckpoints, readControllerEvents } from './controllerRepository.mjs'
import { readCommittedExecutionPolicy } from './policyRepository.mjs'
import { blockerDiagnosisSeeds, evaluateScopedAdmission } from './scopedAdmission.mjs'
import { evaluateControlTickCharter } from '../exploration/charterAdmission.mjs'
import { assertPublishedExplorationAuxiliary } from './auxiliaryWork.mjs'
const ticksPath = (runDir) => join(runDir, 'control', 'ticks.jsonl')
const unitOf = (event) => event.id ?? event.scenario_id ?? event.object_name
const elapsed = (now, then) => Date.parse(now) - Date.parse(then)
async function priorTicks(runDir) {
  const raw = await readFile(ticksPath(runDir), 'utf8').catch((error) => (
    error.code === 'ENOENT' ? '' : Promise.reject(error)
  ))
  return raw.split('\n').filter(Boolean).map(JSON.parse) }
function activeAttempts(events) {
  const active = new Map()
  for (const event of events) {
    const objectLike = event.kind.startsWith('object_')
    const kind = objectLike ? (event.unit_kind === 'auxiliary' ? 'auxiliary' : 'object') : 'scenario'
    const key = `${kind}:${unitOf(event)}:${event.attempt}`
    if (event.kind === 'scenario_start' || event.kind === 'object_start') {
      active.set(key, { kind, unit_id: unitOf(event), generation: event.attempt,
        started_at: event.timestamp ?? null })
    }
    if (event.kind.endsWith('_end') || event.kind.endsWith('_attempt_stalled')) active.delete(key)
  }
  return [...active.values()] }
const attemptDir = (runDir, attempt) => join(runDir, attempt.kind === 'auxiliary' ? 'auxiliary'
  : attempt.kind === 'object' ? 'objects' : 'scenarios', attempt.unit_id,
'attempts', String(attempt.generation))
async function priorDecision(runDir, attempt) {
  const dir = attemptDir(runDir, attempt)
  const response = await readJson(join(dir, 'control_response.json'), null)
  if (!response) return null
  const ack = await readJson(join(dir, 'control_acks', `${response.decision_sequence}.json`), null)
    ?? await readJson(join(dir, 'control_ack.json'), null)
  const acknowledged = ack?.generation === attempt.generation
    && ack.decision_id === response.decision_id
    && ack.decision_sequence === response.decision_sequence
  return { response, acknowledged } }
async function missingPriorAcks(runDir, attempts, ticks) {
  const rows = await Promise.all(attempts.map(async (attempt) => ({
    attempt, prior: await priorDecision(runDir, attempt),
  })))
  return rows.filter(({ prior }) => prior && !prior.acknowledged && (ticks.length > 0
    || ticks.some((tick) => tick.decisions?.some((decision) => (
      decision.decision_id === prior.response.decision_id
  ))))).map(({ attempt }) => ({ kind: attempt.kind, unit_id: attempt.unit_id,
    generation: attempt.generation, reason: 'control_ack_missing' })) }
function observationTimes(events, attempt) {
  const matching = events.filter((event) => event.unit_id === attempt.unit_id
    && event.generation === attempt.generation)
  const latest = matching.at(-1)?.observed_at ?? attempt.started_at
  const meaningful = [...matching].reverse()
    .find((event) => event.observation_kind !== 'heartbeat')?.observed_at ?? attempt.started_at
  return { latest, meaningful } }
function liveness(attempts, events, observedAt) {
  const rows = attempts.map((attempt) => ({ ...attempt, ...observationTimes(events, attempt) }))
  return {
    warnings: rows.filter((row) => row.latest && elapsed(observedAt, row.latest) >= 5 * 60_000)
      .map((row) => ({ kind: row.kind, unit_id: row.unit_id, generation: row.generation,
        reason: 'child_liveness_stale', last_observed_at: row.latest })),
    stalled: new Set(rows.filter((row) => row.meaningful
      && elapsed(observedAt, row.meaningful) >= 10 * 60_000).map((row) => row.unit_id)),
  } }
function auxiliaryEnvelope({ runId, subtype, scope, resetEpoch, parentIds, body,
  leaseRequirements, reason }) {
  const base = { schema_version: 'qbt-auxiliary/v1', run_id: runId, subtype, scope,
    reset_epoch: resetEpoch, parent_planned_ids: parentIds, body,
    budgets: { max_active_seconds: 300, max_attempts: 2 },
    lease_requirements: leaseRequirements ?? {}, reason }
  const proposalDigest = auxiliaryProposalDigest(base)
  return { request_id: `control-${sha256Bytes(canonicalLeanJson({ ...base,
    proposal_digest: proposalDigest })).slice(0, 24)}`, ...base, proposal_digest: proposalDigest } }
function activeAuxiliaryIds(events) {
  const active = new Set()
  for (const event of events) {
    if (event.kind === 'object_start' && event.unit_kind === 'auxiliary') active.add(event.object_name)
    if ((event.kind === 'object_end' || event.kind === 'object_attempt_stalled')
        && event.unit_kind === 'auxiliary') active.delete(event.object_name)
  }
  return active }
function readinessRequests(committed, runId, controllerEvents, runtimeEvents) {
  const grouped = new Map()
  for (const binding of committed.bindings.bindings) {
    for (const requirement of (binding.requires ?? []).filter((entry) => entry.readiness_probe)) {
      const key = canonicalLeanJson({ prerequisite_id: requirement.prerequisite_id,
        scope: requirement.scope, reset_epoch: requirement.reset_epoch ?? 'initial' })
      const current = grouped.get(key) ?? { requirement, parentIds: [] }
      grouped.set(key, { ...current, parentIds: [...current.parentIds, binding.unit_id] })
    }
  }
  const active = activeAuxiliaryIds(runtimeEvents)
  return [...grouped.values()].flatMap(({ requirement, parentIds }) => {
    const resetEpoch = requirement.reset_epoch ?? 'initial'
    const settled = controllerEvents.some((event) => event.prerequisite_id === requirement.prerequisite_id
      && event.reset_epoch === resetEpoch && canonicalLeanJson(event.scope) === canonicalLeanJson(requirement.scope)
      && event.policy_fingerprint === committed.policy.manifest_digest
      && (event.type === 'prerequisite_ready' || event.type === 'prerequisite_readiness_failed'))
    const request = auxiliaryEnvelope({ runId, subtype: 'readiness', scope: requirement.scope,
      resetEpoch, parentIds: [...parentIds].sort(), body: requirement.readiness_probe,
      leaseRequirements: requirement.lease_requirements, reason: 'prerequisite_unverified' })
    return settled || active.has(auxiliaryIdentity(request)) ? [] : [request]
  }) }
function readinessDiagnosisRequests(committed, runId, events) {
  return events.filter((event) => event.type === 'prerequisite_readiness_failed')
    .filter((event) => event.policy_fingerprint === committed.policy.manifest_digest)
    .map((event) => ({ ...auxiliaryEnvelope({ runId, subtype: 'diagnosis', scope: event.scope,
      resetEpoch: event.reset_epoch, parentIds: committed.bindings.bindings
        .filter((binding) => (binding.requires ?? []).some((requirement) => (
          requirement.prerequisite_id === event.prerequisite_id
          && canonicalLeanJson(requirement.scope) === canonicalLeanJson(event.scope)
        ))).map((binding) => binding.unit_id).sort(),
      body: { steps: ['Diagnose failed readiness prerequisite'], oracle: { kind: 'cause_classification', expected: 'evidence_backed' },
        required_evidence: [], reset_recipe: [] }, reason: 'readiness_failed' }), prerequisite_id: event.prerequisite_id })) }
function diagnosisRequests(committed, runId, attempts, stalled) {
  return attempts.filter((attempt) => stalled.has(attempt.unit_id)).map((attempt) => {
    const binding = committed.bindings.bindings.find((entry) => entry.unit_id === attempt.unit_id)
    const requirement = binding?.requires?.[0]
    const scope = requirement?.scope ?? { environment_build: `opaque:${runId}`, surface: 'unknown',
      capability_id: `unit:${attempt.unit_id}`, access_scope: `opaque:${runId}` }
    return auxiliaryEnvelope({ runId, subtype: 'diagnosis', scope,
      resetEpoch: requirement?.reset_epoch ?? `attempt-${attempt.generation}`,
      parentIds: [attempt.unit_id], body: { steps: ['Diagnose stalled meaningful progress'],
        oracle: { kind: 'meaningful_progress', expected: true }, required_evidence: [], reset_recipe: [] },
    leaseRequirements: requirement?.lease_requirements, reason: 'meaningful_progress_stalled' })
  }) }
async function decisionBindings(runDir, attempt, committed) {
  const direct = committed.bindings.bindings.find((item) => item.unit_id === attempt.unit_id)
  if (attempt.kind !== 'auxiliary') return { bindings: direct ? [direct] : [], invalid: false }; let manifest, pointer
  try { [manifest, pointer] = await Promise.all([readJson(join(runDir, 'auxiliary',
    attempt.unit_id, 'manifest.json'), null), readJson(join(runDir, 'exploration',
    'commits', `${attempt.unit_id}.json`), null)]) } catch { return { bindings: [], invalid: true } }
  const exploration = pointer !== null || manifest?.subtype === 'exploration'; if (!exploration) return { bindings: direct ? [direct] : [], invalid: false }; if (manifest?.subtype !== 'exploration') return { bindings: [], invalid: true }
  try {
    const published = await assertPublishedExplorationAuxiliary(runDir, manifest); const bindings = published.auxiliary.parent_planned_ids.map((id) => committed.bindings.bindings.find(
      (item) => item.unit_id === id))
    return { bindings: bindings.filter(Boolean), invalid: bindings.some((item) => !item) }
  } catch { return { bindings: [], invalid: true } } }
async function publishDecisions(runDir, attempts, committed, events, stalled) {
  if (!committed) return []
  return Promise.all(attempts.map(async (attempt) => {
    const authority = await decisionBindings(runDir, attempt, committed)
    const held = authority.invalid || evaluateScopedAdmission({ units: authority.bindings.map(
      (binding) => ({ id: binding.unit_id, requires: binding.requires })),
    events, policyMode: committed.policy.mode,
    policyFingerprint: committed.policy.manifest_digest }).held.length > 0
    const prior = await priorDecision(runDir, attempt)
    const sequence = (prior?.response.decision_sequence ?? 0) + 1
    const decision = held ? 'stop_safe' : stalled.has(attempt.unit_id) ? 'await' : 'continue'
    const reason = held ? (authority.invalid ? 'authority_invalid' : 'prerequisite_held')
      : stalled.has(attempt.unit_id) ? 'meaningful_progress_stalled' : 'admission_clear'
    const response = { schema_version: 'qbt-control-response/v1', generation: attempt.generation,
      decision_sequence: sequence, decision_id: `tick-${sequence}-${attempt.unit_id}`,
      decision, reason, evidence_cursor: events.length }
    const dir = attemptDir(runDir, attempt)
    await writeJsonAtomic(join(dir, 'control_responses', `${sequence}.json`), response)
    await writeJsonAtomic(join(dir, 'control_response.json'), response)
    return { ...attempt, ...response }
  })) }
export async function runControlTick({ runDir, observedAt = new Date().toISOString(),
  explorationDecision = null, publishCharter, dispatchAdvanceClaim, listExplorationRequests } = {}) {
  const drained = await drainCheckpoints(runDir)
  const [ticks, runtimeEvents, controllerEvents, committed, run] = await Promise.all([
    priorTicks(runDir), readEvents(runDir), readControllerEvents(runDir),
    readCommittedExecutionPolicy(runDir), readJson(join(runDir, 'run.json'), null),
  ])
  const active = activeAttempts(runtimeEvents)
  const live = liveness(active, controllerEvents, observedAt)
  const terminationRequired = await missingPriorAcks(runDir, active, ticks)
  const decisions = await publishDecisions(runDir, active, committed, controllerEvents, live.stalled)
  const runId = run?.run_id ?? committed?.policy.run_id
  const readiness = committed ? readinessRequests(committed, runId, controllerEvents, runtimeEvents) : []
  const diagnoses = committed ? [...diagnosisRequests(committed, runId, active, live.stalled),
    ...readinessDiagnosisRequests(committed, runId, controllerEvents),
    ...blockerDiagnosisSeeds(committed.bindings.bindings, controllerEvents,
      committed.policy.manifest_digest).map((blocker) => auxiliaryEnvelope({ runId,
      subtype: 'diagnosis', scope: blocker.scope, resetEpoch: blocker.reset_epoch,
      parentIds: blocker.parent_planned_ids, body: { steps: ['Diagnose uncertain prerequisite cause'],
        oracle: { kind: 'cause_classification', expected: 'evidence_backed' },
        required_evidence: [], reset_recipe: [] }, reason: 'uncertain_blocker' }))] : []
  const auxiliaryRequests = [...readiness, ...await replayPendingDiagnoses({
    runDir, requests: diagnoses, ticks, runtimeEvents, committed, controllerEvents })]
  const explorationDecisionResult = await evaluateControlTickCharter({ runDir, decision:
    explorationDecision, committed, controllerEvents, active, publishCharter, dispatchAdvanceClaim })
  const explorationRequests = await listExplorationRequests?.() ?? []
  const tick = { schema_version: 'qbt-control-tick/v1', observed_at: observedAt,
    event_cursor: drained.receipt.event_cursor, active, decisions,
    termination_required: terminationRequired, liveness_warnings: live.warnings,
    auxiliary_requests: [...auxiliaryRequests, ...explorationRequests],
    ...(explorationDecisionResult ? { exploration_decision: explorationDecisionResult } : {}) }
  await mkdir(dirname(ticksPath(runDir)), { recursive: true })
  await appendFile(ticksPath(runDir), canonicalLeanJson(tick), 'utf8')
  return tick }
