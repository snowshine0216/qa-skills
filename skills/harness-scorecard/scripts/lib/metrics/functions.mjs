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
    id: 'rtt-verify', name: 'RTT verify', skills: ['verify'],
    metrics: ['verify.precision', 'verify.fallback', 'verify.coverage'],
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
].map(Object.freeze))

// The stamp skill names (facts.runs[].skill) of a function's skill keys.
export const runSkillsOf = (fn) => new Set(COST_SKILLS.filter((s) => fn.skills.includes(s.key)).map((s) => s.runSkill))

// The stamp skills whose run-cost rows a function's Cost by step reads: its own, or costStepSkills.
export const costStepSkillsOf = (fn) => (fn.costStepSkills ? new Set(fn.costStepSkills) : runSkillsOf(fn))

export const functionById = (id) => FUNCTIONS.find((f) => f.id === id) ?? null
