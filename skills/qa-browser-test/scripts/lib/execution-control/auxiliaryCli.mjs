import { readFile } from 'node:fs/promises'
import { assertKnownAuxiliary, dispatchAuxiliaryWork } from './auxiliaryLifecycle.mjs'
import { commitAuxiliaryResult } from './auxiliaryCommit.mjs'
import { markUnitDispatched } from '../unit-commit/runStageMarkDispatched.mjs'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { recordStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'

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

export async function prepareAuxiliaryCli(opts) {
  return print(await dispatchAuxiliaryWork(opts.runDir,
    await payload(opts.auxiliaryFile, '--auxiliary-file'), { sessionOwnerDir: opts.sessionOwnerDir }))
}

export async function markAuxiliaryDispatchedCli(opts) {
  const attempt = generation(opts.attempt ?? opts.generation)
  await assertKnownAuxiliary(opts.runDir, opts.auxId)
  const attemptPath = join(opts.runDir, 'auxiliary', opts.auxId, 'attempts', String(attempt), 'attempt.json')
  const reservation = await readJson(attemptPath, null)
  if (!reservation || reservation.status !== 'reserved' || Date.parse(reservation.deadline) <= Date.now()) {
    throw new Error('AUXILIARY_ATTEMPT_NOT_RESERVED: current live reservation required')
  }
  const manifest = await readJson(opts.manifestPath, null)
  const request = manifest?.requests?.find((entry) => entry.generation === attempt)
  if (!request) throw new Error('AUXILIARY_DISPATCH_REQUEST_MISSING')
  const binding = leaseBinding(reservation, opts, request)
  await recordStageDispatches(opts.runDir, [{ stage: 'execution', unit_kind: 'auxiliary',
    unit_id: opts.auxId, generation: attempt, output_path: reservation.output_path,
    manifest_path: opts.manifestPath, request_index: manifest.requests.indexOf(request),
    lease_requirements: reservation.lease_requirements,
    lease_binding: binding,
    ...(opts.session ? { session: opts.session } : {}),
    ...dispatchLedgerEvidence(opts.runDir, request),
    ...(opts.sessionOwnerDir ? { session_owner_dir: opts.sessionOwnerDir } : {}) }])
  await markUnitDispatched({ runDir: opts.runDir, kind: 'auxiliary', unitId: opts.auxId,
    attempt, subagent: opts.subagent, manifestPath: opts.manifestPath,
    session: opts.session, sessionOwnerDir: opts.sessionOwnerDir })
  await writeJsonAtomic(attemptPath, { ...reservation, status: 'dispatched',
    actor: { subagent: opts.subagent, manifest_path: opts.manifestPath } })
  return print({ status: 'dispatched', aux_id: opts.auxId, generation: attempt })
}

export async function commitAuxiliaryCli(opts) {
  return print(await commitAuxiliaryResult({
    runDir: opts.runDir, auxId: opts.auxId, generation: generation(opts.attempt ?? opts.generation),
    resultFile: opts.resultFile, sessionOwnerDir: opts.sessionOwnerDir,
  }))
}
