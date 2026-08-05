const REQUIRED_IDS = Object.freeze([
  'model-state-transition', 'deployment-family', 'history-list-compatibility', 'exact-version-boundary',
  'locale-ui-state', 'biweb-saved-variant', 'empty-list-lifecycle', 'documentation-reconciliation', 'owner-bound-release-gate',
])

const stableJson = (value) => JSON.stringify(value, Object.keys(value).sort())
const hasAnchors = (value) => Array.isArray(value) && value.length > 0
const coordinateId = (registryId, values) => `${registryId}:${stableJson(values)}`
const cloneAnchors = (anchors) => anchors.map((anchor) => ({ ...anchor }))

function cartesianValues(requiredValues) {
  return Object.entries(requiredValues).reduce(
    (rows, [key, values]) => rows.flatMap((row) => values.map((value) => ({ ...row, [key]: value }))),
    [{}],
  )
}

function declaredTuples(row) {
  return row.required_tuples.map(({ source_anchors, ...values }) => ({ values, source_anchors }))
}

function pairedBoundaries(row) {
  return row.boundaries.flatMap(({ value, source_anchors }) => row.required_values.position.map((position) => ({
    values: { boundary: value, position }, source_anchors,
  })))
}

function localeUiStates(row) {
  const values = row.required_values
  const normal = cartesianValues({ surface: values.surface, shipped_locale: values.shipped_locale, ui_state: values.ui_state })
    .map((entry) => ({ values: entry, source_anchors: row.source_anchors }))
  const fallback = values.fallback_pairs.flatMap(({ from_locale, fallback_locale, source_anchors }) => cartesianValues({
    surface: values.surface, from_locale: [from_locale], fallback_locale: [fallback_locale], ui_state: values.ui_state,
  }).map((entry) => ({ values: entry, source_anchors })))
  return [...normal, ...fallback]
}

function orderedSequence(row) {
  return [{ values: { lifecycle: [...row.required_values.lifecycle] }, source_anchors: row.source_anchors }]
}

function expandedRow(row) {
  if (row.expansion_mode === 'declared_tuples') return declaredTuples(row)
  if (row.expansion_mode === 'cartesian') return cartesianValues(row.required_values).map((values) => ({ values, source_anchors: row.source_anchors }))
  if (row.expansion_mode === 'paired_boundary') return pairedBoundaries(row)
  if (row.expansion_mode === 'locale_ui_state') return localeUiStates(row)
  if (row.expansion_mode === 'ordered_sequence') return orderedSequence(row)
  throw new Error(`unsupported expansion mode: ${row.expansion_mode}`)
}

export function validateRegistry(registry) {
  const violations = []
  if (registry?.matrix_registry_version !== 1) violations.push('matrix registry version must be 1')
  const rows = registry?.rows ?? []
  if (JSON.stringify(rows.map((row) => row.id)) !== JSON.stringify(REQUIRED_IDS)) violations.push('registry rows must match the approved inventory order')
  for (const row of rows) {
    if (row.source_gap_is_blocking !== true) violations.push(`${row.id} must make source gaps blocking`)
    if (!Array.isArray(row.allowed_source_families) || row.allowed_source_families.length === 0) violations.push(`${row.id} has no allowed source families`)
    if (row.expansion_mode === 'declared_tuples') {
      for (const tuple of row.required_tuples ?? []) if (!hasAnchors(tuple.source_anchors)) violations.push(`${row.id} has an unanchored required tuple`)
    } else if (row.expansion_mode === 'paired_boundary') {
      for (const boundary of row.boundaries ?? []) if (!hasAnchors(boundary.source_anchors)) violations.push(`${row.id} has an unanchored boundary`)
    } else if (row.expansion_mode === 'locale_ui_state') {
      if (!hasAnchors(row.source_anchors)) violations.push(`${row.id} has an unanchored required value`)
      for (const pair of row.required_values?.fallback_pairs ?? []) if (!hasAnchors(pair.source_anchors)) violations.push(`${row.id} has an unanchored fallback pair`)
    } else if (!hasAnchors(row.source_anchors)) {
      violations.push(`${row.id} has an unanchored required value`)
    }
  }
  return violations
}

export function expandRegistry(registry) {
  const violations = validateRegistry(registry)
  if (violations.length > 0) throw new Error(violations.join('; '))
  const coordinates = registry.rows.flatMap((row) => expandedRow(row).map(({ values, source_anchors }) => ({
    coordinate_id: coordinateId(row.id, values), registry_id: row.id, expansion_mode: row.expansion_mode,
    values, source_anchors: cloneAnchors(source_anchors),
  }))).sort((left, right) => (left.coordinate_id < right.coordinate_id ? -1 : left.coordinate_id > right.coordinate_id ? 1 : 0))
  return Object.freeze({ matrix_registry_version: registry.matrix_registry_version, coordinates: Object.freeze(coordinates) })
}

export function validateMatrixInventory(registry, inventory) {
  const violations = [...validateRegistry(registry)]
  if (violations.length > 0) return violations
  const expected = expandRegistry(registry).coordinates
  const actual = inventory?.coordinates ?? []
  const ids = actual.map((coordinate) => coordinate.coordinate_id)
  if (new Set(ids).size !== ids.length) violations.push('matrix_coordinate_duplicate')
  const expectedIds = expected.map((coordinate) => coordinate.coordinate_id)
  const actualIds = new Set(ids)
  if (expectedIds.some((id) => !actualIds.has(id))) violations.push('matrix_coordinate_missing')
  if (ids.some((id) => !expectedIds.includes(id))) violations.push('matrix_coordinate_extra')
  if (JSON.stringify(ids) !== JSON.stringify(expectedIds)) violations.push('matrix_coordinate_order')
  for (const coordinate of actual) if (!hasAnchors(coordinate.source_anchors)) violations.push('source_gap')
  return violations
}
