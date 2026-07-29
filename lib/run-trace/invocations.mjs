// The invocation reducer — PURE (pinned by tests/tracePurity.test.mjs).
//
// One row per `<stage>::<attempt>` saying what that attempt was CALLED WITH:
// the entry point, the resolved parameters, and the agent prompts it was handed.
//
// It exists because "inputs" was previously answered only in FILES, and only
// for the six phases that happened to have a prerequisite table. A phase's real
// inputs are its arguments as much as its reads: `phase4a` reading
// `artifact_lookup.md` says nothing about which round it was on, which drafting
// mode was in force, or which prompt the subagent received — and without those
// the stage cannot be reproduced from its own trace.
//
// THE ABSENT ROW IS THE LOAD-BEARING CASE. `invocationFor` returns null, never
// `{}`, for a stage with no record. Every run on disk today predates this
// capture, so "no parameters were recorded" is the common answer, and rendering
// it as an empty parameter table would state as measured fact the very thing
// nobody measured. The caller turns that null into an `unmeasurable` reason.
import { keyOf } from '../cost-tracker/lifecycle.mjs'

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])
const orNull = (value) => {
  const text = String(value ?? '').trim()
  return text || null
}

// Copied on the way out, so a consumer holding a folded row cannot reach back
// into the record array a later reducer is still reading.
const plainObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {})

function invocationRow(record) {
  return {
    key: keyOf(record.stage, record.attempt),
    stage: orNull(record.stage),
    attempt: record.attempt,
    ts: orNull(record.ts),
    entry: orNull(record.entry),
    params: plainObject(record.params),
    prompt_paths: Array.isArray(record.prompt_paths) ? [...record.prompt_paths] : [],
    manifest_path: orNull(record.manifest_path),
  }
}

/**
 * Pure: one row per stage attempt that recorded an invocation, in first-seen
 * order.
 *
 * A resumed process re-opens a stage and writes a SECOND row for the same
 * attempt. The last one wins — it is what the attempt finally ran with, the
 * same rule stageRollup applies to a stage's outcome — while the row keeps its
 * first-seen position so the section reads in pipeline order rather than in
 * resume order.
 */
export function foldInvocations(traceRecords = []) {
  const byKey = new Map()
  for (const record of rows(traceRecords)) {
    if (record.kind !== 'invocation') continue
    const row = invocationRow(record)
    byKey.set(row.key, row)
  }
  return [...byKey.values()]
}

/**
 * Pure: the invocation for one stage attempt, or **null** when none was
 * recorded.
 *
 * Null and `{}` are different answers and must never collapse: `{}` is "this
 * stage was called with no allowlisted parameters", null is "nobody recorded
 * what this stage was called with". Every run written before v0.15.68.0 answers
 * null for every stage, and a caller that renders that as an empty table has
 * reproduced the silent absence this subsystem exists to remove.
 */
export function invocationFor(invocations, stage, attempt) {
  const key = keyOf(stage, attempt)
  return rows(invocations).find((row) => row.key === key) ?? null
}
