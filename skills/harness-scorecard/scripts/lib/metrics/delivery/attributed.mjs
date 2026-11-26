// The release's attributions (SPEC-feature-delivery §5.3, T6). Pure. Shared by regression.after-delivery,
// customer.by-feature and the feature table (ui/deliveryFeatures.mjs), so the table's per-feature numbers
// are the metrics' own. Attribution always runs against every feature of the release (the dimension
// filters only narrow which units a result shows), so a filter never changes where a defect goes.
import { onOrAfterCutoff } from '../../delivery/customerCutoff.mjs'
import { attribute, attributeR2, attributionContext, causationDefect, defectsOf } from './attribution.mjs'

const FEATURE_LANE = 'delivery-feature'
const CAUSATION_LANE = 'delivery-causation'
const CUSTOMER_LANE = 'delivery-customer'
const DEFECT_LANE = 'delivery-defect'
const BLAME_LANE = 'delivery-blame'

const isYes = (value) => /^\s*yes\s*$/i.test(value ?? '')
export const isCustomerDefect = (f) => f?.affectedCustomers === true || (f?.labels ?? []).includes('ai-escaped')

const inRelease = (rows, release) => rows.filter((r) => r.facts?.release === release)

export const releaseContext = (rows, release) => {
  const own = inRelease(rows, release)
  return attributionContext({
    release,
    features: own.filter((r) => r.lane === FEATURE_LANE),
    causationRows: rows.filter((r) => r.lane === CAUSATION_LANE),
    blameRows: own.filter((r) => r.lane === BLAME_LANE), // T8: method 3
    defectRows: own.filter((r) => r.lane === DEFECT_LANE),
  })
}

// featureKey → [{ key, featureKey, method, reason }]: the release's Regression = Yes defects (family and
// customer rows) attributed to a feature delivered before they were created.
export const r2Regressions = (rows, release) => {
  const ctx = releaseContext(rows, release)
  const hits = defectsOf(inRelease(rows, release)).filter((d) => isYes(d.regression))
    .map((d) => ({ key: d.key, ...attributeR2(d, ctx) })).filter((a) => a.featureKey)
  return Map.groupBy(hits, (a) => a.featureKey)
}

// The release's customer defects: its delivery-customer rows and its family defects with Affected Customers
// or ai-escaped, created on or after the customer cutoff (M2, SPEC §5: created ≥ 2026-10-01), one per key (every row of such a key feeds the jira method), plus the defects only a
// causation row names whose introducing PR maps to a feature of the release → [{ defect, attribution }].
export const customerAttributions = (rows, release) => {
  const ctx = releaseContext(rows, release)
  const own = inRelease(rows, release).filter((r) => r.lane === CUSTOMER_LANE || r.lane === DEFECT_LANE)
  const customers = own.filter((r) => (r.lane === CUSTOMER_LANE || isCustomerDefect(r.facts)) && onOrAfterCutoff(r.facts.created))
  const keys = new Set(customers.map((r) => r.facts.key))
  const defects = defectsOf(own.filter((r) => keys.has(r.facts.key)))
  const fromCausation = rows.filter((r) => r.lane === CAUSATION_LANE && !keys.has(r.facts.defectKey)).map(causationDefect)
  return [
    ...defects.map((defect) => ({ defect, attribution: attribute(defect, ctx) })),
    ...fromCausation.map((defect) => ({ defect, attribution: attribute(defect, ctx) })).filter((a) => a.attribution.method === 'causation'),
  ]
}

// featureKey → number of customer defects attributed to it.
export const customerCounts = (rows, release) => {
  const mapped = customerAttributions(rows, release).filter((a) => a.attribution.featureKey)
  return new Map([...Map.groupBy(mapped, (a) => a.attribution.featureKey)].map(([key, list]) => [key, list.length]))
}
