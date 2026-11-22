// Cost by step for one function (SPEC-verify-areview-cost §4.1, §4.4, §4.8, §3 rule 3). Pure and
// generic: the function's run skills pick the run-cost rows; the sessions are the same ones its
// Spend counts (metrics/totals.mjs spendMembership: the whole-session members and the sessions its
// run-cost rows pay), so the date and feature filters apply exactly as on the Spend. Per step
// (costStepRows.mjs; grouped into stage rows when the view has a stageOf): runs, tokens, USD, its
// sources and time, in first-seen trace order, then "(between steps)", "(shared)" (each session's
// overlap groups whose runs are all this function's, once, never a run's copy of it) and "steps not
// recorded" (this function's runs with no step records, each session's cost once with how many runs
// share it, including usage shared only by such runs). Both are per function (costStepsSession.mjs):
// a part another function also touches is in that session's other functions' part. A member
// session with no run-cost row is not recorded too. Unknown stays unknown: one null value nulls its
// sum, never 0.
import { rowPredicate } from '../metrics/filters.mjs'
import { spendMembership } from '../metrics/totals.mjs'
import { SHARED_STEP } from '../readers/usage/runSteps.mjs'
import { aggregate, stagedStepRows, traceStepRows } from './costStepRows.mjs'
import { sessionView, tokenTotal } from './costStepsSession.mjs'

export const NOT_RECORDED_STEP = 'steps not recorded'
const KEY = /^[A-Z][A-Z0-9_]*-\d+/
const sessionKey = (runtime, sessionId) => `${runtime}\u0000${sessionId}`
const runtimeOf = (row) => row.id.split(':')[1] ?? null
const keyOf = (runDir) => KEY.exec(String(runDir).split('/')[1] ?? '')?.[0] ?? null
const groupBy = (list, keyFn) => list.reduce((map, item) => new Map(map).set(keyFn(item), [...(map.get(keyFn(item)) ?? []), item]), new Map())

const stepView = (s) => ({
  name: s.name, status: s.status ?? null, wallMs: s.wallMs ?? null, aiMs: s.aiMs ?? null, gateWaitMs: s.gateWaitMs ?? null,
  tokens: tokenTotal(s.tokens), usd: s.usd ?? null, usdSource: s.usdSource ?? null, shared: Boolean(s.shared),
})

const totalsView = (t) => (t ? { wallMs: t.wallMs ?? null, aiMs: t.aiMs ?? null, gateWaitMs: t.gateWaitMs ?? null, tokens: tokenTotal(t.tokens), usd: t.usd ?? null, usdSource: t.usdSource ?? null, unpricedModels: t.unpricedModels ?? [] } : null)

const runView = (row) => ({
  runtime: runtimeOf(row), runDir: row.facts.runDir, runKey: row.facts.runKey ?? row.facts.runDir, key: keyOf(row.facts.runDir), sessionId: row.facts.sessionId, skill: row.facts.skill,
  startedAt: row.facts.window?.start ?? null, stepsFrom: row.facts.stepsFrom, reason: row.facts.reason ?? null,
  sharedWith: row.facts.sharedWith ?? [], totals: totalsView(row.facts.totals), steps: (row.facts.steps ?? []).map(stepView),
})

// A member session the collect did not split: its runs of the view's skills, not recorded.
const bareRunView = (session, run) => ({
  runtime: session.facts.runtime ?? null, runDir: run.runDir, runKey: run.runDir, key: keyOf(run.runDir), sessionId: session.facts.sessionId, skill: run.skill,
  startedAt: session.facts.firstStartedAt ?? null, stepsFrom: 'none', reason: 'NO_RUN_COST', sharedWith: [], totals: null, steps: [],
})

const sessionsOf = (rows, skills, filter) => {
  const { members: whole, split } = spendMembership(rows, rowPredicate(filter), skills)
  const members = [...whole, ...split.map((s) => s.row)]
  const byKey = groupBy(rows.filter((r) => r.lane === 'run-cost' && r.facts?.sessionId), (r) => sessionKey(runtimeOf(r), r.facts.sessionId))
  return members.map((row) => {
    const all = byKey.get(sessionKey(row.facts.runtime, row.facts.sessionId)) ?? []
    const own = all.filter((r) => skills.has(r.facts.skill))
    const runs = own.length ? own.map(runView) : (row.facts.runs ?? []).filter((r) => skills.has(r.skill)).map((r) => bareRunView(row, r))
    const notRecordedRuns = runs.filter((r) => r.stepsFrom === 'none').length
    return { runs, view: sessionView({ row, runRows: own, allRunRows: all, skills, runCount: runs.length, notRecordedRuns }) }
  })
}

const newestFirst = (a, b) => String(b.startedAt ?? '').localeCompare(String(a.startedAt ?? '')) || String(a.runKey).localeCompare(String(b.runKey))

const sharedRow = (views) => {
  const shared = views.filter((v) => v.sharedRuns > 0)
  if (shared.length === 0) return []
  const entries = shared.map((v) => ({ tokens: v.sharedTokens, usd: v.shared, usdSource: v.shared === null ? null : 'priced', wallMs: null, aiMs: null, gateWaitMs: null }))
  return [{ name: SHARED_STEP, kind: 'shared', runs: shared.reduce((n, v) => n + v.sharedRuns, 0), ...aggregate(entries) }]
}

const notRecordedSource = (v) => (v.notRecorded === null ? null : v.wholeSessionUnsplit ? v.usdSource : 'priced')

const notRecordedRow = (views) => {
  const sessions = views.filter((v) => v.notRecordedRuns > 0)
  if (sessions.length === 0) return []
  const entries = sessions.map((v) => ({ tokens: v.notRecordedTokens, usd: v.notRecorded, usdSource: notRecordedSource(v), wallMs: null, aiMs: null, gateWaitMs: null }))
  return [{
    name: NOT_RECORDED_STEP, kind: 'not-recorded', runs: sessions.reduce((n, v) => n + v.notRecordedRuns, 0), ...aggregate(entries),
    sessions: sessions.map((v) => ({ runtime: v.runtime, sessionId: v.sessionId, runs: v.notRecordedRuns, usd: v.notRecorded, usdSource: notRecordedSource(v) })),
  }]
}

const sessionOrder = (a, b) => String(b.startedAt ?? b.date ?? '').localeCompare(String(a.startedAt ?? a.date ?? '')) || String(a.sessionId).localeCompare(String(b.sessionId))

// rows: ledger rows; skills: the function's run skills (functions.mjs runSkillsOf); filter: the page
// filter; stageOf(skill, step) and stages (optional, costStepViews.mjs): group the steps into stages.
export const costSteps = (rows, { skills, filter = {}, stageOf = null, stages = [] }) => {
  const read = sessionsOf(rows, skills, filter)
  const runs = read.flatMap((s) => s.runs).map((run) => ({ ...run, stage: stageOf ? stageOf(run.skill, null) : null }))
  const views = read.map((s) => s.view)
  const stepRows = stageOf ? stagedStepRows(runs, { stageOf, stages }) : traceStepRows(runs)
  return {
    steps: [...stepRows, ...sharedRow(views), ...notRecordedRow(views)],
    runs: [...runs].sort(newestFirst),
    sessions: [...views].sort(sessionOrder),
    rateAsOf: views.map((v) => v.rateAsOf).find(Boolean) ?? null,
  }
}
