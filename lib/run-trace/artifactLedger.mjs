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
  const touch = { key: keyOf(record.stage, record.attempt), direction: record.direction, ts: record.ts ?? null }
  const seen = entry.touched_by.some((prior) => prior.key === touch.key && prior.direction === touch.direction)

  return {
    ...entry,
    declared: entry.declared || record.declared === true,
    // `present` is the CURRENT state, so the newest observation wins outright —
    // an artifact that was there and is now gone is a fact worth surfacing.
    present: typeof record.present === 'boolean' ? record.present : entry.present,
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

  for (const record of rows(traceRecords)) {
    if (record.kind !== 'io' || !record.path) continue
    byPath.set(record.path, merge(byPath.get(record.path) ?? seed(record), record))
  }

  return [...byPath.values()]
    .map((entry) => ({
      ...entry,
      directions: [...entry.directions].sort(),
      missing: entry.declared && entry.directions.includes('out') && entry.present === false,
    }))
    .sort((left, right) => left.path.localeCompare(right.path))
}
