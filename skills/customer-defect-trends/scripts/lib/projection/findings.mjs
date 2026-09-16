import { adaptLegacyFindings } from '../investigation/findingsEnvelope.mjs'

const notCollected = Object.freeze({ availability: 'not-collected', digests: [] })

const artifactOf = (artifact) => (
  artifact != null && typeof artifact === 'object' ? artifact : notCollected
)

function assertMechanismIdentities(envelope) {
  const isMissing = envelope.caseMechanisms.some(
    (row) => row?.caseKey == null && row?.familyId == null,
  )
  if (isMissing) throw new Error('mechanism-identity-required')
  return envelope
}

export function projectFindings({ artifact } = {}) {
  const envelope = assertMechanismIdentities(adaptLegacyFindings(artifactOf(artifact)))
  return {
    sourceObservations: envelope.sourceObservations,
    findings: envelope.associations,
    caseMechanisms: envelope.caseMechanisms,
    claimReadiness: envelope.readiness,
  }
}
