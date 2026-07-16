// Pure: typed authoring->consumption dependencies (ADR 0024 decision 7 / plan D3/D7).
// `requires_artifact` is the default edge — satisfied by an `artifact_ready` event even
// when a later authoring value assertion fails (Task 7 owns the runtime eligibility
// check; this module only owns the graph shape and its acyclicity).
//
// `manifestUnits` (camelCase — an internal producer/consumer shape, not persisted JSON):
// { unitId, sourceScenarioId, mode, kind } for every execution unit in the manifest.
// Only `kind: 'browser'` units participate — unsupported units are never dispatched, so
// they can never be a dependency endpoint.

// Pure: throws when `edges` (each `{from, to}`) contains a cycle. A plain DFS with a
// "currently on this path" set catches back-edges; local mutable Sets/Maps are an
// algorithm detail, not an argument mutation.
export function assertAcyclic(edges) {
  const adjacency = new Map()
  edges.forEach(({ from, to }) => adjacency.set(from, [...(adjacency.get(from) || []), to]))

  const onPath = new Set()
  const visited = new Set()

  function visit(node) {
    if (visited.has(node)) return
    if (onPath.has(node)) throw new Error(`coverage-contract: dependency cycle detected at "${node}"`)
    onPath.add(node)
    for (const next of adjacency.get(node) || []) visit(next)
    onPath.delete(node)
    visited.add(node)
  }

  for (const node of adjacency.keys()) visit(node)
}

// Pure: group browser units by source scenario, then link every declared authoring
// unit to every declared consumption unit of that SAME scenario (its fixture chain).
function edgesForScenario(units) {
  const authoring = units.filter((unit) => unit.mode === 'authoring')
  const consumption = units.filter((unit) => unit.mode === 'consumption')
  return authoring.flatMap((from) =>
    consumption.map((to) => ({ from: from.unitId, to: to.unitId, type: 'requires_artifact' })))
}

export function buildTypedDependencies(manifestUnits) {
  const browserUnits = (manifestUnits || []).filter((unit) => unit.kind === 'browser')

  const byScenario = new Map()
  browserUnits.forEach((unit) => {
    const key = unit.sourceScenarioId
    byScenario.set(key, [...(byScenario.get(key) || []), unit])
  })

  const edges = [...byScenario.values()].flatMap(edgesForScenario)
  assertAcyclic(edges)
  return edges
}
