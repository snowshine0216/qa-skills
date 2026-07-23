// Fix round 1, Finding 2: pure reconciliation of ONE source's evidence_state_<KEY>.json
// entry against its just-landed phase-1 (or --refine re-dispatch) artifact. Phase 0's
// buildEvidenceStateDocument (evidenceStateContract.mjs) only knows tool/auth
// reachability; this is the real content classification once the source-family agent has
// actually searched something, keyed off the machine-readable Evidence-Status marker
// (evidenceStatusMarker.mjs) the github artifact contract requires. I/O (reading the
// artifact, hashing it, loading/writing the document) lives at the caller —
// evidenceStateArtifactIO.mjs.
import { EVIDENCE_STATES } from './evidenceStateContract.mjs'
import { parseEvidenceStatusMarker } from './evidenceStatusMarker.mjs'

// A missing/garbled marker is itself something the agent's own contract required it to
// write and did not — that is an inability to confirm the outcome, never a silent
// legitimately_empty (same precedence rule classifyEvidenceState already enforces for a
// fetch/auth failure).
const MARKER_MISSING_REASON = 'evidence_status_marker_missing_or_invalid'

export function buildReconciledEvidenceEntry({ existingEntry = {}, artifactText, artifactDigest, updateMarker }) {
  const markerStatus = parseEvidenceStatusMarker(artifactText)
  const status = markerStatus || EVIDENCE_STATES.UNAVAILABLE
  const failureReason = status === EVIDENCE_STATES.UNAVAILABLE
    ? (markerStatus ? (existingEntry.failure_reason ?? null) : MARKER_MISSING_REASON)
    : null

  return {
    ...existingEntry,
    status,
    artifact_digest: artifactDigest,
    update_marker: updateMarker,
    failure_reason: failureReason,
  }
}
