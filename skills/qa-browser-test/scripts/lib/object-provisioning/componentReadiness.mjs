// Task 1 (checklist 2, fix A4) — pure component-granular verification schema and
// derivation: an entry can be object-level `created: true` yet wrong at the
// COMPONENT level (report-authoring.md:59 — a Stage-5 record claims '86 rows'
// against a live 10000-row grid). A verification record (component, field,
// observed value, when/where the evidence lives) is the ONLY thing this module
// treats as authoritative; every other cached entry field is advisory-only. Pure.

const VALID_STATUSES = ['ready', 'failed', 'unverified']
const READY = 'ready'

// Loose but strict-enough ISO-8601 timestamp check: calendar date, time with
// seconds, optional fraction, either 'Z' or a numeric UTC offset. Calendar
// validity is checked against the regex capture groups' integer ranges directly —
// NOT via a Date round-trip, which is a tautology for ±hh:mm-offset inputs (both
// sides normalize identically, so e.g. '2026-02-30+08:00' would always be
// wrongly accepted regardless of the comparison logic used).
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

/**
 * Pure: extract component-wrapper status from an entry's components[] array.
 * Maps each component to its underlying verification record (with fallback for
 * bare records), then derives the object-level status. Returns the status string
 * directly (not the full result object with reason field). Handles the common
 * pattern: `deriveObjectStatus(components.map((c) => c?.verification ?? c)).status`.
 */
export function deriveStatusFromComponents(components) {
  return deriveObjectStatus(components.map((c) => c?.verification ?? c)).status
}

/**
 * Pure: is ONE named component ready, strictly over `entry.components[]`? Never
 * consults `entry.created`/`entry.location`/`entry.status` (advisory-only fields).
 */
export function componentReady(entry, componentId) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  const match = components.find((c) => c?.component_id === componentId)
  return match ? isReadyComponent(match) : false
}

const ADVISORY_REASON = 'no_live_evidence'

function claim(field, value) {
  return { field, value, reason: ADVISORY_REASON }
}

// Cached fields real manifests carry with no live-evidence backing: location/identity
// references, numeric grid/table-scale claims ("86 rows" vs. 10000-live-rows), and
// fields asserting a FILE PATH exists (never that its content was read back live).
const CACHED_REFERENCE_FIELDS = ['location', 'object_id', 'grid_col_ids']
const CACHED_COUNT_FIELDS = ['row_count', 'rows']
const TOP_LEVEL_FILE_FIELDS = ['result_path']

function scanReferenceClaims(entry) {
  return CACHED_REFERENCE_FIELDS
    .filter((field) => entry[field] !== undefined && entry[field] !== null)
    .map((field) => claim(field, entry[field]))
}

function scanCountClaims(entry) {
  return CACHED_COUNT_FIELDS
    .filter((field) => typeof entry[field] === 'number')
    .map((field) => claim(field, entry[field]))
}

function scanFileClaims(entry) {
  const topLevel = TOP_LEVEL_FILE_FIELDS
    .filter((field) => !isBlank(entry[field]))
    .map((field) => claim(field, entry[field]))
  const nestedScreenshots = (Array.isArray(entry.errors) ? entry.errors : [])
    .filter((e) => !isBlank(e?.screenshot))
    .map((e) => claim('errors[].screenshot', e.screenshot))
  return [...topLevel, ...nestedScreenshots]
}

// Pure: fields a valid 'ready' or 'failed' record already backs — a failed record
// is live evidence of a contradiction, just as ready is affirmation, so both remove
// a field from the advisory list.
function verifiedFieldNames(entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  return new Set(
    components
      .filter((c) => validateComponentRecord(c).ok && (c.status === 'ready' || c.status === 'failed'))
      .map((c) => c.verified_field),
  )
}

/**
 * Pure: classify every cached, un-backed claim on a manifest entry for REPORTING
 * only (never for gating). A field already backed by a valid 'ready'/'failed'
 * component record (matching `verified_field`) is excluded — it has live evidence.
 */
export function classifyAdvisoryClaims(entry) {
  if (!entry || typeof entry !== 'object') return []
  const verified = verifiedFieldNames(entry)
  const claims = [...scanReferenceClaims(entry), ...scanCountClaims(entry), ...scanFileClaims(entry)]
  return claims.filter((c) => !verified.has(c.field))
}
