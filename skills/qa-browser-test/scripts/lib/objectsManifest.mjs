import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { isSubObjectV1 } from './subObjectV1.mjs'

export const STATUSES = ['pending', 'in_progress', 'created', 'partial', 'failed']

export function isValidStatus(status) {
  return STATUSES.includes(status)
}

const FILE = 'objects_to_create.json'

export async function readObjectsManifest(runDir) {
  return readJson(join(runDir, FILE), null)
}

export async function writeObjectsManifest(runDir, manifest) {
  await writeJsonAtomic(join(runDir, FILE), manifest)
}

const RUNTIME_TERMINAL = new Set(['in_progress', 'created', 'partial', 'failed'])

export function updateEntryStatus(manifest, idOrName, fields) {
  if (isSubObjectV1(manifest)) {
    if (fields.status !== undefined && !isValidStatus(fields.status)) {
      throw new Error(`updateEntryStatus: invalid status "${fields.status}"`)
    }
    if (!manifest.objects.some((o) => o.id === idOrName)) {
      throw new Error(`updateEntryStatus: unknown object id "${idOrName}"`)
    }
    const objects = manifest.objects.map((o) => (o.id === idOrName ? { ...o, ...fields } : o))
    return { ...manifest, objects }
  }
  if (fields.status !== undefined && !isValidStatus(fields.status)) {
    throw new Error(`updateEntryStatus: invalid status "${fields.status}"`)
  }
  const replace = (arr) => arr.map((e) => e.name === idOrName ? { ...e, ...fields } : e)
  const strategy_objects = replace(manifest.strategy_objects || [])
  const standalone_files = replace(manifest.standalone_files || [])
  return { ...manifest, strategy_objects, standalone_files }
}

export function summarizeStatus(manifest) {
  if (isSubObjectV1(manifest)) {
    const counts = { total: manifest.objects.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
    for (const o of manifest.objects) {
      const s = RUNTIME_TERMINAL.has(o.status) ? o.status : 'pending'
      counts[s] += 1
    }
    return counts
  }
  const all = [
    ...(manifest.strategy_objects || []),
    ...(manifest.standalone_files || []),
  ]
  const counts = { total: all.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
  for (const entry of all) {
    const s = isValidStatus(entry.status) ? entry.status : 'pending'
    counts[s] += 1
  }
  return counts
}
