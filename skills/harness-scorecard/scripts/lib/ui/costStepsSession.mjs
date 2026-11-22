// One session of a Cost by step view (SPEC-verify-areview-cost §3 rule 3, §4.8). Pure.
// Session total = Σ runs + "(shared)" once + rest of session + not recorded. The total is the
// session's reported figure when one run is wholly the session (its run total is that figure), else
// the priced total from the same usage entries as the parts. A session whose runs have no step
// records and no readable transcript is unsplit: its reported figure is the whole "not recorded"
// part. Unknown stays unknown: a null part never reconciles as 0.
const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']
const USD_EPSILON = 1e-6

export const tokenTotal = (t) => (t && typeof t === 'object' ? TOKEN_KEYS.reduce((sum, k) => sum + (t[k] ?? 0), 0) : null)
export const sumOrNull = (values) => (values.some((v) => v === null || v === undefined) ? null : values.reduce((a, b) => a + b, 0))

const reportedOf = (row) => (row.facts.status === 'reported' && Number.isFinite(row.facts.costUsd) ? row.facts.costUsd : null)
const pricedRunUsd = (t) => (t.usdSource === 'reported' ? t.pricedUsd ?? null : t.usd ?? null)
const usdOf = (p) => p?.usd ?? null

const reconciles = (view) => {
  const sum = sumOrNull([view.runsSum, view.shared, view.restOfSession, view.notRecorded])
  return sum !== null && view.total !== null && Math.abs(sum - view.total) < USD_EPSILON
}

const unsplitView = (reportedUsd) => ({
  total: reportedUsd, usdSource: reportedUsd === null ? null : 'reported', runsSum: 0,
  shared: null, restOfSession: null, notRecorded: reportedUsd, wholeSessionUnsplit: true, reconciles: reportedUsd !== null,
})

const splitView = ({ summary, recorded, reportedUsd }) => {
  const wholly = recorded.length === 1 && recorded[0].usdSource === 'reported'
  const priced = usdOf(summary?.pricedTotal)
  const total = wholly ? reportedUsd : priced ?? reportedUsd
  const view = {
    total, usdSource: total === null ? null : wholly || priced === null ? 'reported' : 'priced',
    runsSum: sumOrNull(recorded.map(wholly ? (t) => t.usd : pricedRunUsd)),
    shared: usdOf(summary?.shared), restOfSession: usdOf(summary?.restOfSession), notRecorded: usdOf(summary?.notRecorded), wholeSessionUnsplit: false,
  }
  return { ...view, reconciles: reconciles(view) }
}

// row: the session-usage row; runRows: its run-cost rows of the view's skills; runCount and
// notRecordedRuns: how many of its runs the view lists, and how many have no step records.
export const sessionView = ({ row, runRows, runCount, notRecordedRuns }) => {
  const summary = runRows[0]?.facts.session ?? null
  const recorded = runRows.map((r) => r.facts.totals).filter(Boolean)
  const reportedUsd = reportedOf(row)
  const unsplit = recorded.length === 0 && usdOf(summary?.pricedTotal) === null
  return {
    runtime: row.facts.runtime ?? null, sessionId: row.facts.sessionId ?? null, startedAt: row.facts.firstStartedAt ?? null, date: row.date,
    runs: runCount, notRecordedRuns, reportedUsd, rateAsOf: summary?.rateAsOf ?? null,
    sharedRuns: summary?.shared?.runs?.length ?? 0, sharedTokens: tokenTotal(summary?.shared?.tokens),
    notRecordedTokens: unsplit ? null : tokenTotal(summary?.notRecorded?.tokens),
    ...(unsplit ? unsplitView(reportedUsd) : splitView({ summary, recorded, reportedUsd })),
  }
}
