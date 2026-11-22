// Registry of every metric in METRICS-CATALOG.md. The catalog document is authoritative;
// this file must match it. `plan.coverage` and `run.detection` each split into two ids.
// Stage 2 cost metrics are one id per (metric, skill): `<metric>:<skill>` (costSkills.mjs).
import { COST_METRICS, COST_SKILLS, costMetricId } from './costSkills.mjs'

export const SOURCES = Object.freeze([
  'grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts',
  'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'usage',
  'areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix',
])

// Source ids no reader produces yet (automation-review fix results, SPEC-verify-areview-cost §4.3):
// optional only, and their absence never makes a metric partial.
export const PLANNED_SOURCES = Object.freeze(['areview-fix'])

const TC_DIMS = ['project', 'view', 'job', 'model', 'week', 'feature', 'pipeline']
const LANE_DIMS = ['project', 'model', 'week', 'feature']
const GROK = ['grok-summary-json', 'grok-hand-report']
const AREVIEW = ['areview-summary', 'areview-hand']
// Later evidence for automation-review calls: fixes of either origin (SPEC-verify-areview-cost §4.2) and Jira.
const AREVIEW_EVIDENCE = ['qa-wdio-fix-jobs', 'areview-fix', 'jira']
// Every areview.* rate also breaks down by decision layer and rule id (SPEC-scorecard-areview §4).
const AREVIEW_DIMS = [...TC_DIMS, 'layer', 'rule']
const ar = (id, title, kind, better, requiredSources, optionalSources = []) =>
  entry(id, title, kind, better, requiredSources, optionalSources, { dims: AREVIEW_DIMS })

const entry = (id, title, kind, better, requiredSources, optionalSources = [], { stage = 1, dims = TC_DIMS } = {}) =>
  Object.freeze({ id, title, kind, better, stage, requiredSources, optionalSources, dims })

const fixFamily = (prefix, label, base) => [
  entry(`${prefix}.success`, `${label}: stays green ÷ handed`, 'rate', 'higher', base, ['grok-summary-json']),
  entry(`${prefix}.precision`, `${label}: merged fixes that held`, 'rate', 'higher', base, ['grok-summary-json']),
  entry(`${prefix}.false-fix`, `${label}: false-fix rate`, 'rate', 'lower', base, ['grok-summary-json']),
  entry(`${prefix}.unauthorized`, `${label}: unauthorized risky changes`, 'rate', 'lower', ['github', base[0]]),
]

// Stage 3 (SPEC-stage-3 §2): escapes on features qa-test-run tested; truth the AI did not produce.
const ESCAPE_SOURCES = ['jira', 'qa-test-run']
const stage3 = (id, title, kind, better) => entry(id, title, kind, better, ESCAPE_SOURCES, [], { stage: 3, dims: LANE_DIMS })
const STAGE_3 = [
  stage3('escape.recall', 'Escape recall (against escapes)', 'rate', 'higher'),
  stage3('escape.by-step', 'Confirmed escapes by step', 'count', null),
  stage3('escape.by-code', 'Confirmed escapes by code', 'count', null),
]

const STAGE_1 = [
  entry('review.coverage', 'Review Bot triage coverage', 'rate', 'higher', ['grok-summary-json']),
  entry('review.prod-precision', 'Review Bot: possible-prod confirmed', 'rate', 'higher', GROK),
  entry('review.unchecked-prod', 'Possible-prod calls left unchecked after 2 days', 'rate', 'lower', GROK),
  entry('review.prod-recall-observed', 'Review Bot: product issues called product (observed)', 'rate', 'higher', GROK, ['grok-fix-artifacts', 'jira']),
  entry('misclassified', 'Misclassified product issues', 'rate', 'lower', GROK, ['grok-fix-artifacts', 'jira']),
  entry('hand.conclusive', 'Test Bot: conclusive verdicts', 'rate', 'higher', ['grok-hand-report']),
  entry('hand.product-precision', 'Test Bot: product verdicts confirmed real', 'rate', 'higher', ['grok-hand-report', 'jira']),
  entry('hand.product-recall-observed', 'Test Bot: product issues caught (observed)', 'rate', 'higher', ['grok-hand-report'], ['grok-fix-artifacts', 'jira']),
  entry('fallback', 'Pipeline fallback rate', 'rate', 'lower', GROK),
  // automation-review (SPEC-scorecard-areview §3-4): the review.* / hand.* definitions over origin areview.
  ar('areview.coverage', 'automation-review triage coverage', 'rate', 'higher', ['areview-summary']),
  ar('areview.prod-precision', 'automation-review: possible-prod confirmed', 'rate', 'higher', AREVIEW),
  ar('areview.unchecked-prod', 'automation-review: possible-prod calls left unchecked after 2 days', 'rate', 'lower', AREVIEW),
  ar('areview.prod-recall-observed', 'automation-review: product issues called product (observed)', 'rate', 'higher', AREVIEW, AREVIEW_EVIDENCE),
  ar('areview.misclassified', 'automation-review: misclassified product issues', 'rate', 'lower', AREVIEW, AREVIEW_EVIDENCE),
  // Grok's `fallback` adapted (SPEC-verify-areview-cost §4.2, D6).
  ar('areview.fallback', 'Pipeline fallback rate', 'rate', 'lower', AREVIEW),
  ar('areview.script-precision', 'automation-review: SCRIPT calls that were script', 'rate', 'higher', [...AREVIEW, 'areview-outcomes'], AREVIEW_EVIDENCE),
  ar('areview.image-precision', 'automation-review: IMAGE calls that were only a baseline change', 'rate', 'higher', [...AREVIEW, 'areview-outcomes'], AREVIEW_EVIDENCE),
  ar('areview.field-completeness', 'automation-review: possible-prod cards with every STR field resolved', 'rate', 'higher', ['areview-summary']),
  ar('areview.rule-share', 'automation-review: assessed TCs decided by a rule (no LLM)', 'rate', 'higher', ['areview-summary']),
  entry('areviewhand.conclusive', 'automation-review hand check: conclusive verdicts', 'rate', 'higher', ['areview-hand']),
  entry('areviewhand.product-precision', 'automation-review hand check: product verdicts confirmed real', 'rate', 'higher', ['areview-hand', 'jira']),
  // Owner answer 5 to Checkpoint E (T22c): hand.product-recall-observed over local hand rows.
  entry('areviewhand.product-recall-observed', 'automation-review hand check: product issues caught (observed)', 'rate', 'higher', ['areview-hand'], AREVIEW_EVIDENCE),
  entry('areviewhand.blocked-by-scope', 'automation-review hand check: checks stopped by the scope guard', 'rate', 'lower', ['areview-hand']),
  entry('defect.precision', 'AI-claimed defects that are real', 'rate', 'higher', ['jira', 'github'], [], { dims: LANE_DIMS }),
  entry('defect.count', 'AI-claimed defects', 'count', null, ['jira'], [], { dims: LANE_DIMS }),
  entry('defect.discovery-coverage', 'Defects on your features discovered by AI', 'rate', 'higher', ['jira'], [], { dims: LANE_DIMS }),
  ...fixFamily('fix', 'Grok Fix Bot', ['grok-fix-artifacts', 'github']),
  ...fixFamily('fixdirect', 'qa-wdio-fix-jobs (direct)', ['qa-wdio-fix-jobs', 'github']),
  entry('plan.approved', 'qa-test-plan: plans approved', 'rate', 'higher', ['qa-test-plan'], [], { dims: LANE_DIMS }),
  entry('plan.coverage.precision', 'qa-test-plan: generated ÷ generated + noise', 'rate', 'higher', ['qa-test-plan'], [], { dims: LANE_DIMS }),
  entry('plan.coverage.recall', 'qa-test-plan: generated ÷ expected', 'rate', 'higher', ['qa-test-plan'], [], { dims: LANE_DIMS }),
  entry('run.detection.precision', 'qa-test-run: found ÷ reported', 'rate', 'higher', ['qa-test-run'], [], { dims: LANE_DIMS }),
  entry('run.detection.recall-observed', 'qa-test-run: defects the run caught ÷ (caught + missed at run + misclassified)', 'rate', 'higher', ['qa-test-run', 'jira'], [], { dims: LANE_DIMS }),
  entry('author.merged', 'qa-wdio-author: PRs merged', 'rate', 'higher', ['github'], [], { dims: LANE_DIMS }),
  entry('author.first-ci-green', 'qa-wdio-author: first CI run green', 'rate', 'higher', ['github'], [], { dims: LANE_DIMS }),
  entry('author.contract-coverage', 'qa-wdio-author: contract TCs covered', 'rate', 'higher', ['github', 'qa-wdio-author'], [], { dims: LANE_DIMS }),
  entry('verify.decided', 'Verify: verdicts (pass + fail) ÷ (pass + fail + block)', 'rate', 'higher', ['jira'], [], { dims: LANE_DIMS }),
  entry('verify.fallback', 'Verify: AI fell back to a human (block ÷ pass + fail + block)', 'rate', 'lower', ['jira'], [], { dims: LANE_DIMS }),
  entry('verify.precision', 'Verify: passes not reopened in 30 days', 'rate', 'higher', ['jira'], [], { dims: LANE_DIMS }),
  entry('verify.coverage', 'Verify: eligible defects verified', 'rate', 'higher', ['jira'], [], { dims: LANE_DIMS }),
  entry('escape.rate', 'Customer escape rate', 'rate', 'lower', ['jira', 'qa-test-plan', 'qa-test-run'], [], { dims: LANE_DIMS }),
]

// Each cost metric needs its success metric's sources plus the usage receipts.
const costEntries = () => COST_SKILLS.flatMap((skill) => {
  const success = STAGE_1.find((e) => e.id === skill.success)
  return Object.entries(COST_METRICS).map(([metric, m]) => entry(costMetricId(metric, skill.key), `${skill.label}: ${m.title}`, m.kind, m.better,
    [...success.requiredSources, 'usage'], success.optionalSources, { stage: 2, dims: success.dims }))
})

// By function (SPEC-by-function §3-4): one total per function and measure, and the turnarounds.
const FUNCTION_IDS = ['automation-review', 'rtt-verify', 'new-feature-test']
const totalEntries = () => FUNCTION_IDS.flatMap((fn) => [
  entry(`cost.total:${fn}`, `${fn}: reported USD of its sessions`, 'total', 'lower', ['usage'], [], { stage: 2, dims: LANE_DIMS }),
  entry(`time.active-total:${fn}`, `${fn}: reported AI active time of its sessions`, 'total', 'lower', ['usage'], [], { stage: 2, dims: LANE_DIMS }),
])
const turnaroundEntries = () => [
  entry('turnaround.hand-verdict', 'Review day → hand verdict (days)', 'duration', 'lower', GROK),
  entry('turnaround.hand-verdict:areview', 'Run created → hand verdict (days)', 'duration', 'lower', AREVIEW),
  entry('turnaround.fix-merge:fix', 'Grok Fix Bot: first attempt → PR merged (days)', 'duration', 'lower', ['grok-fix-artifacts', 'github']),
  entry('turnaround.fix-merge:fixdirect', 'qa-wdio-fix-jobs: first attempt → PR merged (days)', 'duration', 'lower', ['qa-wdio-fix-jobs', 'github']),
  entry('turnaround.verify', 'Defect resolved → AI verify label (days)', 'duration', 'lower', ['jira'], [], { dims: LANE_DIMS }),
  entry('turnaround.author-merge', 'qa-wdio-author: run → PR merged (days)', 'duration', 'lower', ['github'], [], { dims: LANE_DIMS }),
  // SPEC-scorecard-areview §4 (T21): wall time per completed automation-review run, p50 / p90, per phase.
  entry('duration.per-run:areview', 'automation-review: wall time per run (p50 / p90), per phase', 'duration', 'lower', ['areview-summary'], [], { dims: LANE_DIMS }),
]

export const CATALOG = Object.freeze([...STAGE_1, ...STAGE_3, ...costEntries(), ...totalEntries(), ...turnaroundEntries()])

const BY_ID = new Map(CATALOG.map((e) => [e.id, e]))

export const catalogEntry = (id) => {
  const found = BY_ID.get(id)
  if (!found) throw new Error(`UNKNOWN_METRIC: ${id}`)
  return found
}
