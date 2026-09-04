function hasArtifact(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export function decideDiagnosis({ mode, inhouseStatus, runtimeEvidence }) {
  const confirmed = mode === 'reproduce-and-diagnose'
    && inhouseStatus === 'reproduced-confirmed'
    && validateRuntimeEvidence(runtimeEvidence ?? {}).valid
    && hasArtifact(runtimeEvidence.networkArtifact)
    && hasArtifact(runtimeEvidence.consoleArtifact)
  return confirmed
    ? { start: true, mode: 'diagnosis-only' }
    : { start: false, mode: 'not-started' }
}
import { validateRuntimeEvidence } from './runtime-evidence.mjs'
