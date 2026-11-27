// The wdio_author_run record steps (SPEC-author-metrics "Steps") — PURE.
// One `agent` step per trace stage (init … finalize, lib/run-trace stepsFromTrace windows, a reopened stage
// merged), priced by lib/task-metrics stepsOf from the sessions' clipped usage. Each owner-wait gap
// (halts.mjs) is cut out of the stage windows and becomes a `gate` step named by its halt reason (phase:
// the halted stage); same-reason gaps merge, wall_seconds summing the closed ones. A gap never resumed is
// an open gate step whose wall time is unknown. The planner and implementer subagents are added to analyze
// and author (subagents.mjs); local_run and ci_run report their wall time as machine_seconds.
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { BETWEEN_STEPS, stepsOf } from '../../../../../lib/task-metrics/ownCost.mjs'
import { subagentStageOf } from './subagents.mjs'

const MACHINE_STAGES = Object.freeze(['local_run', 'ci_run'])

const ms = (iso) => Date.parse(iso)
const lastTsOf = (records) => Math.max(...records.map((r) => ms(r?.ts)).filter(Number.isFinite))

// A stage still open (halted, paused for a subagent, or cut short) ends at the last traced moment.
const traceWindowsOf = (records) => {
  const last = lastTsOf(records)
  return stepsFromTrace(records).map((w) => ({
    name: w.name, group: 'agent', status: w.status, start: ms(w.openedAt), end: w.closedAt ? ms(w.closedAt) : last,
  }))
}

const gapSpan = (gap) => ({ start: ms(gap.start), end: gap.end === null ? Infinity : ms(gap.end) })

const cutOne = (pieces, span) => pieces.flatMap((p) => (span.end <= p.start || span.start >= p.end ? [p] : [
  { ...p, end: Math.min(p.end, span.start) }, { ...p, start: Math.max(p.start, span.end) },
].filter((piece) => piece.end > piece.start)))

// A window wholly inside a gap keeps a zero-length piece, so its stage still shows.
const cutWindow = (spans) => (w) => {
  const pieces = spans.reduce(cutOne, [w])
  return pieces.length > 0 ? pieces : [{ ...w, end: w.start }]
}

// stepsOf keeps a merged stage's first status; a stage's status is that of its last window.
const withLastStatus = (windows) => {
  const last = Object.fromEntries(windows.map((w) => [w.name, w.status]))
  return windows.map((w) => ({ ...w, status: last[w.name] }))
}

const gateWindowOf = (gap) => ({ name: gap.reason, group: 'gate', phase: gap.stage, status: 'ok', start: ms(gap.start), end: ms(gap.end) })

const mergedUsage = (usages, agentWindows) => {
  const subagents = usages.flatMap((u) => u.subagents ?? [])
  const usage = {
    main: usages.flatMap((u) => u.main ?? []),
    subagents: subagents.map((s) => ({ stage: subagentStageOf(s, agentWindows), usage: s.usage ?? [] })),
  }
  const timed = usages.length > 0 && usages.every((u) => Array.isArray(u.active))
  return { usage, active: timed ? { main: usages.flatMap((u) => u.active), subagents: subagents.map((s) => s.active ?? []) } : undefined }
}

const openGateStep = (gap) => ({
  name: gap.reason, group: 'gate', llm_cost_usd: 0, tokens: 0, ai_seconds: 0,
  wall_seconds: null, machine_seconds: null, phase: gap.stage, status: 'open',
})

// An open gap marks its gate step open (adding one when no closed gap of that reason exists), before the rest.
const withOpenGates = (steps, openGaps) => openGaps.reduce((acc, gap) => {
  if (acc.some((s) => s.name === gap.reason)) return acc.map((s) => (s.name === gap.reason ? { ...s, status: 'open' } : s))
  const at = acc.findIndex((s) => s.name === BETWEEN_STEPS)
  return at === -1 ? [...acc, openGateStep(gap)] : [...acc.slice(0, at), openGateStep(gap), ...acc.slice(at)]
}, steps)

const withMachine = (step) => (MACHINE_STAGES.includes(step.name) && step.group === 'agent'
  ? { ...step, machine_seconds: step.wall_seconds } : step)

/** traceRecords, gaps (haltGapsOf), usages (clipped session usage, measured sessions only) → record steps. */
export const authorStepsOf = ({ traceRecords, gaps, usages, rates }) => {
  const records = Array.isArray(traceRecords) ? traceRecords : []
  const spans = gaps.map(gapSpan)
  const agentWindows = withLastStatus(traceWindowsOf(records).flatMap(cutWindow(spans)))
  const gateWindows = gaps.filter((g) => g.end !== null).map(gateWindowOf)
  const stageWindows = [...agentWindows, ...gateWindows].sort((a, b) => a.start - b.start)
  const { usage, active } = mergedUsage(usages, agentWindows)
  const priced = stepsOf({ usage, stageWindows, active, ...(rates ? { rates } : {}) })
  return withOpenGates(priced, gaps.filter((g) => g.end === null)).map(withMachine)
}
