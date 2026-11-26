// A parsed test-results.md (lib/qa-plans/parseRun.mjs) → the facts a test_run record needs. PURE.
// Unknown is null, never 0: no results file, no Summary **All** row or no run state stays null.

const COUNT_KEYS = Object.freeze([['pass', 'pass'], ['fail', 'fail'], ['blocked', 'blocked'], ['not_run', 'notRun'], ['total', 'total']])

const countOrNull = (v) => (Number.isFinite(v) ? v : null)
const lengthOrNull = (v) => (Array.isArray(v) ? v.length : null)

// parseRunState status → 'finished' | 'paused' | the first word, lower-case.
const stateOf = (runState) => {
  const status = typeof runState?.status === 'string' ? runState.status.trim().toLowerCase() : ''
  if (status === '') return null
  if (status.startsWith('finished')) return 'finished'
  if (status.startsWith('paused')) return 'paused'
  return status.split(/[\s:]+/)[0]
}

const countsOf = (summary) => {
  const all = (Array.isArray(summary) ? summary : []).find((row) => row.priority === 'All')
  return Object.fromEntries(COUNT_KEYS.map(([key, from]) => [key, countOrNull(all?.[from])]))
}

/** parseRun output (or null) → { state, build, counts: { pass, fail, blocked, not_run, total }, defect_candidates, automation_candidates }. */
export const runFactsOf = (parsedRun) => ({
  state: stateOf(parsedRun?.runState),
  build: typeof parsedRun?.header?.build === 'string' && parsedRun.header.build !== '' ? parsedRun.header.build : null,
  counts: countsOf(parsedRun?.summary),
  defect_candidates: lengthOrNull(parsedRun?.defectCandidates),
  automation_candidates: lengthOrNull(parsedRun?.automationCandidates),
})
