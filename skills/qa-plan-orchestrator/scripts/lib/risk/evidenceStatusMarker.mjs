// Fix round 1, Finding 2: pure parser for the machine-readable `Evidence-Status: <status>`
// marker line the github phase-1 artifact contract (promptDrafting/
// phase1ArtifactRequirements.mjs) requires the evidence agent to emit. Evidence-state
// reconciliation (evidenceStateArtifactIO.mjs) uses this instead of re-parsing prose to
// classify what a completed exact-key search actually found.
import { EVIDENCE_STATES } from './evidenceStateContract.mjs'

const MARKER_PATTERN = /^Evidence-Status:\s*(\S+)\s*$/m
const VALID_STATUSES = new Set(Object.values(EVIDENCE_STATES))

// Returns one of the four contract states, or null when no marker line is present or its
// value is not a recognized state — never fabricates a status the artifact did not claim.
export function parseEvidenceStatusMarker(artifactText) {
  const match = MARKER_PATTERN.exec(String(artifactText || ''))
  const value = match ? match[1].trim() : null
  return value && VALID_STATUSES.has(value) ? value : null
}
