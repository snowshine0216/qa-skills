// Defect verify drilldown, level 3 and the across-defects stage table (SPEC-verify-metrics V1, verify-view). Pure.
// A run's stages are its record's steps, one per trace stage, under the owner's phase names; the unphased
// '(between steps)' step stays, so a priced run's stage USD sums to its record total. Each stage carries the
// context facts of its trace stage (V1 table) and the step's model and thinking effort (null when the record
// has none). Unknown stays null (sumOrNull).
// stageSummary: per phase (a step with no phase goes under its own name, after the owner phases), one value per
// run that has the phase (its steps summed); means skip null values; failed/skipped rates are over those runs.
import { sumOrNull } from './costStepsSession.mjs'

export const PHASE_ORDER = Object.freeze(['Jira read', 'Build inclusion', 'Case plan', 'Case verify', 'Verdict', 'Comment post', 'Apply'])

const STAGE_FACTS = Object.freeze({
  'read-ticket': ['env_slot', 'env_status', 'linked_prs'],
  'build-inclusion': ['inclusion_next_action', 'inclusion_checks', 'inclusion_build', 'install_app'],
  'case-list': ['cases_planned', 'case_plan_revisions'],
  'approve-cases': ['cases_approved'],
  'browser-confirm': ['cases_passed', 'cases_failed', 'cases_blocked', 'screenshots'],
  verdict: ['verdict_proposed'],
  'approve-verdict': ['verdict_corrected'],
  comment: ['comment_posted', 'comment_id'],
  apply: ['label_applied', 'transition'],
})

// A record written before steps carried a phase: the phase from its step name (mirrors defect-verify
// scripts/lib/verify/runSteps.mjs PHASES; the scorecard does not import another skill's code).
export const PHASE_BY_STEP = Object.freeze({
  'read-ticket': 'Jira read', 'build-inclusion': 'Build inclusion', 'case-list': 'Case plan', 'approve-cases': 'Case plan',
  'browser-confirm': 'Case verify', verdict: 'Verdict', 'approve-verdict': 'Verdict', comment: 'Comment post', apply: 'Apply',
})
const phaseOf = (step) => step.phase ?? (Object.hasOwn(PHASE_BY_STEP, step.name) ? PHASE_BY_STEP[step.name] : null)

const factsOf = (name, context) => Object.fromEntries((STAGE_FACTS[name] ?? [])
  .filter((key) => context && Object.hasOwn(context, key)).map((key) => [key, context[key]]))

const stageOf = (step, context) => ({
  phase: phaseOf(step), name: step.name, status: step.status ?? null, usd: step.llm_cost_usd ?? null,
  tokens: step.tokens ?? null, aiSeconds: step.ai_seconds ?? null, wallSeconds: step.wall_seconds ?? null,
  model: step.model ?? null, effort: step.effort ?? null, facts: factsOf(step.name, context),
})

/** task-metric row facts → the run's stages ([] when the record has no steps). */
export const stagesOf = (facts) => (Array.isArray(facts.steps) ? facts.steps.map((s) => stageOf(s, facts.context)) : [])

const phaseKey = (stage) => stage.phase ?? stage.name

// One run's stages folded per phase: summed cost and time, and whether any step failed or was skipped.
const runPhases = (stages) => [...new Set(stages.map(phaseKey))].map((phase) => {
  const own = stages.filter((s) => phaseKey(s) === phase)
  return {
    phase, usd: sumOrNull(own.map((s) => s.usd)), aiSeconds: sumOrNull(own.map((s) => s.aiSeconds)), wallSeconds: sumOrNull(own.map((s) => s.wallSeconds)),
    failed: own.some((s) => s.status === 'failed'), skipped: own.some((s) => s.status === 'skipped'),
  }
})

const meanOf = (values) => {
  const known = values.filter((v) => v !== null && v !== undefined)
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null
}

const summaryOf = (phase, list) => ({
  phase, meanUsd: meanOf(list.map((p) => p.usd)), meanAiSeconds: meanOf(list.map((p) => p.aiSeconds)), meanWallSeconds: meanOf(list.map((p) => p.wallSeconds)),
  failedRate: list.filter((p) => p.failed).length / list.length, skippedRate: list.filter((p) => p.skipped).length / list.length, n: list.length,
})

const rank = (phase) => (PHASE_ORDER.includes(phase) ? PHASE_ORDER.indexOf(phase) : PHASE_ORDER.length)

/** runs (each with stages) → [{ phase, meanUsd, meanAiSeconds, meanWallSeconds, failedRate, skippedRate, n }]. */
export const stageSummary = (runs) => {
  const phases = runs.flatMap((r) => runPhases(r.stages))
  const names = [...new Set(phases.map((p) => p.phase))]
  const ordered = names.map((phase, i) => ({ phase, i })).sort((a, b) => rank(a.phase) - rank(b.phase) || a.i - b.i).map((x) => x.phase)
  return ordered.map((phase) => summaryOf(phase, phases.filter((p) => p.phase === phase)))
}
