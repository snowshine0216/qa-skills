// Pure: turn a report definition the app already fetched into the inventory `grid` (gridLayout.mjs), so the
// row records what is on the report. Reads two shapes: GET /api/v2/reports/{id} (definition.grid + definition
// .availableObjects) and GET /api/model/reports/{id} (viewTemplate layout + dataSource.dataTemplate objects).
// A zone missing from the definition is left out ("not recorded"). No I/O, no mutation.

import { GRID_UNIT_KINDS } from './gridLayout.mjs'

const METRIC_SUBTYPE_KIND = Object.freeze({ metric_derived: 'derived-metric', derived_metric: 'derived-metric' })
const TYPE_KIND = Object.freeze({
  attribute: 'attribute', metric: 'metric', derived_metric: 'derived-metric', derivedMetric: 'derived-metric',
  custom_group: 'custom-group', customGroup: 'custom-group', consolidation: 'consolidation',
  dimension: 'hierarchy', hierarchy: 'hierarchy', derived_element: 'derived-element', derivedElement: 'derived-element',
})
const AVAILABLE_KIND = Object.freeze({
  attributes: 'attribute', metrics: 'metric', customGroups: 'custom-group', consolidations: 'consolidation',
  hierarchies: 'hierarchy', derivedElements: 'derived-element',
})
const METRICS_CONTAINERS = Object.freeze(['metrics', 'templateMetrics'])
const ZONES = Object.freeze([['page_by', 'pageBy'], ['rows', 'rows'], ['columns', 'columns']])

const isText = (value) => typeof value === 'string' && value.trim() !== ''
const unitsOf = (axis) => (Array.isArray(axis) ? axis : Array.isArray(axis?.units) ? axis.units : [])

export function reportIdOf(definition) {
  return definition?.id ?? definition?.information?.objectId ?? null
}

function kindOf(unit) {
  if (unit.type === 'prompt' || String(unit.subType ?? '').startsWith('prompt_objects')) return 'object-prompt'
  if (METRIC_SUBTYPE_KIND[unit.subType]) return METRIC_SUBTYPE_KIND[unit.subType]
  if (GRID_UNIT_KINDS.includes(unit.type)) return unit.type
  return TYPE_KIND[unit.type] ?? TYPE_KIND[unit.subType] ?? 'other'
}

// A metrics container stands for its elements; every other unit is itself.
const flatten = (units) => units.flatMap((unit) => (METRICS_CONTAINERS.includes(unit.type)
  ? (unit.elements ?? []).map((element) => ({ type: 'metric', ...element }))
  : [unit]))

// A view-template unit may carry only an id; its name and type come from the report's object catalog.
function toUnit(unit, byId) {
  const full = { ...byId.get(unit.id), ...unit }
  return isText(full.name) ? { name: full.name, kind: kindOf(full) } : null
}

function catalogOf(definition) {
  const modelUnits = flatten(unitsOf(definition?.dataSource?.dataTemplate))
  const available = Object.entries(definition?.definition?.availableObjects ?? {})
    .flatMap(([key, list]) => (Array.isArray(list) ? list.map((o) => ({ type: AVAILABLE_KIND[key] ?? key, ...o })) : []))
  return [...modelUnits, ...available]
}

function layoutOf(definition) {
  return definition?.definition?.grid ?? definition?.viewTemplate ?? definition?.template ?? null
}

const indexById = (catalog) => new Map(catalog.filter((unit) => unit.id).map((unit) => [unit.id, unit]))

function reportObjects(catalog, onGrid, byId) {
  const used = new Set(onGrid.map((unit) => unit.name))
  const units = catalog.map((unit) => toUnit(unit, byId)).filter((unit) => unit && !used.has(unit.name))
  return units.filter((unit, index) => units.findIndex((other) => other.name === unit.name) === index)
}

export function gridFromReportDefinition(definition, { recordedAt }) {
  const layout = layoutOf(definition) ?? {}
  const catalog = catalogOf(definition)
  const byId = indexById(catalog)
  const zones = Object.fromEntries(ZONES.filter(([, key]) => key in layout)
    .map(([zone, key]) => [zone, flatten(unitsOf(layout[key])).map((u) => toUnit(u, byId)).filter(Boolean)]))
  const onGrid = Object.values(zones).flat()
  const objects = catalog.length > 0 ? { report_objects: reportObjects(catalog, onGrid, byId) } : {}
  return { ...zones, ...objects, source: 'run', recorded_at: recordedAt }
}
