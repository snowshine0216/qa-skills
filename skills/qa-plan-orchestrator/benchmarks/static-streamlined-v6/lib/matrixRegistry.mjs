import { createHash } from 'node:crypto'

export const MATRIX_REGISTRY_SHA256 = 'caf21a30f2be4bef6743d82a8ca7f21dbfd84f25fda5cf2fadb20f9120c0615d'

const REQUIRED_IDS = Object.freeze([
  'model-state-transition', 'deployment-family', 'history-list-compatibility', 'exact-version-boundary',
  'locale-ui-state', 'biweb-saved-variant', 'empty-list-lifecycle', 'documentation-reconciliation', 'owner-bound-release-gate',
])

const stableJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}
const hasAnchors = (value) => Array.isArray(value) && value.length > 0
const coordinateId = (registryId, values) => `${registryId}:${stableJson(values)}`
const cloneAnchors = (anchors) => anchors.map((anchor) => ({ ...anchor }))
const sourceGap = (row, gap) => ({ registry_id: row.id, expansion_mode: row.expansion_mode, ...gap })
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

export function validateRegistryBytes(bytes) {
  return sha256(bytes) === MATRIX_REGISTRY_SHA256 ? [] : ['matrix registry digest does not match the pinned contract']
}

export async function sourceEvidenceFromSnapshot(snapshot, readSource) {
  const files = await Promise.all((snapshot.files ?? []).map(async ({ path, family }) => [path, Object.freeze({ family, bytes: await readSource(path) })]))
  return Object.freeze(Object.fromEntries(files))
}

function cartesianValues(requiredValues) {
  return Object.entries(requiredValues).reduce(
    (rows, [key, values]) => rows.flatMap((row) => values.map((value) => ({ ...row, [key]: value }))),
    [{}],
  )
}

function expandedRow(row) {
  if (row.blocking_source_gaps?.length > 0) return []
  if (row.expansion_mode === 'declared_tuples') return row.required_tuples.map(({ source_anchors, ...values }) => ({ values, source_anchors }))
  if (row.expansion_mode === 'cartesian') return cartesianValues(row.required_values).map((values) => ({ values, source_anchors: row.source_anchors }))
  if (row.expansion_mode === 'paired_boundary') return row.boundaries.flatMap(({ value, source_anchors }) => row.required_values.position.map((position) => ({ values: { boundary: value, position }, source_anchors })))
  if (row.expansion_mode === 'locale_ui_state') {
    const values = row.required_values
    const normal = cartesianValues({ surface: values.surface, shipped_locale: values.shipped_locale, ui_state: values.ui_state }).map((entry) => ({ values: entry, source_anchors: row.source_anchors }))
    const fallback = values.fallback_pairs.flatMap(({ from_locale, fallback_locale, source_anchors }) => cartesianValues({ surface: values.surface, from_locale: [from_locale], fallback_locale: [fallback_locale], ui_state: values.ui_state }).map((entry) => ({ values: entry, source_anchors })))
    return [...normal, ...fallback]
  }
  if (row.expansion_mode === 'ordered_sequence') return [{ values: { lifecycle: [...row.required_values.lifecycle] }, source_anchors: row.source_anchors }]
  throw new Error(`unsupported expansion mode: ${row.expansion_mode}`)
}

function anchorViolations(row, anchors, sourceEvidence, label) {
  if (!hasAnchors(anchors)) return [`${row.id} has an unanchored ${label}`]
  return anchors.flatMap((anchor) => {
    if (!row.allowed_source_families.includes(anchor.family)) return [`${row.id} source anchor family is not allowed`]
    const source = sourceEvidence?.[anchor.path]
    if (!source || source.family !== anchor.family) return [`${row.id} source anchor path is not in the frozen allowed family`]
    if (typeof anchor.locator !== 'string' || !anchor.locator || !source.bytes.includes(anchor.locator)) return [`${row.id} source anchor locator is not present in frozen source bytes`]
    return []
  })
}

export function validateRegistry(registry, sourceEvidence) {
  const violations = []
  if (!sourceEvidence) violations.push('source evidence is required')
  if (registry?.matrix_registry_version !== 1) violations.push('matrix registry version must be 1')
  const rows = registry?.rows ?? []
  if (JSON.stringify(rows.map((row) => row.id)) !== JSON.stringify(REQUIRED_IDS)) violations.push('registry rows must match the approved inventory order')
  for (const row of rows) {
    if (row.source_gap_is_blocking !== true) violations.push(`${row.id} must make source gaps blocking`)
    if (!Array.isArray(row.allowed_source_families) || row.allowed_source_families.length === 0) violations.push(`${row.id} has no allowed source families`)
    for (const gap of row.blocking_source_gaps ?? []) violations.push(...anchorViolations(row, gap.source_anchors, sourceEvidence, 'blocking source gap'))
    if (row.blocking_source_gaps?.length > 0) continue
    if (row.expansion_mode === 'declared_tuples') {
      for (const tuple of row.required_tuples ?? []) violations.push(...anchorViolations(row, tuple.source_anchors, sourceEvidence, 'required tuple'))
    } else if (row.expansion_mode === 'paired_boundary') {
      for (const boundary of row.boundaries ?? []) violations.push(...anchorViolations(row, boundary.source_anchors, sourceEvidence, 'boundary'))
    } else if (row.expansion_mode === 'locale_ui_state') {
      violations.push(...anchorViolations(row, row.source_anchors, sourceEvidence, 'required value'))
      for (const pair of row.required_values?.fallback_pairs ?? []) violations.push(...anchorViolations(row, pair.source_anchors, sourceEvidence, 'fallback pair'))
    } else {
      violations.push(...anchorViolations(row, row.source_anchors, sourceEvidence, 'required value'))
    }
  }
  return violations
}

export function expandRegistry(registry, sourceEvidence) {
  const violations = validateRegistry(registry, sourceEvidence)
  if (violations.length > 0) throw new Error(violations.join('; '))
  const coordinates = registry.rows.flatMap((row) => expandedRow(row).map(({ values, source_anchors }) => ({
    coordinate_id: coordinateId(row.id, values), registry_id: row.id, expansion_mode: row.expansion_mode,
    values, source_anchors: cloneAnchors(source_anchors),
  }))).sort((left, right) => (left.coordinate_id < right.coordinate_id ? -1 : left.coordinate_id > right.coordinate_id ? 1 : 0))
  const blocking_source_gaps = registry.rows.flatMap((row) => (row.blocking_source_gaps ?? []).map((gap) => sourceGap(row, gap)))
  return Object.freeze({ matrix_registry_version: registry.matrix_registry_version, coordinates: Object.freeze(coordinates), blocking_source_gaps: Object.freeze(blocking_source_gaps) })
}

export function validateMatrixInventory(registry, inventory, sourceEvidence) {
  const violations = [...validateRegistry(registry, sourceEvidence)]
  if (violations.length > 0) return violations
  const expected = expandRegistry(registry, sourceEvidence)
  if (inventory?.matrix_registry_version !== expected.matrix_registry_version) violations.push('matrix_inventory_version')
  const actual = inventory?.coordinates ?? []
  const ids = actual.map((coordinate) => coordinate.coordinate_id)
  const expectedIds = expected.coordinates.map((coordinate) => coordinate.coordinate_id)
  if (new Set(ids).size !== ids.length) violations.push('matrix_coordinate_duplicate')
  if (expectedIds.some((id) => !ids.includes(id))) violations.push('matrix_coordinate_missing')
  if (ids.some((id) => !expectedIds.includes(id))) violations.push('matrix_coordinate_extra')
  if (JSON.stringify(ids) !== JSON.stringify(expectedIds)) violations.push('matrix_coordinate_order')
  if (stableJson(inventory) !== stableJson(expected)) violations.push('matrix_coordinate_mismatch')
  if (expected.blocking_source_gaps.length > 0) violations.push('source_gap')
  return violations
}
