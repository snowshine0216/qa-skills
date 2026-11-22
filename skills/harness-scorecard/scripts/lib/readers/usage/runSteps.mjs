// One run's steps and totals from its trace step windows and the usage it owns (SPEC §4.8). Pure.
// Inside a run, usage goes to the trace step whose window holds it; a subagent of a configured
// agentType (or one naming the run, for skills with a namedStep) goes to that step instead. Owned
// usage in no step is "(between steps)". Usage the run shares with others is a "(shared)" step,
// flagged `shared: true` and left out of the run's totals: the session lists it once.
import { addTokens, costRow, zeroTokens } from '../../../../../../lib/run-trace/usage/usageCost.mjs'
import { windowIndexFor } from '../../../../../../lib/run-trace/usage/windowBuckets.mjs'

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

const extraStep = (name, status, items, rates) => ({ name, status, wallMs: 0, gateWaitMs: 0, ...pricedPart(items, rates) })

const sharedStep = (shared, runDir, rates) => ({
  ...extraStep(SHARED_STEP, 'shared', shared, rates), shared: true,
  sharedWith: sortedUnique(shared.flatMap((i) => i.owner.runs)).filter((d) => d !== runDir),
})

// steps: trace steps [{ name, openedAt, closedAt, status }]; own/shared: tagged usage items.
export const traceRunSteps = ({ steps, own, shared, runDir, cfg, rates, nowMs }) => {
  const windows = steps.map((s) => windowOf(s, nowMs))
  const gates = new Set(cfg.gateSteps ?? [])
  const at = own.map((item) => stepIndexOf(item, windows, cfg))
  const rows = windows.map((w, i) => ({ name: w.name, status: w.status, ...timeOf(w, gates), ...pricedPart(own.filter((_, j) => at[j] === i), rates) }))
  const between = own.filter((_, j) => at[j] === -1)
  return {
    windows: windows.map((w) => ({ ...w, ...timeOf(w, gates) })),
    steps: [
      ...rows,
      ...(between.length > 0 ? [extraStep(BETWEEN_STEPS, 'between', between, rates)] : []),
      ...(shared.length > 0 ? [sharedStep(shared, runDir, rates)] : []),
    ],
  }
}

const timeTotals = (windows) => {
  const gateWaitMs = windows.reduce((sum, w) => sum + w.gateWaitMs, 0)
  if (windows.length === 0) return { wallMs: 0, gateWaitMs }
  const span = Math.max(...windows.map((w) => w.end)) - Math.min(...windows.map((w) => w.start))
  return { wallMs: Math.max(0, span - gateWaitMs), gateWaitMs }
}

// Totals over the run's own steps; the "(shared)" step is never in them.
export const runTotals = (steps, windows) => {
  const counted = steps.filter((s) => !s.shared)
  const tokens = counted.reduce((sum, s) => addTokens(sum, s.tokens), zeroTokens())
  const unpricedModels = sortedUnique(counted.flatMap((s) => Object.entries(s.byModel).filter(([, m]) => m.usd === null).map(([model]) => model)))
  const usd = unpricedModels.length > 0 ? null : counted.reduce((sum, s) => sum + s.usd, 0)
  return { ...timeTotals(windows), tokens, usd, usdSource: usd === null ? null : 'priced', unpricedModels }
}
