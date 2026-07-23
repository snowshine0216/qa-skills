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
// ('2026/07/23'), bare epoch numbers, and anything Date.parse itself cannot resolve.
const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

function isIsoTimestamp(value) {
  return typeof value === 'string' && ISO_8601_RE.test(value) && !Number.isNaN(Date.parse(value))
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
 * - no component ready        -> 'failed'
 * - some but not all ready    -> 'partial'
 * - empty or absent array     -> 'failed', with a reason — a component-aware result
 *   must verify at least one component, so "no components at all" is a distinct claim
 *   from "components exist but none passed".
 */
export function deriveObjectStatus(components) {
  const list = Array.isArray(components) ? components : []
  if (list.length === 0) {
    return { status: 'failed', reason: 'NO_COMPONENTS_VERIFIED' }
  }

  const readyCount = list.filter(isReadyComponent).length
  if (readyCount === list.length) return { status: 'created' }
  if (readyCount === 0) return { status: 'failed' }
  return { status: 'partial' }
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
// (`result_path` points at a per-object result.json; `errors[].screenshot` points at a
// captured PNG) — presence of the path is not evidence of what the file currently says.
const TOP_LEVEL_FILE_FIELDS = ['result_path', 'screenshot']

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

// Pure: names of the fields a valid 'ready' component verification record already
// backs — a field the object HAS live evidence for is no longer merely an advisory
// cache claim.
function verifiedFieldNames(entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  return new Set(components.filter(isReadyComponent).map((c) => c.verified_field))
}

/**
 * Pure: classify every cached, un-backed claim on a manifest entry for REPORTING only
 * (never for gating — `componentReady`/`deriveObjectStatus` above never call this).
 * Scans both the well-known top-level cache fields (`location`, `object_id`,
 * `grid_col_ids`, `row_count`/`rows`, `result_path`) and the free-text-adjacent
 * `errors[].screenshot` path real legacy.json entries carry. A field already backed by
 * a valid 'ready' component verification record (matching `verified_field` name) is
 * excluded — it now has live evidence and is no longer merely advisory.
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
