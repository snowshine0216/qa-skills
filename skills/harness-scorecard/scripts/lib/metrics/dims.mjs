// Breakdown and filter dimensions (METRICS-CATALOG "By function", SPEC-by-function §6). Pure.
// A row has one value per dimension, except `feature`: a defect on two features is in both.
import { weekStart } from './week.mjs'
import { AREVIEW_ORIGIN, originOf } from '../ledger/origin.mjs'

export const NO_FEATURE = '(no feature key)'

const KEY_PREFIX = /^([A-Z][A-Z0-9]+-\d+)/
const TC_KEY = /^([A-Z][A-Z0-9]+-\d+)_\d+$/
const match = (re, value) => (typeof value === 'string' ? value.match(re)?.[1] ?? null : null)

const LANE_FEATURES = Object.freeze({
  'pipeline-tc': (f) => [match(TC_KEY, f.tc)],
  fix: (f) => [match(TC_KEY, f.tc)],
  'plan-scenario': (f) => [match(KEY_PREFIX, f.key)],
  'author-pr': (f) => [match(KEY_PREFIX, f.key)],
  'run-finding': (f) => [match(KEY_PREFIX, f.feature)],
  escape: (f) => [match(KEY_PREFIX, f.feature)],
  defect: (f) => f.featureKeys ?? [],
  verify: (f) => f.featureKeys ?? [],
  // Feature delivery (SPEC-feature-delivery §4): a feature row is its own feature; a defect row its feature.
  'delivery-feature': (f) => [f.key],
  'delivery-defect': (f) => [f.featureKey],
  // Settle records the features of the rows a session paid for (collector/settle/usage.mjs).
  'session-usage': (f) => f.attribution?.features ?? [],
  // Formal records (SPEC-scorecard-formal-tab §1): the plan folder's key, else a PBT run's feature key.
  formal: (f) => [match(KEY_PREFIX, f.folder) ?? match(KEY_PREFIX, f.featureKey)],
})

// The row's feature keys, sorted; [NO_FEATURE] when it has none. Legacy TC ids have none.
export const featuresOf = (row) => {
  const keys = (LANE_FEATURES[row.lane]?.(row.facts ?? {}) ?? []).filter(Boolean)
  return keys.length ? [...new Set(keys)].sort() : [NO_FEATURE]
}

// The daily report family a ref (or its view group) names: ReportEditor, else Afternoon.
export const familyOfRef = (ref, group = '') => (/reporteditor/i.test(`${ref} ${group}`) ? 'ReportEditor' : 'Afternoon')

// The daily report family of a pipeline TC (Afternoon, ReportEditor); '—' on other lanes.
export const pipelineOf = (row) => (row.lane === 'pipeline-tc' ? familyOfRef(row.source?.ref ?? '') : '—')

// automation-review decision dimensions (SPEC-scorecard-areview §4): the first call's decidedBy
// family (rule / llm / guardrail / owner) and its rule id; '—' on every other row.
const AREVIEW_FACT_DIMS = Object.freeze({ layer: 'decidedBy', rule: 'rule' })
const areviewFact = (row, dim) =>
  (row.lane === 'pipeline-tc' && originOf(row) === AREVIEW_ORIGIN ? row.facts?.[AREVIEW_FACT_DIMS[dim]] ?? '—' : '—')

// Feature delivery dimensions (SPEC-feature-delivery §5): kind and AI tested; '—' on every other row.
const DELIVERY_DIMS = Object.freeze({ kind: (f) => f.kind ?? '—', 'ai-tested': (f) => (f.aiTested ? 'yes' : 'no') })
const deliveryDim = (row, dim) => (row.lane === 'delivery-feature' ? DELIVERY_DIMS[dim](row.facts ?? {}) : '—')

export const dimValues = (row, dim) => {
  if (dim === 'week') return [weekStart(row.date)]
  if (Object.hasOwn(DELIVERY_DIMS, dim)) return [deliveryDim(row, dim)]
  // A fix row's origin (SPEC-verify-areview-cost §4.3): direct or areview; '—' on every other row.
  if (dim === 'origin') return [row.lane === 'fix' ? originOf(row) ?? '—' : '—']
  if (Object.hasOwn(AREVIEW_FACT_DIMS, dim)) return [areviewFact(row, dim)]
  if (dim === 'feature') return featuresOf(row)
  if (dim === 'pipeline') return [pipelineOf(row)]
  return [row[dim] ?? '—']
}
