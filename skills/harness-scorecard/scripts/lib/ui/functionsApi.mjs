// By-function API routes (SPEC-by-function §1-6). Pure: ({ ledger, options }) → { status, body }.
// Every number comes from the metric functions; nothing is computed in the browser.
import { breakdown, computeAll, computeOne } from '../metrics/compute.mjs'
import { applyInvariants } from '../metrics/invariants.mjs'
import { COST_METRICS, COST_SKILLS, costMetricId } from '../metrics/costSkills.mjs'
import { featuresOf, pipelineOf } from '../metrics/dims.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { FUNCTIONS } from '../metrics/functions.mjs'
import { pipelineDrill } from './pipelineDrill.mjs'
import { aiDefects, untaggedDefects, verifiedDefects } from './defectLists.mjs'
import { escapeTab } from './escapeData.mjs'
import { functionCounts } from './functionCounts.mjs'

const reply = (status, body) => ({ status, body })
const WORKFLOW_METRICS = new Set(['defect.precision', 'defect.count'])

// Defect filing is shown per function: only the defects its workflow filed (spec §2).
const functionMetric = (fn, id, rows, options) => {
  if (!WORKFLOW_METRICS.has(id) || !fn.workflow) return computeOne(id, rows, options)
  return { ...computeOne(id, rows, { ...options, extraPredicate: (r) => r.facts?.workflow === fn.workflow }), workflow: fn.workflow }
}

const modelsOf = (skill, rows, options) => breakdown(skill.success, rows, { ...options, dim: 'model' })
  .map((g) => ({ model: g.key, settled: g.result.n ?? 0, tooFew: g.tooFew }))

const skillBlock = (skill, rows, options) => ({
  key: skill.key, label: skill.label, runSkill: skill.runSkill, success: skill.success,
  results: Object.fromEntries(Object.keys(COST_METRICS).map((m) => [m, computeOne(costMetricId(m, skill.key), rows, options)])),
  models: modelsOf(skill, rows, options),
})

const functionBlock = (fn, rows, options) => ({
  id: fn.id, name: fn.name, workflow: fn.workflow,
  counts: functionCounts(fn.id, rows, options),
  metrics: fn.metrics.map((id) => functionMetric(fn, id, rows, options)),
  skills: COST_SKILLS.filter((s) => fn.skills.includes(s.key)).map((s) => skillBlock(s, rows, options)),
  totals: { cost: computeOne(`cost.total:${fn.id}`, rows, options), time: computeOne(`time.active-total:${fn.id}`, rows, options) },
  turnaround: fn.turnaround.map((id) => computeOne(id, rows, options)),
  ...(fn.id === 'new-feature-test' ? { escapes: escapeTab(rows, options) } : {}),
})

// A violated invariant turns the affected results into errors here too (never a silent number).
const gated = (violations) => (result) => applyInvariants([result], violations)[0]
const gateBlock = (block, gate) => ({
  ...block, metrics: block.metrics.map(gate), turnaround: block.turnaround.map(gate),
  totals: { cost: gate(block.totals.cost), time: gate(block.totals.time) },
  skills: block.skills.map((s) => ({ ...s, results: Object.fromEntries(Object.entries(s.results).map(([id, r]) => [id, gate(r)])) })),
})

const functionsRoute = ({ ledger, options }) => {
  const { violations } = computeAll(ledger.rows, options)
  const functions = FUNCTIONS.map((fn) => gateBlock(functionBlock(fn, ledger.rows, options), gated(violations)))
  return reply(200, { functions, violations, meta: { asOf: options.asOf, filter: options.filter } })
}

const pipelinesRoute = ({ ledger, options }) => reply(200, pipelineDrill(ledger.rows, options, pipelineOf))

const verifiedRoute = ({ ledger, options }) => reply(200, { defects: verifiedDefects(ledger.rows, options) })

const untaggedRoute = ({ ledger, options }) => reply(200, { defects: untaggedDefects(ledger.rows, options) })

const aiDefectsRoute = ({ ledger, options }) => reply(200, aiDefects(ledger.rows, options))

// New feature test → by feature: one row per feature key on the new-feature lanes (spec §6).
const FEATURE_LANES = new Set(['plan-scenario', 'run-finding', 'author-pr', 'escape'])
const FEATURE_METRICS = [
  'plan.coverage.recall', 'run.detection.precision', 'author.merged', 'author.contract-coverage', 'escape.rate',
  'cost.total:new-feature-test', 'time.active-total:new-feature-test',
]

const featureRow = (key, rows, options) => {
  const inFeature = (r) => featuresOf(r).includes(key)
  const metrics = Object.fromEntries(FEATURE_METRICS.map((id) => [id, computeOne(id, rows, { ...options, extraPredicate: inFeature })]))
  const models = [...new Set(rows.filter((r) => FEATURE_LANES.has(r.lane) && inFeature(r) && r.model).map((r) => r.model))].sort()
  const units = FEATURE_METRICS.slice(0, 5).reduce((sum, id) => sum + (metrics[id].unitCount ?? 0), 0)
  return { key, metrics, models, units }
}

const featuresRoute = ({ ledger, options }) => {
  const keep = rowPredicate(options.filter)
  const keys = [...new Set(ledger.rows.filter((r) => FEATURE_LANES.has(r.lane) && keep(r)).flatMap(featuresOf))]
  const features = keys.map((key) => featureRow(key, ledger.rows, options)).sort((a, b) => b.units - a.units || a.key.localeCompare(b.key))
  return reply(200, { features })
}

export const FUNCTION_ROUTES = Object.freeze({
  '/api/functions': functionsRoute, '/api/pipelines': pipelinesRoute, '/api/verified': verifiedRoute,
  '/api/untagged': untaggedRoute, '/api/features': featuresRoute, '/api/ai-defects': aiDefectsRoute,
})
