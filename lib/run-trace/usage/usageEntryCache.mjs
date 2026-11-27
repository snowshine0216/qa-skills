// Per-transcript cache of parsed usage entries — the I/O boundary, plus the pure allowlist.
//
// <cacheDir>/transcripts/<sha256(path) prefix>.json holds { schema, size, mtimeMs, entries, intervals, requests }
// for one transcript (its usage entries, its active intervals, activeIntervals.mjs, and its api requests
// { ts, model, effort }, apiRequests.mjs; schema 3 added requests, so an older file is re-parsed), so an
// unchanged transcript (same size and mtime) is not read and parsed again. Only numbers, timestamps
// and model ids are stored: no message text, and not the path itself (the file name is its hash).
// A cache file that fails the allowlist, or was written by an older schema, is treated as absent.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { INVALID_MODEL, isModelId } from './modelId.mjs'
import { isEffort } from './apiRequests.mjs'

const SCHEMA = 3
const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/
const NUMBER_KEYS = Object.freeze(['input', 'output', 'cacheRead', 'cacheCreation', 'cacheCreation5m', 'cacheCreation1h'])

const isCount = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0
const isTs = (v) => typeof v === 'string' && TS.test(v)
const isModel = (v) => v === INVALID_MODEL || isModelId(v)
const isEntry = (e) => e !== null && typeof e === 'object' && isTs(e.ts) && isModel(e.model) && NUMBER_KEYS.every((k) => isCount(e[k]))
const pickEntry = (e) => ({ ts: e.ts, model: e.model, ...Object.fromEntries(NUMBER_KEYS.map((k) => [k, e[k]])) })
const isInterval = (i) => i !== null && typeof i === 'object' && isTs(i.ts) && isCount(i.ms)
const pickInterval = (i) => ({ ts: i.ts, ms: i.ms })
const isRequest = (r) => r !== null && typeof r === 'object' && isTs(r.ts) && (r.model === null || isModelId(r.model)) && (r.effort === null || isEffort(r.effort))
const pickRequest = (r) => ({ ts: r.ts, model: r.model, effort: r.effort })
const allOf = (list, valid) => Array.isArray(list) && list.every(valid)

// Pure: a stored value → { usage, intervals, requests } when it matches the transcript's size and mtime, else null.
export const cachedActivity = (value, { size, mtimeMs }) => {
  if (value?.schema !== SCHEMA || value.size !== size || value.mtimeMs !== mtimeMs) return null
  if (!allOf(value.entries, isEntry) || !allOf(value.intervals, isInterval) || !allOf(value.requests, isRequest)) return null
  return { usage: value.entries.map(pickEntry), intervals: value.intervals.map(pickInterval), requests: value.requests.map(pickRequest) }
}

export const entryCacheFile = (cacheDir, path) =>
  join(cacheDir, 'transcripts', `${createHash('sha256').update(path).digest('hex').slice(0, 32)}.json`)

export const loadActivity = (cacheDir, path, key) => {
  try {
    return cachedActivity(JSON.parse(readFileSync(entryCacheFile(cacheDir, path), 'utf8')), key)
  } catch {
    return null
  }
}

// Values that fail the allowlist (e.g. a timestamp that is not ISO-8601) are not cached at all.
export const saveActivity = (cacheDir, path, { size, mtimeMs }, { usage, intervals, requests }) => {
  if (!allOf(usage, isEntry) || !allOf(intervals, isInterval) || !allOf(requests, isRequest)) return
  const file = entryCacheFile(cacheDir, path)
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    mkdirSync(join(cacheDir, 'transcripts'), { recursive: true })
    writeFileSync(temp, JSON.stringify({ schema: SCHEMA, size, mtimeMs, entries: usage.map(pickEntry), intervals: intervals.map(pickInterval), requests: requests.map(pickRequest) }))
    renameSync(temp, file)
  } catch {
    // A cache that cannot be written only costs a re-parse next time.
  } finally {
    rmSync(temp, { force: true })
  }
}
