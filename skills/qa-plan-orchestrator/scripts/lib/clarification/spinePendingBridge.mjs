function pendingCoordinate(obligation) {
  return { kind: 'spine_pending', obligation_id: obligation.obligation_id }
}

function evidenceRef(ref) {
  return {
    source_kind: 'implementation', locator: ref.locator, quote: ref.quote,
    sha256: ref.sha256, role: 'contradiction_context',
  }
}

export function spinePendingProposal(obligation) {
  const id = obligation.obligation_id
  return {
    kind: 'requirement_gap',
    claim_statement: `Source obligation ${id} has unresolved required-client applicability.`,
    question_text: `Which required-client applicability disposition applies to source obligation ${id}?`,
    implicated_property: obligation.implicated_property ?? 'applicability',
    coverage_coordinates: [pendingCoordinate(obligation)],
    evidence_refs: (obligation.source_refs ?? []).map(evidenceRef),
    proposed_closing_values: [],
    trigger_ref_hashes: [],
    affected_property: `spine_obligation:${id}`,
    implication_citation: true,
    spine_row_status: 'unconfirmed',
    provisional_executable: false,
    recommended_choice_id: 'unknown',
    recommendation_rationale: 'The evidence establishes the obligation but not its required-client disposition.',
    summary_text: null,
    spine_obligation_id: id,
    spine_source_refs: (obligation.source_refs ?? []).map((ref) => ({ ...ref })),
    required_client_journey: obligation.required_client_journey ? { ...obligation.required_client_journey } : null,
  }
}

export function withSpinePendingProposals(proposals, pendingObligations) {
  const pendingById = new Map((pendingObligations ?? []).map((row) => [row.obligation_id, row]))
  const existing = new Set((proposals ?? []).flatMap((proposal) => {
    const obligation = pendingById.get(proposal.spine_obligation_id)
    const kept = keepProposals([proposal])[0]
    if (!obligation || !kept) return []
    const subject = { ...kept, ...identityFromProposal(kept, 'spine-pending') }
    return clarificationSubjectMatches(subject, obligation) ? [obligation.obligation_id] : []
  }))
  const bridges = (pendingObligations ?? [])
    .filter((row) => !existing.has(row.obligation_id))
    .map(spinePendingProposal)
  return bridges.length === 0 ? (proposals ?? []) : [...(proposals ?? []), ...bridges]
}

export function proposalsAccountForPending(proposals, pendingObligations) {
  const covered = new Set((proposals ?? []).map((row) => row.spine_obligation_id).filter(Boolean))
  return (pendingObligations ?? []).every((row) => covered.has(row.obligation_id))
}

export function bindSpinePendingQuestions(coverage, pendingObligations, packet) {
  const items = new Map((packet?.items ?? [])
    .filter((row) => row.spine_obligation_id)
    .map((row) => [row.spine_obligation_id, row]))
  const existing = new Map((coverage?.mappings ?? []).map((row) => [row.obligation_id, row]))
  const mappings = (pendingObligations ?? []).map((obligation) => {
    const prior = existing.get(obligation.obligation_id)
    if (prior && prior.disposition !== 'question') return prior
    const item = items.get(obligation.obligation_id)
    return item ? { obligation_id: obligation.obligation_id, disposition: 'question', question_id: item.question_id } : prior
  }).filter(Boolean)
  return { schema: coverage?.schema ?? 'qpo-spine-clarification-coverage/v1', mappings }
}
import { keepProposals } from './filter.mjs'
import { identityFromProposal } from './identity.mjs'
import { clarificationSubjectMatches } from '../spineEvidence/clarificationScope.mjs'
