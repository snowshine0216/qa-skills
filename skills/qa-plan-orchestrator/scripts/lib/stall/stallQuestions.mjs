// Pure: the one operator question a stall halt asks, by phase/reason code.
const ROUTING = new Set(['HALT_ROUTING_UNCONFIRMED', 'DECISION_UNDECIDED'])

export function stallQuestion({ featureId, phaseId, reasonCode }) {
  if (ROUTING.has(reasonCode)) {
    return `What is the feature-type decision for ${featureId}: feature_type (net-new | enhancement | parity-port) and capability_applicability (required | not-applicable)? Re-run with --feature-type "<declaration>".`
  }
  if (reasonCode === 'HALT_CLARIFICATION_UNRESOLVED') {
    return `Which answers resolve the unresolved obligations listed above for ${featureId}? Fill the clarification packet named in halt_${phaseId}.md.`
  }
  if (reasonCode === 'SPINE_REVIEW_CHANGES_REQUIRED') {
    return 'The spine reviewer returned the same changes-required findings for the obligations listed above. For each, should it be represented, excluded with a reason, or asked as a clarification?'
  }
  if (reasonCode === 'PHASE5B_CHECKPOINTS_RECURRING') {
    return 'The checkpoints listed above failed again in the same way. Which change should resolve them, or may they be published as residual findings? To accept, list them in context/phase5b_residual_acceptance.json as {"accepted_checkpoints": [...]} and --resume (Checkpoints 16/17 cannot be accepted).'
  }
  return `${phaseId} keeps failing with ${reasonCode}. Which input or decision should change before the next attempt?`
}
