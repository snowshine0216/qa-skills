// Individual skill-call metrics: verify, plan, run, author, escapes (METRICS-CATALOG §3). Pure.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { RUN_DETECTION_METRICS } from './runDetection.mjs'
import { reasonFrom } from './unitReasons.mjs'
import { VERIFY_METRICS } from './verify.mjs'
import { AUTHOR_METRICS } from './author.mjs'

const metric = (id, lane, toUnits) => (rows, ctx) => buildResult(catalogEntry(id), toUnits(byLane(rows, lane), ctx), ctx)
const kind = (rows, k) => rows.filter((r) => r.facts.kind === k)

const PLAN_STATUS = { approved: true, abandoned: false }

// plan.coverage: why each scenario counts (SPEC-data-accuracy §4.5), one table of sentences.
const matched = (r) => (r.facts.matchedBy ? ` (matched by ${r.facts.matchedBy})` : '')
const PLAN_REASONS = Object.freeze({
  'case-kept': (r) => `in the AI draft and kept in the approved plan${matched(r)}`,
  'case-dropped': () => 'in the frozen AI draft, not in the approved plan (noise)',
  'plan-not-approved': () => 'in the AI draft · plan not approved yet',
  'case-in-draft': (r) => `in the approved plan and the AI draft${matched(r)}`,
  'case-added': () => 'in the approved plan, not in the frozen AI draft (added in review or a later revision)',
})
const planUnit = (r, hit, code) => unit(r, hit, undefined, reasonFrom(PLAN_REASONS, code, r))
const draftUnit = (r) => {
  if (!r.facts.planApproved) return planUnit(r, null, 'plan-not-approved')
  return r.facts.inApproved ? planUnit(r, true, 'case-kept') : planUnit(r, false, 'case-dropped')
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

// plan.approved and escape.rate: why each plan or defect counts (SPEC-unit-details §2.1).
const cases = (f) => (typeof f.caseCount === 'number' ? ` · ${f.caseCount} cases` : '')
const APPROVAL_REASONS = Object.freeze({
  approved: (f) => `plan status ${f.statusRaw ?? 'approved'}${cases(f)}`,
  active: (f) => `plan status ${f.statusRaw ?? 'unknown'}: still in progress, not approved yet`,
  abandoned: (f) => `plan status ${f.statusRaw ?? 'abandoned'}: abandoned before approval`,
})
const approvalUnit = (r) => {
  const hit = PLAN_STATUS[r.facts.status] ?? null
  const code = hit === true ? 'approved' : hit === false ? 'abandoned' : 'active'
  return unit(r, hit, undefined, reasonFrom(APPROVAL_REASONS, code, r.facts))
}
const ESCAPE_RATE_REASONS = Object.freeze({
  label: () => 'customer escape: ai-escaped label',
  'affected-customers': () => 'customer escape: Affected Customers is set',
  none: () => 'no ai-escaped label and no Affected Customers: not a customer escape',
})
const escapeRateUnit = (r) => {
  const hit = Boolean(r.facts.escape)
  const code = hit && Object.hasOwn(ESCAPE_RATE_REASONS, r.facts.escapeBasis) ? r.facts.escapeBasis : hit ? 'affected-customers' : 'none'
  return unit(r, hit, undefined, reasonFrom(ESCAPE_RATE_REASONS, code))
}

export const SKILL_METRICS = Object.freeze({
  ...VERIFY_METRICS,

  'plan.approved': metric('plan.approved', 'plan-scenario', (rows) =>
    kind(rows, 'plan').map(approvalUnit)),
  'plan.coverage.precision': metric('plan.coverage.precision', 'plan-scenario', (rows) =>
    kind(rows, 'scenario').filter(inPrecision).map(draftUnit)),
  'plan.coverage.recall': metric('plan.coverage.recall', 'plan-scenario', (rows) =>
    kind(rows, 'scenario').filter(inRecall).map(approvedUnit)),

  ...RUN_DETECTION_METRICS,

  ...AUTHOR_METRICS,

  'escape.rate': metric('escape.rate', 'escape', (rows) => rows.map(escapeRateUnit)),
})
