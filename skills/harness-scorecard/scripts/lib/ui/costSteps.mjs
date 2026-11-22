// Cost by step for one function (SPEC-verify-areview-cost §4.1, §4.8, §3 rule 3). Pure and generic:
// the function's run skills pick the run-cost rows; the sessions are the same members as its Spend
// (metrics/totals.mjs: inside the page filter, every stamped skill the function's), so the date and
// feature filters apply exactly as on the Spend. Per step: runs, tokens, USD, its sources and time,
// in first-seen trace order, then "(between steps)", "(shared)" (each session's shared usage once,
// never a run's copy of it) and "steps not recorded" (sessions whose runs have no step records,
// each session's cost once with how many runs share it). A member session with no run-cost row is
// not recorded too. Unknown stays unknown: one null value nulls its sum, never 0.
import { rowPredicate } from '../metrics/filters.mjs'
import { membership, sessionsInSpan } from '../metrics/totals.mjs'
import { BETWEEN_STEPS, SHARED_STEP } from '../readers/usage/runSteps.mjs'
import { sessionView, sumOrNull, tokenTotal } from './costStepsSession.mjs'

export const NOT_RECORDED_STEP = 'steps not recorded'
const KEY = /^[A-Z][A-Z0-9_]*-\d+/
const sessionKey = (runtime, sessionId) => `${runtime}\u0000${sessionId}`
const runtimeOf = (row) => row.id.split(':')[1] ?? null
const keyOf = (runDir) => KEY.exec(String(runDir).split('/')[1] ?? '')?.[0] ?? null
const sortedUnique = (values) => [...new Set(values)].sort()
const groupBy = (list, keyFn) => list.reduce((map, item) => new Map(map).set(keyFn(item), [...(map.get(keyFn(item)) ?? []), item]), new Map())

const stepView = (s) => ({
  name: s.name, status: s.status ?? null, wallMs: s.wallMs ?? null, gateWaitMs: s.gateWaitMs ?? null,
  tokens: tokenTotal(s.tokens), usd: s.usd ?? null, usdSource: s.usdSource ?? null, shared: Boolean(s.shared),
})

const totalsView = (t) => (t ? { wallMs: t.wallMs ?? null, gateWaitMs: t.gateWaitMs ?? null, tokens: tokenTotal(t.tokens), usd: t.usd ?? null, usdSource: t.usdSource ?? null, unpricedModels: t.unpricedModels ?? [] } : null)

const runView = (row) => ({
  runtime: runtimeOf(row), runDir: row.facts.runDir, key: keyOf(row.facts.runDir), sessionId: row.facts.sessionId, skill: row.facts.skill,
  startedAt: row.facts.window?.start ?? null, stepsFrom: row.facts.stepsFrom, reason: row.facts.reason ?? null,
  sharedWith: row.facts.sharedWith ?? [], totals: totalsView(row.facts.totals), steps: (row.facts.steps ?? []).map(stepView),
})

// A member session the collect did not split: its runs of the view's skills, not recorded.
const bareRunView = (session, run) => ({
  runtime: session.facts.runtime ?? null, runDir: run.runDir, key: keyOf(run.runDir), sessionId: session.facts.sessionId, skill: run.skill,
  startedAt: session.facts.firstStartedAt ?? null, stepsFrom: 'none', reason: 'NO_RUN_COST', sharedWith: [], totals: null, steps: [],
})

const sessionsOf = (rows, skills, filter) => {
  const { members } = membership(sessionsInSpan(rows, rowPredicate(filter)), skills)
  const runRows = rows.filter((r) => r.lane === 'run-cost' && skills.has(r.facts?.skill))
  const byKey = groupBy(runRows, (r) => sessionKey(runtimeOf(r), r.facts.sessionId))
  return members.map((row) => {
    const own = byKey.get(sessionKey(row.facts.runtime, row.facts.sessionId)) ?? []
    const runs = own.length ? own.map(runView) : (row.facts.runs ?? []).filter((r) => skills.has(r.skill)).map((r) => bareRunView(row, r))
    const notRecordedRuns = runs.filter((r) => r.stepsFrom === 'none').length
    return { runs, view: sessionView({ row, runRows: own, runCount: runs.length, notRecordedRuns }) }
  })
}

const byStart = (a, b) => String(a.startedAt ?? '').localeCompare(String(b.startedAt ?? '')) || String(a.runDir).localeCompare(String(b.runDir))
const newestFirst = (a, b) => String(b.startedAt ?? '').localeCompare(String(a.startedAt ?? '')) || String(a.runDir).localeCompare(String(b.runDir))

const aggregate = (entries) => ({
  tokens: sumOrNull(entries.map((e) => e.tokens)), usd: sumOrNull(entries.map((e) => e.usd)),
  usdSources: sortedUnique(entries.map((e) => e.usdSource).filter(Boolean)),
  wallMs: sumOrNull(entries.map((e) => e.wallMs)), gateWaitMs: sumOrNull(entries.map((e) => e.gateWaitMs)),
})

const traceStepRows = (runs) => {
  const ordered = [...runs].sort(byStart)
  const entries = ordered.flatMap((run) => run.steps.filter((s) => !s.shared).map((step) => ({ ...step, runDir: run.runDir })))
  const names = [...new Set(entries.map((e) => e.name))]
  const inOrder = [...names.filter((n) => n !== BETWEEN_STEPS), ...names.filter((n) => n === BETWEEN_STEPS)]
  return inOrder.map((name) => {
    const own = entries.filter((e) => e.name === name)
    return { name, kind: name === BETWEEN_STEPS ? 'between' : 'step', runs: new Set(own.map((e) => e.runDir)).size, ...aggregate(own) }
  })
}

const sharedRow = (views) => {
  const shared = views.filter((v) => v.sharedRuns > 0)
  if (shared.length === 0) return []
  const entries = shared.map((v) => ({ tokens: v.sharedTokens, usd: v.shared, usdSource: v.shared === null ? null : 'priced', wallMs: null, gateWaitMs: null }))
  return [{ name: SHARED_STEP, kind: 'shared', runs: shared.reduce((n, v) => n + v.sharedRuns, 0), ...aggregate(entries) }]
}

const notRecordedSource = (v) => (v.notRecorded === null ? null : v.wholeSessionUnsplit ? v.usdSource : 'priced')

const notRecordedRow = (views) => {
  const sessions = views.filter((v) => v.notRecordedRuns > 0)
  if (sessions.length === 0) return []
  const entries = sessions.map((v) => ({ tokens: v.notRecordedTokens, usd: v.notRecorded, usdSource: notRecordedSource(v), wallMs: null, gateWaitMs: null }))
  return [{
    name: NOT_RECORDED_STEP, kind: 'not-recorded', runs: sessions.reduce((n, v) => n + v.notRecordedRuns, 0), ...aggregate(entries),
    sessions: sessions.map((v) => ({ runtime: v.runtime, sessionId: v.sessionId, runs: v.notRecordedRuns, usd: v.notRecorded, usdSource: notRecordedSource(v) })),
  }]
}

const sessionOrder = (a, b) => String(b.startedAt ?? b.date ?? '').localeCompare(String(a.startedAt ?? a.date ?? '')) || String(a.sessionId).localeCompare(String(b.sessionId))

// rows: ledger rows; skills: the function's run skills (functions.mjs runSkillsOf); filter: the page filter.
export const costSteps = (rows, { skills, filter = {} }) => {
  const read = sessionsOf(rows, skills, filter)
  const runs = read.flatMap((s) => s.runs)
  const views = read.map((s) => s.view)
  return {
    steps: [...traceStepRows(runs), ...sharedRow(views), ...notRecordedRow(views)],
    runs: [...runs].sort(newestFirst),
    sessions: [...views].sort(sessionOrder),
    rateAsOf: views.map((v) => v.rateAsOf).find(Boolean) ?? null,
  }
}
