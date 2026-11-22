// One session's usage → `run-cost` rows (SPEC-verify-areview-cost §4.8). Pure, configured per skill.
// Session totals stay on the `session-usage` row; these rows only split them.
//
// The per-session remainder (priced total, rest of session, the shared usage listed once, and the
// usage of runs with no step records) is returned as `session` and repeated under `facts.session`
// on each of that session's run-cost rows. A session always has at least one run-cost row, so no
// extra lane is needed; a consumer reads `facts.session` once per (runtime, sessionId) and never
// sums it across rows. reconcileRunCost (runCostReconcile.mjs) proves the parts add up.
import { ownedBy, restItems, sharedBy, sharedItems, tagUsage } from './runAttribution.mjs'
import { pricedPart, runTotals, traceRunSteps } from './runSteps.mjs'
import { overlapsOf, runWindows } from './runWindows.mjs'
import { shanghaiDay } from './sessionRows.mjs'

export const RUN_COST_LANE = 'run-cost'
const NULL_PART = Object.freeze({ tokens: null, usd: null })

// cost_report.json written for this session, else the trace, else nothing.
const planOf = (source, sessionId, transcriptFound) => {
  const report = source.costReport
  const reportSession = report?.meta?.sessionId
  if (Array.isArray(report?.steps) && (!reportSession || reportSession === sessionId)) return { stepsFrom: 'cost-report', report }
  if (!Array.isArray(source.traceSteps)) return { stepsFrom: 'none', reason: 'STEPS_NOT_RECORDED' }
  return transcriptFound ? { stepsFrom: 'trace', steps: source.traceSteps } : { stepsFrom: 'none', reason: 'NO_TRANSCRIPT' }
}

const withSource = (part) => ({ ...part, usdSource: part.usdSource ?? (part.usd == null ? null : 'priced') })

const part = (items, rates) => {
  const { tokens, usd } = pricedPart(items, rates)
  return { tokens, usd }
}

const sessionSummary = ({ items, plans, windows, rates, transcriptFound }) => {
  const notRecordedRuns = windows.filter((_, i) => plans[i].stepsFrom === 'none').map((w) => w.runDir)
  const rateAsOf = rates?.as_of ?? null
  if (!transcriptFound) {
    return { pricedTotal: NULL_PART, restOfSession: NULL_PART, shared: { ...NULL_PART, runs: [] }, notRecorded: { ...NULL_PART, runs: notRecordedRuns }, rateAsOf }
  }
  const shared = sharedItems(items)
  return {
    pricedTotal: part(items, rates),
    restOfSession: part(restItems(items), rates),
    shared: { ...part(shared, rates), runs: [...new Set(shared.flatMap((i) => i.owner.runs))].sort() },
    notRecorded: { ...part(notRecordedRuns.flatMap((d) => ownedBy(items, d)), rates), runs: notRecordedRuns },
    rateAsOf,
  }
}

const reported = (totals, reportedUsd) => ({ ...totals, usd: reportedUsd, usdSource: 'reported', pricedUsd: totals.usd })

// → { steps, totals } for one run, or the "not recorded" shape.
const splitOf = ({ plan, window, items, cfg, rates, nowMs, wholly, reportedUsd }) => {
  if (plan.stepsFrom === 'cost-report') return { steps: plan.report.steps.map(withSource), totals: withSource(plan.report.totals ?? {}) }
  if (plan.stepsFrom === 'none') return { steps: [], totals: null, reason: plan.reason }
  const own = ownedBy(items, window.runDir)
  const { steps, windows } = traceRunSteps({ steps: plan.steps, own, shared: sharedBy(items, window.runDir), runDir: window.runDir, cfg, rates, nowMs })
  const totals = runTotals(steps, windows)
  return { steps, totals: wholly && Number.isFinite(reportedUsd) ? reported(totals, reportedUsd) : totals }
}

const FILE_OF = { 'cost-report': (cfg) => cfg.costReportFile, trace: (cfg) => cfg.traceFile, none: () => null }
const refOf = (runDir, file) => (file ? `output/${runDir}/${file}` : `output/${runDir}`)

const rowOf = ({ runtime, sessionId, window, plan, split, windows, session, cfg, readAt }) => ({
  id: `${RUN_COST_LANE}:${runtime}:${sessionId}:${window.runDir}`, lane: RUN_COST_LANE,
  date: shanghaiDay(window.startedAt ?? readAt), project: null, view: null, job: null, model: null,
  facts: {
    skill: window.skill, runDir: window.runDir, sessionId, window: { start: window.startedAt, end: window.endedAt },
    stepsFrom: plan.stepsFrom, ...split, sharedWith: overlapsOf(window, windows), session,
  },
  source: { kind: 'usage-run-cost', ref: refOf(window.runDir, FILE_OF[plan.stepsFrom](cfg)), hash: null, readAt },
})

// runs: the session's stamps of configured skills; stepSources: { [runDir]: { costReport?, traceSteps? } };
// main / subagents[].usage: usage entries (ts, model, tokens) — never message text.
export const buildRunCost = ({ runtime, sessionId, main, subagents, runs, stepSources, transcriptFound, config, rates, now, readAt, reportedUsd = null }) => {
  const nowMs = Date.parse(now)
  const windows = runWindows(runs.filter((r) => config[r.skill]), nowMs)
  const items = transcriptFound ? tagUsage({ main, subagents, windows }) : []
  const plans = windows.map((w) => planOf(stepSources[w.runDir] ?? {}, sessionId, transcriptFound))
  const session = sessionSummary({ items, plans, windows, rates, transcriptFound })
  const wholly = windows.length === 1 && restItems(items).length === 0
  const rows = windows.map((window, i) => {
    const cfg = config[window.skill]
    const split = splitOf({ plan: plans[i], window, items, cfg, rates, nowMs, wholly, reportedUsd })
    return rowOf({ runtime, sessionId, window, plan: plans[i], split, windows, session, cfg, readAt })
  })
  return { rows, session }
}
