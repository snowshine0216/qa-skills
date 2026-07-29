// Run-status predicates — PURE (pinned by tests/tracePurity.test.mjs). `now` is
// a PARAMETER, exactly as a record timestamp is in events.mjs: a reducer that
// reads the clock cannot be replayed, and "same input -> byte-identical output"
// would be measuring when the test ran.
//
// Mid-flight and abandoned runs are FIRST-CLASS (plan decision 13). Three run
// dirs on disk right now — BCED-4945, BCIN-99999, `create` — carry
// `finalized_at: null` and were last touched months ago. A finalize-only record
// would make them invisible forever, which is the exact failure class this plan
// exists to stop.
//
// The distinction that matters is between a run that is PAUSED and one that is
// DEAD, and it cannot be read off `finalized_at` alone. The median run is ~1.6 h
// and stops at every SPAWN_MANIFEST waiting for the agent to dispatch a
// subagent, so a quiet trace tail is the normal state of a healthy run. Only the
// AGE of that quiet separates the two.

// `unknown` is the fourth, and it is not a fourth POSITION on the same scale —
// it is the absence of a reading. Every other status is derived from run.json's
// own fields, so when that file cannot be read there is no evidence for any of
// them. It exists because the answer used to be `in_progress`, the ONE status
// that makes the completeness gate stand down: a run whose trace writer died
// and whose state file was then truncated reduced to a report byte-identical to
// a run that never started, and the dashboard painted it as unremarkably
// mid-flight. See reportIo.mjs's readRunJson for where the distinction is made.
export const RUN_STATUSES = Object.freeze(['finalized', 'in_progress', 'abandoned', 'unknown'])

// Six hours. BCIN-8194's real run spanned 08:46 to 13:23 — 4.6 h wall clock with
// operator-length pauses inside it — so a window tighter than that would have
// declared a healthy run dead mid-flight. Deliberately generous: calling a live
// run abandoned costs a false alarm on every real run, while calling a dead run
// in_progress costs one stale row until the next report.
export const DEFAULT_STALENESS_MS = 6 * 60 * 60 * 1000

const IN_PROGRESS = 'in_progress'

function parsedMs(value) {
  const ms = Date.parse(String(value ?? '').trim())
  return Number.isFinite(ms) ? ms : null
}

/**
 * Pure: the newest usable timestamp across any number of record arrays, as an
 * ISO string, or null when none of them carries one.
 *
 * Reads BOTH `ts` (the trace record field) and `timestamp` (the cost-tracker
 * field) so one call covers both channels. A row whose timestamp is missing or
 * unparsable is skipped rather than thrown on — a truncated trailing line is
 * most likely in exactly the crashed runs whose status matters most.
 */
export function latestActivityTs(sources = []) {
  let newestMs = null
  let newest = null

  for (const rows of Array.isArray(sources) ? sources : []) {
    for (const row of Array.isArray(rows) ? rows : []) {
      const raw = row?.ts ?? row?.timestamp
      const ms = parsedMs(raw)
      if (ms === null || (newestMs !== null && ms <= newestMs)) continue
      newestMs = ms
      newest = String(raw)
    }
  }

  return newest
}

/**
 * Pure: `finalized` | `in_progress` | `abandoned` | `unknown`.
 *
 * `started_at` backs up the activity tail because a run can be minted, write
 * `run.json`, and die before emitting a single trace record. With NO timestamp
 * of any kind the age is unbounded, not zero — so the answer is `abandoned`.
 * Defaulting that case to `in_progress` would park a dead directory in the
 * "still working, leave it alone" bucket permanently.
 *
 * `stateUnreadable` short-circuits BEFORE any field is consulted, and that
 * ordering is the point: `finalizedAt`, `startedAt` and the sticky flag all
 * come out of the file the caller just told us it could not read, so their
 * nulls mean "could not look" rather than "not recorded". Deciding a status
 * from them would be a guess wearing the same word as a measurement.
 */
export function classifyRunStatus({
  finalizedAt = null,
  lastActivityAt = null,
  startedAt = null,
  now = null,
  stalenessMs = DEFAULT_STALENESS_MS,
  stateUnreadable = false,
} = {}) {
  if (stateUnreadable === true) return 'unknown'
  if (parsedMs(finalizedAt) !== null) return 'finalized'

  const activityMs = parsedMs(lastActivityAt) ?? parsedMs(startedAt)
  const nowMs = parsedMs(now)
  if (activityMs === null || nowMs === null) return 'abandoned'

  return nowMs - activityMs > stalenessMs ? 'abandoned' : IN_PROGRESS
}

/**
 * Pure: may the completeness gate return a verdict for a run in this status?
 *
 * False for `in_progress` only. A live run legitimately has open stages and
 * undelivered artifacts, and rendering those as violations would make every
 * healthy run look broken (plan decision 13). An ABANDONED run is the opposite
 * case: it will never progress, so its gaps are findings, and suppressing them
 * is the silence this plan removes. An unrecognized status is not evaluable,
 * because judging a run whose state we cannot name is a guess.
 *
 * `unknown` IS evaluable, and the asymmetry with the unrecognized case is
 * deliberate. An unrecognized status is a string nothing in this system
 * produced; `unknown` is one this system produces on purpose, for a run whose
 * state file could not be read — a fact it has to be able to say out loud.
 * Making it non-evaluable would rebuild the exact blindness it was minted to
 * remove, differing only in the word on the status pill.
 */
export function isGateEvaluable(status) {
  return RUN_STATUSES.includes(status) && status !== IN_PROGRESS
}
