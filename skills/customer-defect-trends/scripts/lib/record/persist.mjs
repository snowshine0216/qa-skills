import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { validateRecord } from './schema.mjs'

export function recordPath(outputRoot, key) {
  if (typeof key !== 'string' || key.includes('/') || key.includes('\\') || key.includes('..')) {
    throw new Error(`unsafe record key: ${key}`)
  }
  return join(outputRoot, 'records', `${key}.json`)
}

export async function writeRecord(outputRoot, record) {
  const valid = validateRecord(record)
  const path = recordPath(outputRoot, valid.key)
  await writeJsonAtomic(path, valid)
  return path
}

export async function readRecord(outputRoot, key) {
  const value = await readJson(recordPath(outputRoot, key), null)
  return value ? validateRecord(value) : null
}

const byKey = (left, right) => left.key.localeCompare(right.key)

export async function listRecords(outputRoot) {
  const dir = join(outputRoot, 'records')
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
  const records = await Promise.all(
    files.map(async (entry) => validateRecord(await readJson(join(dir, entry.name)))),
  )
  return records.toSorted(byKey)
}
