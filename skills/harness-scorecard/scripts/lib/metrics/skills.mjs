// Individual skill-call metrics: verify, plan, run, author, escapes (METRICS-CATALOG §3). Pure.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { RUN_DETECTION_METRICS } from './runDetection.mjs'
import { OUTSIDE, reasonFrom, splitLeftOut } from './unitReasons.mjs'
import { closedPlans, closureReason } from './planClosure.mjs'
import { STALE_DAYS, plusDays } from './findingRoutes.mjs'
import { VERIFY_METRICS } from './verify.mjs'
import { AUTHOR_METRICS } from './author.mjs'
import { ESCAPE_RATE_METRICS } from './escapeRate.mjs'

const metric = (id, lane, toUnits) => (rows, ctx) => buildResult(catalogEntry(id), toUnits(byLane(rows, lane), ctx), ctx)
// A metric whose units may be left out (hit OUTSIDE): they go to the result's leftOut list.
const withLeftOut = (id, lane, toUnits) => (rows, ctx) => {
  const { units, leftOut } = splitLeftOut(toUnits(byLane(rows, lane), ctx))
  return buildResult(catalogEntry(id), units, ctx, leftOut)
}
const kind = (rows, k) => rows.filter((r) => r.facts.kind === k)

const PLAN_STATUS = { approved: true, abandoned: false }

// plan.coverage: why each scenario counts (SPEC-data-accuracy §4.5), one table of sentences.
const matched = (r) => (r.facts.matchedBy ? ` (matched by ${r.facts.matchedBy})` : '')
const PLAN_REASONS = Object.freeze({
  'case-kept': (r) => `in the AI draft and kept in the approved plan${matched(r)}`,
  'case-dropped': () => 'in the frozen AI draft, not in the approved plan (noise)',
  'plan-not-approved': (r, due) => `in the AI draft · plan not approved yet · stuck if still open on ${due}`,
  'case-in-draft': (r) => `in the approved plan and the AI draft${matched(r)}`,
  'case-added': () => 'in the approved plan, not in the frozen AI draft (added in review or a later revision)',
})
// An open plan's wait names the day it becomes stuck (SPEC-no-silent-pending §3).
const staleDue = (r) => plusDays(r.date, STALE_DAYS)
const STALE_PLAN_CODES = ['plan-not-approved']
const planReason = (r, code) => {
  if (!STALE_PLAN_CODES.includes(code)) return reasonFrom(PLAN_REASONS, code, r)
  return { ...reasonFrom(PLAN_REASONS, code, r, staleDue(r)), due: staleDue(r) }
}
const planUnit = (r, hit, code) => unit(r, hit, undefined, planReason(r, code))
const draftUnit = (r) => {
  if (!r.facts.planApproved) return planUnit(r, null, 'plan-not-approved')
  return r.facts.inApproved ? planUnit(r, true, 'case-kept') : planUnit(r, false, 'case-dropped')
}
// A draft case of a closed plan (never approved) is left out with the plan's reason (SPEC-no-silent-pending).
const draftUnitIn = (closed) => (r) => {
  const closure = r.facts.planApproved ? null : closed.get(r.facts.folder)
  return closure ? unit(r, OUTSIDE, undefined, closureReason(closure)) : draftUnit(r)
}
const approvedUnit = (r) => (r.facts.inDraft ? planUnit(r, true, 'case-in-draft') : planUnit(r, false, 'case-added'))
const inPrecision = (r) => r.facts.inDraft
const inRecall = (r) => r.facts.planApproved && r.facts.inApproved
const standingOf = (u) => ({ hit: u.hit, reason: u.reason })

// One scenario's standing in both plan rates, with the same reasons the units carry (§4.9); null
// where the scenario is not a unit of that rate.
export const planScenarioStanding = (r) => ({
  precision: inPrecision(r) ? standingOf(draftUnit(r)) : null,
  recall: inRecall(r) ? standingOf(approvedUnit(r)) : null,
})

// plan.approved: why each plan counts (SPEC-unit-details §2.1).
const cases = (f) => (typeof f.caseCount === 'number' ? ` · ${f.caseCount} cases` : '')
const APPROVAL_REASONS = Object.freeze({
  approved: (f) => `plan status ${f.statusRaw ?? 'approved'}${cases(f)}`,
  active: (f, due) => `plan status ${f.statusRaw ?? 'unknown'}: still in progress, not approved yet · stuck if still open on ${due}`,
  abandoned: (f) => `plan status ${f.statusRaw ?? 'abandoned'}: abandoned before approval`,
})
// A closed plan's own approval: an experiment or a superseded plan is left out; abandoned stays a miss.
const LEFT_OUT_APPROVAL = ['plan-experiment', 'plan-superseded']
const approvalUnit = (closed) => (r) => {
  const closure = closed.get(r.facts.folder)
  if (closure && LEFT_OUT_APPROVAL.includes(closure.code)) return unit(r, OUTSIDE, undefined, closureReason(closure))
  const hit = PLAN_STATUS[r.facts.status] ?? null
  const code = hit === true ? 'approved' : hit === false ? 'abandoned' : 'active'
  if (code === 'active') return unit(r, hit, undefined, { ...reasonFrom(APPROVAL_REASONS, code, r.facts, staleDue(r)), due: staleDue(r) })
  return unit(r, hit, undefined, reasonFrom(APPROVAL_REASONS, code, r.facts))
}

export const SKILL_METRICS = Object.freeze({
  ...VERIFY_METRICS,

  'plan.approved': withLeftOut('plan.approved', 'plan-scenario', (rows) =>
    kind(rows, 'plan').map(approvalUnit(closedPlans(rows)))),
  'plan.coverage.precision': withLeftOut('plan.coverage.precision', 'plan-scenario', (rows) => {
    const closed = closedPlans(rows)
    return kind(rows, 'scenario').filter(inPrecision).map(draftUnitIn(closed))
  }),
  'plan.coverage.recall': metric('plan.coverage.recall', 'plan-scenario', (rows) =>
    kind(rows, 'scenario').filter(inRecall).map(approvedUnit)),

  ...RUN_DETECTION_METRICS,

  ...AUTHOR_METRICS,

  ...ESCAPE_RATE_METRICS,
})
