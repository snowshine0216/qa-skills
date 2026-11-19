// R-CARRY (SPEC-rule-engine family 4), pure: reuse an earlier class only when ALL hold —
// same caseKey and signature; the earlier call was settled by an owner answer or a
// conclusive hand verdict that confirms it; Library and iServer builds unchanged (both
// known); specChangedSince is an empty list (null = unknown blocks); the earlier call is
// at most carryForwardMaxDays old. An owner settlement carries the owner's class with
// decidedBy 'owner' (contract: rulesFired names R-CARRY).
import { isConclusive } from './hand.mjs'
import { daysBetween } from './dates.mjs'

export const RULE_ID = 'R-CARRY'

// A conclusive hand verdict confirms the earlier class only when they agree.
const CONFIRMS = Object.freeze({
  'FAIL PRODUCT': ['POSSIBLE PROD', 'KNOWN'],
  'FAIL SCRIPT': ['SCRIPT'],
  PASS: ['SCRIPT', 'IMAGE'], // the product works by hand: the failure is the automation's
})

const settledBy = (call) => call.settlement !== null && call.settlement !== undefined

const settlementBlockers = (call) => {
  const s = call.settlement
  if (s.by === 'owner') return []
  if (!isConclusive(s.verdict)) return [`hand verdict ${s.verdict} is not conclusive`]
  return CONFIRMS[s.verdict].includes(call.class) ? [] : [`hand verdict ${s.verdict} does not confirm ${call.class}`]
}

const unchanged = (pair) => pair?.from != null && pair.from === pair.to

const productBlockers = (since) => [
  ...(unchanged(since?.library) ? [] : ['Library build changed or unknown']),
  ...(unchanged(since?.iServer) ? [] : ['iServer build changed or unknown']),
]

const specBlockers = (changed) => {
  if (!Array.isArray(changed)) return ['spec change unknown']
  return changed.length === 0 ? [] : [`spec or helpers changed (${changed.length} path${changed.length === 1 ? '' : 's'})`]
}

const ageBlockers = (call, asOf, maxDays) => {
  const age = daysBetween(call.reviewDate, asOf)
  if (age === null || age < 0) return ['earlier call date unknown']
  return age <= maxDays ? [] : [`earlier call is ${age} day(s) old (max ${maxDays})`]
}

const why = (call) => {
  const s = call.settlement
  return s.by === 'owner' ? `settled by the owner on ${s.answeredAt}` : `settled by hand ${s.verdict} on ${s.when}`
}

const carried = (call, asOf) => {
  const owner = call.settlement.by === 'owner'
  const cls = owner ? call.settlement.class : call.class
  const knownRef = owner ? call.settlement.knownRef ?? null : call.knownRef
  const p = call.productVersionSince
  const note = `Carried from ${call.runId} (${call.reviewDate}, ${call.class}): same signature ${call.signature}, ${why(call)}; ` +
    `spec and helpers unchanged since ${String(call.commit).slice(0, 8)}; Library ${p.library.to} and iServer ${p.iServer.to} unchanged; ` +
    `${daysBetween(call.reviewDate, asOf)} day(s) old.`
  return { class: cls, knownRef, ruleId: RULE_ID, decidedBy: owner ? 'owner' : undefined, note }
}

/**
 * @param kase the current Case (caseKey, signature)
 * @param entry its history entry ({ calls: latest first }) or undefined
 * @returns {{ decision: object|null, blockers: string[] }}
 */
export const carryEval = (kase, entry, { asOf, maxDays }) => {
  const call = (entry?.calls ?? []).find((c) => c.signature === kase.signature && settledBy(c))
  if (!call) return { decision: null, blockers: [`no earlier settled call with signature ${kase.signature}`] }
  const blockers = [
    ...settlementBlockers(call),
    ...productBlockers(call.productVersionSince),
    ...specBlockers(call.specChangedSince),
    ...ageBlockers(call, asOf, maxDays),
  ]
  return { decision: blockers.length === 0 ? carried(call, asOf) : null, blockers }
}

/** The decide built-in: (kase) → decision | null, over precomputed history. */
export const carryRule = ({ history, asOf, params }) => (kase) =>
  carryEval(kase, history[kase.caseKey], { asOf, maxDays: params.carryForwardMaxDays }).decision
