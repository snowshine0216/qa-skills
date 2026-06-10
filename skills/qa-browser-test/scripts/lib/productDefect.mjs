// skills/qa-browser-test/scripts/lib/productDefect.mjs
// Product-defect record schema + validator (spec §6.6). Pure; no I/O.

export const SEVERITIES = Object.freeze(['critical', 'high', 'medium', 'low'])
export const TRIAGE_STATES = Object.freeze(['new', 'confirmed', 'duplicate', 'filed', 'dismissed'])

const REQUIRED_FIELDS = Object.freeze([
  'detected_at', 'scenario_id', 'severity', 'title',
  'fingerprint', 'source', 'observed', 'expected', 'evidence',
])

function fail(field, reason) {
  const err = new Error(`invalid product defect: ${field} ${reason}`)
  err.code = 'INVALID_PRODUCT_DEFECT'
  err.field = field
  return err
}

export function validateProductDefect(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  for (const field of REQUIRED_FIELDS) {
    const value = input[field]
    const empty = value == null
      || (typeof value === 'string' && value.trim() === '')
    if (empty) throw fail(field, 'is required')
  }
  if (!SEVERITIES.includes(input.severity)) {
    throw fail('severity', `must be one of ${SEVERITIES.join(', ')}`)
  }
  const triage = input.triage_state ?? 'new'
  if (!TRIAGE_STATES.includes(triage)) {
    throw fail('triage_state', `must be one of ${TRIAGE_STATES.join(', ')}`)
  }
  return { ...input, triage_state: triage }
}
