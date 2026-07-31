// Item 002 (ADR 0020): the taxonomy-axis completeness leg of the v2 spine
// contract — split out of spineCompletenessContract.mjs (which remains the
// composition root, delegating taxonomyErrors into validateSpineV2). Every
// function here is pure (no I/O, no mutation).
import { TAXONOMY_AXES } from './coverageSpine.mjs'
import { isSpineValueEntry, malformedSpineValueMessage, normalizeValue, spineValueString } from './spineValueNormalizers.mjs'

// spec §4 (also CONTEXT.md "Spine" entry, sidecar disposition enum) is the
// vocabulary authority: dispositions are kebab-case (`out-of-scope`, not
// `out_of_scope`). Exact keys only — no dual acceptance of alternate casings.
export const TAXONOMY_DISPOSITION_VALUES = ['covered', 'not-applicable', 'deferred']

// Pure: heading<->axis-id join normalizer — normalizeValue + strip a single
// trailing plural "s" so "Data types" joins TAXONOMY_AXES id "data-type".
function normalizeHeading(s) {
  return normalizeValue(s).replace(/s$/, '')
}

// Pure: split a taxonomy value cell on comma / slash / parens so
// "Library (Report / Document)" yields discrete "library", "report", "document"
// tokens (RD-Q2: platform-leg is covered by platform_matrix token segments).
function splitTaxonomyValues(cell) {
  return String(cell ?? '').split(/[,()/]+/).map(normalizeValue).filter(Boolean)
}

// Pure: parse the "## Axes and their MicroStrategy values" markdown table into
// { <axis-id>: [normalized values...] } for every axis id. Each axis MUST join
// exactly one row by normalized heading — 0 or >1 -> throw (RD-Q3 fail-loud: an
// incompatible heading rename fails the run instead of silently under-covering).
export function parseTaxonomyAxisValues(referenceText, axes = TAXONOMY_AXES) {
  const rows = String(referenceText ?? '')
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .map((l) => l.split('|').map((c) => c.trim()).filter(Boolean))
    .filter((cells) => cells.length >= 2)
  return Object.fromEntries(axes.map((axis) => [axis, resolveAxisValues(axis, rows)]))
}

function resolveAxisValues(axis, rows) {
  const matches = rows.filter((r) => normalizeHeading(r[0]) === normalizeHeading(axis))
  if (matches.length !== 1) {
    throw new Error(
      `TAXONOMY_AXIS_UNRESOLVED: axis "${axis}" matched ${matches.length} rows in ` +
      `interrogation-taxonomy.md (expected exactly 1) — a heading rename must keep the normalized-heading join intact`,
    )
  }
  return splitTaxonomyValues(matches[0][1])
}

// Pure: the DIMENSION value pool — normalized union of every
// dimensions[].values entry. Used for every axis (RD-Q2, corrected by
// ship-blocked fix round 1 P0-B: this pool no longer includes platform_matrix
// token segments — see buildPlatformLegPool below). Entries are bare strings
// (legacy) OR value-metadata objects (coverageSpine.mjs, Task 4B) — unwrap via
// spineValueString before normalizing, else normalizeValue's internal
// String(entry) stringifies every rich object to the same "objectobject",
// collapsing all of them into one bogus pool member.
export function buildValuePool(spine) {
  const dims = Array.isArray(spine?.dimensions) ? spine.dimensions : []
  const values = dims.flatMap((dimension) => (Array.isArray(dimension?.values) ? dimension.values.map((entry, index) => {
    if (!isSpineValueEntry(entry)) {
      throw new Error(`MALFORMED_SPINE_VALUE: ${malformedSpineValueMessage(dimension.id, index)}`)
    }
    return normalizeValue(spineValueString(entry))
  }) : []))
  return new Set(values.filter(Boolean))
}

// Pure (RD-Q2, corrected by ship-blocked fix round 1 P0-B): the platform-leg-
// ONLY value pool — normalized "-"-split segments of platform_matrix[].token.
// Platform legs live in platform_matrix (not dimensions), so these segments
// cover the `platform-leg` axis exclusively; they must never leak into any
// other axis's coverage (a bare {token:'Library-Metric'} must not vacuously
// credit `object-type`, whose real values include normalized "metric").
export function buildPlatformLegPool(spine) {
  const matrix = Array.isArray(spine?.platform_matrix) ? spine.platform_matrix : []
  const tokenSegments = matrix.flatMap((e) => String(e?.token ?? '').split('-'))
  return new Set(tokenSegments.map(normalizeValue).filter(Boolean))
}

// Pure: per-axis mechanical coverage — an axis is covered when its taxonomy value
// set intersects the spine value pool (both already normalized). The
// platform-leg pool is folded in ONLY for the `platform-leg` axis (P0-B); every
// other axis is covered by dimension values alone. Returns { <axis>: boolean }
// for every axis present in taxonomyAxisValues.
export function computeAxisCoverage(spine, taxonomyAxisValues) {
  const dimPool = buildValuePool(spine)
  const platformPool = buildPlatformLegPool(spine)
  const axisValues = taxonomyAxisValues || {}
  return Object.fromEntries(
    Object.keys(axisValues).map((axis) => {
      const pool = axis === 'platform-leg' ? new Set([...dimPool, ...platformPool]) : dimPool
      return [axis, (axisValues[axis] || []).some((v) => pool.has(v))]
    }),
  )
}

// Pure: per-axis completeness errors (criteria 1-4) — every taxonomy_dispositions
// row must be well-formed (criterion 1/4), and every TAXONOMY_AXES id must be
// either mechanically covered (computeAxisCoverage) or explicitly disposed
// with a reason (criterion 2). Called from spineCompletenessContract.mjs's
// validateSpineV2.
export function taxonomyErrors(spine, context) {
  const rows = spine.taxonomy_dispositions
  if (rows !== undefined && !Array.isArray(rows)) return ['taxonomy_dispositions must be an array']
  const dispRows = Array.isArray(rows) ? rows : []
  const errors = dispRows.flatMap((row) => taxonomyRowErrors(row, spine))
  const coverage = computeAxisCoverage(spine, context.taxonomyAxisValues)
  const disposedAxes = new Set(
    dispRows
      .filter((r) => r && r.disposition && r.disposition !== 'covered' && r.reason)
      .map((r) => normalizeHeading(r.axis)),
  )
  for (const axis of TAXONOMY_AXES) {
    if (coverage[axis] || disposedAxes.has(normalizeHeading(axis))) continue
    errors.push(`taxonomy axis "${axis}" is neither mechanically covered nor disposed (add a covering dimension value or a taxonomy_dispositions row)`)
  }
  return errors
}

function taxonomyRowErrors(row, spine) {
  if (!row || typeof row !== 'object') return ['taxonomy_dispositions row is not an object']
  const errors = []
  const label = row.axis ?? '(no axis)'
  if (!TAXONOMY_DISPOSITION_VALUES.includes(row.disposition)) {
    errors.push(`taxonomy_dispositions row "${label}" has invalid disposition "${row.disposition}" (allowed: ${TAXONOMY_DISPOSITION_VALUES.join('|')})`)
    return errors
  }
  if (row.disposition === 'covered') {
    const dimIds = new Set((Array.isArray(spine.dimensions) ? spine.dimensions : []).map((d) => normalizeHeading(d?.id)).filter(Boolean))
    if (!(Array.isArray(row.dimensions) ? row.dimensions : []).some((id) => dimIds.has(normalizeHeading(id)))) {
      errors.push(`taxonomy_dispositions row "${label}" is disposition:covered but names no existing spine dimension id`)
    }
  } else if (!row.reason) {
    errors.push(`taxonomy_dispositions row "${label}" (disposition ${row.disposition}) is missing a reason`)
  }
  return errors
}
