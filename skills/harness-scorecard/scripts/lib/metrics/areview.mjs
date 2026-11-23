// areview.field-completeness and areview.rule-share (SPEC-scorecard-areview §4, T21). Pure:
// (tcs) → units, over automation-review pipeline rows (pipeline.mjs scopes them by origin).
// field-completeness: every POSSIBLE PROD first call; hit = every STR field of its case resolved, or
// the call's own (not inherited) hand check reproduced it to a conclusive verdict (hand-pass or
// product; SPEC-areview-metric-fixes ask 4). Otherwise unresolved fields are a miss, and a call whose
// case file was quarantined (fieldsComplete null) is pending: unknown, never a miss.
// rule-share: every assessed first call (not NOT ASSESSED); hit = decidedBy family `rule`. Higher is
// better: it measures efficiency (decided without the LLM), not accuracy.
import { unit } from './joins.mjs'
import { reasonFrom } from './unitReasons.mjs'

const firstCalls = (tcs) => tcs.filter((r) => r.facts.inSummary !== false)

const CONCLUSIVE_HAND = ['hand-pass', 'product']
const ownConclusiveHand = (facts) => CONCLUSIVE_HAND.includes(facts.hand) && facts.inherited !== true
const fieldList = (facts) => (facts.unresolvedFields?.length ? facts.unresolvedFields.join(', ') : 'fields not listed')

const REASONS = Object.freeze({
  // A quarantined case file (fieldsComplete null) has unknown fields, not unresolved ones.
  REPRODUCED_BY_HAND: (facts) => `reproduced by the hand check (${facts.handVerdict ?? facts.hand}) although ${facts.fieldsComplete === null
    ? 'the case file was quarantined (fields unknown)' : `STR fields were unresolved: ${fieldList(facts)}`}`,
  UNRESOLVED: (facts) => `unresolved: ${fieldList(facts)}`,
})

const completenessUnit = (row) => {
  const { facts } = row
  if (facts.fieldsComplete === true) return unit(row, true)
  if (ownConclusiveHand(facts)) return unit(row, true, undefined, reasonFrom(REASONS, 'REPRODUCED_BY_HAND', facts))
  if (facts.fieldsComplete === false) return unit(row, false, undefined, reasonFrom(REASONS, 'UNRESOLVED', facts))
  return unit(row, null)
}

export const AREVIEW_UNITS = Object.freeze({
  'field-completeness': (tcs) => firstCalls(tcs).filter((r) => r.facts.triage === 'possible-prod').map(completenessUnit),
  'rule-share': (tcs) => firstCalls(tcs).filter((r) => r.facts.triage !== 'not-assessed').map((r) => unit(r, r.facts.decidedBy === 'rule')),
})
