// Task 1 (checklist 2, fix A4) — pure component-granular verification schema and
// derivation. Checklist 1 (A1-A3) landed object-level trust; this goes one level
// deeper: an entry can be `created: true` / `status: 'created'` at the OBJECT level
// while still being wrong at the COMPONENT level — the exact failure at
// report-authoring.md:59, where a Stage-5 record claims '86 rows' and locale-bound
// ASCII col-ids that are both dead the moment the report editor is reopened live (the
// grid actually holds 10000 rows; the col-ids are percent-encoded CJK in zh-CN). A
// verification record is the ONLY thing this module treats as authoritative: exact
// component, field, and observed value a subagent captured LIVE, when, and where the
// evidence lives (`evidence_ref`). Every cached top-level entry field — `location`,
// `object_id`, `grid_col_ids`, a row/column count, a bare file path — is advisory-only
// until a verification record backs it; `classifyAdvisoryClaims` names those unbacked
// claims for reporting, never for gating. Pure, no I/O throughout.

const VALID_STATUSES = ['ready', 'failed', 'unverified']
const READY = 'ready'

// Loose but strict-enough ISO-8601 timestamp check: a calendar date, a time with
// seconds, and either a literal 'Z' or a numeric UTC offset — matches the
// `last_attempt_at` / `captured_at` shape already used throughout the real objects
// manifests (e.g. '2026-05-28T01:18:00Z'). Rejects slash-delimited dates
// ('2026/07/23'), bare epoch numbers, invalid calendar dates (2026-02-30),
// invalid hours (24:00:00), and anything Date.parse itself cannot resolve.
const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

function isIsoTimestamp(value) {
  if (typeof value !== 'string' || !ISO_8601_RE.test(value)) return false
  if (Number.isNaN(Date.parse(value))) return false

  // Validate calendar date: reject rolled-over dates like 2026-02-30 or 24:00:00
  // by re-parsing the ISO string and checking that the literal calendar components
  // match (Date.parse coerces 2026-02-30 -> 2026-03-02 and 24:00:00 -> next day 00:00).
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/)
  if (!match) return false

  const [, year, month, day, hour, minute] = match
  const parsed = new Date(value)
  const utcYear = parsed.getUTCFullYear().toString().padStart(4, '0')
  const utcMonth = (parsed.getUTCMonth() + 1).toString().padStart(2, '0')
  const utcDay = parsed.getUTCDate().toString().padStart(2, '0')
  const utcHour = parsed.getUTCHours().toString().padStart(2, '0')
  const utcMin = parsed.getUTCMinutes().toString().padStart(2, '0')

  // For 'Z' suffix, compare directly against UTC components
  // For ±hh:mm offset, convert the literal components to UTC and compare
  if (value.endsWith('Z')) {
    return year === utcYear && month === utcMonth && day === utcDay && hour === utcHour && minute === utcMin
  }

  // Handle ±hh:mm offset: extract offset, adjust input components to UTC, compare
  const offsetMatch = value.match(/([+-])(\d{2}):(\d{2})$/)
  if (offsetMatch) {
    const [, sign, offsetHour, offsetMin] = offsetMatch
    const offsetMinutes = parseInt(offsetHour, 10) * 60 + parseInt(offsetMin, 10)
    const direction = sign === '-' ? 1 : -1 // Negate because offset is the difference from UTC
    let inputDate = new Date(`${year}-${month}-${day}T${hour}:${minute}:${match[6]}Z`)
    inputDate.setUTCMinutes(inputDate.getUTCMinutes() + direction * offsetMinutes)
    const adjYear = inputDate.getUTCFullYear().toString().padStart(4, '0')
    const adjMonth = (inputDate.getUTCMonth() + 1).toString().padStart(2, '0')
    const adjDay = inputDate.getUTCDate().toString().padStart(2, '0')
    const adjHour = inputDate.getUTCHours().toString().padStart(2, '0')
    const adjMin = inputDate.getUTCMinutes().toString().padStart(2, '0')
    return adjYear === utcYear && adjMonth === utcMonth && adjDay === utcDay && adjHour === utcHour && adjMin === utcMin
  }

  return false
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
 * Pure: structural validation of one component verification record
 * `{ component_id, verified_field, observed_value, verified_at, status, evidence_ref }`.
 * Returns `{ ok: true }` or `{ ok: false, errors: [{ field, code, message }] }` — never
 * throws, so a caller can validate a whole `entry.components[]` array in one pass and
 * report every violation, not just the first (same `{ ok, ...findings }` reporting
 * shape as coverage-contract/coverageValidator.mjs's `validateProjection`).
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

// Pure: a component record counts as authoritative "ready" evidence only when it is
// BOTH structurally valid AND status === 'ready' — an unvalidated or malformed record
// (bad timestamp, missing evidence_ref, etc.) can never satisfy readiness no matter what
// its `status` field claims.
function isReadyComponent(record) {
  return record?.status === READY && validateComponentRecord(record).ok
}

/**
 * Pure: derive an object-level status from its component verification records.
 * - every component ready     -> 'created'
 * - some but not all ready    -> 'partial'
 * - no component ready, at least one verified+failed -> 'failed' (no reason)
 * - no component ready, all validated components are unverified -> 'failed' with reason 'NO_COMPONENTS_VERIFIED'
 *   (distinguishable from genuinely-failed via reason)
 * - empty or absent array     -> 'failed', with a reason — a component-aware result
 *   must verify at least one component, so "no components at all" is a distinct claim
 *   from "components exist but none passed".
 *
 * Note: 'unverified' components never count as ready (unverified is not verified).
 */
export function deriveObjectStatus(components) {
  const list = Array.isArray(components) ? components : []
  if (list.length === 0) {
    return { status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' }
  }

  const readyCount = list.filter(isReadyComponent).length
  if (readyCount === list.length) return { status: 'created' }
  if (readyCount > 0) return { status: 'partial' }

  // No ready components; check if any validated component is failed
  const validatedComponents = list.filter((c) => validateComponentRecord(c).ok)
  const hasAnyValidatedFailed = validatedComponents.some((c) => c.status === 'failed')
  if (hasAnyValidatedFailed) {
    // At least one genuine failure exists
    return { status: 'failed' }
  }

  // No ready, no failures; if all validated are unverified, signal that
  const hasAnyValidatedUnverified = validatedComponents.some((c) => c.status === 'unverified')
  if (hasAnyValidatedUnverified) {
    return { status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' }
  }

  // All components are malformed/invalid
  return { status: 'failed' }
}

/**
 * Pure: is ONE named component ready, strictly over `entry.components[]` authoritative
 * records? Never consults `entry.created`, `entry.location`, `entry.status`, or any
 * other cached/top-level field — those are exactly the advisory claims
 * `classifyAdvisoryClaims` below reports on, never a readiness source.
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

// Cached scalar/reference fields real manifests carry that name a location or identity
// without any structured live-evidence backing (legacy.json's `location`, e.g.
// '/MicroStrategyLibrary/app/.../14F2...' — a REST-resolved path cached at creation
// time, never reconfirmed at read time).
const CACHED_REFERENCE_FIELDS = ['location', 'object_id', 'grid_col_ids']

// Cached numeric claims about grid/table scale — the exact "86 rows" vs. 10000-live-rows
// failure class documented at report-authoring.md:59.
const CACHED_COUNT_FIELDS = ['row_count', 'rows']

// Fields that only assert a FILE PATH exists, never that its content was read back live
// (`result_path` points at a per-object result.json) — presence of the path is not
// evidence of what the file currently says. Note: top-level `screenshot` is not used;
// only `errors[].screenshot` is supported (via scanFileClaims).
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

// Pure: names of the fields a valid component verification record (status 'ready' or
// 'failed') already backs — a field the object HAS live evidence for (even if negative)
// is no longer merely an advisory cache claim. A failed record shows live evidence of
// a contradiction, just as a ready record shows affirmation.
function verifiedFieldNames(entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  return new Set(
    components
      .filter((c) => validateComponentRecord(c).ok && (c.status === 'ready' || c.status === 'failed'))
      .map((c) => c.verified_field),
  )
}

/**
 * Pure: classify every cached, un-backed claim on a manifest entry for REPORTING only
 * (never for gating — `componentReady`/`deriveObjectStatus` above never call this).
 * Scans both the well-known top-level cache fields (`location`, `object_id`,
 * `grid_col_ids`, `row_count`/`rows`, `result_path`) and the free-text-adjacent
 * `errors[].screenshot` path real legacy.json entries carry. A field already backed by
 * a valid component verification record with status 'ready' or 'failed' (matching
 * `verified_field` name) is excluded — it now has live evidence (affirmation or
 * contradiction) and is no longer merely advisory.
 */
export function classifyAdvisoryClaims(entry) {
  if (!entry || typeof entry !== 'object') return []
  const verified = verifiedFieldNames(entry)
  const claims = [
    ...scanReferenceClaims(entry),
    ...scanCountClaims(entry),
    ...scanFileClaims(entry),
  ]
  return claims.filter((c) => !verified.has(c.field))
}
