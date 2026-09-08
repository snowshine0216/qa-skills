import {
  baseLedger as cdaBaseLedger,
  provenRegressionLedger as cdaProvenRegressionLedger,
} from '../../../../../customer-defect-analysis/scripts/test/causation/fixtures.mjs'

const freezeValue = (value) => {
  if (Array.isArray(value)) return Object.freeze(value.map((item) => freezeValue(item)))
  if (value && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, freezeValue(child)]),
    ))
  }
  return value
}

const omitIntroducingCounterfactual = (candidates) =>
  (candidates ?? []).map((candidate) => {
    if (candidate?.role !== 'introducing') return { ...candidate }
    const { counterfactualEvidence: _omitted, ...rest } = candidate
    return rest
  })

export const COMPLAINT_SCOPE = Object.freeze({
  familyId: 'fam-width',
  complaintId: 'BCIN-1001',
})

export const ARTIFACT_SCOPE = Object.freeze({
  artifactId: 'library-web',
  digest: 'sha256:artifact-aaa',
})

export const PROOF_RULES_VERSION = 'cda-proof/v1'

export const EVIDENCE_DIGESTS = Object.freeze(['ev-good', 'ev-bad', 'ev-revert'])

export function freezeLedger(ledger) {
  return freezeValue(ledger)
}

export function baseLedger(overrides = {}) {
  return freezeLedger(cdaBaseLedger(overrides))
}

export function provenRegressionLedger(overrides = {}) {
  return freezeLedger(cdaProvenRegressionLedger(overrides))
}

export function failedCounterfactualLedger(overrides = {}) {
  const { candidateChanges, ...rest } = overrides
  const source = cdaProvenRegressionLedger(rest)
  return freezeLedger({
    ...source,
    candidateChanges: omitIntroducingCounterfactual(candidateChanges ?? source.candidateChanges),
  })
}

export function exposingEnablingLedger(overrides = {}) {
  const source = cdaProvenRegressionLedger()
  const { candidateChanges, ...rest } = overrides
  return freezeLedger(cdaProvenRegressionLedger({
    ...rest,
    candidateChanges: candidateChanges ?? source.candidateChanges.map((candidate) => ({
      ...candidate,
      role: 'exposing-enabling',
    })),
  }))
}

export function unverifiedExposingLedger(overrides = {}) {
  const { candidateChanges, ...rest } = overrides
  return freezeLedger(cdaBaseLedger({
    ...rest,
    candidateChanges: candidateChanges ?? [{
      url: 'https://github.example/pr/11',
      role: 'exposing-enabling',
      evidence: ['analysis/flag-toggle.txt'],
    }],
  }))
}

export function matchingReusePrior(overrides = {}) {
  return freezeValue({
    complaintScope: COMPLAINT_SCOPE,
    artifactScope: ARTIFACT_SCOPE,
    evidenceDigests: EVIDENCE_DIGESTS.slice(0, 2),
    proofRulesVersion: PROOF_RULES_VERSION,
    proofStatus: 'proven',
    createdAt: '2019-03-01T00:00:00.000Z',
    ...overrides,
  })
}

export function matchingReuseInput(overrides = {}) {
  return freezeValue({
    prior: matchingReusePrior(),
    complaintScope: COMPLAINT_SCOPE,
    artifactScope: ARTIFACT_SCOPE,
    currentEvidenceDigests: EVIDENCE_DIGESTS,
    proofRulesVersion: PROOF_RULES_VERSION,
    ...overrides,
  })
}
