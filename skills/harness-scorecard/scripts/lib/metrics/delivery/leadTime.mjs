// delivery.lead-time and delivery.stage-time.<stage> (SPEC-feature-delivery §5): one feature per unit,
// days from the recorded instants (spans.mjs). A measured feature is a hit with its days, an open one
// pending, and an unmeasurable one left out with its reason. Stage time is one duration result per
// stage (dev, wait, validation), so each shows its own median and n. Pure.
import { catalogEntry } from '../catalog.mjs'
import { OUTSIDE, splitLeftOut } from '../unitReasons.mjs'
import { durationResult, releaseScope } from './deliveryResult.mjs'
import { LEAD, STAGES, spanOf } from './spans.mjs'

const HIT = Object.freeze({ measured: true, pending: null, 'left-out': OUTSIDE })

const spanUnit = (span) => (row) => {
  const { status, days, reason } = spanOf(row.facts, span)
  const measured = status === 'measured' ? { days, detail: { days } } : {}
  return { row, hit: HIT[status], corrected: false, reason, ...measured }
}

const spanMetric = (id, span) => (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  return durationResult(catalogEntry(id), splitLeftOut(scope.rows.map(spanUnit(span))), ctx, scope)
}

export const STAGE_TIME_IDS = Object.freeze(STAGES.map((s) => `delivery.stage-time.${s.id}`))

export const LEAD_TIME_METRICS = Object.freeze({
  'delivery.lead-time': spanMetric('delivery.lead-time', LEAD),
  ...Object.fromEntries(STAGES.map((s) => [`delivery.stage-time.${s.id}`, spanMetric(`delivery.stage-time.${s.id}`, s)])),
})
