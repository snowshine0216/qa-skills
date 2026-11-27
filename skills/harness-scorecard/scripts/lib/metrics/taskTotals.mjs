// cost.total:<function> and time.active-total:<function> for the functions that read task-metric rows
// (SPEC D6, T37): every function with skill keys reads them only, the union of its descriptors' records
// (FUNCTION_TASK_SOURCES; the descriptors read disjoint records). Pure. time.active-total is the AI time of the
// records' steps (T43B, taskCost.mjs) with its own coverage (TIME_COVERAGE); the elapsed sum rides along as wallMs.
import { catalogEntry } from './catalog.mjs'
import { gate, shownState, withBase } from './taskResult.mjs'
import { FUNCTION_TASK_SOURCES, taskShares, taskTotals, taskUnits } from './taskCost.mjs'

const MEASURES = Object.freeze({
  'cost.total': { amount: (t) => t.costUsd, field: 'costUsd', coverage: 'costCoverage', code: 'COST_COVERAGE', none: 'COST_NOT_REPORTED' },
  'time.active-total': { amount: (t) => t.aiSeconds * 1000, field: 'activeMs', coverage: 'timeCoverage', code: 'TIME_COVERAGE', none: 'TIME_NOT_REPORTED', wall: true },
})

export const hasTaskSource = (fn) => Object.hasOwn(FUNCTION_TASK_SOURCES, fn.id)

// The records of a function total inside the filter: { shares, k, n, amount, wall }.
const taskPart = (metric, fn, rows, ctx) => {
  const m = MEASURES[metric]
  const shares = FUNCTION_TASK_SOURCES[fn.id].flatMap((source) => taskShares(source, rows, ctx.unitFilter))
  const totals = taskTotals(shares)
  return { shares, k: totals[m.coverage].k, n: shares.length, amount: m.amount(totals), wall: m.wall ? { wallMs: totals.elapsedSeconds * 1000 } : {} }
}

// A function that reads task metrics only.
export const taskOnlyTotal = (metric, fn) => (rows, ctx) => {
  const entry = catalogEntry(`${metric}:${fn.id}`)
  const m = MEASURES[metric]
  const part = taskPart(metric, fn, rows, ctx)
  const units = taskUnits(part.shares)
  const blocked = gate(entry, units, ctx)
  if (blocked) return blocked
  if (part.k === 0) return withBase(entry, { state: 'unavailable', reason: m.none, k: 0, n: part.n, unitCount: part.n, ...part.wall })
  const { state, reasons } = shownState(entry, ctx, { k: part.k, n: part.n, code: m.code })
  return withBase(entry, {
    state, reasons, value: part.amount, k: part.k, n: part.n, unitCount: part.n, notes: { source: 'taskmetrics', records: part.n }, ...part.wall,
    sharedAcross: { sessions: 0, [m.field]: 0, sessionIds: [] }, ...(ctx.includeUnits ? { units } : {}),
  })
}

