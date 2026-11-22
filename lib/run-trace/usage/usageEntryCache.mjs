// Per-transcript cache of parsed usage entries — the I/O boundary, plus the pure allowlist.
//
// <cacheDir>/transcripts/<sha256(path) prefix>.json holds { schema, size, mtimeMs, entries } for
// one transcript, so an unchanged transcript (same size and mtime) is not read and parsed again.
// Only numbers, timestamps and model ids are stored: no message text, and not the path itself
// (the file name is its hash). A cache file that fails the allowlist is treated as absent.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { INVALID_MODEL, isModelId } from './modelId.mjs'

const SCHEMA = 1
const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/
const NUMBER_KEYS = Object.freeze(['input', 'output', 'cacheRead', 'cacheCreation', 'cacheCreation5m', 'cacheCreation1h'])

const isCount = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
const isTs = (v) => typeof v === 'string' && TS.test(v)
const isModel = (v) => v === INVALID_MODEL || isModelId(v)
const isEntry = (e) => e !== null && typeof e === 'object' && isTs(e.ts) && isModel(e.model) && NUMBER_KEYS.every((k) => isCount(e[k]))
const pickEntry = (e) => ({ ts: e.ts, model: e.model, ...Object.fromEntries(NUMBER_KEYS.map((k) => [k, e[k]])) })

// Pure: a stored value → its entries when it matches the transcript's size and mtime, else null.
export const cachedEntries = (value, { size, mtimeMs }) => {
  if (value?.schema !== SCHEMA || value.size !== size || value.mtimeMs !== mtimeMs) return null
  return Array.isArray(value.entries) && value.entries.every(isEntry) ? value.entries.map(pickEntry) : null
}

export const entryCacheFile = (cacheDir, path) =>
  join(cacheDir, 'transcripts', `${createHash('sha256').update(path).digest('hex').slice(0, 32)}.json`)

export const loadUsageEntries = (cacheDir, path, key) => {
  try {
    return cachedEntries(JSON.parse(readFileSync(entryCacheFile(cacheDir, path), 'utf8')), key)
  } catch {
    return null
  }
}

// Entries that fail the allowlist (e.g. a timestamp that is not ISO-8601) are not cached at all.
export const saveUsageEntries = (cacheDir, path, { size, mtimeMs }, entries) => {
  if (!entries.every(isEntry)) return
  const file = entryCacheFile(cacheDir, path)
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    mkdirSync(join(cacheDir, 'transcripts'), { recursive: true })
    writeFileSync(temp, JSON.stringify({ schema: SCHEMA, size, mtimeMs, entries: entries.map(pickEntry) }))
    renameSync(temp, file)
  } catch {
    // A cache that cannot be written only costs a re-parse next time.
  } finally {
    rmSync(temp, { force: true })
  }
}
