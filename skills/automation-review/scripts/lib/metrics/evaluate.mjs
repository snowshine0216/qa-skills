// Reference verdict and evaluation of a triage call (SPEC D4), from the settling events only. Pure.
// Settle order, the scorecard catalog's for areview.prod-precision / script-precision / image-precision:
//   a person's hand verdict (`outcome add`) → a hand check's conclusive verdict → jira-linked (later product
//   evidence) → fix-opened (a script fix of the TC) → a test-changed-only clearance.
// With no settling event the call stays unsettled: reference_verdict and the three evaluation fields are null.
import { CONCLUSIVE_HAND_VERDICTS } from '../../../../../lib/qa-review/index.mjs'

const SCORED = Object.freeze(['POSSIBLE PROD', 'SCRIPT', 'IMAGE'])
const NONE = Object.freeze({ settled: false, reference_verdict: null, outcome_correct: null, evidence_sufficient: null, failure_category: null })

const newestFirst = (a, b) => String(b.value?.when ?? '').localeCompare(String(a.value?.when ?? '')) || String(b.observedAt).localeCompare(String(a.observedAt))

const isHandOf = (caseId) => (o) => o?.event === 'hand-verdict' && o.settles === caseId && CONCLUSIVE_HAND_VERDICTS.includes(o.value?.verdict)

/** The class a conclusive hand verdict says the failure really was, given the call it judges. */
const handReference = (verdict, call) => {
  if (verdict === 'FAIL PRODUCT') return 'POSSIBLE PROD'
  if (verdict === 'FAIL SCRIPT') return 'SCRIPT'
  return call === 'IMAGE' || call === 'SCRIPT' ? call : 'SCRIPT'
}

const clearanceReference = (o, call) => {
  if (o.value?.attribution !== 'test-changed-only') return null
  if (call === 'POSSIBLE PROD' || call === 'SCRIPT') return 'SCRIPT'
  return null
}

const ownHandEvent = (handResult, caseId) => (handResult && CONCLUSIVE_HAND_VERDICTS.includes(handResult.verdict)
  ? [{ event: 'hand-verdict', settles: caseId, value: { verdict: handResult.verdict, when: handResult.when }, observedAt: '', source: { kind: 'hand-check' } }]
  : [])

const forCase = (outcomes, caseId, event) => outcomes.filter((o) => o?.event === event && o.settles === caseId)

// → { by, reference } of the first settling event in the catalog order, or null.
const firstSettling = ({ caseId, call, outcomes, handResult }) => {
  const hands = [...outcomes.filter(isHandOf(caseId)), ...ownHandEvent(handResult, caseId)].toSorted(newestFirst)
  const person = hands.find((o) => o.source?.kind === 'person')
  const check = hands.find((o) => o.source?.kind !== 'person')
  const handHit = person ?? check
  if (handHit) return { by: 'hand', reference: handReference(handHit.value.verdict, call), checkHand: Boolean(check) }
  if (forCase(outcomes, caseId, 'jira-linked').length > 0) return { by: 'jira-linked', reference: 'POSSIBLE PROD', checkHand: false }
  if (forCase(outcomes, caseId, 'fix-opened').length > 0) return { by: 'fix-opened', reference: 'SCRIPT', checkHand: false }
  const cleared = forCase(outcomes, caseId, 'clearance').map((o) => clearanceReference(o, call)).find((r) => r !== null)
  return cleared ? { by: 'clearance', reference: cleared, checkHand: false } : null
}

const categoryOf = (call, decidedBy) => (typeof decidedBy === 'string' && decidedBy.startsWith('rule:') ? decidedBy.slice('rule:'.length) : call)

/**
 * @param {{ caseId, call: string (the first call's class), decidedBy, fieldsComplete: boolean|null, outcomes: object[], handResult?: object|null }} input
 * @returns {{ settled, reference_verdict, outcome_correct, evidence_sufficient, failure_category }}
 */
export const settle = (input) => {
  if (!SCORED.includes(input.call)) return NONE
  const hit = firstSettling({ ...input, outcomes: input.outcomes ?? [] })
  if (!hit) return NONE
  return {
    settled: true, reference_verdict: hit.reference, outcome_correct: hit.reference === input.call,
    evidence_sufficient: input.fieldsComplete === true || hit.checkHand, failure_category: categoryOf(input.call, input.decidedBy),
  }
}

/** The record with the settlement applied; unchanged unless a settling event exists (the writer's refusal). */
export const withSettlement = (record, settlement) => {
  if (!settlement?.settled) return record
  return {
    ...record, reference_verdict: settlement.reference_verdict,
    evaluation: { outcome_correct: settlement.outcome_correct, evidence_sufficient: settlement.evidence_sufficient, failure_category: settlement.failure_category },
  }
}
