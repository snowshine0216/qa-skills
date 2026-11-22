// The three functions the page is organised by (SPEC-by-function §2, METRICS-CATALOG "By
// function"): their skill keys (for cost, time and model) and the metrics each tab shows. Pure data.
// automation-review counts the automation-review skills (areview, areviewhand) beside the Grok bots (T22).
import { COST_SKILLS } from './costSkills.mjs'

// SPEC-scorecard-areview §4: the automation-review families, shown on the Automation review tab (T22).
const AREVIEW_METRICS = Object.freeze([
  'areview.coverage', 'areview.prod-precision', 'areview.prod-recall-observed', 'areview.misclassified', 'areview.unchecked-prod', 'areview.fallback',
  'areview.script-precision', 'areview.image-precision', 'areview.field-completeness', 'areview.rule-share',
  'areviewhand.conclusive', 'areviewhand.product-precision', 'areviewhand.product-recall-observed', 'areviewhand.blocked-by-scope',
])

export const FUNCTIONS = Object.freeze([
  {
    id: 'automation-review', name: 'Automation review', skills: ['review', 'hand', 'areview', 'areviewhand', 'fix', 'fixdirect'],
    metrics: [
      'review.coverage', 'review.prod-precision', 'review.prod-recall-observed', 'misclassified', 'review.unchecked-prod', 'fallback',
      'hand.conclusive', 'hand.product-precision', 'hand.product-recall-observed',
      ...AREVIEW_METRICS,
      'fix.success', 'fix.precision', 'fixdirect.success', 'fixdirect.precision', 'fix.false-fix', 'fix.unauthorized',
      'defect.precision', 'defect.count',
    ],
    workflow: 'pipeline',
    // duration.per-run:areview is a wall time, not a turnaround; it is listed here so the tab shows it.
    turnaround: ['turnaround.hand-verdict', 'turnaround.hand-verdict:areview', 'turnaround.fix-merge:fix', 'turnaround.fix-merge:fixdirect', 'duration.per-run:areview'],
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
].map(Object.freeze))

// The stamp skill names (facts.runs[].skill) of a function's skill keys.
export const runSkillsOf = (fn) => new Set(COST_SKILLS.filter((s) => fn.skills.includes(s.key)).map((s) => s.runSkill))

export const functionById = (id) => FUNCTIONS.find((f) => f.id === id) ?? null
