// Handoff gates (SPEC-handoff "Gates"), pure: for one decided case, one entry per target
// { target, eligible, reason, required, satisfied, ready }. ready = eligible and every required
// gate satisfied; nothing is ever ready without its gate.
//   qa-test   POSSIBLE PROD (visual too) not hand-checked (conclusive verdict) within the window;
//             no gate. An unresolved open URL still gets a packet (hand-check dispatches it with a warning).
//             Never a duplicate (decidedBy rule:R-DUP, handTo null: its earlier call was checked).
//   diagnose  hand verdict FAIL PRODUCT within the window + an Approval for: 'diagnose'.
//   fix       SCRIPT with a resolved spec, a build and an error; no approval (the profile's
//             handoff.fix.mode says plan-only or approved-draft). Never ENV, never POSSIBLE PROD.
//   jira      hand verdict FAIL PRODUCT within the window + an Approval for: 'jira' (separate).
// Approvals match by caseId only. `hand` is the case's latest hand result; with params.asOf it
// must also fall within params.handWindowDays of that date (rules/hand.mjs recentHand).
import { isResolved } from '../../../../../lib/qa-review/index.mjs'
import { isConclusive, recentHand } from '../rules/hand.mjs'
import { fixPolicyOf } from './policy.mjs'
import { DECIDED_BY as DUPLICATE } from '../rules/duplicate.mjs'

export const TARGETS = Object.freeze(['qa-test', 'diagnose', 'fix', 'jira'])
const OWNER_GATED = Object.freeze(['hand-product', 'owner-approval'])

export const fixModeOf = (profile) => fixPolicyOf(profile).mode

const withinWindow = (hand, params) =>
  params?.asOf ? recentHand([hand], params.asOf, params.handWindowDays ?? 0) !== null : true

/** A conclusive hand verdict within the window, or null. */
export const checkedHand = (hand, params) => (hand && isConclusive(hand.verdict) && withinWindow(hand, params) ? hand : null)

/** The failure the fix packet names: the last failed attempt's message, else a resolved `actual`. */
export const errorOf = (kase) => {
  const failed = (kase.attempts ?? []).filter((a) => a.outcome === 'failed' && typeof a.message === 'string' && a.message.trim() !== '')
  if (failed.length > 0) return failed.at(-1).message
  return isResolved(kase.actual) && String(kase.actual.value).trim() !== '' ? String(kase.actual.value) : null
}

const open = (target, eligible, reason) => ({ target, eligible, reason, required: [], satisfied: [], ready: eligible })

const qaTest = (kase, checked) => {
  const cls = kase.decision?.class ?? null
  if (cls !== 'POSSIBLE PROD') return open('qa-test', false, `class ${cls ?? 'undecided'}: qa-test takes POSSIBLE PROD only`)
  if (checked) return open('qa-test', false, `already hand-checked ${checked.when}: ${checked.verdict}`)
  if (kase.decision.decidedBy === DUPLICATE) return open('qa-test', false, 'duplicate of an earlier checked failure (R-DUP): hand repro skipped')
  const marker = isResolved(kase.openUrl) ? '' : ' (open URL UNRESOLVED: hand-check will BLOCK it)'
  return open('qa-test', true, `POSSIBLE PROD, not hand-checked within the window${marker}`)
}

const fixMissing = (kase) => [
  ...(isResolved(kase.spec) ? [] : ['spec']),
  ...(Number.isInteger(kase.build?.number) ? [] : ['build']),
  ...(errorOf(kase) ? [] : ['error']),
]

const fix = (kase, profile) => {
  const cls = kase.decision?.class ?? null
  if (cls !== 'SCRIPT') return open('fix', false, `class ${cls ?? 'undecided'}: fix takes SCRIPT only`)
  const missing = fixMissing(kase)
  if (missing.length > 0) return open('fix', false, `SCRIPT without a resolved ${missing.join(', ')}`)
  const doubt = kase.decision.couldBeProduct ? '; could be product: the doubt is printed at the top' : ''
  return open('fix', true, `SCRIPT with spec, build and error; mode ${fixModeOf(profile)}${doubt}`)
}

const ownerReason = (target, checked, product, approved) => {
  if (!product) return 'needs a hand-confirmed FAIL PRODUCT verdict'
  return approved ? `hand FAIL PRODUCT ${checked.when}; approved for ${target}` : `hand FAIL PRODUCT ${checked.when}; waiting for an Approval for ${target}`
}

const ownerGated = (target, kase, checked, approvals) => {
  const product = checked?.verdict === 'FAIL PRODUCT'
  const approved = approvals.some((a) => a?.caseId === kase.caseId && a.for === target)
  const satisfied = [...(product ? ['hand-product'] : []), ...(approved ? ['owner-approval'] : [])]
  const reason = ownerReason(target, checked, product, approved)
  return { target, eligible: product, reason, required: [...OWNER_GATED], satisfied, ready: product && approved }
}

/**
 * @param kase a decided Case
 * @param hand its latest hand result ({ verdict, when, … }) or null
 * @param approvals Approval records (any case; matched by caseId)
 * @param profile the review profile (handoff.fix.mode)
 * @param params { handWindowDays, asOf? }
 */
export const gateFor = (kase, hand, approvals, profile, params) => {
  const checked = checkedHand(hand, params)
  const list = Array.isArray(approvals) ? approvals : []
  return Object.freeze([
    qaTest(kase, checked),
    ownerGated('diagnose', kase, checked, list),
    fix(kase, profile),
    ownerGated('jira', kase, checked, list),
  ])
}

const SUMMARY_KEYS = Object.freeze({ 'qa-test': 'qaTest', diagnose: 'diagnose', fix: 'fix', jira: 'jira' })

/** RunSummary `handoff`: the eligible caseIds per target (sorted), from [{ caseId, gates }]. */
export const handoffLists = (caseGates) => Object.fromEntries(['qa-test', 'fix', 'diagnose', 'jira'].map((target) => [
  SUMMARY_KEYS[target],
  caseGates.filter((c) => c.gates.some((g) => g.target === target && g.eligible)).map((c) => c.caseId).toSorted(),
]))

// The run's hand result on a case is the recent one: attached at decide time with the pack's
// handWindowDays as of the review date (rules/hand.mjs attachRecentHand). The summary and the
// packets both use it as it is (no asOf), so they always agree. Eligibility never depends on approvals.
export const RUN_GATE_PARAMS = Object.freeze({})

/** The eligible caseIds per target of a run's cases (review-summary.json `handoff`). */
export const eligibleLists = (cases, profile) =>
  handoffLists(cases.map((k) => ({ caseId: k.caseId, gates: gateFor(k, k.hand ?? null, [], profile, RUN_GATE_PARAMS) })))
