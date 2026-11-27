// cost.total:<function> and time.active-total:<function> for the functions that read task-metric rows
// (SPEC D6): Automation review and Defect verify read them only; Automation fix adds the records of its
// automation-review fixes to the spend of its direct qa-wdio-fix-jobs sessions (totals.mjs). Pure.
import { catalogEntry } from './catalog.mjs'
import { gate, shownState, withBase } from './taskResult.mjs'
import { FUNCTION_TASK_SOURCES, taskShares, taskTotals, taskUnits } from './taskCost.mjs'

const MEASURES = Object.freeze({
  'cost.total': { amount: (t) => t.costUsd, field: 'costUsd', coverage: { code: 'COST_COVERAGE' }, none: 'COST_NOT_REPORTED' },
  'time.active-total': { amount: (t) => t.elapsedSeconds * 1000, field: 'activeMs', coverage: null, none: 'TIME_NOT_REPORTED' },
})

export const hasTaskSource = (fn) => Object.hasOwn(FUNCTION_TASK_SOURCES, fn.id)

/** The task-metric part of a function total: { shares, k, n, amount } over the records inside the filter. */
export const taskPart = (metric, fn, rows, ctx) => {
  const shares = taskShares(FUNCTION_TASK_SOURCES[fn.id], rows, ctx.unitFilter)
  const totals = taskTotals(shares)
  const known = metric === 'cost.total' ? totals.costCoverage.k : shares.length
  return { shares, totals, k: known, n: shares.length, amount: MEASURES[metric].amount(totals) }
}

// A function that reads task metrics only.
export const taskOnlyTotal = (metric, fn) => (rows, ctx) => {
  const entry = catalogEntry(`${metric}:${fn.id}`)
  const m = MEASURES[metric]
  const part = taskPart(metric, fn, rows, ctx)
  const units = taskUnits(part.shares)
  const blocked = gate(entry, units, ctx)
  if (blocked) return blocked
  if (part.k === 0) return withBase(entry, { state: 'unavailable', reason: m.none, k: 0, n: part.n, unitCount: part.n })
  const { state, reasons } = shownState(entry, ctx, m.coverage ? { k: part.k, n: part.n, code: m.coverage.code } : null)
  return withBase(entry, {
    state, reasons, value: part.amount, k: part.k, n: part.n, unitCount: part.n, notes: { source: 'taskmetrics', records: part.n },
    sharedAcross: { sessions: 0, [m.field]: 0, sessionIds: [] }, ...(ctx.includeUnits ? { units } : {}),
  })
}

