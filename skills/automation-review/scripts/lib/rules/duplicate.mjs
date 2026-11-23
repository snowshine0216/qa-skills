// R-DUP (SPEC-duplicates-and-login D1), pure: a duplicate of a recent failure skips the hand
// repro. The subject is the latest earlier call of the same caseKey that holds a result of its own
// (a Jira key, an owner settlement or decision, or a hand result). A call decided by R-HAND, R-CARRY or R-DUP is
// passed over even when called KNOWN with a ref, unless it has its own jira-linked key, settlement or hand record
// (caseId, or an outcome's `settles`, names it). It matches when ALL hold: reviewed at most
// duplicateWindowDays before the review date; the same signature (both non-null);
// specChangedSince is [] (null = unknown blocks); no clearance on that call or a later one.
// Library / iServer builds are ignored. The subject's result decides (SPEC D1 table); PASS,
// BLOCKED, INCONCLUSIVE decide nothing. decide runs it after R-HAND and R-CARRY. A duplicate carries the
// subject's hand result as `hand` (attachDuplicateHand), so the ticket state follows it (FAIL PRODUCT → approval).
import { isJiraKey, isKnownRef } from '../../../../../lib/qa-review/index.mjs'
import { handRecord } from '../../../../../lib/qa-review/handResult.mjs'
import { daysBetween } from './dates.mjs'
import { DECIDED_BY as HAND, isConclusive } from './hand.mjs'
import { RULE_ID as CARRY } from './carry.mjs'

export const RULE_ID = 'R-DUP'
export const DECIDED_BY = `rule:${RULE_ID}`
// Rules that decide from an earlier call: their class and ref are not a result of their own.
const RULE_DECIDED = Object.freeze([HAND, `rule:${CARRY}`, DECIDED_BY])
const isRuleDecided = (call) => RULE_DECIDED.includes(call.decidedBy)

const handProduct = (call) => call.settlement?.by === 'hand' && call.settlement.verdict === 'FAIL PRODUCT'

// [key, what decided it] for the Jira-key row, or null. Order: jira-linked, hand key, KNOWN ref.
const keyOf = (call) => {
  if (isKnownRef(call.jira)) return [call.jira, `Jira ${call.jira} filed or linked on that call`]
  if (handProduct(call) && isKnownRef(call.settlement.knownRef)) {
    return [call.settlement.knownRef, `hand FAIL PRODUCT on ${call.settlement.when} (${call.settlement.knownRef})`]
  }
  if (isRuleDecided(call)) return null
  return call.class === 'KNOWN' && isKnownRef(call.knownRef) ? [call.knownRef, `called KNOWN (${call.knownRef})`] : null
}

const ownerOf = (call) => {
  const s = call.settlement
  if (s?.by === 'owner') return { cls: s.class, knownRef: s.knownRef ?? null, what: `settled by the owner on ${s.answeredAt}` }
  return call.decidedBy === 'owner' ? { cls: call.class, knownRef: call.knownRef ?? null, what: 'decided by the owner' } : null
}

const HAND_CLASS = Object.freeze({ 'FAIL PRODUCT': 'POSSIBLE PROD', 'FAIL SCRIPT': 'SCRIPT' })

const handResultOf = (call) => {
  const s = call.settlement
  if (s?.by !== 'hand') return null
  const tail = s.verdict === 'FAIL PRODUCT' ? ', no Jira key yet' : ''
  return HAND_CLASS[s.verdict] ? { cls: HAND_CLASS[s.verdict], knownRef: null, what: `hand ${s.verdict} on ${s.when}${tail}` } : null
}

/** The subject call's result → { cls, knownRef, what } or null (SPEC D1 table, first row wins). */
const resultOf = (call) => {
  const key = keyOf(call)
  if (key) return { cls: 'KNOWN', knownRef: key[0], what: key[1] }
  return ownerOf(call) ?? handResultOf(call)
}

/** A hand record of this call: its own caseId, or an outcome's `settles`. */
export const settlesCall = (call) => (h) => h.caseId === call.caseId || (h.caseId == null && h.settles === call.caseId)

const hasResult = (entry) => (call) =>
  keyOf(call) !== null || ownerOf(call) !== null || Boolean(call.settlement) || (entry?.hand ?? []).some(settlesCall(call))

const signatureBlockers = (kase, call) => {
  if (kase.signature == null || call.signature == null) return ['signature unknown']
  return call.signature === kase.signature ? [] : [`earlier signature ${call.signature} differs from ${kase.signature}`]
}

const specBlockers = (changed) => {
  if (!Array.isArray(changed)) return ['spec change unknown']
  return changed.length === 0 ? [] : [`spec or helpers changed (${changed.length} path${changed.length === 1 ? '' : 's'})`]
}

const ageBlockers = (call, asOf, windowDays) => {
  const age = daysBetween(call.reviewDate, asOf)
  if (age === null || age < 0) return ['earlier call date unknown']
  return age <= windowDays ? [] : [`earlier call is ${age} day(s) old (max ${windowDays})`]
}

const clearanceBlockers = (calls) =>
  (calls.some((c) => c.clearance) ? ['seen passing since (clearance on that call or a later one)'] : [])

const resultBlockers = (call, result) => {
  if (result) return []
  return call.settlement?.by === 'hand' ? [`earlier hand ${call.settlement.verdict} decides nothing`] : ['earlier hand result decides nothing']
}

const noteOf = (call, what) =>
  `Duplicate of ${call.runId} (${call.reviewDate}, ${call.class}): same signature ${call.signature}, ${what}; hand repro skipped.`

/**
 * @param kase the current Case (caseKey, signature)
 * @param entry its history entry ({ calls, windowCalls: latest first, hand }) or undefined (windowCalls, else calls)
 * @returns {{ decision: object|null, call: object|null, blockers: string[] }}
 */
export const duplicateEval = (kase, entry, { asOf, windowDays }) => {
  const calls = entry?.windowCalls ?? entry?.calls ?? []
  const at = calls.findIndex(hasResult(entry))
  if (at < 0) return { decision: null, call: null, blockers: ['no earlier call with a result'] }
  const call = calls[at]
  const result = resultOf(call)
  const blockers = [
    ...signatureBlockers(kase, call), ...specBlockers(call.specChangedSince), ...ageBlockers(call, asOf, windowDays),
    ...clearanceBlockers(calls.slice(0, at + 1)), ...resultBlockers(call, result),
  ]
  if (blockers.length > 0) return { decision: null, call, blockers }
  return { decision: { class: result.cls, knownRef: result.knownRef, ruleId: RULE_ID, note: noteOf(call, result.what) }, call, blockers }
}

/** The decide built-in: (kase) → decision | null, over precomputed history. */
export const duplicateRule = ({ history, asOf, params }) => (kase) =>
  duplicateEval(kase, history[kase.caseKey], { asOf, windowDays: params.duplicateWindowDays }).decision

/** The run line's `duplicates`: one entry per case R-DUP decided ([] when none). */
export const duplicatesOf = (cases, history, asOf, params) => cases
  .filter((k) => k.decision?.decidedBy === DECIDED_BY)
  .flatMap((k) => {
    const { call } = duplicateEval(k, history[k.caseKey], { asOf, windowDays: params.duplicateWindowDays })
    if (!call) return []
    const jira = isJiraKey(k.decision.knownRef) ? { jira: k.decision.knownRef } : {}
    return [{ caseId: k.caseId, tcId: k.tcId, of: call.runId, ofDate: call.reviewDate, decided: k.decision.class, ...jira }]
  })

const OUTCOMES = 'outcomes.jsonl'

// The hand settlement as a hand record, when its own record is not in the history.
const fromSettlement = (call, s) => handRecord(
  { verdict: s.verdict, jira: isJiraKey(s.knownRef) ? s.knownRef : null, knownRef: isJiraKey(s.knownRef) ? null : s.knownRef },
  { when: s.when, caseId: call.caseId, runId: s.ref === OUTCOMES ? null : s.ref, source: s.ref === OUTCOMES ? 'outcome' : 'hand-file' },
)

const asRecord = (h) => handRecord(h, { when: h.when, caseId: h.caseId, runId: h.runId, source: h.source })

/** The subject call's hand result (its settlement's record, else its latest conclusive record), or null. */
const callHand = (call, entry) => {
  const own = (entry?.hand ?? []).filter((h) => isConclusive(h.verdict) && settlesCall(call)(h))
  const s = call.settlement
  if (s?.by !== 'hand') return own[0] ? asRecord(own[0]) : null
  const match = own.find((h) => h.verdict === s.verdict && h.when === s.when)
  return match ? asRecord(match) : fromSettlement(call, s)
}

/** Cases R-DUP decided, with the subject call's hand result as `hand` (an attached `hand` is kept; others untouched). */
export const attachDuplicateHand = (cases, history, asOf, params) => cases.map((kase) => {
  if (kase.hand || kase.decision?.decidedBy !== DECIDED_BY) return kase
  const entry = history[kase.caseKey]
  const { call } = duplicateEval(kase, entry, { asOf, windowDays: params.duplicateWindowDays })
  const hand = call ? callHand(call, entry) : null
  return hand ? { ...kase, hand } : kase
})
