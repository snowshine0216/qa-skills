import {
  ALL_PROPERTIES,
  EXTRA_PROPERTIES,
  NON_ASKING_KINDS,
  SPINE_EXCLUDED_STATUSES,
} from './schema.mjs'
import { extraIsImplicated } from './implication.mjs'

function cloneProposal(proposal) {
  return {
    ...proposal,
    coverage_coordinates: (proposal.coverage_coordinates || []).map((entry) => ({ ...entry })),
    evidence_refs: (proposal.evidence_refs || []).map((ref) => ({ ...ref })),
    proposed_closing_values: (proposal.proposed_closing_values || []).map((value) => ({ ...value })),
    trigger_ref_hashes: [...(proposal.trigger_ref_hashes || [])],
  }
}

function shouldKeepProposal(proposal, context) {
  if (!proposal || NON_ASKING_KINDS.includes(proposal.kind)) return false
  if (!ALL_PROPERTIES.includes(proposal.implicated_property)) return false
  if (SPINE_EXCLUDED_STATUSES.includes(proposal.spine_row_status)) return false
  if (!Array.isArray(proposal.coverage_coordinates) || proposal.coverage_coordinates.length === 0) {
    return false
  }
  if (!EXTRA_PROPERTIES.includes(proposal.implicated_property)) return true
  return extraIsImplicated(proposal, context)
}

export function keepProposals(proposals, context = {}) {
  return (proposals || [])
    .filter((proposal) => shouldKeepProposal(proposal, context))
    .map(cloneProposal)
}
