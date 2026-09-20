import { CLOSING_SOURCE_KINDS, NULL_USER_FIELDS } from './schema.mjs'
import { canonicalJson, identityFromProposal } from './identity.mjs'
import { silentInMenuCoordinates } from './applicability.mjs'
import { buildChoices, resolveRecommendation } from './choices.mjs'
import { classifyGroup, whyBlockingFor } from './evidence.mjs'
import { deriveItemStatus } from './status.mjs'

function displayText(value, implicatedProperty) {
  if (typeof value === 'string' && value.trim()) return value
  return `Clarify ${implicatedProperty} for this claim.`
}

function citedValues(classification) {
  return classification.candidates
    .filter((row) => row.valid && CLOSING_SOURCE_KINDS.includes(row.source_kind))
    .map((row) => row.closing_value)
}

function buildAskedItem(group, classification) {
  const choices = buildChoices({
    implicatedProperty: group.implicated_property,
    citedClosingValues: citedValues(classification),
  })
  const recommendation = resolveRecommendation(
    group.recommended_choice_id,
    group.recommendation_rationale,
    choices,
  )
  const item = {
    question_id: group.question_id,
    claim_key: group.claim_key,
    implicated_property: group.implicated_property,
    kind: classification.kind,
    blocking: true,
    priority: 0,
    claim_statement: displayText(group.claim_statement, group.implicated_property),
    question_text: displayText(group.question_text, group.implicated_property),
    why_blocking: whyBlockingFor(
      classification.kind,
      classification.closingValues.length,
      classification.contradictionPairs.length,
    ),
    coverage_coordinates: (group.coverage_coordinates || []).map((entry) => ({ ...entry })),
    evidence_refs: classification.evidenceRefs.map((ref) => ({ ...ref })),
    spine_obligation_id: group.spine_obligation_id ?? null,
    spine_source_refs: (group.spine_source_refs ?? []).map((ref) => ({ ...ref })),
    required_client_journey: group.required_client_journey ? { ...group.required_client_journey } : null,
    contradiction_pairs: classification.kind === 'contradictory_evidence'
      ? classification.contradictionPairs
      : [],
    summary_text: group.summary_text ?? null,
    choices,
    ...recommendation,
    ...NULL_USER_FIELDS,
  }
  return { ...item, status: deriveItemStatus(item) }
}

export function askedItemsFromGroup(group) {
  const classification = classifyGroup(group)
  if (classification.kind === 'closed') return []
  return [buildAskedItem(group, classification)]
}

function applicabilityProposal(coord) {
  return {
    implicated_property: 'applicability',
    coverage_coordinates: [coord],
    trigger_ref_hashes: [],
    affected_property: null,
    evidence_refs: [],
    proposed_closing_values: [],
    claim_statement: `In-menu ${coord.token}/${coord.mode} is neither evidenced nor excluded.`,
    question_text: `Is ${coord.token} mode ${coord.mode} in scope?`,
    summary_text: null,
    recommended_choice_id: null,
    recommendation_rationale: null,
    spine_row_status: null,
    provisional_executable: false,
  }
}

export function synthesizedApplicabilityItems({
  spine,
  keptProposals,
  existingItems,
  featureId,
} = {}) {
  if (!keptProposals?.length) return []
  const already = new Set(
    (existingItems || [])
      .filter((item) => item.implicated_property === 'applicability')
      .flatMap((item) => (item.coverage_coordinates || []).map(canonicalJson)),
  )
  return silentInMenuCoordinates(spine, keptProposals)
    .filter((coord) => !already.has(canonicalJson(coord)))
    .flatMap((coord) => {
      const proposal = applicabilityProposal(coord)
      return askedItemsFromGroup({
        featureId,
        ...identityFromProposal(proposal, featureId),
        ...proposal,
      })
    })
}
