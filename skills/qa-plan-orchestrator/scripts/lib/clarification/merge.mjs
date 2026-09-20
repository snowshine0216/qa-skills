import { evidenceBindingKey, identityFromProposal } from './identity.mjs'
import { normalizeEvidenceRef } from './evidence.mjs'
import { MISSING_IDENTITY } from './schema.mjs'

function firstNonEmpty(current, incoming) {
  if (typeof current === 'string' && current.length > 0) return current
  return incoming ?? current ?? null
}

function isDeclaredSlug(value) {
  return typeof value === 'string' && value.length > 0 && value !== MISSING_IDENTITY
}

function declaredAffectedProperty(proposal) {
  return Object.prototype.hasOwnProperty.call(proposal || {}, 'affected_property')
    ? proposal.affected_property
    : null
}

function unionDeclaredAffected(existing, incoming) {
  if (isDeclaredSlug(existing)) return existing
  return incoming
}

function distinctClosingNames(proposal) {
  return [...new Set(
    (proposal.proposed_closing_values || [])
      .map((entry) => entry?.closing_value?.name)
      .filter((name) => typeof name === 'string' && name.length > 0),
  )]
}

function groupKeyFor(proposal, identity) {
  if (proposal.implicated_property !== 'affected_property') return identity.question_id
  const names = distinctClosingNames(proposal)
  return names.length === 1 ? `${identity.question_id}:${names[0]}` : identity.question_id
}

function remapClosingValues(proposal, unionedRefs) {
  const original = (proposal.evidence_refs || []).map(normalizeEvidenceRef)
  return (proposal.proposed_closing_values || []).map((entry) => {
    const ref = Number.isInteger(entry.evidence_index) ? original[entry.evidence_index] : null
    if (!ref) return { ...entry }
    const evidence_index = unionedRefs.findIndex((row) => (
      evidenceBindingKey(row) === evidenceBindingKey(ref)
    ))
    return { ...entry, evidence_index: evidence_index >= 0 ? evidence_index : entry.evidence_index }
  })
}

function unionEvidence(existing, incoming) {
  const seen = new Set(existing.map(evidenceBindingKey))
  const extra = incoming.filter((ref) => {
    const key = evidenceBindingKey(ref)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return [...existing, ...extra]
}

function startGroup(proposal, identity, featureId) {
  const evidence_refs = (proposal.evidence_refs || []).map(normalizeEvidenceRef)
  return {
    featureId,
    ...identity,
    implicated_property: proposal.implicated_property,
    evidence_refs,
    proposed_closing_values: remapClosingValues(proposal, evidence_refs),
    claim_statement: proposal.claim_statement ?? null,
    question_text: proposal.question_text ?? null,
    summary_text: proposal.summary_text ?? null,
    recommended_choice_id: proposal.recommended_choice_id ?? null,
    recommendation_rationale: proposal.recommendation_rationale ?? null,
    spine_row_status: proposal.spine_row_status ?? null,
    provisional_executable: Boolean(proposal.provisional_executable),
    declared_affected_property: declaredAffectedProperty(proposal),
    spine_obligation_id: proposal.spine_obligation_id ?? null,
    spine_source_refs: (proposal.spine_source_refs ?? []).map((ref) => ({ ...ref })),
    required_client_journey: proposal.required_client_journey ? { ...proposal.required_client_journey } : null,
  }
}

function unionGroup(existing, proposal) {
  const evidence_refs = unionEvidence(
    existing.evidence_refs,
    (proposal.evidence_refs || []).map(normalizeEvidenceRef),
  )
  const incomingValues = remapClosingValues(proposal, evidence_refs)
  return {
    ...existing,
    evidence_refs,
    proposed_closing_values: [
      ...remapClosingValues({
        evidence_refs: existing.evidence_refs,
        proposed_closing_values: existing.proposed_closing_values,
      }, evidence_refs),
      ...incomingValues,
    ],
    claim_statement: firstNonEmpty(existing.claim_statement, proposal.claim_statement),
    question_text: firstNonEmpty(existing.question_text, proposal.question_text),
    summary_text: firstNonEmpty(existing.summary_text, proposal.summary_text),
    recommended_choice_id: existing.recommended_choice_id || proposal.recommended_choice_id || null,
    recommendation_rationale: firstNonEmpty(
      existing.recommendation_rationale,
      proposal.recommendation_rationale,
    ),
    spine_row_status: existing.spine_row_status === 'unconfirmed' || proposal.spine_row_status === 'unconfirmed'
      ? 'unconfirmed'
      : existing.spine_row_status,
    provisional_executable: existing.provisional_executable || Boolean(proposal.provisional_executable),
    declared_affected_property: unionDeclaredAffected(
      existing.declared_affected_property,
      declaredAffectedProperty(proposal),
    ),
  }
}

export function mergeByQuestionIdentity(proposals, featureId) {
  const groups = new Map()
  for (const proposal of proposals || []) {
    const identity = identityFromProposal(proposal, featureId)
    const key = groupKeyFor(proposal, identity)
    const current = groups.get(key)
    groups.set(
      key,
      current ? unionGroup(current, proposal) : startGroup(proposal, identity, featureId),
    )
  }
  return [...groups.values()]
}
