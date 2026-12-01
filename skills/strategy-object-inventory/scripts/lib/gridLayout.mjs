// Pure: the optional `grid` field of an inventory object — what sits on page-by, rows and columns, and what is
// only in Report Objects — so a consumer can tell whether a report fits a case without opening it. No I/O.
// An absent zone means "not recorded", never "empty"; an empty array means the zone is recorded as empty.

export const GRID_ZONES = Object.freeze(['page_by', 'rows', 'columns', 'report_objects'])
export const GRID_UNIT_KINDS = Object.freeze([
  'attribute', 'metric', 'derived-metric', 'custom-group', 'consolidation', 'hierarchy',
  'object-prompt', 'derived-element', 'other',
])
const ON_GRID_ZONES = Object.freeze(['page_by', 'rows', 'columns'])
const META_KEYS = Object.freeze(['subtotals', 'source', 'recorded_at'])

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = (value) => typeof value === 'string' && value.trim() !== ''

function unitProblems(unit, path) {
  if (!isPlainObject(unit)) return [`${path} must be an object`]
  const named = isText(unit.name) || (Array.isArray(unit.members) && unit.members.length > 0 && unit.members.every(isText))
  return [
    ...(GRID_UNIT_KINDS.includes(unit.kind) ? [] : [`${path}.kind must be one of ${GRID_UNIT_KINDS.join(', ')}`]),
    ...(named ? [] : [`${path} needs a name or a non-empty members list`]),
  ]
}

function zoneProblems(grid, zone) {
  if (!(zone in grid)) return []
  if (!Array.isArray(grid[zone])) return [`grid.${zone} must be an array`]
  return grid[zone].flatMap((unit, index) => unitProblems(unit, `grid.${zone}[${index}]`))
}

function metaProblems(grid) {
  return [
    ...('subtotals' in grid && typeof grid.subtotals !== 'boolean' ? ['grid.subtotals must be a boolean'] : []),
    ...('source' in grid && !isText(grid.source) ? ['grid.source must be a non-empty string'] : []),
    ...('recorded_at' in grid && !isText(grid.recorded_at) ? ['grid.recorded_at must be a non-empty string'] : []),
  ]
}

export function gridProblems(grid) {
  if (!isPlainObject(grid)) return ['grid must be an object']
  const unknown = Object.keys(grid).filter((key) => !GRID_ZONES.includes(key) && !META_KEYS.includes(key))
  return [
    ...unknown.map((key) => `grid has unknown key ${key}`),
    ...GRID_ZONES.flatMap((zone) => zoneProblems(grid, zone)),
    ...metaProblems(grid),
  ]
}

const unitsOf = (grid, zones) => (isPlainObject(grid) ? zones.flatMap((zone) => (Array.isArray(grid[zone]) ? grid[zone] : [])) : [])

export function gridSearchTerms(grid) {
  return unitsOf(grid, GRID_ZONES).flatMap((unit) => [unit.name, ...(unit.members ?? []), unit.kind].filter(isText))
}

export function hasGridKind(grid, kind) {
  return unitsOf(grid, ON_GRID_ZONES).some((unit) => unit.kind === kind)
}
