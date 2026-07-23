// Advisory-claims scanner (fix A4) — classifies cached, un-backed manifest-entry fields
// for REPORTING only (never gating). Split from componentReadiness.mjs, which owns the
// verification-record schema and status derivation.
import { validateComponentRecord } from './componentReadiness.mjs'

const ADVISORY_REASON = 'no_live_evidence'

function claim(field, value) {
  return { field, value, reason: ADVISORY_REASON }
}

function isBlank(value) {
  return typeof value !== 'string' || value.trim().length === 0
}

// Cached fields with no live-evidence backing: identity refs, scale claims, file paths.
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

// Pure: fields a valid 'ready' or 'failed' record already backs — a failed record is
// live evidence of a contradiction, just as ready is affirmation, so both remove a
// field from the advisory list. Unwraps `c.verification ?? c` (commit-time wrapper or
// bare record), same as every other consumer of components[].
function verifiedFieldNames(entry) {
  const components = Array.isArray(entry?.components) ? entry.components : []
  return new Set(
    components
      .map((c) => c?.verification ?? c)
      .filter((r) => validateComponentRecord(r).ok && (r.status === 'ready' || r.status === 'failed'))
      .map((r) => r.verified_field),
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
