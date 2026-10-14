import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { proveUncommittedAuxiliaryAbsence } from './auxiliaryVoidProof.mjs'

const digest = (value) => sha256Bytes(canonicalLeanJson(value))
const allAbsent = (proof) => ['no_pointer', 'no_booking', 'no_actor_or_start', 'no_lease']
  .every((key) => proof?.[key] === true)
const pathFor = (runDir, row) => join(runDir, 'auxiliary', row.manifest.aux_id,
  'attempts', String(row.attempt.generation), 'reservation_retirement.json')
const fail = () => new Error('AUXILIARY_RETIREMENT_INVALID: reservation retirement authority differs')
const successorMatches = (prior, successor) => prior.subtype === 'reprobe' && successor.subtype === 'reprobe'
  && prior.aux_id !== successor.aux_id && prior.run_id === successor.run_id
  && prior.reset_epoch === successor.reset_epoch
  && canonicalLeanJson(prior.scope) === canonicalLeanJson(successor.scope)
  && prior.body.blocker_id === successor.body.blocker_id
  && prior.body.request_id !== successor.body.request_id

export function retirementReceipt(row, successor, proof) {
  return { schema_version: 'qbt-auxiliary-retirement/v1', reason: 'never_booked',
    aux_id: row.manifest.aux_id, generation: row.attempt.generation,
    manifest_sha256: digest(row.manifest), attempt_sha256: digest(row.attempt),
    successor_manifest_sha256: digest(successor),
    successor_aux_id: successor.aux_id, successor_request_id: successor.body.request_id,
    blocker_id: successor.body.blocker_id, absence: proof }
}

export async function readReservationRetirement(runDir, row) {
  const receipt = await readJson(pathFor(runDir, row), null)
  if (!receipt) return null
  if (!/^aux-[a-f0-9]{64}$/.test(receipt.successor_aux_id ?? '')) throw fail()
  const successor = await readJson(join(runDir, 'auxiliary', receipt.successor_aux_id ?? '', 'manifest.json'), null)
  if (!successor || canonicalLeanJson(receipt) !== canonicalLeanJson(
    retirementReceipt(row, successor, receipt.absence)) || !allAbsent(receipt.absence)
    || !successorMatches(row.manifest, successor)) throw fail()
  const proof = await proveUncommittedAuxiliaryAbsence(runDir, row.manifest.aux_id, row.attempt.generation)
  if (!allAbsent(proof)) throw fail()
  return receipt
}

export async function retireNeverBookedReservation(runDir, row, successor, commitClaim) {
  if (!commitClaim) throw fail()
  return withCommitLock(runDir, async () => {
    if (!successorMatches(row.manifest, successor)) return null
    const previous = await readReservationRetirement(runDir, row)
    if (previous) return previous
    const proof = await proveUncommittedAuxiliaryAbsence(runDir, row.manifest.aux_id, row.attempt.generation)
    if (!allAbsent(proof)) return null
    const receipt = retirementReceipt(row, successor, proof)
    await writeJsonAtomic(pathFor(runDir, row), receipt)
    return receipt
  }, { claim: commitClaim })
}
