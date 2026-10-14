import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { planExplorationReservation } from '../run-reporting/usageTiming.mjs'
import { readControllerEvents } from '../execution-control/controllerRepository.mjs'
import { assertExplorationAdmission } from './admissionControl.mjs'
import { selectNextExperiment, validateCharter } from './charters.mjs'
import { explorationObservationDigest } from './charterDecisionEvidence.mjs'
import { parentPrerequisiteHeld, readCharterPointers, readDurableCharter, readDurableExplorationBudget, readDurableRequiredWork } from './charterRepository.mjs'
import { countActiveExploration, parentDecisionFailureDisposition } from './publicationAdmission.mjs'
import { appendParentDecisionHeldAttempt, listPendingParentDecisions, writeParentDecisionReceipt } from './parentDecisionRepository.mjs'
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const blocked = (reason, detail = null) => Object.freeze({ state: 'blocked', reason, ...(detail ? { detail } : {}) }), runnableRequired = (rows) => (rows ?? []).some((row) => row?.runnable === true && ['P0', 'P1'].includes(row.priority))
const withoutFrozenIdentity = (charter) => {
  const { charter_id: _charterId, proposal_digest: _proposalDigest, source_fingerprint: _sourceFingerprint, generation: _generation, ...proposal } = charter
  return proposal }
const decisionProof = ({ decision_id: _decisionId, sequence: _sequence, rationale: _rationale, ...proof }) => proof
function followupCharter(charter, decision) {
  const { next_depth: depth, next_followup_count: followupCount } = decision.proposal
  const lineage = { ...structuredClone(charter.lineage), parent_charter_id: charter.charter_id, depth, followup_count: followupCount }
  return { ...structuredClone(withoutFrozenIdentity(charter)), depth, followup_count: followupCount, lineage }
}
export async function evaluateCharterAdmission(input) {
  const validation = validateCharter(input.charter, input.authority)
  if (!validation.valid) return blocked('charter_invalid', validation.errors)
  let control
  try { control = await assertExplorationAdmission(input.runDir, input.policyDigest) }
  catch (error) { return blocked('policy_admission', error.code ?? error.message) }
  if (input.prerequisiteHeld === true) return blocked('prerequisite_held')
  if (!same(input.currentLease, input.charter.fixture_lease)) return blocked('lease_mismatch')
  if ((input.activeExplorationCount ?? 0) > 0) return blocked('active_exploration')
  if (!Array.isArray(input.requiredWork)) return blocked('required_priority_unknown')
  if (runnableRequired(input.requiredWork)) return blocked('required_priority')
  if (![input.plannedActiveSeconds, input.spentSeconds, input.outstandingReservedSeconds].every((value) => Number.isFinite(value) && value >= 0)) return blocked('budget_unavailable')
  const budget = planExplorationReservation({ plannedActiveSeconds: input.plannedActiveSeconds,
    spentSeconds: input.spentSeconds, outstandingReservedSeconds: input.outstandingReservedSeconds, overallRemainingSeconds: input.overallRemainingSeconds ?? null })
  if (!budget.admitted) return blocked('budget_exhausted', budget.reason)
  const decision = selectNextExperiment(input)
  if (decision.state !== 'proposed') return Object.freeze(decision)
  const charter = followupCharter(input.charter, decision)
  const decisionId = `charter-${sha256Bytes(canonicalLeanJson({ seed_id: charter.lineage.seed_id, parent_charter_id: charter.lineage.parent_charter_id,
    observation: decision.proposal.observation, action: decision.proposal.action })).slice(0, 24)}`
  return Object.freeze({ state: 'proposed', reason: decision.reason, decision_id: decisionId,
    next_action: decision.proposal.action, budget, admission_epoch: control.epoch,
    publication: { charter, parentPlannedIds: [...input.parentPlannedIds], leaseRequirements: structuredClone(input.leaseRequirements ?? {}),
      resolvedLeaseAuthority: { fixtureLease: structuredClone(input.currentLease), leaseRequirements: structuredClone(input.leaseRequirements ?? {}) }, next_action: structuredClone(decision.proposal.action), decision_id: decisionId } })
}
const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
async function durableDecisionEvidence(runDir, decision, committed, controllerEvents) {
  const charterId = decision?.prior_charter_id ?? decision?.charter_id ?? decision?.charter?.charter_id
  const frozen = await readDurableCharter(runDir, charterId, committed, { requireLiveLease: false })
  if (!frozen) return null
  const checkpointReceipt = await readJson(join(runDir, 'auxiliary', charterId, 'attempts', String(
    frozen.charter.generation), 'checkpoint_receipt.json'), null)
  const cursor = checkpointReceipt?.event_cursor, highest = checkpointReceipt?.highest_contiguous_sequence
  const rejected = checkpointReceipt?.rejected_sequences
  if (checkpointReceipt?.schema_version !== 'qbt-checkpoint-receipt/v1' || checkpointReceipt.generation !== frozen.charter.generation
      || !Number.isSafeInteger(cursor) || cursor < 1 || cursor > controllerEvents.length
      || !Number.isSafeInteger(highest) || highest < 1 || !Array.isArray(rejected)
      || rejected.some((row) => Number.isInteger(row?.sequence) && row.sequence <= highest)) return null
  const candidates = controllerEvents.slice(0, cursor).filter((row) => row.type === 'checkpoint' && row.unit_id === charterId
    && row.generation === frozen.charter.generation && Number.isSafeInteger(row.sequence) && row.sequence >= 1 && row.sequence <= highest)
  const bound = candidates.filter((row) => row.run_id === frozen.charter.run_id && row.source_fingerprint === frozen.charter.source_fingerprint && same(row.scope, frozen.charter.scope))
  const observations = bound.filter((row) => {
    const { type: _type, identity: _identity, checkpoint_digest: checkpointDigest, ...checkpoint } = row
    return /^[a-f0-9]{64}$/.test(checkpointDigest ?? '') && checkpointDigest === digestOf(checkpoint)
  })
  const accepted = bound.length === observations.length && observations.length === highest
    && new Set(observations.map((row) => row.sequence)).size === highest
  if (!accepted) return null
  const ordered = observations.toSorted((left, right) => left.sequence - right.sequence)
  const observation = decision.checkpoint_digest ? ordered.find((row) => (
    row.checkpoint_digest === decision.checkpoint_digest)) : ordered.at(-1)
  if (!observation?.status) return null
  const history = ordered.filter((row) => row.sequence < observation.sequence)
  const trusted = [...history, observation]
  return { charter: frozen.charter, authority: frozen.authority, observation, history,
    applicability: observation.applicability, known_absence: observation.known_absence,
    positive_control: history.findLast((row) => row.positive_control === true),
    trusted_observation_digests: trusted.map((row) => explorationObservationDigest(row, frozen.charter)),
    parentPlannedIds: [...frozen.auxiliary.parent_planned_ids], currentLease: frozen.auxiliary.body.fixture_lease,
    leaseRequirements: frozen.auxiliary.lease_requirements }
}
export async function durableDecisionInput(runDir, decision, committed, controllerEvents,
  { readRequiredWork = readDurableRequiredWork } = {}) {
  const [evidence, budget, requiredWork] = await Promise.all([durableDecisionEvidence(runDir, decision,
    committed, controllerEvents), readDurableExplorationBudget(runDir), readRequiredWork(runDir)])
  return evidence && budget ? { ...evidence, requiredWork, ...budget,
    prerequisiteHeld: parentPrerequisiteHeld(committed, { parentPlannedIds: evidence.parentPlannedIds }, controllerEvents) } : null
}
export async function deriveDurableFollowup(runDir, decision, committed, controllerEvents = null) {
  const current = await durableDecisionEvidence(runDir, decision, committed, controllerEvents ?? await readControllerEvents(runDir))
  if (!current) return null
  const selected = selectNextExperiment(current)
  return selected.state === 'proposed' ? { charter: followupCharter(current.charter, selected),
    next_action: selected.proposal.action, reason: selected.reason } : null
}
async function recordPublishedDecision(input, publication) {
  const { decision } = input
  const pointerDigest = digestOf(publication.pointer)
  const reservationDigest = publication.pointer?.reservation_identity?.reservation_digest
  await writeParentDecisionReceipt(input.runDir, { decision_id: decision.decision_id, sequence: decision.sequence, disposition: 'published',
    authority_digest: digestOf({ decision_id: decision.decision_id, policy_digest: decision.policy_digest, pointer_digest: pointerDigest }),
    aux_id: publication.aux_id, generation: publication.generation,
    pointer_digest: pointerDigest, reservation_digest: reservationDigest })
  return Object.freeze({ state: 'admitted', decision_id: decision.decision_id,
    reason: decision.kind === 'seed' ? 'parent_seed' : 'parent_followup',
    publication_receipt: publication })
}
async function publishSeedDecision(input) {
  const { decision } = input
  const publication = await input.publishCharter({ runDir: input.runDir, charter: decision.charter,
    parentPlannedIds: [...decision.parent_planned_ids],
    leaseAssignmentDigest: decision.lease_assignment_digest,
    parentDecision: decision, dispatchAdvanceClaim: input.dispatchAdvanceClaim })
  return recordPublishedDecision(input, publication)
}
async function repairCommittedFollowup(input) {
  const { runDir, decision, committed, controllerEvents, publishCharter,
    dispatchAdvanceClaim } = input
  if (decision.kind !== 'followup' || typeof publishCharter !== 'function') return null
  const derived = await deriveDurableFollowup(runDir, decision, committed, controllerEvents)
  if (!derived) return blocked('durable_authority_unavailable')
  const pointers = await readCharterPointers(runDir)
  const exactNew = pointers.some((pointer) => pointer?.parent_decision_id === decision.decision_id)
  const legacy = (await Promise.all(pointers.filter((pointer) => pointer?.parent_decision_id === undefined).map((pointer) => readDurableCharter(
    runDir, pointer.aux_id, committed, { requireLiveLease: false })))).filter((durable) => durable
      && same(withoutFrozenIdentity(durable.charter), derived.charter) && same(durable.auxiliary.parent_planned_ids, decision.parent_planned_ids)
      && durable.auxiliary.body.lease_assignment_digest === decision.lease_assignment_digest)
  const proof = canonicalLeanJson(decisionProof(decision))
  const matching = (await listPendingParentDecisions(runDir)).filter((row) => (
    canonicalLeanJson(decisionProof(row)) === proof))
  const exactLegacy = legacy.length === 1 && matching.length === 1
    && matching[0].decision_id === decision.decision_id
  if (!exactNew && !exactLegacy) return null
  const publication = await publishCharter({ runDir, charter: derived.charter,
    parentPlannedIds: [...decision.parent_planned_ids], next_action: derived.next_action,
    leaseAssignmentDigest: decision.lease_assignment_digest, parentDecision: decision,
    dispatchAdvanceClaim })
  return recordPublishedDecision(input, publication)
}
async function evaluateOne(input) {
  const { runDir, decision, committed, controllerEvents, active, publishCharter,
    dispatchAdvanceClaim } = input
  if (!committed) return blocked('policy_admission', 'POLICY_UNAVAILABLE')
  if (decision.kind === 'seed' && typeof publishCharter === 'function') return publishSeedDecision(
    { runDir, decision, publishCharter, dispatchAdvanceClaim })
  const repaired = await repairCommittedFollowup(input)
  if (repaired) return repaired
  const current = await durableDecisionInput(runDir, decision, committed, controllerEvents,
    { readRequiredWork: input.readDurableRequiredWork })
  if (!current) return blocked('durable_authority_unavailable')
  const evaluated = await evaluateCharterAdmission({ ...current, runDir,
    policyDigest: committed.pointer.policy_digest,
    activeExplorationCount: await countActiveExploration(runDir, active, committed) })
  if (evaluated.state !== 'proposed' || typeof publishCharter !== 'function') return evaluated
  const decisionError = evaluated.next_action?.id !== decision.selected_action_id ? 'EXPLORATION_PARENT_DECISION_ACTION_INVALID'
    : evaluated.reason !== decision.rationale ? 'EXPLORATION_PARENT_DECISION_RATIONALE_INVALID' : null
  if (decision.kind === 'followup' && decisionError) throw Object.assign(
    new Error(decisionError), { code: decisionError })
  const publication = await publishCharter({ ...evaluated.publication, runDir,
    leaseAssignmentDigest: decision.lease_assignment_digest,
    parentDecision: decision, dispatchAdvanceClaim })
  return decision.kind === 'followup' ? recordPublishedDecision(input, publication)
    : Object.freeze({ ...evaluated, state: 'admitted', publication_receipt: publication })
}
const authorityDigest = (decision, reason, cursor) => digestOf({
  decision_id: decision.decision_id, policy_digest: decision.policy_digest, reason, cursor })
async function evaluateQueued(input, decision) {
  try {
    const result = await evaluateOne({ ...input, decision })
    if (result.state !== 'blocked') return result
    throw Object.assign(new Error(result.reason), { code: result.reason })
  } catch (error) {
    const reason = error.code ?? error.message, cursor = input.controllerEvents.length
    const record = { decision_id: decision.decision_id, sequence: decision.sequence,
      authority_digest: authorityDigest(decision, reason, cursor), reason }
    const disposition = parentDecisionFailureDisposition(reason)
    if (disposition === 'held') { await appendParentDecisionHeldAttempt(input.runDir,
      { ...record, authority_cursor: cursor })
      return blocked(reason)
    }
    if (disposition === 'throw') throw error
    await writeParentDecisionReceipt(input.runDir, { ...record, disposition: 'rejected' })
    return Object.freeze({ state: 'rejected', reason,
      decision_id: decision.decision_id })
  }
}
export async function evaluateControlTickCharter(input) {
  if (input.decision && !input.decision.kind) return evaluateOne(input)
  const decisions = input.decision ? [input.decision]
    : await listPendingParentDecisions(input.runDir)
  let last = null
  for (const decision of decisions) {
    const result = await evaluateQueued(input, decision)
    if (result.state === 'admitted') return result
    last = result
  }
  return last
}
