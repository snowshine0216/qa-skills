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
 * Pure. Returns every simple cycle in `graph.edges`, each exactly once, in a
 * canonical, deterministic form: rotated so its lexicographically-smallest
 * node is first, then the whole list sorted. A self-loop is a one-node cycle.
 */
export function findCycles(graph) {
  const adjacency = buildAdjacency(graph.edges ?? [])
  const remaining = new Set([...adjacency.keys(), ...(graph.nodes ?? [])])
  const roots = [...remaining].sort()

  const cycles = roots.flatMap((root) => {
    if (!remaining.has(root)) return []
    const foundFromRoot = cyclesRootedAt(root, adjacency, remaining)
    remaining.delete(root)
    return foundFromRoot
  })

  return canonicalizeCycles(cycles)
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

const canonicalKey = (finding) => JSON.stringify(finding)

function buildAdjacency(edges) {
  const adjacency = new Map()
  edges.forEach(({ from, to }) => {
    const existing = adjacency.get(from) ?? new Set()
    existing.add(to)
    adjacency.set(from, existing)
  })
  return adjacency
}

// DFS restricted to nodes still in `remaining` (root plus every not-yet-
// processed node). Roots are consumed by findCycles in ascending order and
// removed from `remaining` once fully searched, so a cycle can only ever be
// discovered rooted at its own lexicographically-smallest node — no dedup by
// content is required for correctness, only for defense-in-depth.
function cyclesRootedAt(root, adjacency, remaining) {
  const found = []
  const path = [root]
  const onPath = new Set([root])

  const visit = (node) => {
    const neighbors = [...(adjacency.get(node) ?? [])].sort()
    neighbors.forEach((next) => {
      if (next === root) {
        found.push([...path])
        return
      }
      if (!remaining.has(next) || onPath.has(next)) return
      path.push(next)
      onPath.add(next)
      visit(next)
      path.pop()
      onPath.delete(next)
    })
  }

  visit(root)
  return found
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
