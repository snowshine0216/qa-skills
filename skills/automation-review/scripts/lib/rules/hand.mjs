// R-HAND (SPEC-rule-engine family 3), pure: the latest hand result for the TC within
// `handWindowDays` of the review date. FAIL PRODUCT with a Jira key or registry ref →
// KNOWN (<ref>); FAIL PRODUCT without either → POSSIBLE PROD (already checked, handTo null);
// any other verdict → no decision (the result is still shown in the Hand check column).
// Verdict vocabulary: the Test Bot contract (docs/2026-11-14-claim-ledger/grok-bot-changes.md).
import { isKnownRef } from '../../../../../lib/qa-review/index.mjs'
import { daysBetween } from './dates.mjs'

export const RULE_ID = 'R-HAND'
export const CONCLUSIVE_VERDICTS = Object.freeze(['PASS', 'FAIL PRODUCT', 'FAIL SCRIPT'])
const QUALIFIED = /^(?:BLOCKED|INCONCLUSIVE|SKIPPED_KNOWN) \(.+\)$/

export const isHandVerdict = (v) => typeof v === 'string' && (CONCLUSIVE_VERDICTS.includes(v) || QUALIFIED.test(v))
export const isConclusive = (v) => CONCLUSIVE_VERDICTS.includes(v)

const inWindow = (asOf, windowDays) => (h) => {
  const age = daysBetween(h.when, asOf)
  return isHandVerdict(h.verdict) && age !== null && age >= 0 && age <= windowDays
}

// Latest `when` first; same day → outcome events before hand files, then by ref (deterministic).
const order = (a, b) =>
  (a.when < b.when ? 1 : a.when > b.when ? -1 : 0) || (a.source === b.source ? 0 : a.source === 'outcome' ? -1 : 1) ||
  String(a.caseId ?? '').localeCompare(String(b.caseId ?? ''))

/** The latest valid hand result inside the window, or null. */
export const recentHand = (hand, asOf, windowDays) =>
  (Array.isArray(hand) ? hand : []).filter(inWindow(asOf, windowDays)).toSorted(order)[0] ?? null

/** A Jira key (BCIN-10526) or registry id (K-0007) the hand result names, else null. */
export const handRef = (h) => [h.jira, h.knownRef].find(isKnownRef) ?? null

const origin = (h) => (h.source === 'outcome' ? 'outcomes.jsonl' : h.runId ?? 'an earlier run')

/** R-HAND decision for one hand result, or null when the verdict decides nothing. */
export const handDecision = (h) => {
  if (h?.verdict !== 'FAIL PRODUCT') return null
  const ref = handRef(h)
  if (ref) return { class: 'KNOWN', knownRef: ref, ruleId: RULE_ID, note: `Hand check ${h.when}: FAIL PRODUCT (${ref}), from ${origin(h)}.` }
  return {
    class: 'POSSIBLE PROD', knownRef: null, ruleId: RULE_ID,
    note: `Hand check ${h.when}: FAIL PRODUCT, from ${origin(h)}; already checked by hand (no Jira key or known ref yet), not handed to QA test again.`,
  }
}

/** Cases with the recent hand result attached as `hand` (any verdict; an existing `hand` is kept). */
export const attachRecentHand = (cases, history, asOf, windowDays) =>
  cases.map((kase) => {
    if (kase.hand) return kase
    const recent = recentHand(history[kase.caseKey]?.hand, asOf, windowDays)
    return recent ? { ...kase, hand: recent } : kase
  })

/** The decide built-in: (kase) → decision | null, over precomputed history. */
export const handRule = ({ history, asOf, params }) => (kase) =>
  handDecision(recentHand(history[kase.caseKey]?.hand, asOf, params.handWindowDays))
