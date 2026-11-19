// The automation-review hand-check family (SPEC-scorecard-areview §3-4, T21). Pure.
// executorView: areviewhand.* score the executor's own verdict. A row whose settling verdict was
// recorded by a person (facts.handBy 'person') is seen with the executor's verdict instead
// (facts.executorHand, or no hand check at all); the person's verdict still settles the call for
// areview.*. Rows without handBy keep their facts.
// blocked-by-scope: how often the scope guard stops a check. Under owner decision C (2026-11-19) a
// scripted action needs no approval, and the scope audit voids an off-list action to
// `INCONCLUSIVE (scope violation)`; an agent told the spec action list is UNRESOLVED still stops with
// `BLOCKED (owner stop)` (hand/manifest.mjs). Both count. Population as areviewhand.conclusive.
import { unit } from './joins.mjs'

const NO_HAND = Object.freeze({ hand: null, fallbackReason: null, handAt: null, handVerdict: null, inherited: null, known: false, jiraKeys: [] })
const HAND_KEYS = Object.keys(NO_HAND)

const handPart = (executor) => Object.fromEntries(HAND_KEYS.map((key) => [key, executor?.[key] ?? NO_HAND[key]]))

/** A pipeline row as the hand-check metrics see it. */
export const executorView = (row) =>
  (row.facts.handBy === 'person' ? { ...row, facts: { ...row.facts, ...handPart(row.facts.executorHand) } } : row)

const SCOPE_STOP = /^(INCONCLUSIVE \(scope violation\)|BLOCKED \(owner stop\))/

export const SCOPE_UNITS = Object.freeze({
  'blocked-by-scope': (tcs) => tcs.filter((r) => r.facts.hand !== null).map((r) => unit(r, SCOPE_STOP.test(r.facts.handVerdict ?? ''))),
})
