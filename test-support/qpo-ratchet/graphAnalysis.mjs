// Pure graph math for the qa-plan-orchestrator dependency ratchet (WS0-2). No
// I/O, no logging, no process.env, no clock — every function here operates
// only on the plain { nodes, edges } shape produced by importGraph.mjs's
// buildImportGraph (or an inline test fixture with the same shape), so cycle
// and reverse-dependency checks can run after every single extraction in the
// nine-batch decomposition without touching the filesystem.

// Central dispatchers + CLI roots: nothing else in production scope may
// import these. runPhase2_5.mjs and runPhase4_5.mjs are deliberately NOT
// included — they are phase drivers that runPhase.mjs legitimately dispatches
// to, so being imported (by runPhase.mjs, or reachable from it) is their
// normal job, not a reverse dependency. runPhase.mjs and refine.mjs are
// themselves the central dispatchers/CLI roots that nothing else may import.
export const CENTRAL_ENTRYPOINTS = [
  'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
  'skills/qa-plan-orchestrator/scripts/lib/refine.mjs',
  // every top-level CLI root under scripts/:
  'skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs',
  'skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs',
  'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs',
  'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs',
]

/**
 * Pure. Returns one canonical representative cycle per non-trivial strongly-
 * connected component (SCC) of `graph.edges` — the SCC's full member list,
 * sorted ascending (so it is already rotated to its lexicographically-
 * smallest node), with the overall list of cycles then sorted too.
 * A self-loop is its own one-node SCC and is reported as a one-node cycle.
 *
 * This deliberately does NOT enumerate every elementary cycle: that count is
 * combinatorial in a densely-connected component (a 20-node ring where each
 * node imports its two nearest siblings already yields 15,127 elementary
 * cycles; a slightly denser or larger component OOM-crashes the process).
 * Tarjan's algorithm is O(V+E) regardless of density, so the gate can never
 * be taken down by the shape of a mid-decomposition import graph.
 *
 * The representative is the SCC's whole membership, not one arbitrarily
 * shorter witnessed simple cycle: strong connectivity guarantees a cycle
 * exists among the component's nodes, but does NOT guarantee a Hamiltonian
 * cycle through all of them (finding one is NP-hard in general), so a
 * "shortest witnessed loop" could silently omit some of the component's
 * members from the reported cycle — exactly the module-coverage loss this
 * fix must not introduce.
 */
export function findCycles(graph) {
  const edges = graph.edges ?? []
  const adjacency = buildAdjacency(edges)
  const nodes = new Set([...adjacency.keys(), ...(graph.nodes ?? [])])
  const sccs = tarjanStronglyConnectedComponents(nodes, adjacency)
  const cycles = sccs.map((scc) => representativeCycleFor(scc, adjacency)).filter((cycle) => cycle !== null)
  return canonicalizeCycles(cycles)
}

// A component of size > 1 is, by definition of a strongly-connected
// component, already mutually reachable — every member participates in at
// least one cycle with every other member — so its full sorted membership is
// reported directly. A size-1 component is only a cycle if it self-loops.
function representativeCycleFor(component, adjacency) {
  if (component.length > 1) return [...component].sort()
  const [node] = component
  return adjacency.get(node)?.has(node) ? [node] : null
}

/**
 * Pure. Returns every edge whose `to` is in `entrypoints` and whose `from` is
 * a different file — i.e. every reverse dependency into a central dispatcher
 * or CLI root. An entrypoint importing itself is not reported.
 */
export function findReverseDependencies(graph, entrypoints) {
  const entrypointSet = new Set(entrypoints)
  return (graph.edges ?? [])
    .filter((e) => entrypointSet.has(e.to) && e.from !== e.to)
    .map((e) => ({ from: e.from, to: e.to, kind: e.kind }))
}

/**
 * Pure. Compares two finding lists (cycles or reverse dependencies) by value,
 * not object identity. added: present in current but not baseline. removed:
 * present in baseline but not current.
 */
export function diffFindings(baseline, current) {
  const baselineKeys = new Set(baseline.map(canonicalKey))
  const currentKeys = new Set(current.map(canonicalKey))
  const added = current.filter((item) => !baselineKeys.has(canonicalKey(item)))
  const removed = baseline.filter((item) => !currentKeys.has(canonicalKey(item)))
  return { added, removed }
}

// JSON.stringify preserves object-literal key insertion order, so two
// structurally-identical findings written with different key order (e.g. a
// hand-edited baseline.json entry) would otherwise stringify to different
// keys and be reported as simultaneously added and removed. Sorting object
// keys before stringifying makes the key deterministic regardless of
// property order; array element order (cycle node sequences) is preserved,
// since that order is meaningful.
const canonicalKey = (finding) => JSON.stringify(sortKeysDeep(finding))

function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep)
  if (value === null || typeof value !== 'object') return value
  return Object.keys(value)
    .sort()
    .reduce((acc, key) => ({ ...acc, [key]: sortKeysDeep(value[key]) }), {})
}

function buildAdjacency(edges) {
  const adjacency = new Map()
  edges.forEach(({ from, to }) => {
    const existing = adjacency.get(from) ?? new Set()
    existing.add(to)
    adjacency.set(from, existing)
  })
  return adjacency
}

// Tarjan's SCC algorithm, O(V+E). Neighbors are visited in sorted order and
// roots are walked in sorted order, so the set of SCCs found (and each SCC's
// member order) is fully deterministic regardless of edge insertion order.
function tarjanStronglyConnectedComponents(nodes, adjacency) {
  const state = { index: 0, indices: new Map(), lowlink: new Map(), onStack: new Set(), stack: [], sccs: [] }
  ;[...nodes].sort().forEach((node) => {
    if (!state.indices.has(node)) strongConnect(node, adjacency, state)
  })
  return state.sccs
}

function strongConnect(v, adjacency, state) {
  state.indices.set(v, state.index)
  state.lowlink.set(v, state.index)
  state.index += 1
  state.stack.push(v)
  state.onStack.add(v)

  const neighbors = [...(adjacency.get(v) ?? [])].sort()
  neighbors.forEach((w) => visitNeighbor(v, w, adjacency, state))

  if (state.lowlink.get(v) === state.indices.get(v)) state.sccs.push(popComponent(v, state))
}

function visitNeighbor(v, w, adjacency, state) {
  if (!state.indices.has(w)) {
    strongConnect(w, adjacency, state)
    state.lowlink.set(v, Math.min(state.lowlink.get(v), state.lowlink.get(w)))
  } else if (state.onStack.has(w)) {
    state.lowlink.set(v, Math.min(state.lowlink.get(v), state.indices.get(w)))
  }
}

function popComponent(v, state) {
  const component = []
  let w
  do {
    w = state.stack.pop()
    state.onStack.delete(w)
    component.push(w)
  } while (w !== v)
  return component
}

function canonicalizeCycles(cycles) {
  const canonical = cycles.map(rotateToMin)
  return dedupeByValue(canonical).sort(compareStringArrays)
}

function rotateToMin(cycle) {
  const minIndex = cycle.reduce((best, node, i) => (node < cycle[best] ? i : best), 0)
  return [...cycle.slice(minIndex), ...cycle.slice(0, minIndex)]
}

function dedupeByValue(arrays) {
  const uniqueByKey = new Map(arrays.map((arr) => [JSON.stringify(arr), arr]))
  return [...uniqueByKey.values()]
}

function compareStringArrays(a, b) {
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i += 1) {
    if (a[i] === undefined) return -1
    if (b[i] === undefined) return 1
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1
  }
  return 0
}
