const HEX = /^[a-f0-9]{64}$/
const METHODS = new Set(['checked-content-equivalence', 'ancestry-plus-absence-of-relevant-change'])

const listed = (value) => (Array.isArray(value) ? value : [])

function relevantTo(identities, { tested, complaint }) {
  const tokens = [
    tested?.component,
    tested?.version,
    complaint?.behavior,
    complaint?.surface,
    complaint?.configuration,
  ].filter(Boolean).map((value) => String(value).toLowerCase())
  return identities.some((identity) => {
    const lower = String(identity).toLowerCase()
    return tokens.some((token) => lower === token || lower.startsWith(`${token.toLowerCase()}/`) || lower.includes(token.toLowerCase()))
  })
}

export function validateArtifactEquivalence(equivalence, { tested, delivered, complaint } = {}) {
  if (equivalence == null) return { status: 'unknown', reason: 'equivalence-proof-missing', evidenceIds: [] }
  const identities = listed(equivalence.relevantIdentities ?? equivalence.relevantPaths)
  const evidenceIds = listed(equivalence.evidenceIds)
  const proof = Boolean(
    METHODS.has(equivalence.method)
    && HEX.test(String(equivalence.evidenceDigest ?? ''))
    && evidenceIds.length > 0
    && identities.length > 0
    && equivalence.testedDigest
    && equivalence.deliveredDigest,
  )
  if (equivalence.equivalent === true && !proof) {
    return { status: 'unknown', reason: 'equivalence-proof-missing', evidenceIds }
  }
  if (!proof) return { status: 'unknown', reason: 'equivalence-proof-missing', evidenceIds }
  if (tested?.digest && equivalence.testedDigest !== tested.digest) {
    return { status: 'unknown', reason: 'equivalence-identity-mismatch', evidenceIds }
  }
  if (delivered?.digest && equivalence.deliveredDigest !== delivered.digest) {
    return { status: 'unknown', reason: 'equivalence-identity-mismatch', evidenceIds }
  }
  if (!relevantTo(identities, { tested, complaint })) {
    return { status: 'unknown', reason: 'unrelated-component', evidenceIds }
  }
  return { status: 'applicable_equivalent', reason: equivalence.method, evidenceIds }
}
