// One session of a function's Cost by step view (SPEC-verify-areview-cost §3 rule 3, §4.8). Pure.
// Per function: session total = its runs + its own "(shared)" groups + its own not-recorded usage +
// the other functions' part + rest of session. A session part (sessionParts.mjs) is the function's
// when every run in it is; any other part, and the other functions' run totals, are the other
// functions' part, so a session spanning two functions adds up in each view and no part is shown
// as "(shared)" by two of them. The total is the session's reported figure when one run is wholly
// the session (its run total is that figure), else the priced total from the same usage entries.
// A session whose runs have no step records and no readable transcript is unsplit: its reported
// figure is the whole "not recorded" part. Unknown stays unknown: a null part never reconciles as 0,
// and a priced total an unpriced model leaves unknown is unknown, with the model named.
import { notRecordedPartsOf, sharedPartsOf } from '../metrics/sessionParts.mjs'

const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']
const USD_EPSILON = 1e-6

export const tokenTotal = (t) => (t && typeof t === 'object' ? TOKEN_KEYS.reduce((sum, k) => sum + (t[k] ?? 0), 0) : null)
export const sumOrNull = (values) => (values.some((v) => v === null || v === undefined) ? null : values.reduce((a, b) => a + b, 0))

const reportedOf = (row) => (row.facts.status === 'reported' && Number.isFinite(row.facts.costUsd) ? row.facts.costUsd : null)
const pricedRunUsd = (t) => (t.usdSource === 'reported' ? t.pricedUsd ?? null : t.usd ?? null)
const usdOf = (p) => p?.usd ?? null
const usdSum = (parts) => sumOrNull(parts.map(usdOf))
const tokenSum = (parts) => sumOrNull(parts.map((p) => tokenTotal(p.tokens)))

// The session parts of one function: its shared groups and not-recorded usage, and the other
// functions' parts. Shared usage whose runs all have no step records (a legacy session's runs share
// one stamp window) is not an overlap of recorded runs: it joins the not-recorded usage.
export const functionParts = (summary, { skillOf, skills }) => {
  const unrecorded = new Set(summary?.notRecorded?.runs ?? [])
  const isMine = (p) => p.runs.every((k) => skills.has(skillOf.get(k)))
  const shared = sharedPartsOf(summary)
  const folded = shared.filter((p) => p.runs.every((k) => unrecorded.has(k)))
  const kept = shared.filter((p) => !folded.includes(p))
  const notRecorded = [...notRecordedPartsOf(summary), ...folded]
  return { shared: kept.filter(isMine), notRecorded: notRecorded.filter(isMine), other: [...kept, ...notRecorded].filter((p) => !isMine(p)) }
}

const reconciles = (view) => {
  const sum = sumOrNull([view.runsSum, view.shared, view.notRecorded, view.otherFunctions, view.restOfSession])
  return sum !== null && view.total !== null && Math.abs(sum - view.total) < USD_EPSILON
}

const unsplitView = (reportedUsd) => ({
  total: reportedUsd, usdSource: reportedUsd === null ? null : 'reported', unpricedModels: [], runsSum: 0,
  shared: null, restOfSession: null, notRecorded: reportedUsd, otherFunctions: 0, wholeSessionUnsplit: true, reconciles: reportedUsd !== null,
})

const totalOf = ({ summary, wholly, reportedUsd }) => {
  const priced = usdOf(summary?.pricedTotal)
  const unpricedModels = summary?.pricedTotal?.unpricedModels ?? []
  if (wholly) return { total: reportedUsd, usdSource: reportedUsd === null ? null : 'reported', unpricedModels: [] }
  if (priced === null && unpricedModels.length > 0) return { total: null, usdSource: null, unpricedModels }
  const total = priced ?? reportedUsd
  return { total, usdSource: total === null ? null : priced === null ? 'reported' : 'priced', unpricedModels: [] }
}

const splitView = ({ summary, recorded, parts, otherRuns, reportedUsd }) => {
  const wholly = recorded.length === 1 && recorded[0].usdSource === 'reported'
  const head = totalOf({ summary, wholly, reportedUsd })
  const view = {
    ...head, runsSum: sumOrNull(recorded.map(wholly ? (t) => t.usd : pricedRunUsd)),
    shared: usdSum(parts.shared), notRecorded: usdSum(parts.notRecorded), restOfSession: usdOf(summary?.restOfSession),
    otherFunctions: sumOrNull([...parts.other.map(usdOf), ...otherRuns.map(pricedRunUsd)]), wholeSessionUnsplit: false,
  }
  return { ...view, reconciles: head.unpricedModels.length > 0 ? null : reconciles(view) }
}

// row: the session-usage row; runRows: its run-cost rows of the view's skills; allRunRows: all its
// run-cost rows; skills: the view's run skills; runCount and notRecordedRuns: how many of its runs
// the view lists, and how many have no step records.
export const sessionView = ({ row, runRows, allRunRows = runRows, skills, runCount, notRecordedRuns }) => {
  const summary = runRows[0]?.facts.session ?? null
  const skillOf = new Map(allRunRows.map((r) => [r.facts.runKey ?? r.facts.runDir, r.facts.skill]))
  const parts = functionParts(summary, { skillOf, skills })
  const recorded = runRows.map((r) => r.facts.totals).filter(Boolean)
  const otherRuns = allRunRows.filter((r) => !skills.has(r.facts.skill)).map((r) => r.facts.totals).filter(Boolean)
  const reportedUsd = reportedOf(row)
  const unsplit = recorded.length === 0 && usdOf(summary?.pricedTotal) === null && !(summary?.pricedTotal?.unpricedModels?.length > 0)
  return {
    runtime: row.facts.runtime ?? null, sessionId: row.facts.sessionId ?? null, startedAt: row.facts.firstStartedAt ?? null, date: row.date,
    runs: runCount, notRecordedRuns, reportedUsd, rateAsOf: summary?.rateAsOf ?? null, unreconciled: summary?.reconciled === false,
    sharedRuns: new Set(parts.shared.flatMap((p) => p.runs)).size, sharedTokens: tokenSum(parts.shared),
    notRecordedTokens: unsplit ? null : tokenSum(parts.notRecorded),
    ...(unsplit ? unsplitView(reportedUsd) : splitView({ summary, recorded, parts, otherRuns, reportedUsd })),
  }
}
