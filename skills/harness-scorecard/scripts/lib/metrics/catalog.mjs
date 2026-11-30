// Registry of every metric in METRICS-CATALOG.md. The catalog document is authoritative;
// this file must match it. `plan.coverage` and `run.detection` each split into two ids.
// Stage 2 cost metrics are one id per (metric, skill): `<metric>:<skill>` (costSkills.mjs).
// The Grok bots' sources and metrics are removed (SPEC-verify-areview-cost §4.2, D6): each one has its
// automation-review form (areview.*, areviewhand.*, turnaround.hand-verdict:areview).
import { COST_METRICS, COST_SKILLS, costMetricId } from './costSkills.mjs'
import { FUNCTION_TASK_SOURCES, TASK_SOURCES } from './taskCost.mjs'
import { canonicalMetricId } from './functions.mjs'

export const SOURCES = Object.freeze([
  'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'qa-test-explore', 'usage',
  'areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix',
  'formal-tlc', 'formal-plans', 'formal-pbt', 'formal-base', 'taskmetrics',
])

// `platform-version` (facts.platformVersion) is a dimension of every metric on pipeline rows (SPEC D6).
const TC_DIMS = ['project', 'view', 'job', 'model', 'week', 'feature', 'pipeline', 'platform-version']
const LANE_DIMS = ['project', 'model', 'week', 'feature']
const AREVIEW = ['areview-summary', 'areview-hand']
// Later evidence for automation-review calls: fixes of either origin (SPEC-verify-areview-cost §4.2) and Jira.
const AREVIEW_EVIDENCE = ['qa-wdio-fix-jobs', 'areview-fix', 'jira']
// Every areview.* rate also breaks down by decision layer and rule id (SPEC-scorecard-areview §4).
const AREVIEW_DIMS = [...TC_DIMS, 'layer', 'rule']
const ar = (id, title, kind, better, requiredSources, optionalSources = []) =>
  entry(id, title, kind, better, requiredSources, optionalSources, { dims: AREVIEW_DIMS })

// Metrics over task-metric rows: break down by pipeline, platform version and attempt as well.
const TASK_DIMS = [...TC_DIMS, 'attempt']
const tmEntry = (id, title, kind, better) => entry(id, title, kind, better, ['taskmetrics'], [], { dims: TASK_DIMS })

const entry = (id, title, kind, better, requiredSources, optionalSources = [], { stage = 1, dims = TC_DIMS } = {}) =>
  Object.freeze({ id, title, kind, better, stage, requiredSources, optionalSources, dims })

// Fixes of both origins (SPEC-verify-areview-cost §4.3, D8): direct qa-wdio-fix-jobs runs and
// automation-review fix folders. GitHub settles every fix; each origin's source is optional, so a
// missing one makes the family partial, never an error. `origin` breaks the family down by origin.
const FIX_OPTIONAL = ['qa-wdio-fix-jobs', 'areview-fix']
const FIX_DIMS = [...TC_DIMS, 'origin']
const fixEntry = (id, title, better) => entry(id, title, 'rate', better, ['github'], FIX_OPTIONAL, { dims: FIX_DIMS })
const FIX_FAMILY = [
  fixEntry('fix.success', 'Fixes that stayed green ÷ attempted (proposal-only left out)', 'higher'),
  fixEntry('fix.precision', 'Merged fixes that held', 'higher'),
  fixEntry('fix.false-fix', 'False-fix rate', 'lower'),
  fixEntry('fix.unauthorized', 'Fix PRs with unauthorized risky changes', 'lower'),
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
  // automation-review (SPEC-scorecard-areview §3-4): the Grok review.* / hand.* definitions over origin areview.
  // Titles carry no "automation-review" prefix: they show on its own tab (SPEC-verify-areview-cost §4.2).
  ar('areview.coverage', 'Triage coverage', 'rate', 'higher', ['areview-summary']),
  ar('areview.prod-precision', 'Possible-prod confirmed', 'rate', 'higher', AREVIEW),
  ar('areview.unchecked-prod', 'Possible-prod calls left unchecked after 2 days', 'rate', 'lower', AREVIEW),
  ar('areview.prod-recall-observed', 'Product issues called product (observed)', 'rate', 'higher', AREVIEW, AREVIEW_EVIDENCE),
  ar('areview.misclassified', 'Misclassified product issues', 'rate', 'lower', AREVIEW, AREVIEW_EVIDENCE),
  // Grok's `fallback` adapted (SPEC-verify-areview-cost §4.2, D6).
  ar('areview.fallback', 'Pipeline fallback rate', 'rate', 'lower', AREVIEW),
  ar('areview.script-precision', 'SCRIPT calls that were script', 'rate', 'higher', [...AREVIEW, 'areview-outcomes'], AREVIEW_EVIDENCE),
  ar('areview.image-precision', 'IMAGE calls that were only a baseline change', 'rate', 'higher', [...AREVIEW, 'areview-outcomes'], AREVIEW_EVIDENCE),
  ar('areview.field-completeness', 'Possible-prod cards complete enough to reproduce', 'rate', 'higher', ['areview-summary']),
  ar('areview.rule-share', 'Assessed TCs decided by a rule (no LLM)', 'rate', 'higher', ['areview-summary']),
  // Task-metric metrics (SPEC D6, taskFamily.mjs): read the `taskmetrics` source only. areview.cost-usd is
  // not a metric of its own: cost.total:automation-review is the same sum.
  tmEntry('areview.attempts-mean', 'Attempts per triaged case (mean)', 'ratio', 'lower'),
  tmEntry('areview.retry-cost-share', 'Share of triage cost spent on retries (attempts after the first)', 'ratio', 'lower'),
  tmEntry('areview.human-minutes', 'Minutes people spent on automation-review records', 'total', 'lower'),
  // qa-test-explore outcomes (X7b, exploreFamily.mjs): its explore_run records, read from the `taskmetrics` source only.
  tmEntry('explore.candidates', 'Confirmed explore candidates (CONFIRMED auto-reduced)', 'count', null),
  tmEntry('explore.bombadil-only', 'Bombadil-only findings the owner triaged real (scripted run missed)', 'total', 'higher'),
  tmEntry('explore.replay-rate', 'Explore replays confirmed ÷ replays gated', 'rate', 'higher'),
  tmEntry('explore.live-minutes', 'Explore invocation live minutes (setup, Bombadil runs, replays, postflight)', 'total', 'lower'),
  entry('areviewhand.conclusive', 'Conclusive verdicts', 'rate', 'higher', ['areview-hand']),
  entry('areviewhand.product-precision', 'Product verdicts confirmed real', 'rate', 'higher', ['areview-hand', 'jira']),
  // Owner answer 5 to Checkpoint E (T22c): hand.product-recall-observed over local hand rows.
  entry('areviewhand.product-recall-observed', 'Product issues caught (observed)', 'rate', 'higher', ['areview-hand'], AREVIEW_EVIDENCE),
  entry('areviewhand.blocked-by-scope', 'Checks stopped by the scope guard', 'rate', 'lower', ['areview-hand']),
  entry('defect.precision', 'AI-claimed defects that are real', 'rate', 'higher', ['jira', 'github'], [], { dims: LANE_DIMS }),
  entry('defect.count', 'AI-claimed defects', 'count', null, ['jira'], [], { dims: LANE_DIMS }),
  entry('defect.discovery-coverage', 'Defects on your features discovered by AI', 'rate', 'higher', ['jira'], [], { dims: LANE_DIMS }),
  ...FIX_FAMILY,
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
  entry('verify.not-testable', 'Verify: not AI-testable (not-testable ÷ every verify label)', 'rate', 'lower', ['jira'], [], { dims: LANE_DIMS }),
  entry('verify.precision', 'Verify: passes not reopened in 30 days', 'rate', 'higher', ['jira'], [], { dims: LANE_DIMS }),
  entry('verify.coverage', 'Verify: eligible defects verified', 'rate', 'higher', ['jira'], [], { dims: LANE_DIMS }),
  // SPEC D6 (T13): failed rounds per (pipeline, TC). A view, not a rate: tcFailFrequency.mjs.
  entry('areview.tc-fail-frequency', 'TCs by failed rounds, per pipeline', 'view', null, ['areview-summary'], ['taskmetrics'], { dims: ['pipeline', 'platform-version'] }),
  entry('escape.rate', 'Customer escape rate', 'rate', 'lower', ['jira', 'qa-test-plan', 'qa-test-run'], [], { dims: LANE_DIMS }),
]

// Formal verification (SPEC-scorecard-formal-tab §2): the formal records and the plan_round records' steps. No
// targets (ADR 0041); `better` is only the direction a number moves in, never a pass/fail line.
const fv = (id, title, kind, better, requiredSources) => entry(id, title, kind, better, requiredSources, [], { dims: LANE_DIMS })
const FORMAL = [
  fv('formal.tla.plans', 'Plans with a behavior model', 'count', null, ['formal-plans']),
  fv('formal.tla.arrow-coverage', 'Model arrows covered by a case (latest coverage record per plan)', 'rate', 'higher', ['formal-plans']),
  fv('formal.tla.results-placed', 'Model results placed in the plan (Qn, alignment row, case or BG row)', 'rate', 'higher', ['formal-plans']),
  fv('formal.tla.able-to-fail', 'Model plans whose able-to-fail run broke a feature rule', 'rate', 'higher', ['formal-plans', 'formal-tlc']),
  fv('formal.pbt.runs', 'PBT runs', 'count', null, ['formal-pbt']),
  fv('formal.pbt.replayed', 'User-visible leads that passed the replay gate (of leads replayed)', 'rate', 'higher', ['formal-pbt']),
  fv('formal.cost.model-share', 'Model steps share of the plan run USD (traced plan runs)', 'rate', 'lower', ['taskmetrics']),
  fv('formal.base.backlog-open', 'Open base backlog rows', 'count', null, ['formal-base']),
]

// Each cost metric needs its success metric's sources plus the usage receipts. A skill with no
// success metric yet (success null) needs only the usage receipts, with the lane dimensions.
const NO_SUCCESS = Object.freeze({ requiredSources: [], optionalSources: [], dims: LANE_DIMS })
// An adopted skill (taskCost.mjs TASK_SOURCES) reads the `taskmetrics` source, not `usage` (SPEC D6); its entries
// also break down by attempt.
const costEntries = () => COST_SKILLS.flatMap((skill) => {
  const success = skill.success === null ? NO_SUCCESS : STAGE_1.find((e) => e.id === skill.success)
  const adopted = Object.hasOwn(TASK_SOURCES, skill.key)
  const needs = [...success.requiredSources, adopted ? 'taskmetrics' : 'usage']
  const dims = adopted ? [...new Set([...success.dims, 'pipeline', 'platform-version', 'attempt'])] : success.dims
  return Object.entries(COST_METRICS).map(([metric, m]) => entry(costMetricId(metric, skill.key), `${skill.label}: ${m.title}`, m.kind, m.better,
    needs, success.optionalSources, { stage: 2, dims }))
})

// By function (SPEC-by-function §3-4): one total per function and measure, and the turnarounds.
const FUNCTION_IDS = ['automation-review', 'automation-fix', 'defect-verify', 'new-feature-test', 'formal-verification']
// Every function total reads the `taskmetrics` source only (totals.mjs, T37); one with no skill keys (Formal
// verification) has no records of its own, so it is unavailable once the source is read (T41).
const totalSources = () => [['taskmetrics'], []]
const totalDims = (fn) => (Object.hasOwn(FUNCTION_TASK_SOURCES, fn) ? [...LANE_DIMS, 'pipeline', 'platform-version', 'attempt'] : LANE_DIMS)
const totalEntries = () => FUNCTION_IDS.flatMap((fn) => [
  entry(`cost.total:${fn}`, `${fn}: USD of its task-metric records`, 'total', 'lower', ...totalSources(fn), { stage: 2, dims: totalDims(fn) }),
  entry(`time.active-total:${fn}`, `${fn}: AI time of its task-metric records (step ai_seconds)`, 'total', 'lower', ...totalSources(fn), { stage: 2, dims: totalDims(fn) }),
])
const turnaroundEntries = () => [
  entry('turnaround.hand-verdict:areview', 'Run created → hand verdict (days)', 'duration', 'lower', AREVIEW),
  // Both fix origins (SPEC-verify-areview-cost §4.3, D8), replacing turnaround.fix-merge:fixdirect.
  entry('turnaround.fix-merge', 'Fix: first attempt → PR merged (days)', 'duration', 'lower', ['github'], FIX_OPTIONAL, { dims: FIX_DIMS }),
  entry('turnaround.verify', 'Defect resolved → AI verify label (days)', 'duration', 'lower', ['jira'], [], { dims: LANE_DIMS }),
  entry('turnaround.author-merge', 'qa-wdio-author: run → PR merged (days)', 'duration', 'lower', ['github'], [], { dims: LANE_DIMS }),
  // SPEC-scorecard-areview §4 (T21): wall time per completed automation-review run, p50 / p90, per phase.
  entry('duration.per-run:areview', 'Wall time per run (p50 / p90), per phase', 'duration', 'lower', ['areview-summary'], [], { dims: [...LANE_DIMS, 'pipeline'] }),
]

// Feature delivery (SPEC-feature-delivery §5): one release per result. Its receipt is per release
// (delivery@<release>), so no fixed source id is required here: metrics/delivery reads that receipt.
const DELIVERY_DIMS = ['project', 'kind', 'ai-tested']
const delivery = (id, title, kind, better) => entry(id, title, kind, better, [], [], { dims: DELIVERY_DIMS })
const deliveryEntries = () => [
  delivery('delivery.lead-time', 'Feature lead time: first In Progress → first Done or Validated (days)', 'duration', 'lower'),
  delivery('delivery.stage-time.dev', 'Dev: In Progress → Ready For Validation (days)', 'duration', 'lower'),
  delivery('delivery.stage-time.wait', 'Waiting for QA: Ready For Validation → Validation In Progress (days)', 'duration', 'lower'),
  delivery('delivery.stage-time.validation', 'Validation: Validation In Progress → Done or Validated (days)', 'duration', 'lower'),
  delivery('delivery.loop-backs', 'Moves from validation back to In Progress or To Do', 'count', null),
  // T3: units are delivery-defect rows of the release's (filtered) features.
  delivery('rework.count', 'Rework: family defects resolved Done, per feature and in total', 'count', null),
  delivery('regression.during-test', 'R1: Regression = Yes among family defects created before delivery', 'rate', 'lower'),
  // T4: the defects' PRs (delivery-pr rows, gh search by key across githubOwners).
  delivery('rework.time', 'Rework time: defect created → latest merged fix PR (days)', 'duration', 'lower'),
  delivery('rework.by-fixer', 'Who fixed the rework: MOSS, by hand, both or no PR found', 'count', null),
  delivery('moss.wasted', 'MOSS PRs whose defect was not resolved Done', 'rate', 'lower'),
  // T5: closed MOSS PRs by close reason (§5.2); the ones no rule settles are asked in Needs your input.
  delivery('moss.close-reason', 'Why MOSS PRs were closed: wrong fix, incomplete, replaced, defect not valid, other', 'count', null),
  // T6: attribution methods causation and jira (§5.3); every attributed unit carries its method.
  delivery('regression.after-delivery', 'R2: delivered features with an attributed regression created after delivery', 'rate', 'lower'),
  delivery('customer.by-feature', 'Customer defects mapped to a feature (with the method), plus not mapped with the reason', 'count', null),
  // T7: the owner checks a sample of the attributions (5 features, all their attributions), per method.
  delivery('attribution.checked', 'Sampled attributions the owner marked right, per method', 'rate', 'higher'),
]

export const CATALOG = Object.freeze([...STAGE_1, ...STAGE_3, ...costEntries(), ...totalEntries(), ...turnaroundEntries(), ...FORMAL, ...deliveryEntries()])

const BY_ID = new Map(CATALOG.map((e) => [e.id, e]))

// An old function id in a total's metric id (cost.total:rtt-verify) reads as its new one (functions.mjs).
export const catalogEntry = (id) => {
  const found = BY_ID.get(canonicalMetricId(id))
  if (!found) throw new Error(`UNKNOWN_METRIC: ${id}`)
  return found
}
