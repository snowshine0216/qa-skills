export const INGEST_CODES = Object.freeze({
  SCHEMA_MISMATCH: 'SCHEMA_MISMATCH',
  MISSING_PACKET_SHA256: 'MISSING_PACKET_SHA256',
  DIGEST_MISMATCH: 'DIGEST_MISMATCH',
  TAMPERED: 'TAMPERED',
  EXTRA_ROW_WITH_CHOICE: 'EXTRA_ROW_WITH_CHOICE',
  WRONG_ROUND: 'WRONG_ROUND',
  CONCURRENT_INGEST: 'CONCURRENT_INGEST',
  AMBIGUOUS_UNUSED_ROUNDS: 'AMBIGUOUS_UNUSED_ROUNDS',
  PROVENANCE_MISMATCH: 'PROVENANCE_MISMATCH',
  CANONICAL_ONLY: 'CANONICAL_ONLY',
  MISSING_OUTSTANDING: 'MISSING_OUTSTANDING',
  CORRUPT_DECISIONS: 'CORRUPT_DECISIONS',
})

export function clarificationIngestError(code, message, extras = {}) {
  const error = new Error(message)
  error.name = 'ClarificationIngestError'
  error.code = code
  for (const [key, value] of Object.entries(extras)) error[key] = value
  return error
}
