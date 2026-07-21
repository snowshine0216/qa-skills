// skills/qa-browser-test/scripts/lib/defect-detection/defectFingerprint.mjs
// Deterministic defect fingerprint + evidence redaction. Pure; no I/O.
import { createHash } from 'node:crypto'
import { signalKey } from './errorSignal.mjs'

// Stable identity of a defect: source + the signal's canonical key + operation [+ invId].
// Deliberately excludes ts and free-text message wording so re-observation / minor
// wording drift does not fork the fingerprint.
export function computeFingerprint({ source, signal, operation, invId }) {
  const basis = JSON.stringify({
    source: source ?? '',
    signal: signal ? signalKey(signal) : '',
    operation: operation ?? '',
    invId: invId ?? '',
  })
  return createHash('sha1').update(basis).digest('hex')
}

// The redaction rules moved to lib/redaction.mjs so lib/ persistence paths (notably
// strategy-test's stale_findings_review.json) can share the ONE implementation instead of
// importing across the lib/ -> skills/ boundary or growing a second, weaker copy.
// Re-exported here so every existing `defectFingerprint.mjs` import site is unchanged.
export { redactEvidence, redactEvidenceObject } from '../../../../../lib/redaction.mjs'
