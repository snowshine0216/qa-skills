import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
import { validateDispatchIdentity } from '../dispatch-control/dispatchAttemptIdentity.mjs'
import { readStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { canonicalResultSha256 } from '../unit-commit/currentGenerationFence.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { quiescenceState, readCommittedExecutionPolicy } from '../execution-control/policyRepository.mjs'
import { exactExplorationCommitAuthority,
  readExplorationCommitRecord } from './admissionAuthority.mjs'
import { readAdmissionReservations } from './admissionReservation.mjs'

const SCHEMA = 'qbt-exploration-admission-control/v1'
const STATES = new Set(['enabled', 'draining', 'disabled'])
const OUTCOMES = new Set(['passed', 'failed', 'blocked', 'inconclusive', 'cancelled', 'budget_exhausted'])
const DIGEST_RE = /^[a-f0-9]{64}$/
const fail = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
const controlPath = (runDir) => join(runDir, 'exploration', 'admission_control.json')

export function explorationPolicyEnabled(policy) {
  const value = policy?.budgets?.exploration
  if (value === undefined || value === 0) return false
  if (value !== 1) throw fail('EXPLORATION_POLICY_INVALID', 'budgets.exploration must be 0, 1, or absent')
  return policy.mode === 'enforce'
}

function validateControl(control) {
  const valid = control?.schema_version === SCHEMA && STATES.has(control?.state)
    && Number.isSafeInteger(control?.epoch) && control.epoch > 0
    && DIGEST_RE.test(control?.policy_digest ?? '')
  if (!valid) throw fail('EXPLORATION_ADMISSION_INVALID', 'admission control shape is unsupported')
  return control
}

export async function readExplorationAdmissionControl(runDir, expectedPolicyDigest) {
  let control
  try { control = await readJson(controlPath(runDir), null) } catch (error) {
    throw fail('EXPLORATION_ADMISSION_INVALID', error.message)
  }
  if (!control) throw fail('EXPLORATION_ADMISSION_UNAVAILABLE', 'admission control is missing')
  const valid = validateControl(control)
  if (expectedPolicyDigest && valid.policy_digest !== expectedPolicyDigest) {
    throw fail('EXPLORATION_ADMISSION_POLICY_MISMATCH', 'control does not bind the committed policy')
  }
  return valid
}

export async function assertExplorationAdmission(runDir, expectedPolicyDigest) {
  const control = await readExplorationAdmissionControl(runDir, expectedPolicyDigest)
  if (control.state !== 'enabled') {
    throw fail(`EXPLORATION_ADMISSION_${control.state.toUpperCase()}`,
      `new exploration is ${control.state}`)
  }
  return control
}

async function optionalExactControl(runDir, policyDigest) {
  try { return await readExplorationAdmissionControl(runDir, policyDigest) }
  catch (error) {
    if (error.code === 'EXPLORATION_ADMISSION_UNAVAILABLE') return null
    throw error
  }
}

const admissionRecord = (state, epoch, policyDigest) => ({
  schema_version: SCHEMA, state, epoch, policy_digest: policyDigest,
})

export async function initializeExplorationAdmission({
  runDir, policy, policyDigest, publicationSource,
}) {
  if (publicationSource !== 'operator' || !explorationPolicyEnabled(policy)) return null
  const existing = await optionalExactControl(runDir, policyDigest)
  if (existing) return existing
  const control = admissionRecord('enabled', 1, policyDigest)
  await writeJsonAtomic(controlPath(runDir), control)
  return control
}

export async function transitionExplorationAdmission({
  runDir, state, policy, policyDigest, outstandingActors = [],
}) {
  if (!STATES.has(state)) throw fail('EXPLORATION_ADMISSION_STATE_INVALID', `unsupported state ${state}`)
  if (!explorationPolicyEnabled(policy)) {
    throw fail('EXPLORATION_POLICY_DISABLED', 'committed policy does not opt into exploration')
  }
  const existing = state === 'enabled'
    ? await optionalExactControl(runDir, policyDigest)
    : await readExplorationAdmissionControl(runDir, policyDigest)
  if (existing?.state === state) return { status: 'already_set', ...existing }
  if (state !== 'draining' && outstandingActors.length) {
    throw fail('EXPLORATION_ADMISSION_NOT_QUIESCENT',
      `active/booked actors: ${outstandingActors.join(', ')}`)
  }
  const control = admissionRecord(state, (existing?.epoch ?? 0) + 1, policyDigest)
  await writeJsonAtomic(controlPath(runDir), control)
  return { status: 'updated', ...control }
}

export async function exactTerminalReceipt(runDir, auxId, generation, manifest, policyDigest, policy) {
  const attemptRoot = join(runDir, 'auxiliary', auxId, 'attempts', generation)
  const [receipt, attempt, result, dispatches] = await Promise.all([
    readJson(join(attemptRoot, 'terminal_actor_receipt.json'), null).catch(() => null),
    readJson(join(attemptRoot, 'attempt.json'), null).catch(() => null),
    readJson(join(runDir, 'auxiliary', auxId, 'result.json'), null).catch(() => null),
    readStageDispatches(runDir, 'execution').catch(() => []),
  ])
  const booked = dispatches.filter((row) => row.unit_kind === 'auxiliary'
    && row.unit_id === auxId && String(row.generation) === generation)
  let dispatch, bookedDispatch
  try {
    dispatch = validateDispatchIdentity(receipt?.dispatch_identity)
    bookedDispatch = validateDispatchIdentity(booked[0]?.dispatch_identity)
  } catch { return false }
  return await exactExplorationCommitAuthority({
    runDir, auxId, generation, manifest, policyDigest, policy, receipt })
    && receipt?.schema_version === 'qbt-auxiliary-terminal-receipt/v1'
    && receipt.aux_id === auxId && String(receipt.generation) === generation
    && OUTCOMES.has(receipt.outcome) && /^[a-f0-9]{64}$/.test(receipt.canonical_result_sha256 ?? '')
    && dispatch.kind === 'auxiliary' && dispatch.unit_id === auxId
    && String(dispatch.generation) === generation && booked.length === 1
    && canonicalLeanJson(dispatch) === canonicalLeanJson(bookedDispatch)
    && attempt?.schema_version === 'qbt-auxiliary-attempt/v1' && attempt.aux_id === auxId
    && String(attempt.generation) === generation && attempt.status === 'dispatched'
    && canonicalLeanJson(receipt.actor) === canonicalLeanJson(attempt.actor)
    && booked[0].manifest_path === attempt.actor?.manifest_path
    && result?.schema_version === 'qbt-auxiliary-result/v1' && result.aux_id === auxId
    && String(result.generation) === generation && result.outcome === receipt.outcome
    && result.proposal_digest === manifest.proposal_digest
    && result.finished_at === receipt.finished_at
    && canonicalResultSha256(result) === receipt.canonical_result_sha256
    && Array.isArray(receipt.screenshot_basenames)
}

export async function outstandingExplorationActorIds(runDir, policyDigest, policy) {
  const root = join(runDir, 'auxiliary')
  const [diskIds, commitNames, dispatches, reservations] = await Promise.all([
    readdir(root).catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error)),
    readdir(join(runDir, 'exploration', 'commits'))
      .catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error)),
    readStageDispatches(runDir, 'execution').catch(() => null),
    readAdmissionReservations(runDir),
  ])
  if (!dispatches) return ['dispatch-authority-unreadable']
  if (reservations.failures.length) return reservations.failures.map((name) => `reservation:${name}`)
  const booked = dispatches.filter((row) => row.unit_kind === 'auxiliary')
  const activeReservations = reservations.states.filter((state) => state.status !== 'voided')
  const committed = commitNames.filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -5))
  const auxIds = [...new Set([...diskIds, ...committed, ...booked.map((row) => row.unit_id),
    ...activeReservations.map((state) => state.aux_id)])]
  const outstanding = await Promise.all(auxIds.map(async (auxId) => {
    const budgets = activeReservations.filter((state) => state.aux_id === auxId)
    if (budgets.some((state) => state.status === 'reserved')) return auxId
    let manifest
    try { manifest = await readJson(join(root, auxId, 'manifest.json'), null) } catch { return auxId }
    const commit = await readExplorationCommitRecord(runDir, auxId)
    if (!manifest?.subtype) return auxId
    if (manifest?.subtype !== 'exploration') return commit.present ? auxId : null
    if (commit.present && !Number.isInteger(commit.pointer?.reservation_identity?.generation)) return auxId
    const attemptsRoot = join(root, auxId, 'attempts')
    const attempts = await readdir(attemptsRoot).catch((error) => (
      error.code === 'ENOENT' ? [] : Promise.reject(error)))
    const committedGeneration = commit.pointer?.reservation_identity?.generation
    const generations = [...new Set([...attempts, ...booked.filter((row) => row.unit_id === auxId)
      .map((row) => String(row.generation)), ...(Number.isInteger(committedGeneration)
      ? [String(committedGeneration)] : []), ...budgets.map((state) => String(state.generation))])]
    if (!generations.length) return null
    const receipts = await Promise.all(generations.map((generation) => (
      exactTerminalReceipt(runDir, auxId, generation, manifest, policyDigest, policy))))
    return receipts.every(Boolean) ? null : auxId
  }))
  return outstanding.filter(Boolean)
}

export async function setExplorationAdmission(runDir, state, dispatchAdvanceClaim) {
  return underDispatchAdvanceLock(runDir, dispatchAdvanceClaim, () => withCommitLock(runDir, async () => {
    const committed = await readCommittedExecutionPolicy(runDir)
    if (!committed || committed.pointer.status !== 'committed') {
      throw fail('EXPLORATION_POLICY_DISABLED', 'a committed active policy is required')
    }
    const outstandingActors = state === 'enabled' ? await quiescenceState(runDir)
      : state === 'disabled' ? await outstandingExplorationActorIds(
        runDir, committed.pointer.policy_digest, committed.policy) : []
    return transitionExplorationAdmission({ runDir, state, policy: committed.policy,
      policyDigest: committed.pointer.policy_digest, outstandingActors })
  }))
}
