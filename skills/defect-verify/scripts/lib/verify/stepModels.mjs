// Pure: fill a defect-verify step's null model / effort with the one in force (auto-mode A6 follow-up).
// api-request lines are sparse and many orchestrator stage windows last ~100ms, so lib/task-metrics
// stepsOf (most-used model / effort of the requests in the window) leaves most main-thread steps null.
// A step with model null takes the most-used model of the usage entries priced on it (main entries in
// its windows plus its subagents' entries), else the model of the last main request or entry at or
// before the step end. A step with effort null takes the effort of the last request (main, or one of
// the step's own subagents) at or before its end: the effort in force; null when no request precedes
// it. Main requests are the run's sessionRequests (every session request up to the run end, so a batch
// share that owns none still sees the one in force), else its mainRequests. '(between steps)' ends at the run end (nowMs). Only steps that already carry model/effort keys
// (the run had requests) are filled; no other skill's stepsOf output is touched.
import { BETWEEN_STEPS, partitionByWindows } from '../../../../../lib/task-metrics/ownCost.mjs'
import { mostUsed } from '../../../../../lib/run-trace/usage/apiRequests.mjs'

const timeOf = (item) => Date.parse(item.ts)

// The latest non-null `key` among items at or before endMs, or null.
const lastAtOrBefore = (items, key, endMs) => items
  .filter((i) => i[key] !== null && i[key] !== undefined && timeOf(i) <= endMs)
  .reduce((best, i) => (best === null || timeOf(i) >= timeOf(best) ? i : best), null)?.[key] ?? null

// stage name → { end, windows } (a reopened stage's windows merged).
const stagesByName = (stageWindows) => stageWindows.reduce((acc, w) => {
  const prev = acc[w.name] ?? { end: -Infinity, windows: [] }
  return { ...acc, [w.name]: { end: Math.max(prev.end, w.end), windows: [...prev.windows, w] } }
}, {})

const ownSubagents = (subagents, name, names) => subagents
  .filter((s) => (name === BETWEEN_STEPS ? !names.includes(s.stage) : s.stage === name))

// Main entries partitioned exactly as stepsOf prices them, per stage name, plus '(between steps)'.
const mainEntriesByStep = (main, stages) => {
  const { byOwner, rest } = partitionByWindows(main, Object.entries(stages).map(([id, s]) => ({ id, windows: s.windows })))
  return { ...byOwner, [BETWEEN_STEPS]: rest }
}

const fillOf = ({ step, end, entries, subagents, mainRequests, main }) => {
  const model = step.model ?? mostUsed(entries.map((e) => e.model))
    ?? lastAtOrBefore([...mainRequests, ...main], 'model', end)
  const requests = [...mainRequests, ...subagents.flatMap((s) => s.requests ?? [])]
  return { ...step, model, effort: step.effort ?? lastAtOrBefore(requests, 'effort', end) }
}

/**
 * steps (runStepsOf before fill), stageWindows, run usage (runUsage.mjs), subagents [{ stage, usage, requests }]
 * (the priced subagents, same stage assignment), nowMs (run end) → new steps with model / effort in force.
 */
export const fillStepModels = ({ steps, stageWindows, run, subagents, nowMs }) => {
  if (!Array.isArray(run.mainRequests)) return steps
  const mainRequests = run.sessionRequests ?? run.mainRequests
  const stages = stagesByName(stageWindows)
  const names = Object.keys(stages)
  const mainByStep = mainEntriesByStep(run.main, stages)
  return steps.map((step) => {
    const own = ownSubagents(subagents, step.name, names)
    return fillOf({
      step, end: stages[step.name]?.end ?? nowMs, subagents: own, mainRequests, main: run.main,
      entries: [...(mainByStep[step.name] ?? []), ...own.flatMap((s) => s.usage)],
    })
  })
}
