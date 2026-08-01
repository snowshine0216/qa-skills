// Pure resolution of classifier-declared scenario dependencies. Exact scenario
// titles are the join key; typed prerequisite rows remain in their source
// family and are never reclassified as strategy objects.
const trimmed = (value) => String(value ?? '').trim()
const keyOf = (row) => `${trimmed(row?.kind)}:${trimmed(row?.name)}`
const publicRef = (row) => ({ name: trimmed(row?.name), kind: trimmed(row?.kind) })

function availablePrerequisites(rows) {
  return new Map((Array.isArray(rows) ? rows : [])
    .filter((row) => trimmed(row?.name) && trimmed(row?.kind))
    .map((row) => [keyOf(row), row]))
}

function derivedByScenario(rows) {
  const index = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!trimmed(row?.name) || !trimmed(row?.kind)) continue
    for (const title of Array.isArray(row?.scenarios) ? row.scenarios : []) {
      const key = trimmed(title)
      if (!key) continue
      index.set(key, [...(index.get(key) ?? []), publicRef(row)])
    }
  }
  return index
}

function explicitByScenario(rows) {
  return (Array.isArray(rows) ? rows : []).reduce((index, row) => {
    const title = trimmed(row?.scenario)
    const matches = title ? [...(index.get(title) ?? []), row] : []
    return title ? new Map(index).set(title, matches) : index
  }, new Map())
}

const uniqueRefs = (refs) => [...new Map(refs.map((row) => [keyOf(row), publicRef(row)])).values()]
  .sort((a, b) => keyOf(a).localeCompare(keyOf(b)))

function explicitBinding(row, available) {
  const refs = uniqueRefs(Array.isArray(row?.prerequisites) ? row.prerequisites : [])
  if (row?.status === 'none_required' && refs.length === 0) {
    return { status: 'none_required', prerequisites: [], reason: 'classifier explicitly declared no prerequisites' }
  }
  const resolved = refs.filter((ref) => available.has(keyOf(ref)))
  if (row?.status === 'bound' && refs.length > 0 && resolved.length === refs.length) {
    return { status: 'bound', prerequisites: resolved, reason: 'typed prerequisite references resolve for every scenario' }
  }
  return { status: 'unbound', prerequisites: resolved, reason: 'classifier dependency disposition is missing or unresolved' }
}

export function indexScenarioDependencies({
  prerequisites = [],
  scenarioDependencies = [],
  fixturesRequired = null,
  dependencyClassification = 'not_requested',
} = {}) {
  const available = availablePrerequisites(prerequisites)
  const derived = derivedByScenario(prerequisites)
  const explicit = explicitByScenario(scenarioDependencies)
  return (title) => {
    if (dependencyClassification === 'failed') {
      return { status: 'unbound', prerequisites: [], reason: 'dependency classification failed; stale manifest bindings are ignored' }
    }
    const key = trimmed(title)
    const dispositions = explicit.get(key) ?? []
    if (dispositions.length > 1) {
      return { status: 'unbound', prerequisites: [], reason: 'multiple classifier dependency dispositions are ambiguous' }
    }
    if (dispositions.length === 1) return explicitBinding(dispositions[0], available)
    const refs = uniqueRefs(derived.get(key) ?? [])
    if (refs.length > 0) {
      return { status: 'bound', prerequisites: refs, reason: 'typed prerequisite references resolve for every scenario' }
    }
    if (fixturesRequired === false && dependencyClassification === 'not_requested') {
      return { status: 'none_required', prerequisites: [], reason: 'plan explicitly declares no additional fixtures required' }
    }
    return { status: 'unbound', prerequisites: [], reason: 'no typed prerequisite or explicit none_required disposition resolves' }
  }
}

export function combineScenarioDependencies(bindings) {
  const rows = Array.isArray(bindings) ? bindings : []
  const prerequisites = uniqueRefs(rows.flatMap((row) => row?.prerequisites ?? []))
  if (rows.length > 0 && rows.every((row) => row?.status === 'none_required')) {
    return { status: 'none_required', prerequisites: [], reason: 'every scenario explicitly requires no prerequisites' }
  }
  if (rows.length > 0 && rows.every((row) => row?.status === 'bound')) {
    return { status: 'bound', prerequisites, reason: 'typed prerequisite references resolve for every scenario' }
  }
  return { status: 'unbound', prerequisites, reason: 'at least one scenario lacks a resolved dependency disposition' }
}
