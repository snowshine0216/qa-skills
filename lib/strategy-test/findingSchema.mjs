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
  'why',
])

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
  out.proposed_destination = validateDestinationFragment(out.proposed_destination)
  return out
}
