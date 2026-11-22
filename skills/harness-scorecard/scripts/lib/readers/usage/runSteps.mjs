// One run's steps and totals from its trace step windows and the usage it owns (SPEC §4.8). Pure.
// Inside a run, usage goes to the trace step whose window holds it; a subagent of a configured
// agentType (or one naming the run, for skills with a namedStep) goes to that step instead. Owned
// usage in no step is "(between steps)", or the config's betweenStep (a fix's "agent work", which a
// subagent typed to it joins too; its wall time is the run window minus the steps). Usage the run
// shares with others is a "(shared)" step, flagged `shared: true` and left out of the run's totals:
// the session lists it once. Active time (aiMs: transcript active intervals, tagged like usage) is
// bucketed into the same steps by the same rules; wallMs stays the step's window length.

import { addTokens, costRow, zeroTokens } from '../../../../../../lib/run-trace/usage/usageCost.mjs'
import { windowIndexFor } from '../../../../../../lib/run-trace/usage/windowBuckets.mjs'
import { msOf } from './runAttribution.mjs'

export const BETWEEN_STEPS = '(between steps)'
export const SHARED_STEP = '(shared)'

const windowOf = (step, nowMs) => ({
  name: step.name, status: step.status ?? 'open', start: Date.parse(step.openedAt),
  end: step.closedAt == null ? nowMs : Date.parse(step.closedAt),
})

const typedStepName = (item, cfg) => {
  if (!item.subagent) return null
  return cfg.agentTypeSteps?.[item.subagent.agentType] ?? (item.subagent.named ? cfg.namedStep ?? null : null)
}

const stepIndexOf = (item, windows, cfg) => {
  const name = typedStepName(item, cfg)
  const candidates = windows.map((w, i) => ({ w, i })).filter(({ w }) => w.name === name)
  if (candidates.length === 0 && name !== null && name === cfg.betweenStep) return -1
  if (candidates.length === 0) return windowIndexFor(item.entry.ts, windows)
  const t = Date.parse(item.entry.ts)
  return (candidates.find(({ w }) => t >= w.start && t <= w.end) ?? candidates[0]).i
}

const sortedUnique = (values) => [...new Set(values)].sort()

export const pricedPart = (items, rates) => {
  const row = costRow(items.map((i) => i.entry), rates)
  const subagents = sortedUnique(items.filter((i) => i.subagent).map((i) => i.subagent.id))
  return { ...row, usdSource: row.usd === null ? null : 'priced', subagents }
}

const timeOf = (w, gates) => {
  const ms = Math.max(0, w.end - w.start)
  return gates.has(w.name) ? { wallMs: 0, gateWaitMs: ms } : { wallMs: ms, gateWaitMs: 0 }
}

const extraStep = (name, status, items, rates, time) => ({ name, status, wallMs: 0, gateWaitMs: 0, aiMs: msOf(time), ...pricedPart(items, rates) })

const sharedStep = (shared, sharedTime, runKey, rates) => ({
  ...extraStep(SHARED_STEP, 'shared', shared, rates, sharedTime), shared: true,
  sharedWith: sortedUnique([...shared, ...sharedTime].flatMap((i) => i.owner.runs)).filter((k) => k !== runKey),
})

const overlaps = (w, run) => w.start <= run.end && w.end >= run.start

// Trace steps that overlap the run window ({ start, end } ms): another session's steps stay out.
export const stepsWithin = (steps, run, nowMs) => steps.filter((s) => overlaps(windowOf(s, nowMs), run))

// The run window's time outside every step window.
const uncoveredMs = (run, windows) => {
  const clipped = windows.map((w) => [Math.max(w.start, run.start), Math.min(w.end, run.end)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])
  const { covered } = clipped.reduce((acc, [a, b]) => {
    const from = Math.max(a, acc.reach)
    return { covered: acc.covered + Math.max(0, b - from), reach: Math.max(acc.reach, b) }
  }, { covered: 0, reach: -Infinity })
  return Math.max(0, run.end - run.start - covered)
}

const isRunSpan = (run) => Boolean(run) && Number.isFinite(run.start) && Number.isFinite(run.end)

// The between step: named by cfg.betweenStep, timed as the rest of the run window when it is one.
const betweenStepOf = (between, betweenTime, { cfg, rates, run, windows }) => {
  const wallMs = cfg.betweenStep && isRunSpan(run) ? uncoveredMs(run, windows) : 0
  if (between.length === 0 && betweenTime.length === 0 && wallMs === 0) return []
  return [{ ...extraStep(cfg.betweenStep ?? BETWEEN_STEPS, 'between', between, rates, betweenTime), wallMs }]
}

// items → one list per window index, plus the items in no step (index -1).
const byStep = (items, windows, cfg) => {
  const at = items.map((item) => stepIndexOf(item, windows, cfg))
  return { inStep: (i) => items.filter((_, j) => at[j] === i), between: items.filter((_, j) => at[j] === -1) }
}

// steps: trace steps [{ name, openedAt, closedAt, status }]; own/shared: tagged usage items;
// ownTime/sharedTime: tagged active intervals; run: the run window { start, end } in ms;
// runKey: the run's key, left out of the shared list.
export const traceRunSteps = ({ steps, own, shared, ownTime = [], sharedTime = [], runKey, cfg, rates, nowMs, run = null }) => {
  const windows = steps.map((s) => windowOf(s, nowMs))
  const gates = new Set(cfg.gateSteps ?? [])
  const usage = byStep(own, windows, cfg)
  const time = byStep(ownTime, windows, cfg)
  const rows = windows.map((w, i) => ({ name: w.name, status: w.status, ...timeOf(w, gates), aiMs: msOf(time.inStep(i)), ...pricedPart(usage.inStep(i), rates) }))
  return {
    windows: windows.map((w) => ({ ...w, ...timeOf(w, gates) })),
    steps: [
      ...rows,
      ...betweenStepOf(usage.between, time.between, { cfg, rates, run, windows }),
      ...(shared.length > 0 || sharedTime.length > 0 ? [sharedStep(shared, sharedTime, runKey, rates)] : []),
    ],
  }
}

const timeTotals = (windows, run) => {
  const gateWaitMs = windows.reduce((sum, w) => sum + w.gateWaitMs, 0)
  if (isRunSpan(run)) return { wallMs: Math.max(0, run.end - run.start - gateWaitMs), gateWaitMs }
  if (windows.length === 0) return { wallMs: 0, gateWaitMs }
  const span = Math.max(...windows.map((w) => w.end)) - Math.min(...windows.map((w) => w.start))
  return { wallMs: Math.max(0, span - gateWaitMs), gateWaitMs }
}

// Totals over the run's own steps; the "(shared)" step is never in them. run: the run window, given
// when the whole window is the run's time (a betweenStep config); else the steps' span.
export const runTotals = (steps, windows, run = null) => {
  const counted = steps.filter((s) => !s.shared)
  const tokens = counted.reduce((sum, s) => addTokens(sum, s.tokens), zeroTokens())
  const unpricedModels = sortedUnique(counted.flatMap((s) => Object.entries(s.byModel).filter(([, m]) => m.usd === null).map(([model]) => model)))
  const usd = unpricedModels.length > 0 ? null : counted.reduce((sum, s) => sum + s.usd, 0)
  const aiMs = counted.reduce((sum, s) => sum + (s.aiMs ?? 0), 0)
  return { ...timeTotals(windows, run), aiMs, tokens, usd, usdSource: usd === null ? null : 'priced', unpricedModels }
}
