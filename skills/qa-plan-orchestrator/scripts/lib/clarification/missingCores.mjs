import { EXECUTABLE_CORE } from './closedClaims.mjs'
import { classifyGroup } from './evidence.mjs'
import { identityFromProposal } from './identity.mjs'

function coreClosed(claim, property) {
  return (claim.properties || []).some((row) => (
    row.implicated_property === property && row.closure_kind && row.closure_kind !== 'vacated'
  ))
}

function identityFields(claim) {
  return {
    coverage_coordinates: (claim.coverage_coordinates || []).map((entry) => ({ ...entry })),
    trigger_ref_hashes: [...(claim.trigger_ref_hashes || [])],
    affected_property: claim.affected_property ?? null,
  }
}

function missingCoreProposal(claim, property) {
  return {
    kind: 'requirement_gap',
    implicated_property: property,
    ...identityFields(claim),
    evidence_refs: [],
    proposed_closing_values: [],
    implication_citation: false,
  }
}

export function missingCoreProposals(claims) {
  return (claims || []).flatMap((claim) => {
    if (!claim.unresolved || claim.covering_kind !== 'executable') return []
    return EXECUTABLE_CORE
      .filter((property) => !coreClosed(claim, property))
      .map((property) => missingCoreProposal(claim, property))
  })
}

export function sourceClosedCoreProposals(proposals) {
  return (proposals || []).filter((row) => classifyGroup(row).kind === 'closed')
}

export function concatByQuestionIdentity(existing, incoming, featureId) {
  const seen = new Set(
    (existing || []).map((row) => identityFromProposal(row, featureId).question_id),
  )
  const extra = []
  for (const row of incoming || []) {
    const questionId = identityFromProposal(row, featureId).question_id
    if (seen.has(questionId)) continue
    seen.add(questionId)
    extra.push(row)
  }
  return [...(existing || []), ...extra]
}

export function proposalsWithMissingCores(proposals, claims, featureId) {
  return concatByQuestionIdentity(proposals, missingCoreProposals(claims), featureId)
}
