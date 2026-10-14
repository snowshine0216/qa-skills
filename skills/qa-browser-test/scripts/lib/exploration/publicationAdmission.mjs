import { readJson } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { join } from 'node:path'
import { readVersionedExecutionState } from '../execution-control/versionAdapters.mjs'
import { assertUnitsAdmission, filterUnitsByScopedAdmission } from '../execution-control/scopedAdmission.mjs'
import { proveUncommittedAuxiliaryAbsence } from '../execution-control/auxiliaryVoidProof.mjs'
import { readCommittedExecutionPolicy } from '../execution-control/policyRepository.mjs'
import { assertExplorationAdmission, readExplorationAdmissionControl,
  outstandingExplorationActorIds } from './admissionControl.mjs'
import { readAdmissionReservations } from './admissionReservation.mjs'
import { assertExplorationLeaseAuthority } from './leaseAuthority.mjs'
import { assertExplorationLeaseAvailable as assertLeaseAvailable } from './leaseAvailability.mjs'
import { assertParentDecisionSources,
  readParentDecisionRows } from './parentDecisionRepository.mjs'
import { charterPaths, readDurableCharter } from './charterRepository.mjs'
export const assertExplorationLeaseAvailable = (input) => assertLeaseAvailable(input)
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code }), unitId = (row) => typeof row === 'string' ? row : row?.id ?? row?.unit_id, runnable = (row) => ['pending', 'ready', 'runnable'].includes(row.status)
const HELD_DECISION = new Set(['required_priority', 'active_exploration', 'prerequisite_held',
  'policy_admission', 'budget_exhausted', 'required_priority_unknown', 'lease_mismatch',
  'EXPLORATION_REQUIRED_PRIORITY', 'EXPLORATION_LANE_BUSY', 'EXPLORATION_LEASE_BUSY',
  'EXPLORATION_ADMISSION_DRAINING', 'EXPLORATION_LEASE_ASSIGNMENT_UNAVAILABLE',
  'EXPLORATION_LEASE_EVIDENCE_UNAVAILABLE'])
const REJECTED_DECISION = new Set(['durable_authority_unavailable', 'charter_invalid',
  'EXPLORATION_PARENT_DECISION_ACTION_INVALID', 'EXPLORATION_PARENT_DECISION_RATIONALE_INVALID',
  'EXPLORATION_PARENT_DECISION_SOURCE_INVALID',
  'EXPLORATION_PARENT_DECISION_LINEAGE_INVALID', 'EXPLORATION_CHARTER_INVALID',
  'EXPLORATION_PROPOSAL_INVALID', 'EXPLORATION_PROPOSAL_IDENTITY_INVALID',
  'EXPLORATION_LEASE_ASSIGNMENT_INVALID', 'EXPLORATION_LEASE_EVIDENCE_INVALID',
  'EXPLORATION_LEASE_AUTHORITY_INVALID'])
export const parentDecisionFailureDisposition = (reason) => HELD_DECISION.has(reason)
  ? 'held' : REJECTED_DECISION.has(reason) ? 'rejected' : 'throw'
export async function assertPublishedParentDecisionSources({ runDir, auxId, generation = 1 }) {
  const rows = await readParentDecisionRows(runDir)
  const matches = rows.filter((row) => row.receipt?.disposition === 'published'
    && row.receipt.aux_id === auxId && row.receipt.generation === generation)
  if (matches.length !== 1) throw fail('EXPLORATION_PARENT_DECISION_RECEIPT_INVALID',
    'unique published decision receipt is required')
  const [pointer, charter, auxiliary, committed] = await Promise.all([
    readJson(join(runDir, 'exploration', 'commits', `${auxId}.json`), null),
    readJson(join(runDir, 'exploration', 'charters', `${auxId}.json`), null),
    readJson(join(runDir, 'auxiliary', auxId, 'manifest.json'), null),
    readCommittedExecutionPolicy(runDir)])
  const receipt = matches[0].receipt
  const exact = receipt.pointer_digest === sha256Bytes(canonicalLeanJson(pointer))
    && receipt.reservation_digest === pointer?.reservation_identity?.reservation_digest
    && pointer?.charter_digest === sha256Bytes(canonicalLeanJson(charter))
    && pointer?.auxiliary_digest === sha256Bytes(canonicalLeanJson(auxiliary))
    && await readDurableCharter(runDir, auxId, committed) !== null
  if (!exact) throw fail('EXPLORATION_PARENT_DECISION_RECEIPT_INVALID',
    'pointer or auxiliary differs from published receipt')
  const seed = await assertParentDecisionSources({ runDir,
    decision: matches[0].decision, charter, rows })
  return { decision: matches[0].decision, receipt, pointer, charter, auxiliary, seed }
}
export async function countActiveExploration(runDir, active, committed) {
  const rows = await Promise.all(active.filter((row) => row.kind === 'auxiliary')
    .map(async (row) => {
      const manifest = await readJson(charterPaths(runDir, row.unit_id).auxiliary, null)
      return manifest?.subtype === 'exploration'
        ? readDurableCharter(runDir, row.unit_id, committed) : null
    }))
  return rows.filter(Boolean).length
}
export async function readVersionedPriorityUnits(runDir) {
  const [manifest, task] = await Promise.all([
    readJson(join(runDir, 'coverage_execution_manifest.json'), null),
    readJson(join(runDir, 'task.json'), {}),
  ])
  const version = manifest?.coverage_contract_version ?? 1, declared = manifest?.execution_units ?? manifest?.units ?? []
  const declaredIds = declared.map(unitId)
  const taskById = new Map((task.scenarios ?? []).map((row) => [unitId(row), row]))
  const source = version === 1 ? declaredIds.map((id) => taskById.get(id)) : declared
  const sourceIds = source.map(unitId)
  const v2Sources = manifest?.source_scenarios ?? []
  const v2ById = new Map(v2Sources.map((row) => [row.id, row]))
  const v2Exact = version !== 2 || v2Sources.length > 0
    && v2ById.size === v2Sources.length
    && declared.every((unit) => typeof unit.source_scenario_id === 'string'
      && v2ById.has(unit.source_scenario_id))
  const complete = manifest && source.length > 0 && sourceIds.every((id) => (
    typeof id === 'string' && id.length > 0
  )) && (version !== 1 || declaredIds.length > 0
    && declaredIds.length === sourceIds.length && declaredIds.every((id) => sourceIds.includes(id)))
    && v2Exact
  if (!complete) throw fail('EXPLORATION_PRIORITY_AUTHORITY_INVALID', 'planned source is incomplete')
  const [journal, checkRows, resultRows] = await Promise.all([
    version === 3 ? readJson(join(runDir, 'coverage_v3_unit_journal.json'), { events: [] }) : null,
    version === 2 ? Promise.all(sourceIds.map(async (id) => [id,
      await readJson(join(runDir, 'scenarios', id, 'check_journal.json'), [])])) : [],
    version === 1 ? Promise.all(sourceIds.map(async (id) => [id,
      await readJson(join(runDir, 'scenarios', id, 'result.json'), null)])) : [],
  ])
  const state = readVersionedExecutionState({ version, manifest, task: version === 1 ? { ...task, scenarios: source } : task, journal,
    checkJournals: Object.fromEntries(checkRows), resultsById: Object.fromEntries(resultRows) })
  const declaredById = new Map(declared.map((row) => [unitId(row), row]))
  const priorities = new Map(source.map((row) => [unitId(row), row.priority]))
  const units = (state.units ?? []).map((row) => ({ ...row,
    priority: version === 2 ? v2ById.get(declaredById.get(row.id)?.source_scenario_id)?.priority
      : priorities.get(row.id) }))
  if (!state.available || units.length !== source.length
      || units.some((row) => !['P0', 'P1', 'P2', 'P3'].includes(row.priority))) {
    throw fail('EXPLORATION_PRIORITY_AUTHORITY_INVALID', 'planned state or priority is invalid')
  }
  return units
}
async function assertRequiredPriorityClear(runDir) {
  const candidates = (await readVersionedPriorityUnits(runDir)).filter((row) => (
    ['P0', 'P1'].includes(row.priority) && runnable(row)
  ))
  const admitted = (await filterUnitsByScopedAdmission(runDir, candidates)).admitted[0]
  if (admitted) throw fail('EXPLORATION_REQUIRED_PRIORITY', `${admitted.id} must run first`)
}
export async function resolvePublicationLeaseAuthority(input) {
  if (!input.leaseAssignmentDigest) throw fail(
    'EXPLORATION_LEASE_ASSIGNMENT_REQUIRED', 'an operator lease receipt is required')
  return assertExplorationLeaseAuthority({ runDir: input.runDir,
    receiptDigest: input.leaseAssignmentDigest, parentPlannedIds: input.parentPlannedIds,
    fixtureLease: input.charter.fixture_lease })
}
async function assertLaneAvailable(input) {
  const reservations = await readAdmissionReservations(input.runDir)
  if (reservations.failures.length) {
    throw fail('EXPLORATION_LANE_AUTHORITY_INVALID', reservations.failures.join(', '))
  }
  const current = reservations.states.find((state) => state.aux_id === input.auxId
    && state.generation === input.generation)
  const otherReservation = reservations.states.find((state) => state.status === 'reserved'
    && (state.aux_id !== input.auxId || state.generation !== input.generation))
  if (otherReservation) throw fail('EXPLORATION_LANE_BUSY', `${otherReservation.aux_id} reserved the lane`)
  const outstanding = await outstandingExplorationActorIds(input.runDir,
    input.committed.pointer.policy_digest, input.committed.policy)
  const other = outstanding.find((id) => id !== input.auxId)
  if (other) throw fail('EXPLORATION_LANE_BUSY', `${other} owns the lane`)
  if (!current) return { mode: 'new' }
  if (current.status !== 'reserved') {
    throw fail('EXPLORATION_LANE_BUSY', `${input.auxId} has a ${current.status} reservation`)
  }
  const proof = await proveUncommittedAuxiliaryAbsence(input.runDir, input.auxId, input.generation)
  if (!Object.values(proof).every(Boolean)) {
    throw fail('EXPLORATION_LANE_REPLAY_UNSAFE', 'same reservation has booking, actor, start, or lease state')
  }
  return { mode: 'prepointer_replay', proof }
}
export async function assertPublicationAdmission(input) {
  if (input.existingPointer) {
    const control = await readExplorationAdmissionControl(input.runDir,
      input.committed.pointer.policy_digest)
    if (!['enabled', 'draining'].includes(control.state)) {
      throw fail('EXPLORATION_ADMISSION_DISABLED', 'published pointer replay is disabled')
    }
    return { mode: 'pointer_replay' }
  }
  await assertExplorationLeaseAvailable({ runDir: input.runDir,
    assignment: input.leaseAuthority?.assignment, auxId: input.auxId,
    committed: input.committed })
  await assertExplorationAdmission(input.runDir, input.committed.pointer.policy_digest)
  await assertUnitsAdmission(input.runDir, input.parentPlannedIds, 'planned')
  await assertRequiredPriorityClear(input.runDir)
  return assertLaneAvailable(input)
}
