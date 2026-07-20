// lib/strategy-test/findingSchema.mjs
import { validateDestinationFragment } from './runnerPaths.mjs'

export const REQUIRED_FINDING_FIELDS = Object.freeze([
  'captured_at',
  'type',
  'surface',
  'proposed_destination',
  'evidence',
  'finding',
  'snippet',
])

// A stale record is a CONTROL record, not durable knowledge: it exists only to name an
// earlier finding whose claim this run has just contradicted. `stale` is deliberately
// absent from DURABLE_TYPES (findingPromotion.mjs), so it is never rendered as a snippet.
// The id reference is mandatory because suppression is by explicit id ONLY — a correction
// that cannot name its target is review material, never a licence to guess at one.
export const STALE_TYPE = 'stale'
export const STALE_REQUIRED_FIELDS = Object.freeze(['supersedes_finding_id'])

function missingField(field) {
  const err = new Error(`missing required field: ${field}`)
  err.code = 'MISSING_REQUIRED_FIELD'
  err.field = field
  return err
}

function trimString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function validateFindingPayload(raw) {
  const payload = raw && typeof raw === 'object' ? raw : {}
  // Start from a shallow copy so unknown fields (finding_id, severity, …) survive.
  const out = { ...payload }
  for (const field of REQUIRED_FINDING_FIELDS) {
    const trimmed = trimString(payload[field])
    if (!trimmed) throw missingField(field)
    out[field] = trimmed
  }
  if (out.type === STALE_TYPE) {
    for (const field of STALE_REQUIRED_FIELDS) {
      const trimmed = trimString(payload[field])
      if (!trimmed) throw missingField(field)
      out[field] = trimmed
    }
  }
  out.proposed_destination = validateDestinationFragment(out.proposed_destination)
  return out
}
