// Pure: a defect-verify record's `steps` (SPEC-verify-metrics V1, SPEC-contract-ext C1). One step per
// trace stage in first-seen order, under the owner's phase names, priced from the same run usage as the
// attempts (runUsage.mjs), so the step costs sum to the record total. The run's subagents are the
// browser subagent: their usage goes to browser-confirm, unless a subagent's first message marked another
// traced stage with DEFECT_VERIFY_STAGE=<step> (P1.3); a stage that receives subagent usage is group `subagent`. The approve-*
// stages are group `gate`; usage outside every stage is lib/task-metrics stepsOf's '(between steps)'.
// An unavailable run keeps one unpriced step per stage (wall time only, no '(between steps)'). When the
// session log carried api requests, each step also has a model and effort: the most-used in its window,
// else the one in force at its end (stepModels.mjs), so short orchestrator steps are not left null.
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { stepsOf } from '../../../../../lib/task-metrics/ownCost.mjs'
import { BATCH_STAGE } from './runShare.mjs'
import { fillStepModels } from './stepModels.mjs'

export const PHASES = Object.freeze({
  'read-ticket': 'Jira read', 'build-inclusion': 'Build inclusion', 'case-list': 'Case plan', 'approve-cases': 'Case plan',
  'browser-confirm': 'Case verify', verdict: 'Verdict', 'approve-verdict': 'Verdict', comment: 'Comment post', apply: 'Apply',
})
export const SUBAGENT_STAGE = 'browser-confirm'
const GATES = new Set(['approve-cases', 'approve-verdict'])

const groupOf = (name, subagentStages) => {
  if (GATES.has(name)) return 'gate'
  return subagentStages.includes(name) ? 'subagent' : 'agent'
}

// A reopened stage reports the status of its last window.
const lastStatusOf = (steps) => Object.fromEntries(steps.map((s) => [s.name, s.status]))

const runStepsFromTrace = (trace) => stepsFromTrace(trace).filter((s) => s.name !== BATCH_STAGE)

/**
 * trace records, nowMs (an open step runs to it), subagentRan (browser-confirm held a subagent) or
 * subagentStages (the stage names that received subagent usage) → stepsOf stage windows.
 */
export const stageWindowsOf = ({ trace, nowMs, subagentRan, subagentStages = subagentRan ? [SUBAGENT_STAGE] : [] }) => {
  const steps = runStepsFromTrace(trace)
  const status = lastStatusOf(steps)
  return steps.map((s) => ({
    name: s.name, start: Date.parse(s.openedAt), end: s.closedAt === null ? nowMs : Date.parse(s.closedAt),
    ...(PHASES[s.name] ? { phase: PHASES[s.name] } : {}), status: status[s.name], group: groupOf(s.name, subagentStages),
  }))
}

const activeOf = (run) => (run.mainActive ? { main: run.mainActive, subagents: run.subagents.map((s) => s.active ?? []) } : undefined)

// The steps' model and effort (auto-mode A6): only when the session log carried api requests.
const requestsOf = (run) => (Array.isArray(run.mainRequests) ? { main: run.mainRequests, subagents: run.subagents.map((s) => s.requests ?? []) } : undefined)

// An unavailable run: stepsOf over no usage gives the same stages and wall time; cost and tokens are unknown.
const NO_USAGE = Object.freeze({ main: [], subagents: [] })
const unpricedStepsOf = (stageWindows) => stepsOf({ usage: NO_USAGE, stageWindows })
  .map((s) => ({ ...s, llm_cost_usd: null, tokens: null }))

// A subagent's stage: its DEFECT_VERIFY_STAGE marker when that stage was traced, else browser-confirm.
const subagentStageOf = (sub, traced) => (traced.has(sub.stage) ? sub.stage : SUBAGENT_STAGE)

const pricedSubagentsOf = (run, trace) => {
  const traced = new Set(runStepsFromTrace(trace).map((s) => s.name))
  return run.subagents.map((s) => ({ stage: subagentStageOf(s, traced), usage: s.usage, requests: s.requests ?? [] }))
}

/** trace, nowMs, run usage (runUsage.mjs) → record steps (unpriced when the run is unavailable), or null when no stage was traced. */
export const runStepsOf = ({ trace, nowMs, run, rates }) => {
  const subagents = run.reason ? [] : pricedSubagentsOf(run, trace)
  const subagentStages = subagents.filter((s) => s.usage.length > 0).map((s) => s.stage)
  const stageWindows = stageWindowsOf({ trace, nowMs, subagentStages })
  if (stageWindows.length === 0) return null
  if (run.reason) return unpricedStepsOf(stageWindows)
  const usage = { main: run.main, subagents: subagents.map(({ stage, usage: u }) => ({ stage, usage: u })) }
  const requests = requestsOf(run)
  const steps = stepsOf({ usage, stageWindows, active: activeOf(run), ...(requests ? { requests } : {}), ...(rates ? { rates } : {}) })
  return fillStepModels({ steps, stageWindows, run, subagents, nowMs })
}
