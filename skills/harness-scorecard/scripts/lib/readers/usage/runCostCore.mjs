// One session's usage → `run-cost` rows (SPEC-verify-areview-cost §4.8). Pure, configured per skill.
// Session totals stay on the `session-usage` row; these rows only split them.
//
// The per-session remainder (priced total, rest of session, the shared usage listed once, and the
// usage of runs with no step records) is returned as `session` and repeated under `facts.session`
// on each of that session's run-cost rows. A session always has at least one run-cost row, so no
// extra lane is needed; a consumer reads `facts.session` once per (runtime, sessionId) and never
// sums it across rows. reconcileRunCost (runCostReconcile.mjs) proves the parts add up.
import { msOf, ownedBy, restItems, sharedBy, sharedItems, tagIntervals, tagUsage } from './runAttribution.mjs'
import { reportRunSteps } from './runCostReport.mjs'
import { reconcileRunCost } from './runCostReconcile.mjs'
import { configuredRuns } from './runKeys.mjs'
import { notRecordedByRun, partOf as part, sharedGroups } from './runSharedGroups.mjs'
import { pricedPart, runTotals, stepsWithin, traceRunSteps } from './runSteps.mjs'
import { overlapsOf, runWindows } from './runWindows.mjs'
import { shanghaiDay } from './sessionRows.mjs'

export const RUN_COST_LANE = 'run-cost'
const NULL_PART = Object.freeze({ tokens: null, usd: null })

const NOT_RECORDED = Object.freeze({ stepsFrom: 'none', reason: 'STEPS_NOT_RECORDED' })
const NO_TRANSCRIPT = Object.freeze({ stepsFrom: 'none', reason: 'NO_TRANSCRIPT' })

// A windowStep skill (automation-review-file): the run window is its one step.
const windowPlan = (window, cfg, transcriptFound) => {
  if (!window.startedAt) return NOT_RECORDED
  if (!transcriptFound) return NO_TRANSCRIPT
  const step = { name: cfg.windowStep, openedAt: window.startedAt, closedAt: window.endedAt, status: window.endedAt ? 'ok' : 'open' }
  return { stepsFrom: 'window', steps: [step] }
}

// cost_report.json written for this session, else the trace, else nothing.
const planOf = ({ source, window, cfg, sessionId, transcriptFound }) => {
  if (cfg.windowStep) return windowPlan(window, cfg, transcriptFound)
  const report = source.costReport
  const reportSession = report?.meta?.sessionId
  const fromReport = Array.isArray(report?.steps) && (!reportSession || reportSession === sessionId)
  if (!fromReport && !Array.isArray(source.traceSteps)) return NOT_RECORDED
  if (!transcriptFound) return NO_TRANSCRIPT
  const steps = Array.isArray(source.traceSteps) ? source.traceSteps : []
  return fromReport ? { stepsFrom: 'cost-report', report, steps } : { stepsFrom: 'trace', steps }
}

// The priced session total, naming the models with no rate (their USD is unknown, never 0), and the
// session's whole active time.
const totalPart = (items, rates, time) => {
  const { tokens, usd, byModel } = pricedPart(items, rates)
  return { tokens, usd, aiMs: msOf(time), unpricedModels: Object.keys(byModel).filter((m) => byModel[m].usd === null).sort() }
}

const unreadSummary = (notRecordedRuns, rateAsOf) => ({
  transcriptFound: false, pricedTotal: NULL_PART, restOfSession: NULL_PART, shared: { ...NULL_PART, runs: [], groups: [] },
  notRecorded: { ...NULL_PART, runs: notRecordedRuns, byRun: notRecordedRuns.map((key) => ({ id: key, runs: [key], ...NULL_PART })) }, rateAsOf,
})

// shared and notRecorded keep their session totals and run lists; shared.groups splits the shared
// usage per overlap group and notRecorded.byRun per run (runSharedGroups.mjs), so a function pays
// only the parts wholly its own.
const sessionSummary = ({ items, time, plans, windows, rates, transcriptFound }) => {
  const notRecordedRuns = windows.filter((_, i) => plans[i].stepsFrom === 'none').map((w) => w.key)
  const rateAsOf = rates?.as_of ?? null
  if (!transcriptFound) return unreadSummary(notRecordedRuns, rateAsOf)
  const shared = sharedItems(items)
  const sharedTime = sharedItems(time)
  const ownedByAny = (list) => notRecordedRuns.flatMap((d) => ownedBy(list, d))
  return {
    transcriptFound,
    pricedTotal: totalPart(items, rates, time),
    restOfSession: part(restItems(items), rates, restItems(time)),
    shared: { ...part(shared, rates, sharedTime), runs: [...new Set([...shared, ...sharedTime].flatMap((i) => i.owner.runs))].sort(), groups: sharedGroups(shared, rates, sharedTime) },
    notRecorded: { ...part(ownedByAny(items), rates, ownedByAny(time)), runs: notRecordedRuns, byRun: notRecordedByRun(items, notRecordedRuns, rates, time) },
    rateAsOf,
  }
}

const reported = (totals, reportedUsd) => ({ ...totals, usd: reportedUsd, usdSource: 'reported', pricedUsd: totals.usd })

// → { steps, totals } for one run, or the "not recorded" shape. A cost report names and times the
// steps; the usage is always the run's own from the split (runCostReport.mjs).
const splitOf = ({ plan, window, items, time, cfg, rates, nowMs, wholly, reportedUsd }) => {
  if (plan.stepsFrom === 'none') return { steps: [], totals: null, reason: plan.reason }
  const traced = cfg.stepsInWindow ? stepsWithin(plan.steps, window, nowMs) : plan.steps
  const run = cfg.betweenStep || cfg.windowStep ? window : null
  const split = traceRunSteps({
    steps: traced, own: ownedBy(items, window.key), shared: sharedBy(items, window.key),
    ownTime: ownedBy(time, window.key), sharedTime: sharedBy(time, window.key), runKey: window.key, cfg, rates, nowMs, run,
  })
  const { steps, totals } = plan.stepsFrom === 'cost-report' ? reportRunSteps(plan.report, split) : { steps: split.steps, totals: runTotals(split.steps, split.windows, run) }
  return { steps, totals: wholly && Number.isFinite(reportedUsd) ? reported(totals, reportedUsd) : totals }
}

const FILE_OF = { 'cost-report': (cfg) => cfg.costReportFile, trace: (cfg) => cfg.traceFile, window: () => null, none: () => null }
const refOf = (runDir, file) => (file ? `output/${runDir}/${file}` : `output/${runDir}`)

const rowOf = ({ runtime, sessionId, window, plan, split, windows, session, cfg, readAt }) => ({
  id: `${RUN_COST_LANE}:${runtime}:${sessionId}:${window.key}`, lane: RUN_COST_LANE,
  date: shanghaiDay(window.startedAt ?? readAt), project: null, view: null, job: null, model: null,
  facts: {
    skill: window.skill, runDir: window.runDir, runKey: window.key, sessionId, window: { start: window.startedAt, end: window.endedAt },
    stepsFrom: plan.stepsFrom, ...split, sharedWith: overlapsOf(window, windows), session,
  },
  source: { kind: 'usage-run-cost', ref: refOf(window.runDir, FILE_OF[plan.stepsFrom](cfg)), hash: null, readAt },
})

const withAgentTypes = (windows, config) => windows.map((w) => ({ ...w, agentTypes: Object.keys(config[w.skill].agentTypeSteps ?? {}) }))

// runs: the session's stamps (configured skills kept, runKeys.mjs); stepSources: { [run key]:
// { costReport?, traceSteps? } }; main / subagents[].usage: usage entries (ts, model, tokens);
// mainIntervals / subagents[].intervals: active intervals ({ ts, ms }) — never message text.
export const buildRunCost = ({ runtime, sessionId, main, mainIntervals = [], subagents, runs, stepSources, transcriptFound, config, rates, now, readAt, reportedUsd = null }) => {
  const nowMs = Date.parse(now)
  const windows = withAgentTypes(runWindows(configuredRuns(runs, config), nowMs), config)
  const items = transcriptFound ? tagUsage({ main, subagents, windows }) : []
  const time = transcriptFound ? tagIntervals({ mainIntervals, subagents, windows }) : []
  const plans = windows.map((w) => planOf({ source: stepSources[w.key] ?? {}, window: w, cfg: config[w.skill], sessionId, transcriptFound }))
  const summary = sessionSummary({ items, time, plans, windows, rates, transcriptFound })
  const wholly = windows.length === 1 && restItems(items).length === 0
  const splits = windows.map((window, i) => splitOf({ plan: plans[i], window, items, time, cfg: config[window.skill], rates, nowMs, wholly, reportedUsd }))
  const reconciled = reconcileRunCost({ rows: splits.map((split) => ({ facts: split })), session: summary }).ok
  const session = { ...summary, reconciled }
  const rows = windows.map((window, i) => rowOf({ runtime, sessionId, window, plan: plans[i], split: splits[i], windows, session, cfg: config[window.skill], readAt }))
  return { rows, session }
}
