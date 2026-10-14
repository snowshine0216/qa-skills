import { readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { readReservationRetirement } from './auxiliaryBudgetRetirement.mjs'

async function exactRetirement(runDir, path, attempt) {
  const root = join(runDir, 'auxiliary', attempt.aux_id ?? '')
  if (path !== join(root, 'attempts', String(attempt.generation), 'attempt.json')) return false
  try {
    const manifest = await readJson(join(root, 'manifest.json'), null)
    if (!manifest || manifest.aux_id !== attempt.aux_id) return false
    return Boolean(await readReservationRetirement(runDir, { manifest, attempt }))
  } catch {
    // Invalid or changed retirement authority preserves the reservation hold.
    return false
  }
}

function directoryIdentity(runDir, path) {
  const parts = relative(join(runDir, 'auxiliary'), path).split(sep)
  const generation = Number(parts[2])
  return { unit_id: parts[0], generation,
    exact: parts.length === 4 && /^aux-[a-f0-9]{64}$/.test(parts[0])
      && parts[1] === 'attempts' && parts[3] === 'attempt.json'
      && Number.isSafeInteger(generation) && generation > 0
      && String(generation) === parts[2] }
}

function validAttempt(attempt, identity, path) {
  return identity.exact && attempt && typeof attempt === 'object' && !Array.isArray(attempt)
    && attempt.schema_version === 'qbt-auxiliary-attempt/v1'
    && attempt.aux_id === identity.unit_id && attempt.generation === identity.generation
    && ['reserved', 'dispatched'].includes(attempt.status)
    && typeof attempt.deadline === 'string' && Number.isFinite(Date.parse(attempt.deadline))
    && attempt.output_path === join(path, '..', 'result.json')
}

function uncertainReservations(identity, attempt) {
  const claimedId = attempt?.aux_id
  const ids = typeof claimedId === 'string' && /^aux-[a-f0-9]{64}$/.test(claimedId)
    ? [...new Set([identity.unit_id, claimedId])] : [identity.unit_id]
  return ids.map(unit_id => ({ unit_id, generation: identity.generation, quiescence_hold: true }))
}

async function outstandingReservation(runDir, path) {
  const { value: attempt, failure } = await readJsonOrFailure(path, null)
  const identity = directoryIdentity(runDir, path)
  if (failure || !validAttempt(attempt, identity, path)) return uncertainReservations(identity, attempt)
  if (await exactRetirement(runDir, path, attempt)) return []
  return [{ ...attempt, unit_id: identity.unit_id }]
}

export async function readPolicyReservations(runDir) {
  const root = join(runDir, 'auxiliary')
  const names = await readdir(root, { recursive: true }).catch(error => (
    error.code === 'ENOENT' ? [] : Promise.reject(error)
  ))
  const rows = await Promise.all(names.filter(name => name.endsWith('attempt.json'))
    .map(name => outstandingReservation(runDir, join(root, name))))
  return rows.flat()
}
