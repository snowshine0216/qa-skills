// Artifact ledger — PURE (pinned by tests/tracePurity.test.mjs).
//
// Paths and hashes, never bodies. The durable record at
// <main-root>/runs/<skill>/<feature>/<run-id>.json has to stay around ~100 KB
// and survive `output/` being cleaned up; a run emits ~200 artifacts, so
// inlining any of them would put the record's survival in competition with the
// tree it is meant to outlive.
//
// One entry per PATH, not per record: a file phase2 writes and phase3 reads is
// one artifact seen twice, and two rows would double every count downstream.
//
// The merge rule is the load-bearing part. `bytes: 0` is a real empty file;
// `bytes: null` is "nobody looked" (see events.mjs). A later row that did not
// measure must not erase an earlier row that did — otherwise a phase3 input
// declaration, written when the file was momentarily unreadable, silently wipes
// the size and hash phase2 recorded when it wrote the thing.
import { keyOf } from '../cost-tracker/lifecycle.mjs'

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

const isMeasured = (value) => value !== null && value !== undefined

function merge(entry, record) {
  const recordKey = keyOf(record.stage, record.attempt)
  const touch = { key: recordKey, direction: record.direction, ts: record.ts ?? null }
  const seen = entry.touched_by.some((prior) => prior.key === touch.key && prior.direction === touch.direction)
  const relocation = typeof record.relocated_to === 'string' && record.relocated_to.trim()
    ? record.relocated_to.trim()
    : null
  const relocationState = record.present === true
    ? { relocated_to: null, relocation_key: null }
    : relocation
      ? { relocated_to: relocation, relocation_key: recordKey }
      : record.direction !== 'out' || record.declared !== true || entry.relocation_key === recordKey
        ? { relocated_to: entry.relocated_to, relocation_key: entry.relocation_key }
        : { relocated_to: null, relocation_key: null }
  const stateKey = record.direction === 'out' && record.declared === true
    && typeof record.present === 'boolean'
    ? recordKey
    : entry.state_key

  return {
    ...entry,
    declared: entry.declared || record.declared === true,
    // `present` is the CURRENT state, so the newest observation wins outright —
    // an artifact that was there and is now gone is a fact worth surfacing.
    present: typeof record.present === 'boolean' ? record.present : entry.present,
    state_key: stateKey,
    ...relocationState,
    bytes: isMeasured(record.bytes) ? record.bytes : entry.bytes,
    sha256: isMeasured(record.sha256) ? record.sha256 : entry.sha256,
    directions: entry.directions.includes(record.direction) ? entry.directions : [...entry.directions, record.direction],
    touched_by: seen ? entry.touched_by : [...entry.touched_by, touch],
  }
}

function seed(record) {
  return {
    path: record.path,
    declared: false,
    present: null,
    state_key: null,
    relocated_to: null,
    relocation_key: null,
    bytes: null,
    sha256: null,
    directions: [],
    touched_by: [],
  }
}

/**
 * Pure: one entry per artifact path, sorted by path.
 *
 * `missing` is exactly the row worth reading first — a phase DECLARED it would
 * write this file and the file is not there. An undeclared absence is not a
 * finding (nothing promised it), and an absent INPUT is the reading phase's
 * problem, reported by that phase's own step or gate rather than as a broken
 * promise about an output.
 */
export function buildArtifactLedger({ traceRecords = [] } = {}) {
  const byPath = new Map()
  const scopedOutput = new Map()
  const scopedId = (key, path) => JSON.stringify([key, path])

  for (const record of rows(traceRecords)) {
    if (record.kind !== 'io' || !record.path) continue
    byPath.set(record.path, merge(byPath.get(record.path) ?? seed(record), record))
    if (record.direction !== 'out') continue
    const key = keyOf(record.stage, record.attempt)
    const id = scopedId(key, record.path)
    const previous = scopedOutput.get(id) ?? { present: null, relocated_to: null }
    const relocation = typeof record.relocated_to === 'string' && record.relocated_to.trim()
      ? record.relocated_to.trim()
      : null
    scopedOutput.set(id, {
      present: typeof record.present === 'boolean' ? record.present : previous.present,
      relocated_to: record.present === true ? null : (relocation ?? previous.relocated_to),
    })
  }

  const resolves = (key, path, visited = new Set()) => {
    const id = scopedId(key, path)
    if (visited.has(id)) return false
    const scoped = scopedOutput.get(id)
    const current = byPath.get(path)
    if (!scoped || !current) return false
    if (scoped.present === true) return current.present === true
    if (!scoped.relocated_to || scoped.relocated_to === path) return false
    return resolves(key, scoped.relocated_to, new Set(visited).add(id))
  }

  return [...byPath.values()]
    .map((entry) => {
      const { relocation_key: _relocationKey, ...publicEntry } = entry
      const relocationPresent = Boolean(entry.relocation_key && entry.relocated_to
        && resolves(entry.relocation_key, entry.relocated_to))
      return {
        ...publicEntry,
        relocation_present: relocationPresent,
        directions: [...entry.directions].sort(),
        missing: entry.declared && entry.directions.includes('out')
          && entry.present === false && !relocationPresent,
      }
    })
    .sort((left, right) => left.path.localeCompare(right.path))
}
