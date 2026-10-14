import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { auxiliaryProposalDigest } from '../execution-control/auxiliaryIdentity.mjs'
import { validateExplorationAuxiliaryWork } from '../execution-control/auxiliaryWork.mjs'
import { readCommittedExecutionPolicy, validatePolicyAuthority } from '../execution-control/policyRepository.mjs'
import { drainCheckpoints } from '../execution-control/controllerRepository.mjs'
import { reserveActionBudget as defaultReserveActionBudget, readActionBudget as defaultReadActionBudget, voidUncommittedActionBudget as defaultVoidActionBudget } from './actionBudget.mjs'
import { validateReservationBudgetSource } from './budgetSource.mjs'
import { validateCharter } from './charters.mjs'
import { assertParentDecisionSources, readParentDecisionRows } from './parentDecisionRepository.mjs'
import { assertPublicationAdmission, resolvePublicationLeaseAuthority } from './publicationAdmission.mjs'
import { deriveDurableFollowup } from './charterAdmission.mjs'
import { charterDigest, charterPaths, prepareCharterArtifacts, publishCharterPointer, readCharterPointer, readCharterPointers, readDurableCharter, repairCharterProjections, resolvePublicationAuthority } from './charterRepository.mjs'
const DIGEST_RE = /^[a-f0-9]{64}$/, fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code }), identityFields = ['charter_id', 'proposal_digest', 'source_fingerprint', 'generation']
function assertParentProposal(proposal) {
  if (!proposal || identityFields.some((key) => proposal[key] !== undefined)) throw fail('EXPLORATION_PROPOSAL_IDENTITY_INVALID', 'proposal cannot grant itself frozen identity')
  if (!Array.isArray(proposal.parent_requirement_ids) || !Array.isArray(proposal.prerequisite_ids)) throw fail('EXPLORATION_PROPOSAL_INVALID', 'parent requirements and prerequisites are required')
}
function auxiliaryBody(charter, authority) {
  return {
    oracle: structuredClone(charter.oracle), risk: structuredClone(charter.risk),
    hypothesis: structuredClone(charter.hypothesis), alternatives: structuredClone(charter.alternatives),
    reset_recipe: structuredClone(charter.reset_recipe), allowed_actions: structuredClone(charter.allowed_actions),
    budget: structuredClone(charter.budget), stop_conditions: structuredClone(charter.stop_conditions),
    expected_evidence: structuredClone(charter.expected_evidence), depth: charter.depth,
    followup_count: charter.followup_count, base_plan_digest: charter.base_plan_digest,
    base_manifest_digest: charter.base_manifest_digest, parent_requirement_ids: structuredClone(charter.parent_requirement_ids),
    prerequisite_ids: structuredClone(authority.prerequisiteIds),
    risk_source: { ref: charter.risk.source_ref, sha256: charter.risk.source_sha256 },
    fixture_lease: structuredClone(authority.fixtureLease),
    ...(authority.leaseAssignmentDigest ? { lease_assignment_digest: authority.leaseAssignmentDigest } : {}),
    lease_requirements: structuredClone(authority.leaseRequirements), lineage: structuredClone(charter.lineage),
  }
}
function freezeProposal(proposal, input, authority) {
  const envelope = { schema_version: 'qbt-auxiliary/v1', run_id: proposal.run_id, subtype: 'exploration', scope: structuredClone(proposal.scope), reset_epoch: proposal.reset_epoch,
    parent_planned_ids: structuredClone(input.parentPlannedIds), body: auxiliaryBody(proposal, authority),
    budgets: { max_active_seconds: 300, max_attempts: 2 },
    lease_requirements: structuredClone(authority.leaseRequirements) }
  const proposalDigest = auxiliaryProposalDigest(envelope)
  const auxiliary = validateExplorationAuxiliaryWork({ ...envelope, proposal_digest: proposalDigest })
  const generation = 1
  const charter = { ...structuredClone(proposal), charter_id: auxiliary.aux_id, proposal_digest: proposalDigest,
    source_fingerprint: auxiliary.source_fingerprint, generation }
  return { auxiliary, charter, generation }
}
function charterAuthority(frozen) {
  const { auxiliary, generation } = frozen, body = auxiliary.body
  return { aux_id: auxiliary.aux_id, run_id: auxiliary.run_id, generation,
    source_fingerprint: auxiliary.source_fingerprint, proposal_digest: auxiliary.proposal_digest,
    base_plan_digest: body.base_plan_digest, base_manifest_digest: body.base_manifest_digest,
    requirement_ids: body.parent_requirement_ids, prerequisite_ids: body.prerequisite_ids,
    scope: auxiliary.scope, reset_epoch: auxiliary.reset_epoch,
    fixture_lease: body.fixture_lease, lineage: body.lineage, risk_source: body.risk_source }
}
async function assertPolicy(runDir, proposal) {
  const committed = await readCommittedExecutionPolicy(runDir)
  if (!committed || committed.pointer.status !== 'committed' || committed.policy.mode !== 'enforce'
      || committed.policy.budgets?.exploration !== 1 || committed.policy.run_id !== proposal.run_id
      || committed.policy.plan_digest !== proposal.base_plan_digest
      || committed.policy.manifest_digest !== proposal.base_manifest_digest) throw fail(
    'EXPLORATION_POLICY_AUTHORITY_INVALID', 'proposal differs from committed opt-in policy')
  await validatePolicyAuthority(runDir, committed, proposal.run_id, false)
  return committed
}
function expectedPointer(frozen, policyDigest, reservation, { requireUnbound = false, parentDecisionId } = {}) {
  if (!['reserved', 'settled'].includes(reservation?.status) || reservation.aux_id !== frozen.auxiliary.aux_id
      || reservation.generation !== frozen.generation
      || (requireUnbound && (reservation.browser_binding_state !== 'unbound' || reservation.browser_authority !== null))
      || !DIGEST_RE.test(reservation.reservation_digest ?? '')) {
    throw fail('EXPLORATION_RESERVATION_INVALID', 'exact unbound reservation receipt is required')
  }
  return { schema_version: 'qbt-exploration-commit/v1', aux_id: frozen.auxiliary.aux_id,
    proposal_digest: frozen.auxiliary.proposal_digest, base_policy_digest: policyDigest,
    charter_digest: charterDigest(frozen.charter), auxiliary_digest: charterDigest(frozen.auxiliary),
    reservation_identity: { aux_id: reservation.aux_id, generation: reservation.generation,
      reservation_digest: reservation.reservation_digest },
    ...(parentDecisionId ? { parent_decision_id: parentDecisionId } : {}) }
}
const handoff = (paths, frozen) => ({ aux_id: frozen.auxiliary.aux_id, generation: frozen.generation,
  proposal_digest: frozen.auxiliary.proposal_digest, commit_path: paths.pointer })
async function resolvePointer(input, frozen, committed, existing, commitClaim) {
  if (existing) {
    const readBudget = input.readActionBudget ?? defaultReadActionBudget
    const reservation = await readBudget(input.runDir, frozen.auxiliary.aux_id, frozen.generation)
    await validateReservationBudgetSource({ runDir: input.runDir, state: reservation })
    return { pointer: existing, pointerWritten: false, reservation }
  }
  const reserve = input.reserveActionBudget ?? defaultReserveActionBudget
  const reservation = await reserve({ runDir: input.runDir, auxId: frozen.auxiliary.aux_id,
    generation: frozen.generation, commitClaim })
  if (reservation.authority_version === 2) await validateReservationBudgetSource({ runDir: input.runDir, state: reservation })
  await input._afterReservation?.(reservation)
  const pointer = expectedPointer(frozen, committed.pointer.policy_digest, reservation,
    { requireUnbound: true, parentDecisionId: input.parentDecision?.decision_id })
  const pointerWritten = await publishCharterPointer(input.runDir, frozen.auxiliary.aux_id, pointer)
  await input._afterPointer?.(pointer)
  return { pointer, pointerWritten, reservation }
}
const proposalOf = ({ charter_id: _charterId, proposal_digest: _proposalDigest, source_fingerprint: _sourceFingerprint, generation: _generation, ...proposal }) => proposal, decisionProof = ({ decision_id: _decisionId, sequence: _sequence, rationale: _rationale, ...proof }) => proof
function assertUniquePendingLegacyDecision(input, rows) {
  const current = rows.find(({ decision }) => decision.decision_id === input.parentDecision.decision_id)
  if (current.receipt) return
  const proof = canonicalLeanJson(decisionProof(input.parentDecision))
  const matching = rows.filter(({ decision, receipt }) => !receipt && canonicalLeanJson(decisionProof(decision)) === proof)
  if (matching.length !== 1 || matching[0].decision.decision_id !== current.decision.decision_id) throw fail('EXPLORATION_COMMIT_CONFLICT', 'legacy pointer parent decision is ambiguous')
}
function matchesFrozen(input, durable) {
  const body = durable.auxiliary.body
  return canonicalLeanJson(proposalOf(durable.charter)) === canonicalLeanJson(input.charter)
    && canonicalLeanJson(durable.auxiliary.parent_planned_ids) === canonicalLeanJson(input.parentPlannedIds)
    && body.lease_assignment_digest === input.leaseAssignmentDigest
}
async function assertFollowupRecovery(input, committed, durable) {
  if (input.parentDecision.kind !== 'followup') return
  const derived = await deriveDurableFollowup(input.runDir, input.parentDecision, committed)
  const exact = derived && derived.next_action?.id === input.parentDecision.selected_action_id && derived.reason === input.parentDecision.rationale
    && canonicalLeanJson(derived.charter) === canonicalLeanJson(input.charter) && canonicalLeanJson(proposalOf(durable.charter)) === canonicalLeanJson(derived.charter)
  if (!exact) throw fail('EXPLORATION_COMMIT_CONFLICT', 'follow-up pointer lacks exact accepted checkpoint and derived proposal proof')
}
async function parentDecisionRows(input) {
  if (!input.parentDecision) return null
  const rows = await readParentDecisionRows(input.runDir)
  const row = rows.find(({ decision }) => decision.decision_id === input.parentDecision.decision_id), exact = row && canonicalLeanJson(row.decision) === canonicalLeanJson(input.parentDecision)
  if (!exact) throw fail('EXPLORATION_COMMIT_CONFLICT', 'parent decision differs from durable input')
  return rows
}
async function recoverCommittedPointer(input, committed, rows) {
  if (!input.parentDecision) return null
  const pointers = await readCharterPointers(input.runDir), eligible = pointers.filter((pointer) => pointer?.parent_decision_id === undefined || pointer.parent_decision_id === input.parentDecision.decision_id)
  const candidates = (await Promise.all(eligible.map(async (pointer) => {
    const durable = await readDurableCharter(input.runDir, pointer.aux_id, committed, { requireLiveLease: false })
    const identified = pointer.parent_decision_id === input.parentDecision.decision_id || pointer.parent_decision_id === undefined
      && (input.parentDecision.kind === 'followup' ? durable?.charter.lineage?.parent_charter_id === input.parentDecision.prior_charter_id : durable && matchesFrozen(input, durable))
    return durable && identified ? durable : null
  }))).filter(Boolean)
  const exactPointers = eligible.filter((pointer) => pointer.parent_decision_id === input.parentDecision.decision_id), exactCandidates = candidates.filter((durable) => durable.pointer.parent_decision_id === input.parentDecision.decision_id)
  if (exactPointers.length !== exactCandidates.length) throw fail('EXPLORATION_COMMIT_CONFLICT', 'same-decision pointer is malformed')
  if (candidates.length === 0) return null
  if (candidates.length !== 1) throw fail('EXPLORATION_COMMIT_CONFLICT', 'parent decision pointer is ambiguous')
  const durable = candidates[0], pointerDecision = durable.pointer.parent_decision_id
  if (pointerDecision && pointerDecision !== input.parentDecision.decision_id) throw fail('EXPLORATION_COMMIT_CONFLICT', 'pointer belongs to another parent decision')
  if (!pointerDecision) assertUniquePendingLegacyDecision(input, rows)
  await assertFollowupRecovery(input, committed, durable)
  if (!matchesFrozen(input, durable)) throw fail('EXPLORATION_COMMIT_CONFLICT', 'follow-up pointer differs from the derived proposal')
  const projections = await repairCharterProjections(input.runDir, durable.pointer.aux_id, durable.charter, durable.auxiliary, { afterCharter: input._afterCharterLog })
  return { frozen: { charter: durable.charter, auxiliary: durable.auxiliary, generation: durable.charter.generation }, pointer: durable.pointer, projections }
}
async function publishLocked(input, commitClaim) {
  assertParentProposal(input.charter)
  const drain = input._drainCheckpoints ?? drainCheckpoints
  const pointers = input.parentDecision ? await readCharterPointers(input.runDir) : [], replayCandidate = pointers.some((pointer) => pointer?.parent_decision_id === undefined || pointer.parent_decision_id === input.parentDecision.decision_id)
  let committed, rows, recovered
  if (replayCandidate) { committed = await assertPolicy(input.runDir, input.charter)
    rows = await parentDecisionRows(input); recovered = await recoverCommittedPointer(input, committed, rows) }
  if (recovered) {
    const { frozen, pointer, projections } = recovered, paths = charterPaths(input.runDir, frozen.auxiliary.aux_id)
    return { status: projections.changed ? 'repaired' : 'already_published', aux_id: frozen.auxiliary.aux_id, generation: frozen.generation, pointer, booking_handoff: handoff(paths, frozen) }
  }
  await drain(input.runDir, { commitClaim })
  committed = await assertPolicy(input.runDir, input.charter)
  rows ??= await parentDecisionRows(input)
  const leaseAuthority = await resolvePublicationLeaseAuthority(input)
  const publicationAuthority = { ...resolvePublicationAuthority(committed, input.parentPlannedIds, input.charter, leaseAuthority, input.leaseRequirements), leaseAssignmentDigest: input.leaseAssignmentDigest }
  const frozen = freezeProposal(input.charter, input, publicationAuthority)
  const validation = validateCharter(frozen.charter, charterAuthority(frozen))
  if (!validation.valid) throw fail('EXPLORATION_CHARTER_INVALID', JSON.stringify(validation.errors))
  const existing = await readCharterPointer(input.runDir, frozen.auxiliary.aux_id)
  if (!existing && input.parentDecision) await assertParentDecisionSources({
    runDir: input.runDir, decision: input.parentDecision, charter: input.charter, rows })
  await assertPublicationAdmission({ runDir: input.runDir, committed,
    parentPlannedIds: input.parentPlannedIds, auxId: frozen.auxiliary.aux_id,
    generation: frozen.generation, existingPointer: existing, leaseAuthority })
  const prepared = await prepareCharterArtifacts(input.runDir, frozen.auxiliary.aux_id, frozen.charter, frozen.auxiliary)
  await input._afterPreparedArtifacts?.()
  const { pointer, pointerWritten, reservation } = await resolvePointer(input, frozen, committed, existing, commitClaim)
  const expected = expectedPointer(frozen, committed.pointer.policy_digest, reservation, { parentDecisionId: input.parentDecision?.decision_id })
  if (canonicalLeanJson(pointer) !== canonicalLeanJson(expected)) throw fail(
    'EXPLORATION_COMMIT_CONFLICT', 'existing pointer differs from frozen publication')
  const projections = await repairCharterProjections(input.runDir, frozen.auxiliary.aux_id,
    frozen.charter, frozen.auxiliary, { afterCharter: input._afterCharterLog })
  const paths = prepared.paths ?? charterPaths(input.runDir, frozen.auxiliary.aux_id)
  return { status: pointerWritten ? 'published' : projections.changed ? 'repaired' : 'already_published',
    aux_id: frozen.auxiliary.aux_id, generation: frozen.generation, pointer,
    booking_handoff: handoff(paths, frozen) }
}
export async function publishExplorationCharter(input) {
  return underDispatchAdvanceLock(input.runDir, input.dispatchAdvanceClaim, () => withCommitLock(input.runDir, (commitClaim) => publishLocked(input, commitClaim)))
}
export async function voidUnpublishedCharterReservation(input) {
  return underDispatchAdvanceLock(input.runDir, input.dispatchAdvanceClaim, () => (
    withCommitLock(input.runDir, async (commitClaim) => {
      if (await readCharterPointer(input.runDir, input.auxId)) throw fail(
        'EXPLORATION_COMMIT_EXISTS', 'published charter reservation cannot be voided')
      const voidBudget = input.voidActionBudget ?? defaultVoidActionBudget
      return voidBudget({ runDir: input.runDir, auxId: input.auxId, generation: input.generation, clock: input.clock, commitClaim })
    })
  ))
}
