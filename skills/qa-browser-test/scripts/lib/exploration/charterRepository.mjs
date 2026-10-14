import { appendFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { evaluateScopedAdmission } from '../execution-control/scopedAdmission.mjs'
import { readVersionedExecutionState } from '../execution-control/versionAdapters.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { readActionBudget } from './actionBudget.mjs'
import { readAdmissionReservations } from './admissionReservation.mjs'
import { readReservationBudgetSource } from './budgetSource.mjs'
import { validateCharter } from './charters.mjs'
import { assertExplorationLeaseAuthority } from './leaseAuthority.mjs'
const fail = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code }); export const charterPaths = (runDir, auxId) => ({
  charter: join(runDir, 'exploration', 'charters', `${auxId}.json`), auxiliary: join(runDir, 'auxiliary', auxId, 'manifest.json'),
  pointer: join(runDir, 'exploration', 'commits', `${auxId}.json`),
  charterLog: join(runDir, 'exploration', 'manifest.jsonl'), auxiliaryLog: join(runDir, 'control', 'auxiliary_manifest.jsonl'),
})
export const charterDigest = (value) => sha256Bytes(canonicalLeanJson(value))
const exactIds = (left, right) => left.length === right.length && new Set(left).size === left.length && left.every((id) => right.includes(id))
export async function readDurableRequiredWork(runDir) {
  const [manifest, task, journal] = await Promise.all([readJson(join(runDir, 'coverage_execution_manifest.json'), null), readJson(join(runDir, 'task.json'), {}),
    readJson(join(runDir, 'coverage_v3_unit_journal.json'), { events: [] })])
  const version = manifest?.coverage_contract_version ?? 1, taskRows = task?.scenarios ?? []
  const resultsById = Object.fromEntries(await Promise.all(taskRows.map(async (row) => ([row.id, await readJson(join(runDir, 'scenarios', row.id, 'result.json'), null)]))))
  const unitIds = (manifest?.execution_units ?? []).map((row) => row.id ?? row.unit_id), checkJournals = Object.fromEntries(await Promise.all(
    unitIds.map(async (id) => ([id, await readJson(join(runDir, 'scenarios', id, 'check_journal.json'), [])]))))
  const state = readVersionedExecutionState({ version, manifest, journal, task, resultsById, checkJournals })
  const declared = manifest?.execution_units ?? manifest?.units ?? [], source = version === 1 ? taskRows : declared, idOf = (row) => typeof row === 'string' ? row : row?.unit_id ?? row?.id
  const sourceIds = source.map(idOf), stateIds = (state.units ?? []).map((row) => row.id)
  const covered = version !== 1 || declared.length > 0 && exactIds(sourceIds, declared.map(idOf)), sourcePriority = new Map((manifest?.source_scenarios ?? []).map((row) => [row.id, row.priority]))
  const priority = new Map(source.map((row) => [idOf(row), version === 2 ? sourcePriority.get(row.source_scenario_id) ?? row?.priority : row?.priority]))
  const rows = (state.units ?? []).map((row) => ({ unit_id: row.id, priority: priority.get(row.id), runnable: ['pending', 'ready', 'runnable'].includes(row.status) }))
  return state.available && sourceIds.length > 0 && sourceIds.every((id) => typeof id === 'string' && id.length > 0) && exactIds(sourceIds, stateIds) && covered
    && rows.every((row) => ['P0', 'P1', 'P2', 'P3'].includes(row.priority)) ? rows : null
}
export function parentPrerequisiteHeld(committed, decision, controllerEvents) {
  const ids = new Set(decision.parentPlannedIds ?? [])
  const units = (committed?.bindings?.bindings ?? []).filter((row) => ids.has(row.unit_id)).map((row) => ({ id: row.unit_id, requires: row.requires ?? [] }))
  if (units.length === 0) return true
  return evaluateScopedAdmission({ units, events: controllerEvents, policyMode: committed.policy.mode,
    policyFingerprint: committed.policy.manifest_digest }).held.length > 0
}
export function assertSeedParentCharter(body, committed, lease) {
  const proposal = body.charter
  const identity = ['charter_id', 'proposal_digest', 'source_fingerprint', 'generation']
  const joined = proposal && identity.every((key) => proposal[key] === undefined)
    && proposal.run_id === body.run_id && proposal.base_plan_digest === committed.policy.plan_digest
    && proposal.base_manifest_digest === committed.policy.manifest_digest
    && proposal.risk?.source_ref === body.source.ref
    && proposal.risk?.source_sha256 === body.source.sha256
    && proposal.oracle?.source_ref === body.oracle_source.ref
    && body.source.ref !== body.oracle_source.ref && body.source.sha256 !== body.oracle_source.sha256
  if (!joined) throw fail('EXPLORATION_PARENT_DECISION_CHARTER_INVALID', 'seed charter differs from durable sources')
  const frozen = { ...proposal, charter_id: `aux-${'0'.repeat(64)}`, proposal_digest: '1'.repeat(64),
    source_fingerprint: '2'.repeat(64), generation: 1 }
  const authority = { aux_id: frozen.charter_id, run_id: body.run_id, generation: 1, source_fingerprint: frozen.source_fingerprint, proposal_digest: frozen.proposal_digest,
    base_plan_digest: committed.policy.plan_digest, base_manifest_digest: committed.policy.manifest_digest,
    requirement_ids: proposal.parent_requirement_ids, prerequisite_ids: lease.assignment.prerequisite_ids, scope: lease.assignment.scope,
    reset_epoch: lease.assignment.reset_epoch, fixture_lease: lease.fixtureLease,
    lineage: proposal.lineage, risk_source: body.source }
  const result = validateCharter(frozen, authority)
  if (!result.valid) throw fail('EXPLORATION_PARENT_DECISION_CHARTER_INVALID', JSON.stringify(result.errors))
}
export async function readDurableCharter(runDir, charterId, committed, { requireLiveLease = true } = {}) {
  const [charter, auxiliary, pointer] = await Promise.all([readJson(charterPaths(runDir, charterId).charter, null),
    readJson(charterPaths(runDir, charterId).auxiliary, null), readCharterPointer(runDir, charterId)])
  const reservation = pointer?.reservation_identity
  const budget = reservation?.generation ? await readActionBudget(runDir, charterId, reservation.generation).catch(() => null) : null
  const body = auxiliary?.body
  const authority = body && { aux_id: charterId, run_id: auxiliary.run_id, generation: charter?.generation,
    source_fingerprint: auxiliary.source_fingerprint, proposal_digest: auxiliary.proposal_digest, base_plan_digest: body.base_plan_digest,
    base_manifest_digest: body.base_manifest_digest, requirement_ids: body.parent_requirement_ids,
    prerequisite_ids: body.prerequisite_ids, scope: auxiliary.scope, reset_epoch: auxiliary.reset_epoch, fixture_lease: body.fixture_lease, lineage: body.lineage, risk_source: body.risk_source }
  const valid = charter && auxiliary && pointer?.schema_version === 'qbt-exploration-commit/v1'
    && pointer.aux_id === charterId && pointer.charter_digest === charterDigest(charter)
    && pointer.auxiliary_digest === charterDigest(auxiliary) && pointer.proposal_digest === auxiliary.proposal_digest
    && pointer.base_policy_digest === committed.pointer.policy_digest
    && auxiliary.run_id === committed.policy.run_id && body.base_plan_digest === committed.policy.plan_digest
    && body.base_manifest_digest === committed.policy.manifest_digest
    && reservation?.aux_id === charterId && reservation.generation === charter?.generation
    && /^[a-f0-9]{64}$/.test(reservation?.reservation_digest ?? '')
    && ['reserved', 'settled'].includes(budget?.status) && budget.aux_id === charterId
    && budget.generation === reservation.generation
    && budget.reservation_digest === reservation.reservation_digest
    && charter.charter_id === charterId && charter.proposal_digest === auxiliary.proposal_digest
    && charter.source_fingerprint === auxiliary.source_fingerprint
    && validateCharter(charter, authority).valid
  if (!valid) return null
  if (requireLiveLease && body.lease_assignment_digest) await assertExplorationLeaseAuthority({
    runDir, receiptDigest: body.lease_assignment_digest,
    parentPlannedIds: auxiliary.parent_planned_ids, fixtureLease: body.fixture_lease })
  return { charter, auxiliary, pointer, authority }
}
export function readDurableExplorationBudget(runDir) { return withCommitLock(runDir, async () => {
  const [reservations, measured] = await Promise.all([
    readAdmissionReservations(runDir), readReservationBudgetSource({ runDir })])
  if (reservations.failures.length) return null
  return { plannedActiveSeconds: measured.plannedActiveSeconds,
    overallRemainingSeconds: measured.overallRemainingSeconds,
    spentSeconds: reservations.states.filter((row) => row.status === 'settled')
      .reduce((sum, row) => sum + row.spent_seconds, 0),
    outstandingReservedSeconds: reservations.states.filter((row) => row.status === 'reserved')
      .reduce((sum, row) => sum + row.reserved_seconds, 0) }
}) }
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
function mergeLeaseRequirements(requirements) {
  const merged = {}
  for (const requirement of requirements) {
    for (const [key, value] of Object.entries(requirement.lease_requirements ?? {})) {
      if (Object.hasOwn(merged, key) && !same(merged[key], value)) throw fail('EXPLORATION_LEASE_AUTHORITY_INVALID', `conflicting lease requirement ${key}`)
      merged[key] = structuredClone(value)
    }
  }
  return merged
}
export function resolvePublicationAuthority(committed, parentPlannedIds, proposal,
  resolvedLeaseAuthority, suppliedLeaseRequirements) {
  const byId = new Map((committed?.bindings?.bindings ?? []).map((row) => [row.unit_id, row]))
  const bindings = (parentPlannedIds ?? []).map((id) => byId.get(id))
  const requirements = bindings.flatMap((binding) => binding?.requires ?? [])
  const prerequisiteIds = [...new Set(requirements.map((row) => row?.prerequisite_id))]
  const leaseRequirements = mergeLeaseRequirements(requirements)
  const fixtureLease = resolvedLeaseAuthority?.fixtureLease
  const resolvedRequirements = resolvedLeaseAuthority?.leaseRequirements
  const valid = parentPlannedIds?.length > 0 && bindings.every(Boolean)
    && prerequisiteIds.length > 0 && prerequisiteIds.every((id) => typeof id === 'string' && id)
    && fixtureLease && typeof fixtureLease === 'object' && !Array.isArray(fixtureLease)
    && resolvedRequirements && typeof resolvedRequirements === 'object'
    && !Array.isArray(resolvedRequirements) && same(resolvedRequirements, leaseRequirements)
    && same(proposal?.prerequisite_ids, prerequisiteIds)
    && same(proposal?.scope?.prerequisite_ids, prerequisiteIds)
    && same(proposal?.fixture_lease, fixtureLease)
    && (suppliedLeaseRequirements === undefined
      || same(suppliedLeaseRequirements, leaseRequirements))
  if (!valid) throw fail('EXPLORATION_PREREQUISITE_AUTHORITY_INVALID', 'charter prerequisite and lease claims differ from committed authority')
  return { prerequisiteIds, fixtureLease: structuredClone(fixtureLease),
    leaseRequirements: structuredClone(leaseRequirements) }
}
async function writeImmutable(path, value, label) {
  const existing = await readJson(path, null)
  if (existing) {
    if (canonicalLeanJson(existing) !== canonicalLeanJson(value)) throw fail('EXPLORATION_PREPARED_CONFLICT', `${label} differs at ${path}`)
    return false
  }
  await writeFileAtomic(path, canonicalLeanJson(value))
  return true
}
export async function prepareCharterArtifacts(runDir, auxId, charter, auxiliary) {
  const paths = charterPaths(runDir, auxId); const charterWritten = await writeImmutable(paths.charter, charter, 'charter')
  const auxiliaryWritten = await writeImmutable(paths.auxiliary, auxiliary, 'auxiliary')
  return { paths, charterWritten, auxiliaryWritten }
}
export const readCharterPointer = (runDir, auxId) => readJson(charterPaths(runDir, auxId).pointer, null)
export async function readCharterPointers(runDir) {
  const root = join(runDir, 'exploration', 'commits')
  const entries = await readdir(root, { withFileTypes: true }).catch((error) => (
    error.code === 'ENOENT' ? [] : Promise.reject(error)))
  if (entries.some((entry) => entry.name.endsWith('.json') && !entry.isFile())) throw fail(
    'EXPLORATION_COMMIT_CONFLICT', 'commit pointers must be regular files')
  return Promise.all(entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map(({ name }) => readJson(join(root, name), null)))
}
export async function publishCharterPointer(runDir, auxId, pointer) {
  const path = charterPaths(runDir, auxId).pointer
  const existing = await readJson(path, null)
  if (existing) {
    if (canonicalLeanJson(existing) !== canonicalLeanJson(pointer)) {
      throw fail('EXPLORATION_COMMIT_CONFLICT', `commit pointer differs for ${auxId}`)
    }
    return false
  }
  await writeJsonAtomic(path, pointer)
  return true
}
async function readLog(path) {
  const raw = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  return raw.split('\n').filter(Boolean).map(JSON.parse)
}
async function appendProjection(path, identityKey, value) {
  const rows = await readLog(path)
  const sameIdentity = rows.filter((row) => row?.[identityKey] === value[identityKey])
  if (sameIdentity.some((row) => canonicalLeanJson(row) !== canonicalLeanJson(value))) {
    throw fail('EXPLORATION_PROJECTION_CONFLICT', `${identityKey} projection differs at ${path}`)
  }
  if (sameIdentity.length > 0) return false
  await mkdir(dirname(path), { recursive: true })
  await appendFile(path, canonicalLeanJson(value), 'utf8')
  return true
}
export async function repairCharterProjections(runDir, auxId, charter, auxiliary, { afterCharter } = {}) {
  const paths = charterPaths(runDir, auxId), charterChanged = await appendProjection(
    paths.charterLog, 'charter_id', charter)
  await afterCharter?.(); const auxiliaryChanged = await appendProjection(paths.auxiliaryLog, 'aux_id', auxiliary)
  return { changed: charterChanged || auxiliaryChanged, charterChanged, auxiliaryChanged }
}
