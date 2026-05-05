import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../lib/json-io.mjs'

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

export function updateEntryStatus(manifest, name, fields) {
  if (fields.status !== undefined && !isValidStatus(fields.status)) {
    throw new Error(`updateEntryStatus: invalid status "${fields.status}"`)
  }
  const replace = (arr) => arr.map((e) => e.name === name ? { ...e, ...fields } : e)
  const strategy_objects = replace(manifest.strategy_objects || [])
  const standalone_files = replace(manifest.standalone_files || [])
  return { ...manifest, strategy_objects, standalone_files }
}

export function summarizeStatus(manifest) {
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
