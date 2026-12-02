// Defect verify → defect → run → stage drilldown (SPEC-verify-metrics verify-view). Pure: ledger rows in, the view out.
// Rows: task-metric rows of defect-verify inside the page filter. defect_verification and defect_assessment (pilot)
// rows are runs of their Jira key; verify_batch rows are the batch overhead, their own row, never spread over defects.
// Mode: pilot for defect_assessment; batch when a verify_batch record lists the run (`KEY/run`); else single.
// Jira settle: the key's verify lane row (defectLists.mjs verifiedDefects, whatever its date), null when none.
// Next step and the verdict mix: defectVerifyNext.mjs (SPEC defect-verify-verdicts V1.2, V1.3).
// The dims do not know a task-metric row's feature, so a feature filter is applied here: a defect is on the
// features of its verify or defect lane row (none = NO_FEATURE); a batch is kept when any run it lists is.
// Unknown stays null (sumOrNull). Runs newest first; defects by latest run date desc, then key. Each defect carries
// latestDate (run day), latestAt (its start, from the run id) and verdictBucket, for Last verified and the page filters,
// and `why` (its latest run's blocked reason, not-testable category, skip reason, env slots) for the outcome cards
// (defectVerifyOutcomes.mjs: tried, each outcome's share, the reason categories).
import { NO_FEATURE } from '../metrics/dims.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { sumOrNull } from './costStepsSession.mjs'
import { verifiedDefects } from './defectLists.mjs'
import { stageSummary, stagesOf } from './defectVerifyStages.mjs'
import { bucketOf, nextStepOf, verdictMixOf } from './defectVerifyNext.mjs'
import { runStartOf } from './defectVerifyRunTime.mjs'
import { defectVerifyOutcomes } from './defectVerifyOutcomes.mjs'

const SKILL = 'defect-verify'
const BATCH = 'verify_batch'
const PILOT = 'defect_assessment'

const isVerifyRow = (r) => r.lane === 'task-metric' && r.facts?.skill === SKILL
const stepSum = (facts, key) => (Array.isArray(facts.steps) ? sumOrNull(facts.steps.map((s) => s[key])) : null)
const batchRunsOf = (facts) => String(facts.context?.batch_runs ?? '').split(';').filter(Boolean)
const keyOfRun = (entry) => entry.split('/')[0]
const newestFirst = (a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id))

const modeOf = (facts, batched) => {
  if (facts.taskType === PILOT) return 'pilot'
  return batched.has(`${facts.jiraKey}/${facts.runId}`) ? 'batch' : 'single'
}

const runOf = (row, batched) => ({
  id: row.facts.runId ?? null, date: row.date, mode: modeOf(row.facts, batched), verdict: row.facts.agentVerdict ?? null,
  costSource: row.facts.costSource ?? null, usd: row.facts.costUsd ?? null, aiSeconds: stepSum(row.facts, 'ai_seconds'),
  ownerMinutes: row.facts.humanMinutes ?? null, traceComplete: row.facts.context?.trace_complete ?? null,
  nextAction: row.facts.context?.inclusion_next_action ?? null, env: row.facts.context?.env ?? null,
  blockedReason: row.facts.context?.blocked_reason ?? null, blockedCategory: row.facts.context?.blocked_category ?? null, noEnvSlots: row.facts.context?.no_env_slots ?? null,
  notTestableCategory: row.facts.context?.not_testable_category ?? null, skipReason: row.facts.context?.skip_reason ?? null, stages: stagesOf(row.facts),
})

const SETTLE_FIELDS = Object.freeze(['result', 'labelName', 'verified', 'outcome', 'status'])
const settlesOf = (rows, asOf) => new Map(verifiedDefects(rows, { filter: {}, asOf })
  .map((d) => [d.key, Object.fromEntries(SETTLE_FIELDS.map((f) => [f, d[f] ?? null]))]))

const defectOf = (key, rows, { batched, settles }) => {
  const runs = rows.map((r) => runOf(r, batched)).sort(newestFirst)
  const latest = runs[0]
  const jiraSettle = settles.get(key) ?? null
  return {
    key, latestVerdict: latest.verdict, jiraSettle, nextStep: nextStepOf({ latestVerdict: latest.verdict, jiraSettle, env: latest.env, blockedReason: latest.blockedReason, noEnvSlots: latest.noEnvSlots }),
    runs: runs.map(({ nextAction, env, blockedReason, blockedCategory, noEnvSlots, notTestableCategory, skipReason, ...run }) => run),
    why: { blockedReason: latest.blockedReason, blockedCategory: latest.blockedCategory, notTestableCategory: latest.notTestableCategory, skipReason: latest.skipReason, noEnvSlots: latest.noEnvSlots, nextAction: latest.nextAction },
    totals: { usd: sumOrNull(runs.map((r) => r.usd)), aiSeconds: sumOrNull(runs.map((r) => r.aiSeconds)), ownerMinutes: sumOrNull(runs.map((r) => r.ownerMinutes)), runs: runs.length },
    nextAction: latest.nextAction, latestDate: latest.date, latestAt: runStartOf(latest.id),
    verdictBucket: bucketOf({ latestVerdict: latest.verdict, jiraSettle }),
  }
}

const groupByKey = (rows) => rows.reduce((groups, row) => new Map(groups).set(row.facts.jiraKey ?? null, [...(groups.get(row.facts.jiraKey ?? null) ?? []), row]), new Map())

const batchOf = (row) => ({
  id: row.facts.runId ?? null, date: row.date, usd: row.facts.costUsd ?? null, costSource: row.facts.costSource ?? null,
  aiSeconds: stepSum(row.facts, 'ai_seconds'), ownerMinutes: row.facts.humanMinutes ?? null,
  batchSize: row.facts.context?.batch_size ?? null, batchRuns: batchRunsOf(row.facts),
})

const batchOverheadOf = (rows) => {
  const runs = rows.map(batchOf).sort(newestFirst)
  return { usd: sumOrNull(runs.map((r) => r.usd)), aiSeconds: sumOrNull(runs.map((r) => r.aiSeconds)), runs }
}

// The feature keys of each defect key, from its verify and defect lane rows.
const defectFeatures = (rows) => rows.filter((r) => r.lane === 'verify' || r.lane === 'defect').reduce((acc, r) => {
  const key = r.id.slice(r.lane.length + 1)
  return new Map(acc).set(key, [...new Set([...(acc.get(key) ?? []), ...(r.facts?.featureKeys ?? [])])])
}, new Map())

const featureMatch = (feature, features) => (key) => {
  if (!feature) return true
  const keys = features.get(key) ?? []
  return feature === NO_FEATURE ? keys.length === 0 : keys.includes(feature)
}

const mixOf = (defects) => defects.map((d) => d.nextAction).filter((a) => a !== null)
  .reduce((mix, a) => ({ ...mix, [a]: (mix[a] ?? 0) + 1 }), {})

const byLatest = (a, b) => b.latestDate.localeCompare(a.latestDate) || String(a.key).localeCompare(String(b.key))

export const defectVerify = (rows, options = {}) => {
  const { feature, ...filter } = options.filter ?? {}
  const all = rows.filter(isVerifyRow)
  const batchRows = all.filter((r) => r.facts.taskType === BATCH)
  const batched = new Set(batchRows.flatMap((r) => batchRunsOf(r.facts)))
  const onFeature = featureMatch(feature, defectFeatures(rows))
  const inFilter = all.filter(rowPredicate(filter))
  const runRows = inFilter.filter((r) => r.facts.taskType !== BATCH && onFeature(r.facts.jiraKey))
  const ctx = { batched, settles: settlesOf(rows, options.asOf) }
  const defects = [...groupByKey(runRows)].map(([key, list]) => defectOf(key, list, ctx)).sort(byLatest)
  const batchKept = inFilter.filter((r) => r.facts.taskType === BATCH && (!feature || batchRunsOf(r.facts).map(keyOfRun).some(onFeature)))
  return {
    defects,
    batchOverhead: batchOverheadOf(batchKept),
    stageSummary: stageSummary(defects.flatMap((d) => d.runs)),
    nextActionMix: mixOf(defects),
    verdictMix: verdictMixOf(defects),
    outcomes: defectVerifyOutcomes(defects.filter((d) => d.key)),
  }
}
