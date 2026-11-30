// The functions the page is organised by (SPEC-by-function §2, METRICS-CATALOG "By
// function"): their skill keys (for cost, time and model) and the metrics each tab shows. Pure data.
// Automation review is review metrics only (SPEC-verify-areview-cost §4.2, D3): the automation-review
// skills (areview, areviewhand, areviewfile) and defect filing. Automation fix (§4.3, D3) holds the fixes
// of both origins: automation-review fix folders (fixareview) and direct qa-wdio-fix-jobs runs (fixdirect).
import { COST_SKILLS } from './costSkills.mjs'

// SPEC-scorecard-areview §4: the automation-review families, shown on the Automation review tab (T22).
const AREVIEW_METRICS = Object.freeze([
  'areview.coverage', 'areview.prod-precision', 'areview.prod-recall-observed', 'areview.misclassified', 'areview.unchecked-prod', 'areview.fallback',
  'areview.script-precision', 'areview.image-precision', 'areview.field-completeness', 'areview.rule-share',
  'areviewhand.conclusive', 'areviewhand.product-precision', 'areviewhand.product-recall-observed', 'areviewhand.blocked-by-scope',
])

export const FUNCTIONS = Object.freeze([
  {
    id: 'automation-review', name: 'Automation review', skills: ['areview', 'areviewhand', 'areviewfile'],
    metrics: [...AREVIEW_METRICS, 'defect.precision', 'defect.count'],
    workflow: 'pipeline',
    // duration.per-run:areview is a wall time, not a turnaround; it is listed here so the tab shows it.
    turnaround: ['turnaround.hand-verdict:areview', 'duration.per-run:areview'],
  },
  {
    id: 'automation-fix', name: 'Automation fix', skills: ['fixareview', 'fixdirect'],
    metrics: ['fix.success', 'fix.precision', 'fix.false-fix', 'fix.unauthorized'],
    workflow: null,
    turnaround: ['turnaround.fix-merge'],
  },
  {
    id: 'defect-verify', name: 'Defect verify', skills: ['verify'],
    metrics: ['verify.precision', 'verify.fallback', 'verify.not-testable', 'verify.coverage'],
    workflow: null,
    turnaround: ['turnaround.verify'],
  },
  {
    id: 'new-feature-test', name: 'New feature test', skills: ['plan', 'run', 'author'],
    metrics: [
      'plan.approved', 'plan.coverage.precision', 'plan.coverage.recall',
      'run.detection.precision', 'run.detection.recall-observed', 'defect.discovery-coverage',
      'author.merged', 'author.first-ci-green', 'author.contract-coverage', 'escape.rate',
      'escape.recall', 'escape.by-step', 'escape.by-code',
      // X7b: qa-test-explore outcomes (exploreFamily.mjs); its cost adds to this function's totals (taskCost.mjs).
      'explore.candidates', 'explore.bombadil-only', 'explore.replay-rate', 'explore.live-minutes',
    ],
    workflow: 'qa-test-run',
    turnaround: ['turnaround.author-merge'],
  },
  // SPEC-scorecard-formal-tab §3: what TLA+ and PBT did, what it cost, and the base's health. No skill of its
  // own (qa-test-plan stays New feature test's, so no Spend moves); its cost by step reads the qa-test-plan
  // runs (costStepSkills).
  {
    id: 'formal-verification', name: 'Formal verification', skills: [],
    metrics: [
      'formal.tla.plans', 'formal.tla.arrow-coverage', 'formal.tla.results-placed', 'formal.tla.able-to-fail',
      'formal.pbt.runs', 'formal.pbt.replayed', 'formal.cost.model-share', 'formal.base.backlog-open',
    ],
    workflow: null,
    turnaround: [],
    costStepSkills: ['qa-test-plan'],
  },
  // SPEC-feature-delivery §6: grades the delivery, not an AI skill, so it has no skill keys and no
  // cost, time, model or session panels. Its results are per release (the tab's release picker).
  {
    id: 'feature-delivery', name: 'Feature delivery', skills: [], releaseScoped: true,
    metrics: ['delivery.lead-time', 'delivery.stage-time.dev', 'delivery.stage-time.wait', 'delivery.stage-time.validation', 'delivery.loop-backs', 'rework.count', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.during-test', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked'],
    workflow: null,
    turnaround: [],
  },
].map(Object.freeze))

// A release-scoped function (Feature delivery, SPEC-feature-delivery §6) has no cost, time, model or session
// panels and no function totals; its results are per release. Formal verification has no skill keys either,
// but it is not release-scoped: it keeps the normal block (SPEC-scorecard-formal-tab §3).
export const isReleaseScoped = (fn) => fn.releaseScoped === true

// The stamp skill names (facts.runs[].skill) of a function's skill keys.
export const runSkillsOf = (fn) => new Set(COST_SKILLS.filter((s) => fn.skills.includes(s.key)).map((s) => s.runSkill))

// The stamp skills whose run-cost rows a function's Cost by step reads: its own, or costStepSkills.
export const costStepSkillsOf = (fn) => (fn.costStepSkills ? new Set(fn.costStepSkills) : runSkillsOf(fn))

// T24: RTT verify was renamed Defect verify. An id from outside (the query, a metric id built from the
// function id, a saved link) may still say rtt-verify; it reads as defect-verify. The one alias map.
export const FUNCTION_ALIASES = Object.freeze({ 'rtt-verify': 'defect-verify' })
export const canonicalFunctionId = (id) => (Object.hasOwn(FUNCTION_ALIASES, id) ? FUNCTION_ALIASES[id] : id)

// The metric ids built from a function id: cost.total:<function> and time.active-total:<function>.
const FUNCTION_METRIC = /^(cost\.total|time\.active-total):(.+)$/
export const canonicalMetricId = (id) => {
  const match = typeof id === 'string' ? FUNCTION_METRIC.exec(id) : null
  return match ? `${match[1]}:${canonicalFunctionId(match[2])}` : id
}

export const functionById = (id) => FUNCTIONS.find((f) => f.id === canonicalFunctionId(id)) ?? null
