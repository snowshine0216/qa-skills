// coverageRoundLedger.mjs — atomic two-slot coverage round ledger (design §5.4 "Coverage-round ledger").
//
// No filesystem I/O in this module. A round starts — and permanently consumes one of exactly two
// slots, even if it later aborts — when `appendRound` is called with a freshly opened row; callers
// are responsible for writing the validated repair context and appending this row atomically, before
// any coverage-author dispatch. `closeRound` is the only legal way to transition an open row to
// `scored` or `aborted`. Infrastructure retries that reuse a byte-identical open row for the same
// round are no-ops rather than a rejected second row.

const TOP_KEYS = ['schema_version', 'feature_id', 'max_rounds', 'rounds']
const ROW_KEYS = [
  'round', 'kind', 'status',
  'context_path', 'context_sha256',
  'telemetry_path', 'telemetry_sha256',
  'started_at', 'finished_at',
  'score_bundle_path', 'score_bundle_sha256',
]
const KIND_BY_ROUND = { 1: 'source-expansion', 2: 'telemetry-repair' }
const STATUSES = new Set(['open', 'scored', 'aborted'])
const SHA256_RE = /^[0-9a-f]{64}$/

/** Thrown by `appendRound`/`closeRound` on any illegal state transition. Carries the full error list. */
export class LedgerError extends Error {
  constructor(errors) {
    super(errors.join('; '))
    this.name = 'LedgerError'
    this.errors = errors
  }
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value, keys) {
  return isPlainObject(value) && Object.keys(value).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k))
}

function isSha256(value) {
  return typeof value === 'string' && SHA256_RE.test(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

function validateStatusFields(row, label, errors) {
  if (row.status === 'open') {
    if (row.finished_at !== null || row.score_bundle_path !== null || row.score_bundle_sha256 !== null) {
      errors.push(`${label}: open rows must have null finished_at/score_bundle fields`)
    }
  } else if (row.status === 'scored') {
    if (!isNonEmptyString(row.finished_at)) errors.push(`${label}.finished_at: required when scored`)
    if (!isNonEmptyString(row.score_bundle_path)) errors.push(`${label}.score_bundle_path: required when scored`)
    if (!isSha256(row.score_bundle_sha256)) errors.push(`${label}.score_bundle_sha256: required valid digest when scored`)
  } else if (row.status === 'aborted') {
    if (!isNonEmptyString(row.finished_at)) errors.push(`${label}.finished_at: required when aborted`)
    if (row.score_bundle_path !== null || row.score_bundle_sha256 !== null) {
      errors.push(`${label}: aborted rows must have null score_bundle fields`)
    }
  }
}

function validateRow(row, index, errors) {
  const label = `rounds[${index}]`
  if (!hasExactKeys(row, ROW_KEYS)) {
    errors.push(`${label}: must have exactly keys ${ROW_KEYS.join(', ')}`)
    return
  }
  const expectedRound = index + 1
  if (row.round !== expectedRound) errors.push(`${label}.round: must be ${expectedRound} (contiguous from 1)`)
  if (row.kind !== KIND_BY_ROUND[expectedRound]) errors.push(`${label}.kind: must be ${KIND_BY_ROUND[expectedRound]}`)
  if (!STATUSES.has(row.status)) errors.push(`${label}.status: must be open, scored, or aborted`)
  if (!isNonEmptyString(row.context_path)) errors.push(`${label}.context_path: must be a non-empty string`)
  if (!isSha256(row.context_sha256)) errors.push(`${label}.context_sha256: must be a lowercase SHA-256 hex digest`)
  if (!isNonEmptyString(row.started_at)) errors.push(`${label}.started_at: must be a non-empty string`)

  if (expectedRound === 1) {
    if (row.telemetry_path !== null || row.telemetry_sha256 !== null) errors.push(`${label}: telemetry fields must be null for round 1`)
  } else {
    if (!isNonEmptyString(row.telemetry_path)) errors.push(`${label}.telemetry_path: required for round 2 (prior score's sanitized telemetry)`)
    if (!isSha256(row.telemetry_sha256)) errors.push(`${label}.telemetry_sha256: required valid digest for round 2`)
  }

  validateStatusFields(row, label, errors)
}

/**
 * Validate a coverage-round ledger (design §5.4). Pure: never throws, never mutates `ledger`.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateLedger(ledger) {
  if (!hasExactKeys(ledger, TOP_KEYS)) {
    return { valid: false, errors: [`ledger: must have exactly keys ${TOP_KEYS.join(', ')}`] }
  }

  const errors = []
  if (ledger.schema_version !== 1) errors.push('schema_version: must equal 1')
  if (!isNonEmptyString(ledger.feature_id)) errors.push('feature_id: must be a non-empty string')
  if (ledger.max_rounds !== 2) errors.push('max_rounds: must equal 2')

  if (!Array.isArray(ledger.rounds)) {
    errors.push('rounds: must be an array')
  } else {
    if (ledger.rounds.length > 2) errors.push('rounds: must not exceed max_rounds (2)')
    ledger.rounds.forEach((row, index) => validateRow(row, index, errors))
    const openIndex = ledger.rounds.findIndex((r) => isPlainObject(r) && r.status === 'open')
    if (openIndex !== -1 && openIndex !== ledger.rounds.length - 1) errors.push('rounds: an open round must be the last row')
  }

  return { valid: errors.length === 0, errors }
}

/** True when `round` may legally be opened next on this ledger (contiguous, no open row, slots remain). */
export function canOpenRound(ledger, round) {
  const { valid } = validateLedger(ledger)
  if (!valid) return false
  if (ledger.rounds.length >= ledger.max_rounds) return false
  if (round !== ledger.rounds.length + 1) return false
  if (ledger.rounds.some((r) => r.status === 'open')) return false
  return true
}

// Identity fields only — deliberately excludes started_at/finished_at/score fields.
// The CLI stamps started_at from the wall clock on every invocation (scripts/coverageRepair.mjs),
// so a legitimate byte-identical infrastructure retry of the same `open` call would otherwise never
// compare equal to the row already on disk. Two rows with the same round number but different
// identity (e.g. a different context_sha256) are still a real conflict and must still throw.
const IDENTITY_KEYS = ['round', 'kind', 'context_path', 'context_sha256', 'telemetry_path', 'telemetry_sha256']

function roundIdentity(row) {
  return IDENTITY_KEYS.map((k) => JSON.stringify(row?.[k])).join('|')
}

/**
 * Atomically append a newly opened round row. An infrastructure retry whose round IDENTITY
 * (round, kind, context_path, context_sha256, telemetry_path, telemetry_sha256) matches the
 * already-open row is a no-op, returning the ledger unchanged, even if started_at/finished_at/score
 * fields differ (see IDENTITY_KEYS comment above). Any other conflict — a different round already
 * open, a third round, a same-round row with different identity, a malformed row — throws LedgerError.
 * Returns a NEW ledger object; never mutates `ledger`.
 */
export function appendRound(ledger, row) {
  const existingOpen = ledger.rounds.find((r) => r.status === 'open')
  if (existingOpen) {
    if (roundIdentity(existingOpen) === roundIdentity(row)) return ledger
    throw new LedgerError([`round ${existingOpen.round} is already open; cannot open round ${row?.round}`])
  }
  if (ledger.rounds.length >= ledger.max_rounds) {
    throw new LedgerError([`max_rounds (${ledger.max_rounds}) already reached; no further round may open`])
  }

  const nextLedger = { ...ledger, rounds: [...ledger.rounds, row] }
  const { valid, errors } = validateLedger(nextLedger)
  if (!valid) throw new LedgerError(errors)
  return nextLedger
}

/**
 * Close an open round as `scored` or `aborted`. Rejects closing a round that does not exist or is
 * not currently open, and rejects context digest drift when `context_sha256` is supplied and differs
 * from the digest recorded when the round was opened. Returns a NEW ledger; never mutates `ledger`.
 */
export function closeRound(ledger, round, { status, finished_at, score_bundle_path = null, score_bundle_sha256 = null, context_sha256 } = {}) {
  const index = ledger.rounds.findIndex((r) => r.round === round)
  if (index === -1) throw new LedgerError([`round ${round} does not exist`])

  const current = ledger.rounds[index]
  if (current.status !== 'open') throw new LedgerError([`round ${round} is not open (status: ${current.status})`])
  if (context_sha256 !== undefined && context_sha256 !== current.context_sha256) {
    throw new LedgerError([`round ${round} context digest drift: expected ${current.context_sha256}, got ${context_sha256}`])
  }

  const closedRow = { ...current, status, finished_at, score_bundle_path, score_bundle_sha256 }
  const nextRounds = ledger.rounds.map((r, i) => (i === index ? closedRow : r))
  const nextLedger = { ...ledger, rounds: nextRounds }
  const { valid, errors } = validateLedger(nextLedger)
  if (!valid) throw new LedgerError(errors)
  return nextLedger
}
