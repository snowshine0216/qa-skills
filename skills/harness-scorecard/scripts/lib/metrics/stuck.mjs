// Stuck units (SPEC-no-silent-pending §3). Pure. Every pending New feature test unit names what
// settles it: a card (now, or from its due day), the run, a plan approval or a Jira resolution.
// A unit is stuck when its card is due but not in Needs your input, or when its reason code has no
// known route at all. The page lists stuck units, so a pending count can never hide one again.
import { computeOne } from './compute.mjs'

export const STUCK_METRICS = ['plan.approved', 'plan.coverage.precision', 'run.detection.precision', 'run.detection.recall-observed']

// card: a Needs-your-input card for the unit's own row, from reason.due (or at once without one).
// stale: waits for the skill (a run to finish, a plan to be approved) until reason.due, then stuck.
// event: settled by Jira data (a defect resolved, or its AI-claim card in the queue).
const ROUTES = Object.freeze({
  'pending-no-key': 'card', 'pending-unfiled': 'card', 'pending-owner-decides': 'card', 'pending-key-no-defect': 'card',
  'confirmed-no-step': 'card',
  'pending-run-open': 'stale', 'plan-not-approved': 'stale', active: 'stale',
  'pending-defect-unconfirmed': 'event', 'ai-found-unconfirmed': 'event', 'confirmed-unconfirmed': 'event',
})

const pendingUnits = (rows, options) => STUCK_METRICS.flatMap((metricId) =>
  (computeOne(metricId, rows, { ...options, includeUnits: true }).units ?? [])
    .filter((u) => u.hit === null).map((unit) => ({ metricId, unit })))

const rowIdOf = (unit) => unit.row?.id ?? unit.rowId ?? null

const whyStuck = (unit, { asOf, queueRowIds }) => {
  const route = Object.hasOwn(ROUTES, unit.reason?.code ?? '') ? ROUTES[unit.reason.code] : null
  if (!route) return 'no-route'
  if (route === 'event') return null
  if (route === 'stale') return unit.reason.due && unit.reason.due <= asOf ? 'stale' : null
  const due = unit.reason.due ?? asOf
  return due <= asOf && !queueRowIds.has(rowIdOf(unit)) ? 'card-missing' : null
}

const stuckEntry = ({ metricId, unit }, why) => ({
  metricId, rowId: rowIdOf(unit), code: unit.reason?.code ?? null, why, due: unit.reason?.due ?? null, text: unit.reason?.text ?? null,
})

// options: compute options plus asOf and queueRowIds (Set of the queue items' rowId).
// extraUnits: [{ metricId, unit }] checked too (tests and future metrics).
export const stuckUnits = (rows, { queueRowIds, extraUnits = [], ...options }) =>
  [...pendingUnits(rows, options), ...extraUnits].flatMap((entry) => {
    const why = whyStuck(entry.unit, { asOf: options.asOf, queueRowIds })
    return why ? [stuckEntry(entry, why)] : []
  })
