// By-function API routes (SPEC-by-function §1-6). Pure: ({ ledger, options }) → { status, body }.
// Every number comes from the metric functions; nothing is computed in the browser.
import { breakdown, computeAll, computeOne } from '../metrics/compute.mjs'
import { applyInvariants } from '../metrics/invariants.mjs'
import { COST_METRICS, COST_SKILLS, costMetricId } from '../metrics/costSkills.mjs'
import { TASK_SOURCES, payingAttempts, taskShares } from '../metrics/taskCost.mjs'
import { pipelineOf } from '../metrics/dims.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { FUNCTIONS, costStepSkillsOf, isReleaseScoped } from '../metrics/functions.mjs'
import { pipelineDrill } from './pipelineDrill.mjs'
import { areviewDrills } from './areviewDrill.mjs'
import { aiDefects, untaggedDefects, verifiedDefects } from './defectLists.mjs'
import { escapeTab } from './escapeData.mjs'
import { costRecords } from './costRecords.mjs'
import { costSteps } from './costSteps.mjs'
import { COST_STEP_VIEWS } from './costStepViews.mjs'
import { allFeaturesRow, featureTable } from './featureTable.mjs'
import { functionCounts } from './functionCounts.mjs'
import { fixEpisodes } from './fixEpisodes.mjs'
import { deliveryOptions } from './deliveryApi.mjs'
import { newestRelease } from '../delivery/releases.mjs'
import { formalTab } from './formalTab.mjs'
import { featureRounds } from './featureRounds.mjs'
import { defectVerify } from './defectVerify.mjs'
import { functionEffort, skillEffort } from './thinkingEfforts.mjs'
import { coverageByOwner, coverageScope } from './verifyOwners.mjs'

const reply = (status, body) => ({ status, body })
const WORKFLOW_METRICS = new Set(['defect.precision', 'defect.count'])

// Defect filing is shown per function: only the defects its workflow filed (spec §2).
const functionMetric = (fn, id, rows, options) => {
  if (!WORKFLOW_METRICS.has(id) || !fn.workflow) return computeOne(id, rows, options)
  return { ...computeOne(id, rows, { ...options, extraPredicate: (r) => r.facts?.workflow === fn.workflow }), workflow: fn.workflow }
}

// A skill with no success metric yet (costSkills.mjs success null) has no settled units per model.
const settledModels = (skill, rows, options) => (skill.success === null ? [] : breakdown(skill.success, rows, { ...options, dim: 'model' })
  .map((g) => ({ model: g.key, settled: g.result.n ?? 0, tooFew: g.tooFew })))

// The models its records' paying attempts ran on (SPEC areview-tab-disclosure D3): a success unit that is not a
// record (an automation-review TC) carries no model. `none` is a rule decision, not a model.
const NOT_A_MODEL = new Set(['none', '—', ''])
const recordModels = (skill, rows, options) => {
  const source = TASK_SOURCES[skill.key]
  if (!source) return []
  const shares = taskShares(source, rows, rowPredicate(options.filter))
  return [...new Set(shares.flatMap((s) => payingAttempts(source, s.row).map((a) => a.model)))]
    .filter((m) => typeof m === 'string' && !NOT_A_MODEL.has(m)).sort()
}

const modelsOf = (skill, rows, options) => {
  const settled = settledModels(skill, rows, options)
  const known = new Set(settled.map((m) => m.model))
  return [...settled, ...recordModels(skill, rows, options).filter((m) => !known.has(m)).map((model) => ({ model, settled: null, tooFew: null }))]
}

const skillBlock = (skill, rows, options) => ({
  key: skill.key, label: skill.label, runSkill: skill.runSkill, success: skill.success,
  results: Object.fromEntries(Object.keys(COST_METRICS).map((m) => [m, computeOne(costMetricId(m, skill.key), rows, options)])),
  models: modelsOf(skill, rows, options),
  // SPEC-nft-tab-layout L5: the distinct thinking efforts of the skill's records, k of n records carrying one.
  effort: skillEffort(skill.key, rows, options),
})

const functionBlock = (fn, rows, options) => ({
  id: fn.id, name: fn.name, workflow: fn.workflow,
  counts: functionCounts(fn.id, rows, options),
  metrics: fn.metrics.map((id) => functionMetric(fn, id, rows, options)),
  skills: COST_SKILLS.filter((s) => fn.skills.includes(s.key)).map((s) => skillBlock(s, rows, options)),
  totals: { cost: computeOne(`cost.total:${fn.id}`, rows, options), time: computeOne(`time.active-total:${fn.id}`, rows, options) },
  turnaround: fn.turnaround.map((id) => computeOne(id, rows, options)),
  // The task-metric records behind the Spend (SPEC-records-only T39): path, attempts and cost source.
  records: costRecords(fn, rows, options),
  effort: functionEffort(fn, rows, options),
  // Cost by step (SPEC-verify-areview-cost §4.1) or by stage (§4.4): costStepViews.mjs.
  ...(Object.hasOwn(COST_STEP_VIEWS, fn.id) ? { costSteps: costSteps(rows, { ...COST_STEP_VIEWS[fn.id], skills: costStepSkillsOf(fn), filter: options.filter }) } : {}),
  // New feature test: escapes, and Cost by feature → round (SPEC-plan-run-metrics M5, featureRounds.mjs).
  ...(fn.id === 'new-feature-test' ? { escapes: escapeTab(rows, options), featureRounds: featureRounds(rows, options) } : {}),
  // Defect verify: defect → run → stage drilldown, batch overhead, stage table (SPEC-verify-metrics, defectVerify.mjs).
  // and the coverage tile's scope and QA owner drilldown (SPEC defect-verify-auto-mode B2, B3, verifyOwners.mjs).
  ...(fn.id === 'defect-verify' ? {
    defectVerify: defectVerify(rows, options),
    verifyCoverage: { scope: coverageScope(options.receipts, rows, options), owners: coverageByOwner(rows, options) },
  } : {}),
  // Automation fix (SPEC-verify-areview-cost §4.3): every fix episode of both origins, in the page filter.
  ...(fn.id === 'automation-fix' ? { fixes: fixEpisodes(rows.filter(rowPredicate(options.filter))) } : {}),
  // Formal verification (SPEC-scorecard-formal-tab §3): funnels, PBT runs, plan-run costs, side by side, surfaces.
  ...(fn.id === 'formal-verification' ? { formal: formalTab(rows, options) } : {}),
})

// A release-scoped function (Feature delivery, SPEC-feature-delivery §6): no counts, cost, time,
// model or records; its metrics are for the newest tracked release (the tab picks any other).
const deliveryBlock = (fn, ledger, options) => ({
  id: fn.id, name: fn.name, workflow: null, counts: [], skills: [], totals: null, turnaround: [], records: null, effort: null,
  metrics: fn.metrics.map((id) => computeOne(id, ledger.rows, deliveryOptions(options, newestRelease(ledger.deliveryReleases ?? [])))),
})
const blockOf = (fn, ledger, options) => (isReleaseScoped(fn) ? deliveryBlock(fn, ledger, options) : functionBlock(fn, ledger.rows, options))

// A violated invariant turns the affected results into errors here too (never a silent number).
const gated = (violations) => (result) => applyInvariants([result], violations)[0]
const gateBlock = (block, gate) => ({
  ...block, metrics: block.metrics.map(gate), turnaround: block.turnaround.map(gate),
  totals: block.totals && { cost: gate(block.totals.cost), time: gate(block.totals.time) },
  skills: block.skills.map((s) => ({ ...s, results: Object.fromEntries(Object.entries(s.results).map(([id, r]) => [id, gate(r)])) })),
})

const functionsRoute = ({ ledger, options }) => {
  const { violations } = computeAll(ledger.rows, options)
  const functions = FUNCTIONS.map((fn) => gateBlock(blockOf(fn, ledger, options), gated(violations)))
  return reply(200, { functions, violations, meta: { asOf: options.asOf, filter: options.filter } })
}

const pipelinesRoute = ({ ledger, options }) => reply(200, pipelineDrill(ledger.rows, options, pipelineOf))

// Automation review: each metric's units by pipeline → job → TC (SPEC areview-tab-disclosure D2).
const areviewDrillsRoute = ({ ledger, options }) => reply(200, { drills: areviewDrills(ledger.rows, options) })

const verifiedRoute = ({ ledger, options }) => reply(200, { defects: verifiedDefects(ledger.rows, options) })

const untaggedRoute = ({ ledger, options }) => reply(200, { defects: untaggedDefects(ledger.rows, options) })

const aiDefectsRoute = ({ ledger, options }) => reply(200, aiDefects(ledger.rows, options))

// New feature test → by feature (featureTable.mjs).
const featuresRoute = ({ ledger, options }) => reply(200, { features: featureTable(ledger.rows, options), all: allFeaturesRow(ledger.rows, options) })

export const FUNCTION_ROUTES = Object.freeze({
  '/api/functions': functionsRoute, '/api/pipelines': pipelinesRoute, '/api/areview-drills': areviewDrillsRoute, '/api/verified': verifiedRoute,
  '/api/untagged': untaggedRoute, '/api/features': featuresRoute, '/api/ai-defects': aiDefectsRoute,
})
