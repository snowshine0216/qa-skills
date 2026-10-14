import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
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

async function outstandingReservation(runDir, path) {
  const attempt = await readJson(path, null)
  if (!['reserved', 'dispatched'].includes(attempt?.status)) return null
  if (await exactRetirement(runDir, path, attempt)) return null
  return { ...attempt, unit_id: attempt.aux_id }
}

export async function readPolicyReservations(runDir) {
  const root = join(runDir, 'auxiliary')
  const names = await readdir(root, { recursive: true }).catch(error => (
    error.code === 'ENOENT' ? [] : Promise.reject(error)
  ))
  const rows = await Promise.all(names.filter(name => name.endsWith('attempt.json'))
    .map(name => outstandingReservation(runDir, join(root, name))))
  return rows.filter(Boolean)
}
