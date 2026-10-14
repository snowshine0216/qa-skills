// skills/qa-browser-test/scripts/lib/defect-detection/defectFingerprint.mjs
// Deterministic defect fingerprint + evidence redaction. Pure; no I/O.
import { createHash } from 'node:crypto'
import { signalKey } from './errorSignal.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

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

// Behavioral identity is deliberately independent of executor wording and evidence paths.
// Scope may be supplied by Stage 8 from frozen authority; callers must not substitute an
// executor claim when authoritative scope is unavailable.
export function computeBehavioralFingerprint(candidate, authoritativeScope) {
  const basis = canonicalLeanJson({
    expected_behavior: candidate?.expected_behavior ?? '',
    observed_behavior: candidate?.observed_behavior ?? '',
    oracle: candidate?.oracle ?? null,
    scope: authoritativeScope ?? null,
  })
  return createHash('sha256').update(basis).digest('hex')
}

// The redaction rules moved to lib/redaction.mjs so lib/ persistence paths (notably
// strategy-test's stale_findings_review.json) can share the ONE implementation instead of
// importing across the lib/ -> skills/ boundary or growing a second, weaker copy.
// Re-exported here so every existing `defectFingerprint.mjs` import site is unchanged.
export { redactEvidence, redactEvidenceObject } from '../../../../../lib/redaction.mjs'
