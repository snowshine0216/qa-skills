import { deepFreeze } from '../observation/schema.mjs'

export const PROPOSAL_DISPOSITIONS = Object.freeze([
  'accepted', 'human_review_required', 'qe_poc_not_applicable_policy_exception',
  'not_proposal_eligible', 'pending',
])

export const ABSTENTION_REASONS = Object.freeze([
  'deterministic_conflict', 'below_threshold', 'invalid_structured_output', 'non_roster_output',
  'missing_evidence', 'provider_model_mismatch', 'timeout', 'exhausted_transient_retry',
  'run_budget_exhaustion', 'day_budget_exhaustion', 'month_budget_exhaustion',
  'prompt_token_limit', 'response_token_limit', 'attempt_timeout', 'classification_timeout',
])

const review = (reason, confidence) => deepFreeze({
  disposition: 'human_review_required',
  proposedQePOC: null,
  proposalConfidence: confidence ?? null,
  abstentionReason: reason,
})

const terminal = (disposition, confidence = null) => deepFreeze({
  disposition, proposedQePOC: null, proposalConfidence: confidence, abstentionReason: null,
})

const IDENTITY = Object.freeze([
  ['requestedProvider', 'observedProvider'],
  ['requestedModel', 'observedModel'],
  ['requestedReasoning', 'observedReasoning'],
])
const text = (value) => typeof value === 'string' && value.length > 0
const identityMismatch = (policy) => IDENTITY.some(([requested, observed]) =>
  !text(policy[requested]) || !text(policy[observed]) || policy[requested] !== policy[observed])

const rankingReason = (ranking, policy) => {
  if (policy.structuredOutputValid === false || ranking?.reason === 'invalid_structured_output') {
    return 'invalid_structured_output'
  }
  if (ranking?.reason === 'non_roster_output') return 'non_roster_output'
  if (policy.evidenceComplete === false || ranking?.reason === 'missing_evidence') return 'missing_evidence'
  return null
}

export const decideProposal = ({ ranking, confidence, lowerBound, policy } = {}) => {
  if (policy?.existingDecision) return policy.existingDecision
  if (policy?.escalated === true) return terminal('qe_poc_not_applicable_policy_exception')
  if (policy?.alreadyProcessed === true) return terminal('not_proposal_eligible')
  if (policy?.terminal === false) return terminal('pending')
  if (policy?.budgetReason) return review(policy.budgetReason, confidence)
  if (policy?.timeout) return review('timeout', confidence)
  if (policy?.retryExhausted) return review('exhausted_transient_retry', confidence)
  if (identityMismatch(policy ?? {})) return review('provider_model_mismatch', confidence)
  if (policy?.deterministicConflict) return review('deterministic_conflict', confidence)
  const invalidReason = rankingReason(ranking, policy ?? {})
  if (invalidReason) return review(invalidReason, confidence)
  const top = ranking?.status === 'valid' ? ranking.candidates?.[0] : null
  if (!top || !(confidence >= 0.9 && lowerBound >= 0.85)) return review('below_threshold', confidence)
  return deepFreeze({
    disposition: 'accepted',
    proposedQePOC: { accountId: top.accountId },
    proposalConfidence: confidence,
    abstentionReason: null,
  })
}
