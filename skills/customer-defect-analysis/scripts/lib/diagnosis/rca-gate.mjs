import { issueIdentityOf, isEnhancement } from '../intake/issue-identity.mjs'
import { validateRuntimeEvidence } from './runtime-evidence.mjs'
import { validateReproductionEquivalence } from '../reproduction/complaint-equivalence.mjs'

function hasArtifact(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export function decideDiagnosis({ mode, inhouseStatus, runtimeEvidence, reproductionEquivalence, issue, issueIdentity }) {
  if (isEnhancement(issueIdentityOf(issue) ?? issueIdentity)) return { start: false, mode: 'not-started' }
  const confirmed = mode === 'reproduce-and-diagnose'
    && inhouseStatus === 'reproduced-confirmed'
    && validateRuntimeEvidence(runtimeEvidence ?? {}).valid
    && hasArtifact(runtimeEvidence.networkArtifact)
    && hasArtifact(runtimeEvidence.consoleArtifact)
    && validateReproductionEquivalence(reproductionEquivalence).valid
    && reproductionEquivalence.outcome === 'equivalent'
  return confirmed
    ? { start: true, mode: 'diagnosis-only' }
    : { start: false, mode: 'not-started' }
}
