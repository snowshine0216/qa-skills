// Pure structured proof contract for a verified value collapse.
export const COLLAPSE_SUPPORTS = Object.freeze(['shared-path', 'common-oracle'])

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0

export function hasGroundedCollapseMechanism(evidence, resolves) {
  const ids = evidence?.evidence_ids ?? []
  const mechanism = evidence?.mechanism
  return COLLAPSE_SUPPORTS.includes(evidence?.supports)
    && Array.isArray(ids)
    && Boolean(mechanism)
    && mechanism.kind === evidence.supports
    && isFilled(mechanism.evidence_id)
    && ids.includes(mechanism.evidence_id)
    && resolves(mechanism.evidence_id)
    && isFilled(mechanism.locator)
    && isFilled(mechanism.quote)
    && typeof resolves.mechanismMatches === 'function'
    && resolves.mechanismMatches(mechanism)
}

export function collapseMechanismErrors(entry, evidenceIds, label) {
  const mechanism = entry?.collapse_mechanism
  const structured = COLLAPSE_SUPPORTS.includes(entry?.collapse_supports)
    && mechanism?.kind === entry.collapse_supports
    && evidenceIds.includes(mechanism.evidence_id)
    && isFilled(mechanism.locator)
    && isFilled(mechanism.quote)
  return structured
    ? []
    : [`${label} "${entry.value}": verified collapse needs a structured collapse_mechanism with matching kind, evidence_id, locator, and quote`]
}
