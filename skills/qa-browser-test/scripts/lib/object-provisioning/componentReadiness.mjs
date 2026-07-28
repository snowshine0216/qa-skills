// Task 1 (checklist 2, fix A4) — pure component-granular verification schema and
// derivation: an entry can be object-level `created: true` yet wrong at the
// COMPONENT level (report-authoring.md:59 — a Stage-5 record claims '86 rows'
// against a live 10000-row grid). A verification record (component, field,
// observed value, when/where the evidence lives) is the ONLY thing this module
// treats as authoritative; every other cached entry field is advisory-only. Pure.

const VALID_STATUSES = ['ready', 'failed', 'unverified']
const READY = 'ready'

// ISO-8601 check: calendar validity via the regex captures' integer ranges directly —
// NEVER via a Date round-trip, which is a tautology for ±hh:mm-offset inputs (both
// sides normalize identically, e.g. '2026-02-30+08:00' would always be accepted).
const ISO_8601_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function daysInMonth(year, month) {
  const DAYS_BY_MONTH = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return DAYS_BY_MONTH[month - 1]
}

// Leap seconds (:60) are intentionally rejected — no UTC leap-second table here.
function isIsoTimestamp(value) {
  if (typeof value !== 'string') return false
  const match = value.match(ISO_8601_RE)
  if (!match) return false

  const [, yearStr, monthStr, dayStr, hourStr, minuteStr, secondStr, offsetSign, offsetHourStr, offsetMinStr] = match
  const [year, month, day, hour, minute, second] = [yearStr, monthStr, dayStr, hourStr, minuteStr, secondStr].map(Number)

  if (month < 1 || month > 12) return false
  if (day < 1 || day > daysInMonth(year, month)) return false
  if (hour > 23 || minute > 59 || second > 59) return false
  if (offsetSign === undefined) return true

  return Number(offsetHourStr) <= 23 && Number(offsetMinStr) <= 59
}

function isBlank(value) {
  return typeof value !== 'string' || value.trim().length === 0
}

function requireNonBlank(record, field, errors) {
  if (isBlank(record?.[field])) {
    errors.push({ field, code: 'MISSING_OR_BLANK', message: `${field} is required and must be a non-blank string` })
  }
}

/**
 * Pure: structural validation of one component verification record. Returns
 * `{ ok: true }` or `{ ok: false, errors: [{ field, code, message }] }` — never
 * throws (same `{ ok, ... }` shape as coverage-contract/coverageValidator.mjs).
 */
export function validateComponentRecord(record) {
  const errors = []

  requireNonBlank(record, 'component_id', errors)
  requireNonBlank(record, 'verified_field', errors)

  if (!isIsoTimestamp(record?.verified_at)) {
    errors.push({
      field: 'verified_at',
      code: 'INVALID_TIMESTAMP',
      message: `verified_at must be an ISO-8601 timestamp string, got ${JSON.stringify(record?.verified_at)}`,
    })
  }

  const status = record?.status
  if (!VALID_STATUSES.includes(status)) {
    errors.push({
      field: 'status',
      code: 'UNKNOWN_STATUS',
      message: `status must be one of ${VALID_STATUSES.join(', ')}, got ${JSON.stringify(status)}`,
    })
  }

  if (status === READY || status === 'failed') {
    requireNonBlank(record, 'evidence_ref', errors)
  }

  if (status === READY && record?.observed_value === undefined) {
    errors.push({
      field: 'observed_value',
      code: 'MISSING',
      message: 'observed_value must be present (not undefined) for status "ready"',
    })
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors }
}

// Pure: "ready" evidence requires BOTH valid AND status === 'ready' — malformed records never count.
function isReadyComponent(record) {
  return record?.status === READY && validateComponentRecord(record).ok
}

/**
 * Pure: derive object-level status from component verification records.
 * All ready -> 'created'; some ready -> 'partial'; no ready but a validated
 * 'failed' exists -> 'failed' (no reason); no ready/failed but validated
 * 'unverified' exists, or the array is empty/absent -> 'failed' with reason
 * 'NO_COMPONENTS_VERIFIED' (distinguishes "unverified" from a genuine failure).
 */
export function deriveObjectStatus(components) {
  const list = Array.isArray(components) ? components : []
  if (list.length === 0) {
    return { status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' }
  }

  const readyCount = list.filter(isReadyComponent).length
  if (readyCount === list.length) return { status: 'created' }
  if (readyCount > 0) return { status: 'partial' }

  const validatedComponents = list.filter((c) => validateComponentRecord(c).ok)
  if (validatedComponents.some((c) => c.status === 'failed')) {
    return { status: 'failed' }
  }
  if (validatedComponents.some((c) => c.status === 'unverified')) {
    return { status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' }
  }

  return { status: 'failed' }
}

// Pure: shared derivation over component wrappers ({verification} or bare) → status string.
export function deriveStatusFromComponents(components) {
  return deriveObjectStatus(components.map((c) => c?.verification ?? c)).status
}

/**
 * Pure: is ONE named component ready, strictly over `entry.components[]`? Never
 * consults `entry.created`/`entry.location`/`entry.status` (advisory-only fields).
 * Unwraps `match?.verification ?? match` first — the wrapper alone lacks verified_field/
 * verified_at/evidence_ref (same unwrap hasFailedComponent/deriveStatusFromComponents use).
 */
export function componentReady(entry, componentId) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  const match = components.find((c) => c?.component_id === componentId)
  return match ? isReadyComponent(match?.verification ?? match) : false
}

// Pure: the single "is this object a retry candidate" predicate (Task 6) — shared by
// objectPendingSelection.mjs's isPendingObject and the prompt builders. Unwraps `c.verification ?? c`
// (wrapper or bare record); only a STRUCTURALLY VALID 'failed' record counts, so a
// hand-built fixture can't masquerade as a real retry candidate.
export function hasFailedComponent(entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  return components.some((c) => {
    const record = c?.verification ?? c
    return record?.status === 'failed' && validateComponentRecord(record).ok
  })
}

// Pure: the component_id[] of every STRUCTURALLY VALID `ready` component on an entry —
// checklist 2 / Task 7 (release), shared by the inventory-sync hook's per-ready-component
// capability recording for a `partial` object. Unwraps `c.verification ?? c`, same as every
// other consumer of components[]; a malformed or off-enum record never counts, so a hand-built
// fixture can't masquerade as a verified capability.
export function readyComponentIds(entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  return components
    .filter((c) => isReadyComponent(c?.verification ?? c))
    .map((c) => c?.component_id)
    .filter(Boolean)
}

// Advisory-claims scanning lives in advisoryClaims.mjs (split for module-size budget).
export { classifyAdvisoryClaims } from './advisoryClaims.mjs'
