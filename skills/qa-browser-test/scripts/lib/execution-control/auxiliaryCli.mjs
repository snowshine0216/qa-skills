import { readFile } from 'node:fs/promises'
import { assertKnownAuxiliary, dispatchAuxiliaryWork, withReservedAuxiliaryBooking } from './auxiliaryLifecycle.mjs'
import { commitAuxiliaryResult } from './auxiliaryCommit.mjs'
import { assertMarkMayLaunch, markUnitDispatchedClaimed } from '../unit-commit/runStageMarkDispatched.mjs'
import { isAbsolute, join, normalize, parse } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readStageDispatches, recordStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { runAfterLifecycleEffects } from '../dispatch-control/lifecycleEffectBoundary.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { drainCheckpoints } from './controllerRepository.mjs'
import { assertUnitsAdmission, filterUnitsByScopedAdmission } from './scopedAdmission.mjs'
import { readCommittedExecutionPolicy } from './policyRepository.mjs'
import { assertExplorationAdmission,
  outstandingExplorationActorIds } from '../exploration/admissionControl.mjs'
import { bindActionBudgetBrowserAuthority, readActionBudget } from '../exploration/actionBudget.mjs'
import { validateReservationBudgetSource } from '../exploration/budgetSource.mjs'
import { assertExplorationLeaseBooking } from '../exploration/leaseAuthority.mjs'
import { assertExplorationLeaseAvailable, assertPublishedParentDecisionSources,
  readVersionedPriorityUnits } from '../exploration/publicationAdmission.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
const payload = async (path, flag) => {
  if (!path) throw new Error(`${flag} is required`)
  return JSON.parse(await readFile(path, 'utf8'))
}
const generation = (value) => {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error('AUXILIARY_GENERATION_INVALID')
  return parsed
}
const print = (value) => { console.log(JSON.stringify(value)); return value }
function leaseBinding(reservation, opts, request) {
  const binding = { session: opts.session ?? null,
    session_owner_dir: opts.sessionOwnerDir ?? reservation.session_owner_dir ?? null,
    lane: request.lane ?? null, account: request.account ?? null }
  const mismatch = Object.entries(reservation.lease_requirements ?? {})
    .find(([key, value]) => binding[key] !== value)
  if (mismatch) throw new Error(`AUXILIARY_LEASE_AUTHORITY_MISSING: ${mismatch[0]}`)
  return binding
}
const error = (code, message) => Object.assign(new Error(`${code}: ${message}`), { code })
async function assertRequiredPriority(runDir) {
  const candidates = (await readVersionedPriorityUnits(runDir)).filter((row) => (
    ['P0', 'P1'].includes(row.priority) && ['pending', 'ready', 'runnable'].includes(row.status)))
  const runnable = (await filterUnitsByScopedAdmission(runDir, candidates)).admitted[0]
  if (runnable) throw error('EXPLORATION_REQUIRED_PRIORITY', `${runnable.id} must run first`)
}
async function assertSingleExplorationLane(runDir, auxId, committed) {
  const outstanding = await outstandingExplorationActorIds(runDir,
    committed.pointer.policy_digest, committed.policy)
  const other = outstanding.find((id) => id !== auxId)
  if (other) throw error('EXPLORATION_LANE_BUSY', `${other} already owns the exploration lane`)
}
const SAFE_SESSION = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
async function explorationBrowserBinding(opts, reservation, attempt) {
  const [run, rows] = await Promise.all([readJson(join(opts.runDir, 'run.json'), null),
    readStageDispatches(opts.runDir, 'execution')])
  const existing = rows.find((row) => row.unit_kind === 'auxiliary'
    && row.unit_id === opts.auxId && row.generation === attempt)
  const session = existing?.session ?? run?.pw_session_name
  const owner = existing?.session_owner_dir ?? reservation.session_owner_dir
  const safe = SAFE_SESSION.test(session ?? '') && isAbsolute(owner ?? '')
    && normalize(owner) === owner && parse(owner).root !== owner
  const changed = existing && ((opts.session !== undefined && opts.session !== existing.session)
    || (opts.sessionOwnerDir !== undefined && opts.sessionOwnerDir !== existing.session_owner_dir))
  const firstMismatch = !existing && ((opts.session !== undefined && opts.session !== session)
    || (opts.sessionOwnerDir !== undefined && opts.sessionOwnerDir !== owner))
  if (changed) throw error('STAGE_DISPATCH_CONFLICT', 'replay browser authority differs')
  if (!safe || firstMismatch) {
    throw error('EXPLORATION_BROWSER_AUTHORITY_INVALID', 'safe resolved session and owner required')
  }
  return { session, sessionOwnerDir: owner }
}
async function bookingInputs(opts, attempt, { exploration = false } = {}) {
  const attemptPath = join(opts.runDir, 'auxiliary', opts.auxId, 'attempts', String(attempt), 'attempt.json')
  const reservation = await readJson(attemptPath, null)
  if (!reservation || reservation.status !== 'reserved' || Date.parse(reservation.deadline) <= Date.now()) {
    throw error('AUXILIARY_ATTEMPT_NOT_RESERVED', 'current live reservation required')
  }
  if (!exploration && await readJson(join(opts.runDir, 'auxiliary', opts.auxId, 'attempts', String(attempt),
    'reservation_retirement.json'), null)) {
    throw error('AUXILIARY_ATTEMPT_NOT_RESERVED', 'preparation was retired')
  }
  const manifest = await readJson(opts.manifestPath, null)
  const request = manifest?.requests?.find((entry) => entry.generation === attempt)
  if (!request) throw error('AUXILIARY_DISPATCH_REQUEST_MISSING', 'exact request is absent')
  const browser = exploration ? await explorationBrowserBinding(opts, reservation, attempt) : null
  const bindingOpts = browser ? { ...opts, session: browser.session,
    sessionOwnerDir: browser.sessionOwnerDir } : opts
  return { attemptPath, reservation, manifest, request,
    binding: leaseBinding(reservation, bindingOpts, request), browser }
}
const dispatchRecord = (opts, attempt, booked) => ({ stage: 'execution', unit_kind: 'auxiliary',
  unit_id: opts.auxId, generation: attempt, output_path: booked.reservation.output_path,
  manifest_path: opts.manifestPath, request_index: booked.manifest.requests.indexOf(booked.request),
  lease_requirements: booked.reservation.lease_requirements, lease_binding: booked.binding,
  ...((booked.browser?.session ?? opts.session)
    ? { session: booked.browser?.session ?? opts.session } : {}),
  ...dispatchLedgerEvidence(opts.runDir, booked.request),
  ...((booked.browser?.sessionOwnerDir ?? opts.sessionOwnerDir)
    ? { session_owner_dir: booked.browser?.sessionOwnerDir ?? opts.sessionOwnerDir } : {}) })
async function markExplorationDispatched(opts, attempt, auxiliary) {
  return runAfterLifecycleEffects(opts, async (advanceClaim, aggregate) => withCommitLock(
    opts.runDir, async (commitClaim) => {
      await assertMarkMayLaunch({ aggregateDispatchOutcome: aggregate })
      await drainCheckpoints(opts.runDir, { commitClaim })
      const current = await assertKnownAuxiliary(opts.runDir, opts.auxId)
      const committed = await readCommittedExecutionPolicy(opts.runDir)
      await assertExplorationAdmission(opts.runDir, committed?.pointer?.policy_digest)
      await assertUnitsAdmission(opts.runDir, current.parent_planned_ids, 'planned')
      await assertRequiredPriority(opts.runDir)
      await assertSingleExplorationLane(opts.runDir, opts.auxId, committed)
      const booking = await bookingInputs(opts, attempt, { exploration: true })
      const budget = await readActionBudget(opts.runDir, opts.auxId, attempt)
      const existing = (await readStageDispatches(opts.runDir, 'execution')).find((row) => (
        row.unit_kind === 'auxiliary' && row.unit_id === opts.auxId && row.generation === attempt))
      await validateReservationBudgetSource({ runDir: opts.runDir, state: budget })
      if (!current.body?.lease_assignment_digest && budget.authority_version === 2) {
        throw error('EXPLORATION_LEASE_BOOKING_INVALID', 'v2 booking requires an operator lease assignment')
      }
      const lease = current.body?.lease_assignment_digest ? await assertExplorationLeaseBooking({
        runDir: opts.runDir, receiptDigest: current.body.lease_assignment_digest,
        parentPlannedIds: current.parent_planned_ids, fixtureLease: current.body.fixture_lease,
        leaseBinding: booking.binding }) : null
      if (lease) await assertExplorationLeaseAvailable({ runDir: opts.runDir,
        assignment: lease.assignment, auxId: opts.auxId, committed })
      if (!existing && budget.authority_version === 2) await assertPublishedParentDecisionSources({
        runDir: opts.runDir, auxId: opts.auxId, generation: attempt })
      const booked = { ...booking, binding: lease?.leaseBinding ?? booking.binding }
      const pointer = await readJson(join(opts.runDir, 'exploration', 'commits', `${opts.auxId}.json`), null)
      const proposed = { ...dispatchRecord(opts, attempt, booked), auxiliary_subtype: 'exploration',
        exploration_pointer: pointer }
      if (existing && canonicalLeanJson(existing) !== canonicalLeanJson(proposed)) {
        throw error('STAGE_DISPATCH_CONFLICT', 'exploration replay differs from durable booking')
      }
      const durable = existing ?? proposed
      await recordStageDispatches(opts.runDir, [durable], { commitClaim })
      await opts._afterStageDispatch?.()
      await bindActionBudgetBrowserAuthority({ runDir: opts.runDir, auxId: opts.auxId,
        generation: attempt, commitClaim })
      await opts._afterBudgetBind?.()
      await markUnitDispatchedClaimed({ runDir: opts.runDir, kind: 'auxiliary', unitId: opts.auxId,
        attempt, subagent: opts.subagent, manifestPath: durable.manifest_path,
        session: durable.session, sessionOwnerDir: durable.session_owner_dir,
        aggregateDispatchOutcome: aggregate, commitClaim })
      await writeJsonAtomic(booked.attemptPath, { ...booked.reservation, status: 'dispatched',
        actor: { subagent: opts.subagent, manifest_path: durable.manifest_path } })
      return print({ status: 'dispatched', aux_id: auxiliary.aux_id, generation: attempt })
    }))
}
export async function prepareAuxiliaryCli(opts) {
  return print(await dispatchAuxiliaryWork(opts.runDir,
    await payload(opts.auxiliaryFile, '--auxiliary-file'), { sessionOwnerDir: opts.sessionOwnerDir }))
}
export async function markAuxiliaryDispatchedCli(opts) {
  const attempt = generation(opts.attempt ?? opts.generation)
  const auxiliary = await assertKnownAuxiliary(opts.runDir, opts.auxId)
  if (auxiliary.subtype === 'exploration') return markExplorationDispatched(opts, attempt, auxiliary)
  return runAfterLifecycleEffects(opts, async (claim, aggregate) => withCommitLock(
    opts.runDir, async (commitClaim) => {
      await assertMarkMayLaunch({ aggregateDispatchOutcome: aggregate })
      await drainCheckpoints(opts.runDir, { commitClaim })
      await assertUnitsAdmission(opts.runDir, [opts.auxId], 'auxiliary')
      return withReservedAuxiliaryBooking(opts.runDir, auxiliary, attempt, commitClaim, async () => {
        const booked = await bookingInputs(opts, attempt)
        await opts._afterBookingInputs?.()
        await recordStageDispatches(opts.runDir, [dispatchRecord(opts, attempt, booked)], { commitClaim })
        await markUnitDispatchedClaimed({ runDir: opts.runDir, kind: 'auxiliary', unitId: opts.auxId,
          attempt, subagent: opts.subagent, manifestPath: opts.manifestPath,
          session: opts.session, sessionOwnerDir: opts.sessionOwnerDir,
          aggregateDispatchOutcome: aggregate, commitClaim })
        await writeJsonAtomic(booked.attemptPath, { ...booked.reservation, status: 'dispatched',
          actor: { subagent: opts.subagent, manifest_path: opts.manifestPath } })
        return print({ status: 'dispatched', aux_id: opts.auxId, generation: attempt })
      })
    }))
}
export async function commitAuxiliaryCli(opts) {
  return print(await commitAuxiliaryResult({
    runDir: opts.runDir, auxId: opts.auxId, generation: generation(opts.attempt ?? opts.generation),
    resultFile: opts.resultFile, sessionOwnerDir: opts.sessionOwnerDir,
  }))
}
