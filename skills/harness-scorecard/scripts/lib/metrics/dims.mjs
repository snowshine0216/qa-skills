// Breakdown and filter dimensions (METRICS-CATALOG "By function", SPEC-by-function §6). Pure.
// A row has one value per dimension, except `feature`: a defect on two features is in both.
import { weekStart } from './week.mjs'
import { KNOWN_PIPELINES, pipelineOfView } from './pipelineViews.mjs'
import { AREVIEW_ORIGIN, originOf } from '../ledger/origin.mjs'
import { firstJiraKey, isJiraKey } from '../jiraKey.mjs'

export const NO_FEATURE = '(no feature key)'

const KEY_PREFIX = /^([A-Z][A-Z0-9]+-\d+)/
const TC_KEY = /^([A-Z][A-Z0-9]+-\d+)_\d+$/
const match = (re, value) => (typeof value === 'string' ? value.match(re)?.[1] ?? null : null)

// A New feature test record's feature (SPEC-records-only, T39): context.jira_key (facts.jiraKey), else the first
// Jira key of its folder, run id or round id prefix, so variant folders (BCIN-6386-formal, BCIN-1140-android) roll
// up under their key; a shared_session record has none of its own and is on the features of the runs it lists
// (context.shared_runs: `<skill>/<folder>/...` paths joined by `;`). Only the New feature test skills' keys are
// features: a defect-verify jira_key is a defect.
const FEATURE_SKILLS = new Set(['qa-test-plan', 'qa-test-run', 'qa-test-explore', 'qa-wdio-author'])
const roundPrefix = (roundId) => (typeof roundId === 'string' ? roundId.split('@')[0] : null)
const sharedRunKeys = (context) => (typeof context?.shared_runs === 'string'
  ? context.shared_runs.split(';').map((path) => firstJiraKey(path.split('/')[1] ?? '')).filter(Boolean) : [])
const recordKeys = (f) => {
  if (isJiraKey(f.jiraKey)) return [f.jiraKey]
  const own = [f.context?.folder, f.runId, roundPrefix(f.roundId)].map(firstJiraKey).find(Boolean)
  return own ? [own] : [...new Set(sharedRunKeys(f.context))].sort()
}

// The first feature key of a record's facts, null for none (featureRounds.mjs groups a record under one key).
export const featureKeyOf = (facts) => recordKeys(facts)[0] ?? null

const LANE_FEATURES = Object.freeze({
  'pipeline-tc': (f) => [match(TC_KEY, f.tc)],
  fix: (f) => [match(TC_KEY, f.tc)],
  'plan-scenario': (f) => [match(KEY_PREFIX, f.key)],
  'author-pr': (f) => [match(KEY_PREFIX, f.key)],
  'run-finding': (f) => [match(KEY_PREFIX, f.feature)],
  // A qa-test-explore run folder (SPEC-nft-feature-stage §2): its <key> folder.
  'explore-run': (f) => [match(KEY_PREFIX, f.key)],
  escape: (f) => [match(KEY_PREFIX, f.feature)],
  defect: (f) => f.featureKeys ?? [],
  verify: (f) => f.featureKeys ?? [],
  // Feature delivery (SPEC-feature-delivery §4): a feature row is its own feature; a defect row its feature.
  'delivery-feature': (f) => [f.key],
  'delivery-defect': (f) => [f.featureKey],
  'task-metric': (f) => (FEATURE_SKILLS.has(f.skill) ? recordKeys(f) : []),
  // Formal records (SPEC-scorecard-formal-tab §1): the plan folder's key, else a PBT run's feature key.
  formal: (f) => [match(KEY_PREFIX, f.folder) ?? match(KEY_PREFIX, f.featureKey)],
})

// The row's feature keys, sorted; [NO_FEATURE] when it has none. Legacy TC ids have none.
export const featuresOf = (row) => {
  const keys = (LANE_FEATURES[row.lane]?.(row.facts ?? {}) ?? []).filter(Boolean)
  return keys.length ? [...new Set(keys)].sort() : [NO_FEATURE]
}

// The pipeline of a pipeline TC or a task-metric row (SPEC D6): facts.pipeline, else the pipeline of its
// view (legacy rows land in their pipeline by view); '—' for anything else and on other lanes.
// An automation-review fix or run row has no view: its run's profile names the pipeline when the profile is one.
const PIPELINE_LANES = new Set(['pipeline-tc', 'task-metric', 'fix', 'areview-run'])
const profileOf = (row) => (typeof row.facts?.runId === 'string' ? row.facts.runId.split(':')[0] : row.facts?.profile ?? null)
const knownProfile = (row) => (KNOWN_PIPELINES.includes(profileOf(row)) ? profileOf(row) : null)
export const pipelineOf = (row) => {
  if (!PIPELINE_LANES.has(row.lane)) return '—'
  return row.facts?.pipeline ?? pipelineOfView(row.view) ?? (row.lane === 'fix' || row.lane === 'areview-run' ? knownProfile(row) : null) ?? '—'
}

// The platform version a row was reviewed on (facts.platformVersion), and whether a task-metric row
// is a first attempt or a retry (SPEC D6). '—' when a row has none.
const attemptOf = (row) => (row.lane === 'task-metric' && Number.isInteger(row.facts?.attempt) ? (row.facts.attempt > 1 ? 'retry' : 'first') : '—')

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
  if (dim === 'platform-version') return [row.facts?.platformVersion ?? '—']
  if (dim === 'attempt') return [attemptOf(row)]
  return [row[dim] ?? '—']
}
