function hasQuotedCitation(proposal) {
  return (proposal?.evidence_refs || []).some((ref) => (
    typeof ref?.locator === 'string' && ref.locator.trim()
    && typeof ref?.quote === 'string' && ref.quote.trim()
  ))
}

function comparisonIsImplicated({ featureType, legacyReference } = {}) {
  return featureType === 'parity-port' || Boolean(legacyReference)
}

export function extraIsImplicated(proposal, context = {}) {
  if (proposal?.implicated_property === 'comparison' && comparisonIsImplicated(context)) {
    return true
  }
  return proposal?.implication_citation === true && hasQuotedCitation(proposal)
}
