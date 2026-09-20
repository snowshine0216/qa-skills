function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
}

const canonical = (value) => JSON.stringify(stable(value))

function sorted(values) {
  return values.map(canonical).sort()
}

export function exactSourceRefs(actual, expected) {
  const left = sorted(actual ?? [])
  const right = sorted(expected ?? [])
  return left.length > 0 && canonical(left) === canonical(right)
}

function evidenceRef(ref) {
  return { sha256: ref?.sha256, locator: ref?.locator, quote: ref?.quote }
}

function evidenceMatches(actual, expected) {
  return canonical(sorted((actual ?? []).map(evidenceRef)))
    === canonical(sorted((expected ?? []).map(evidenceRef)))
}

function expectedCoordinates(obligation) {
  const declared = obligation.coverage_coordinates ?? []
  const surfaces = (obligation.required_client_journey?.surfaces ?? []).map((surface) => {
    const split = String(surface).lastIndexOf('/')
    return { kind: 'platform', token: surface.slice(0, split), mode: surface.slice(split + 1) }
  })
  const pending = declared.length === 0 ? [{ kind: 'spine_pending', obligation_id: obligation.obligation_id }] : []
  return [...new Map([...declared, ...surfaces, ...pending].map((row) => [canonical(row), row])).values()]
}

function claimMatches(subject, obligation) {
  if (subject?.spine_obligation_id !== obligation.obligation_id) return false
  if (typeof subject?.claim_key !== 'string' || !subject.claim_key) return false
  return !obligation.claim_key || subject.claim_key === obligation.claim_key
}

export function clarificationSubjectMatches(subject, obligation) {
  const property = obligation.implicated_property ?? 'applicability'
  return Boolean(subject && claimMatches(subject, obligation)
    && subject.implicated_property === property
    && exactSourceRefs(subject.spine_source_refs, obligation.source_refs)
    && evidenceMatches(subject.evidence_refs, obligation.source_refs)
    && canonical(subject.required_client_journey ?? null) === canonical(obligation.required_client_journey ?? null)
    && canonical(sorted(subject.coverage_coordinates ?? [])) === canonical(sorted(expectedCoordinates(obligation))))
}
