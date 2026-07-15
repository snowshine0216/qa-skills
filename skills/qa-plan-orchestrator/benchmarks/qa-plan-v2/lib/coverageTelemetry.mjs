// coverageTelemetry.mjs — allowlisted, deterministic-lane-only coverage telemetry (design §5.4 round-2 schema).
//
// No filesystem I/O in this module. Nothing here reads goldens, score bundles, or judge output —
// callers inject the source-backed spine dimension-id set and the raw per-leaf deterministic data.
// The schema is fixed and exact: schema_version, feature_id, two digests, categories[], unmapped.
// Any label, value, example, evidence, judge-derived count, or free-form field is rejected.

const TOP_KEYS = ['schema_version', 'feature_id', 'source_spine_sha256', 'source_score_sha256', 'categories', 'unmapped']
const CATEGORY_KEYS = ['dimension_id', 'total_count', 'deterministic_covered_count', 'unresolved_count']
const UNMAPPED_KEYS = ['total_count', 'deterministic_covered_count', 'unresolved_count']
const SHA256_RE = /^[0-9a-f]{64}$/

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value, keys) {
  return isPlainObject(value) && Object.keys(value).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(value, k))
}

function isSha256(value) {
  return typeof value === 'string' && SHA256_RE.test(value)
}

function isNonNegInt(value) {
  return Number.isInteger(value) && value >= 0
}

function validateCountRow(row, keys, label, errors) {
  if (!hasExactKeys(row, keys)) {
    errors.push(`${label}: must have exactly keys ${keys.join(', ')}`)
    return
  }
  for (const key of keys) {
    if (key === 'dimension_id') continue
    if (!isNonNegInt(row[key])) errors.push(`${label}.${key}: must be a non-negative integer`)
  }
  const { total_count, deterministic_covered_count, unresolved_count } = row
  if (isNonNegInt(total_count) && isNonNegInt(deterministic_covered_count) && isNonNegInt(unresolved_count)) {
    if (deterministic_covered_count + unresolved_count !== total_count) {
      errors.push(`${label}: deterministic_covered_count + unresolved_count must equal total_count`)
    }
  }
}

function validateCategories(categories, spineDimensionIds, errors) {
  const spineIds = new Set(spineDimensionIds ?? [])
  const seenIds = new Set()
  if (!Array.isArray(categories)) {
    errors.push('categories: must be an array')
    return
  }
  categories.forEach((row, index) => {
    const label = `categories[${index}]`
    validateCountRow(row, CATEGORY_KEYS, label, errors)
    if (!isPlainObject(row) || typeof row.dimension_id !== 'string') {
      if (isPlainObject(row)) errors.push(`${label}.dimension_id: must be a string`)
      return
    }
    if (!spineIds.has(row.dimension_id)) errors.push(`${label}.dimension_id: not a source-backed spine dimension id: ${row.dimension_id}`)
    if (seenIds.has(row.dimension_id)) errors.push(`${label}.dimension_id: duplicate dimension id: ${row.dimension_id}`)
    seenIds.add(row.dimension_id)
  })
}

/**
 * Validate allowlisted coverage telemetry (design §5.4 round-2 schema).
 * Pure: never throws, never mutates `obj`, accumulates every error it finds.
 *
 * @param {object} obj
 * @param {object} opts
 * @param {string[]|Set<string>} opts.spineDimensionIds  Exact dimension ids loaded from the source-backed spine.
 * @param {number} [opts.expectedTotalCount]  When provided, categories+unmapped total_count must sum to it.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateTelemetry(obj, { spineDimensionIds, expectedTotalCount } = {}) {
  if (!hasExactKeys(obj, TOP_KEYS)) {
    return { valid: false, errors: [`telemetry: must have exactly keys ${TOP_KEYS.join(', ')}`] }
  }

  const errors = []
  if (obj.schema_version !== 1) errors.push(`schema_version: must equal 1, got ${JSON.stringify(obj.schema_version)}`)
  if (typeof obj.feature_id !== 'string' || obj.feature_id.length === 0) errors.push('feature_id: must be a non-empty string')
  if (!isSha256(obj.source_spine_sha256)) errors.push('source_spine_sha256: must be a lowercase SHA-256 hex digest')
  if (!isSha256(obj.source_score_sha256)) errors.push('source_score_sha256: must be a lowercase SHA-256 hex digest')

  validateCategories(obj.categories, spineDimensionIds, errors)
  validateCountRow(obj.unmapped, UNMAPPED_KEYS, 'unmapped', errors)

  if (errors.length === 0 && expectedTotalCount !== undefined) {
    const sum = obj.categories.reduce((acc, row) => acc + row.total_count, 0) + obj.unmapped.total_count
    if (sum !== expectedTotalCount) {
      errors.push(`totals: categories + unmapped total_count (${sum}) must reconcile with expectedTotalCount (${expectedTotalCount})`)
    }
  }

  return { valid: errors.length === 0, errors }
}

/**
 * Sanitize raw per-leaf deterministic data into the allowlisted telemetry schema. Deterministic-lane-only:
 * only `dimension_id` and `deterministic_covered` are ever read from each leaf record — any label, value,
 * example, evidence, or judge-derived field present on the input is silently ignored, never emitted.
 * Leaves whose dimension_id is absent or not an exact source-backed spine id fall into `unmapped` only.
 * Pure and deterministic: output category order is sorted by dimension_id regardless of input order.
 *
 * @param {Array<{dimension_id?: string, deterministic_covered?: boolean}>} perLeafDeterministicData
 * @param {object} opts
 * @param {string[]|Set<string>} opts.spineDimensionIds
 * @param {string} opts.feature_id
 * @param {string} opts.source_spine_sha256
 * @param {string} opts.source_score_sha256
 * @returns {object} telemetry object matching the schema above
 */
export function sanitizeToTelemetry(perLeafDeterministicData, { spineDimensionIds, feature_id, source_spine_sha256, source_score_sha256 }) {
  const spineIds = new Set(spineDimensionIds ?? [])
  const byDimension = new Map()
  let unmapped = { total: 0, covered: 0, unresolved: 0 }

  for (const leaf of perLeafDeterministicData ?? []) {
    const dimensionId = leaf?.dimension_id
    const covered = leaf?.deterministic_covered === true
    if (typeof dimensionId === 'string' && spineIds.has(dimensionId)) {
      const row = byDimension.get(dimensionId) ?? { total: 0, covered: 0, unresolved: 0 }
      row.total += 1
      covered ? (row.covered += 1) : (row.unresolved += 1)
      byDimension.set(dimensionId, row)
    } else {
      unmapped = { total: unmapped.total + 1, covered: unmapped.covered + (covered ? 1 : 0), unresolved: unmapped.unresolved + (covered ? 0 : 1) }
    }
  }

  const categories = [...byDimension.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([dimension_id, row]) => ({
      dimension_id,
      total_count: row.total,
      deterministic_covered_count: row.covered,
      unresolved_count: row.unresolved,
    }))

  return {
    schema_version: 1,
    feature_id,
    source_spine_sha256,
    source_score_sha256,
    categories,
    unmapped: { total_count: unmapped.total, deterministic_covered_count: unmapped.covered, unresolved_count: unmapped.unresolved },
  }
}
