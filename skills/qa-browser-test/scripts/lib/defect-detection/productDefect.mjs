// skills/qa-browser-test/scripts/lib/defect-detection/productDefect.mjs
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

  // Optional-field type guards (B6 — §6.6): validate only when present.
  if ('inv_id' in input && input.inv_id !== undefined) {
    if (typeof input.inv_id !== 'string') throw fail('inv_id', 'must be a string')
  }
  if ('lane' in input && input.lane !== undefined) {
    if (typeof input.lane !== 'string') throw fail('lane', 'must be a string')
  }
  if ('generation' in input && input.generation !== undefined) {
    if (!Number.isInteger(input.generation)) throw fail('generation', 'must be an integer')
  }
  if ('confidence' in input && input.confidence !== undefined) {
    if (typeof input.confidence !== 'number' || input.confidence < 0 || input.confidence > 1) {
      throw fail('confidence', 'must be a number in [0,1]')
    }
  }
  if ('intermittent' in input && input.intermittent !== undefined) {
    const t = typeof input.intermittent
    if (t !== 'boolean' && (t !== 'object' || input.intermittent === null || Array.isArray(input.intermittent))) {
      throw fail('intermittent', 'must be a boolean or object')
    }
  }
  if ('redaction_applied' in input && input.redaction_applied !== undefined) {
    if (typeof input.redaction_applied !== 'boolean') throw fail('redaction_applied', 'must be a boolean')
  }

  return { ...input, triage_state: triage }
}
