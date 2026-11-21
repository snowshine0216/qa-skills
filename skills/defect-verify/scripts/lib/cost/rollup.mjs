// Per-step time, token and USD rollup for one defect-verify run — PURE.
//
// Input: step windows (ISO open/close), usage entries from usageLines.mjs, and
// the repo rate table. Unknown is never 0: an unmeasured run has null tokens
// and USD with a reason, and an unpriced model nulls every USD figure it is in.
import { rateRowFor } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'

export const BETWEEN_STEPS = '(between steps)'
const GATE_STEPS = new Set(['approve-cases', 'approve-verdict'])
const SUBAGENT_STEP = 'browser-confirm'
// Family fallback is limited to Claude ids, so `mystery-opus` stays unpriced.
const CLAUDE_FAMILY = /^claude-(?:.*-)?(opus|sonnet|haiku)(?:-|$)/
const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

const zeroTokens = () => ({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 })
const addTokens = (a, b) => Object.fromEntries(TOKEN_KEYS.map((k) => [k, a[k] + b[k]]))

function windowOf(step, nowMs) {
  const open = step.closedAt == null
  const start = Date.parse(step.openedAt)
  const end = open ? nowMs : Date.parse(step.closedAt)
  return { name: step.name, status: step.status ?? 'open', open, start, end }
}

function rateFor(model, rates) {
  const exact = rateRowFor(model, rates)
  if (exact) return exact
  const family = typeof model === 'string' ? CLAUDE_FAMILY.exec(model)?.[1] : null
  return family ? rateRowFor(family, rates) : null
}

function usdOf(tokens, rate) {
  if (!rate) return null
  const sum = tokens.input * rate.input + tokens.output * rate.output
    + tokens.cacheRead * rate.cache_read + tokens.cacheCreation * rate.cache_creation
  return sum / 1_000_000
}

// In an owned run the parent's own work counts only inside this run's step
// windows; browser-confirm is the subagent's step, and usage outside every
// window belongs to the orchestration or to other runs.
function mainInOwnSteps(main, windows) {
  if (!main.measured) return []
  return main.usage.filter((e) => {
    const i = stepIndexFor(e.ts, windows)
    return i !== -1 && windows[i].name !== SUBAGENT_STEP
  })
}

function selectUsage(main, subagents, windows) {
  const owners = subagents.filter((s) => s.namesThisRun)
  if (owners.length > 0) return { usage: [...mainInOwnSteps(main, windows), ...owners.flatMap((s) => s.usage)] }
  const free = subagents.filter((s) => !s.namesThisRun && !s.namesOtherRun)
  if (!main.measured && free.length === 0) return { notMeasured: main.reason ?? 'not measured' }
  const mainUsage = main.measured ? main.usage : []
  return { usage: [...mainUsage, ...free.flatMap((s) => s.usage)] }
}

// The window that contains ts and was opened last; ties go to the later step.
function stepIndexFor(ts, windows) {
  const t = Date.parse(ts)
  if (!Number.isFinite(t)) return -1
  return windows.reduce((best, w, i) => {
    if (t < w.start || t > w.end) return best
    return best === -1 || w.start >= windows[best].start ? i : best
  }, -1)
}

function groupByModel(entries) {
  return entries.reduce((acc, e) => ({
    ...acc,
    [e.model]: addTokens(acc[e.model] ?? zeroTokens(), e),
  }), {})
}

function costRow(entries, rates) {
  const byModel = Object.fromEntries(Object.entries(groupByModel(entries)).map(([model, tokens]) => (
    [model, { tokens, usd: usdOf(tokens, rateFor(model, rates)) }]
  )))
  const models = Object.values(byModel)
  const tokens = models.reduce((sum, m) => addTokens(sum, m.tokens), zeroTokens())
  const usd = models.some((m) => m.usd === null) ? null : models.reduce((sum, m) => sum + m.usd, 0)
  return { tokens, byModel, usd }
}

function timeRow(w) {
  const ms = Math.max(0, w.end - w.start)
  const gate = GATE_STEPS.has(w.name)
  return { name: w.name, status: w.status, open: w.open, wallMs: gate ? 0 : ms, gateWaitMs: gate ? ms : 0 }
}

function bucketEntries(usage, windows) {
  const buckets = usage.map((e) => stepIndexFor(e.ts, windows))
  const inStep = (i) => usage.filter((_, j) => buckets[j] === i)
  return { perStep: windows.map((_, i) => inStep(i)), between: inStep(-1) }
}

function measuredSteps(windows, usage, rates) {
  const { perStep, between } = bucketEntries(usage, windows)
  const rows = windows.map((w, i) => ({ ...timeRow(w), ...costRow(perStep[i], rates) }))
  if (between.length === 0) return rows
  const gap = { name: BETWEEN_STEPS, status: 'between', open: false, wallMs: 0, gateWaitMs: 0 }
  return [...rows, { ...gap, ...costRow(between, rates) }]
}

function unmeasuredSteps(windows, reason) {
  return windows.map((w) => ({ ...timeRow(w), tokens: null, byModel: null, usd: null, notMeasured: reason }))
}

function timeTotals(windows) {
  const gateWaitMs = windows.map(timeRow).reduce((sum, r) => sum + r.gateWaitMs, 0)
  if (windows.length === 0) return { wallMs: 0, gateWaitMs }
  const span = Math.max(...windows.map((w) => w.end)) - Math.min(...windows.map((w) => w.start))
  return { wallMs: Math.max(0, span - gateWaitMs), gateWaitMs }
}

function costTotals(rows) {
  const tokens = rows.reduce((sum, r) => addTokens(sum, r.tokens), zeroTokens())
  const unpriced = rows.flatMap((r) => Object.entries(r.byModel)
    .filter(([, m]) => m.usd === null).map(([model]) => model))
  const unpricedModels = [...new Set(unpriced)].sort()
  const usd = unpricedModels.length > 0 ? null : rows.reduce((sum, r) => sum + r.usd, 0)
  return { tokens, usd, unpricedModels }
}

// runWindow { startedAt, endedAt|null }: usage outside it belongs to the rest of the session, not this run.
const inRunWindow = (runWindow, nowMs) => {
  if (!runWindow?.startedAt) return () => true
  const start = Date.parse(runWindow.startedAt)
  const end = runWindow.endedAt ? Date.parse(runWindow.endedAt) : nowMs
  return (e) => { const t = Date.parse(e.ts); return t >= start && t <= end }
}

const clipToRun = (selected, keep) => (selected.notMeasured ? selected : { ...selected, usage: selected.usage.filter(keep) })

export function rollupCost({ steps, main, subagents = [], rates, now, runWindow = null }) {
  const nowMs = Date.parse(now)
  const windows = steps.map((step) => windowOf(step, nowMs))
  const selected = clipToRun(selectUsage(main, subagents, windows), inRunWindow(runWindow, nowMs))
  const rateAsOf = rates?.as_of ?? null
  if (selected.notMeasured) {
    const reason = selected.notMeasured
    const totals = { ...timeTotals(windows), tokens: null, usd: null, unpricedModels: [], notMeasured: reason }
    return { steps: unmeasuredSteps(windows, reason), totals, rateAsOf }
  }
  const rows = measuredSteps(windows, selected.usage, rates)
  return { steps: rows, totals: { ...timeTotals(windows), ...costTotals(rows) }, rateAsOf }
}
