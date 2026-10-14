import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const present = (value) => typeof value === 'string' && value.trim() !== ''
const fingerprint = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const executionAuthorityValid = (authority) => present(authority?.run_id)
  && present(authority?.charter_id) && Number.isInteger(authority?.generation)
  && authority.generation > 0 && fingerprint(authority?.source_fingerprint)

const evidenceProjection = (row, authority) => ({
  run_id: authority?.run_id ?? null,
  charter_id: authority?.charter_id ?? null,
  generation: authority?.generation ?? null,
  source_fingerprint: authority?.source_fingerprint ?? null,
  status: row?.status,
  metric: row?.metric ?? null,
  result: row?.result ?? null,
  passed: row?.passed ?? null,
  action_id: row?.action_id ?? null,
  eliminated_alternative_ids: row?.eliminated_alternative_ids ?? [],
  evidence_refs: row?.evidence_refs ?? [],
})

export const explorationObservationDigest = (row, authority) => sha256Bytes(
  canonicalLeanJson(evidenceProjection(row, authority)),
)

export const observationOutcomeIdentity = (row) => sha256Bytes(canonicalLeanJson({
  status: row?.status, metric: row?.metric ?? null, result: row?.result ?? null,
}))

export function trustedDecisionEvidence(observation, history, admittedDigests, authority) {
  const trusted = new Set((admittedDigests ?? []).filter((value) => (
    typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
  )))
  const isTrusted = (row) => executionAuthorityValid(authority) && observationHasEvidence(row)
    && trusted.has(explorationObservationDigest(row, authority))
  return {
    currentTrusted: isTrusted(observation),
    trustedHistory: (history ?? []).filter(isTrusted),
    isTrusted,
  }
}

export const observationHasEvidence = (row) => Array.isArray(row?.evidence_refs)
  && row.evidence_refs.length > 0 && row.evidence_refs.every(present)
