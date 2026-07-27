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

export const RUN_STATUSES = Object.freeze(['finalized', 'in_progress', 'abandoned'])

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
 * Pure: `finalized` | `in_progress` | `abandoned`.
 *
 * `started_at` backs up the activity tail because a run can be minted, write
 * `run.json`, and die before emitting a single trace record. With NO timestamp
 * of any kind the age is unbounded, not zero — so the answer is `abandoned`.
 * Defaulting that case to `in_progress` would park a dead directory in the
 * "still working, leave it alone" bucket permanently.
 */
export function classifyRunStatus({
  finalizedAt = null,
  lastActivityAt = null,
  startedAt = null,
  now = null,
  stalenessMs = DEFAULT_STALENESS_MS,
} = {}) {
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
 */
export function isGateEvaluable(status) {
  return RUN_STATUSES.includes(status) && status !== IN_PROGRESS
}
