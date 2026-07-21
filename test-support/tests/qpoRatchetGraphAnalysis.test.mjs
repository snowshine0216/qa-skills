// Pins the pure graph-analysis contract for the qa-plan-orchestrator
// dependency ratchet (WS0-2): cycle detection, reverse-dependency detection,
// and baseline diffing. Every graph here is constructed inline as plain data
// — no filesystem, no parsing — so these tests stay fast and instant.

import { describe, it, expect } from 'vitest'
import { findCycles, findReverseDependencies, diffFindings, CENTRAL_ENTRYPOINTS } from '../qpo-ratchet/graphAnalysis.mjs'

const edge = (from, to, kind = 'static') => ({ from, to, kind })

describe('findCycles', () => {
  it('returns one cycle for a 2-node cycle a<->b', () => {
    const graph = { edges: [edge('a', 'b'), edge('b', 'a')] }
    expect(findCycles(graph)).toEqual([['a', 'b']])
  })

  it('returns one cycle, canonically rotated so the smallest node is first, for a 3-node cycle', () => {
    const graph = { edges: [edge('c', 'a'), edge('a', 'b'), edge('b', 'c')] }
    const cycles = findCycles(graph)
    expect(cycles).toHaveLength(1)
    expect(cycles[0][0]).toBe('a')
    expect(new Set(cycles[0])).toEqual(new Set(['a', 'b', 'c']))
  })

  it('finds the same cycle only once regardless of which node the edges list starts from', () => {
    const graph = { edges: [edge('b', 'c'), edge('c', 'a'), edge('a', 'b')] }
    expect(findCycles(graph)).toEqual([['a', 'b', 'c']])
  })

  it('returns [] for a DAG', () => {
    const graph = { edges: [edge('a', 'b'), edge('b', 'c'), edge('a', 'c')] }
    expect(findCycles(graph)).toEqual([])
  })

  it('reports a self-loop as a cycle', () => {
    const graph = { edges: [edge('a', 'a')] }
    expect(findCycles(graph)).toEqual([['a']])
  })

  it('returns two independent cycles, sorted deterministically', () => {
    const graph = {
      edges: [edge('z', 'y'), edge('y', 'z'), edge('a', 'b'), edge('b', 'a')],
    }
    expect(findCycles(graph)).toEqual([
      ['a', 'b'],
      ['y', 'z'],
    ])
  })

  it('produces byte-identical output across repeated runs on the same graph', () => {
    const graph = { edges: [edge('c', 'a'), edge('a', 'b'), edge('b', 'c'), edge('x', 'y'), edge('y', 'x')] }
    const first = JSON.stringify(findCycles(graph))
    const second = JSON.stringify(findCycles(graph))
    expect(first).toBe(second)
  })

  // C2: enumerating every elementary cycle is combinatorial. A ring of 20
  // nodes each importing its two nearest siblings — a plausible
  // mid-decomposition shape — produces 15,127 elementary cycles under the
  // old exhaustive-enumeration algorithm (confirmed: ~20ms, no crash at this
  // size, but ring n=24 or a K12 complete graph OOM-crashes the process).
  // An SCC-based algorithm reports one canonical representative cycle per
  // strongly-connected component instead, so this stays small and O(V+E)
  // regardless of how densely connected the component is.
  it('does not enumerate every elementary cycle for a densely-connected ring (OOM regression guard)', () => {
    const n = 20
    const outdeg = 2
    const edges = []
    for (let i = 0; i < n; i += 1) {
      for (let k = 1; k <= outdeg; k += 1) {
        edges.push(edge(`n${String(i).padStart(2, '0')}`, `n${String((i + k) % n).padStart(2, '0')}`))
      }
    }
    const graph = { edges }
    const cycles = findCycles(graph)
    // The whole ring is one strongly-connected component -> one canonical
    // representative cycle, not 15,127 elementary ones.
    expect(cycles.length).toBe(1)
    // Every node in the ring is reachable from every other, so the
    // representative cycle's node set covers the whole component.
    expect(new Set(cycles[0]).size).toBe(n)
  })

  it('reports one representative cycle per strongly-connected component in a dense (complete) graph, not the full enumeration', () => {
    const n = 8
    const nodes = Array.from({ length: n }, (_, i) => `k${i}`)
    const edges = nodes.flatMap((from) => nodes.filter((to) => to !== from).map((to) => edge(from, to)))
    const cycles = findCycles({ edges })
    expect(cycles.length).toBe(1)
    expect(new Set(cycles[0]).size).toBe(n)
  })

  it('reports one representative cycle per SCC when the graph has two disconnected dense clusters', () => {
    const clusterA = ['a0', 'a1', 'a2', 'a3', 'a4']
    const clusterB = ['b0', 'b1', 'b2', 'b3', 'b4']
    const denseEdges = (nodes) => nodes.flatMap((from) => nodes.filter((to) => to !== from).map((to) => edge(from, to)))
    const cycles = findCycles({ edges: [...denseEdges(clusterA), ...denseEdges(clusterB)] })
    expect(cycles).toHaveLength(2)
    expect(new Set(cycles[0]).size + new Set(cycles[1]).size).toBe(10)
  })
})

describe('findReverseDependencies', () => {
  const entrypoints = ['lib/runPhase.mjs', 'lib/refine.mjs']

  it('flags an edge into an entrypoint', () => {
    const graph = { edges: [edge('lib/someLib.mjs', 'lib/runPhase.mjs', 'static')] }
    expect(findReverseDependencies(graph, entrypoints)).toEqual([
      { from: 'lib/someLib.mjs', to: 'lib/runPhase.mjs', kind: 'static' },
    ])
  })

  it('ignores an edge out of an entrypoint', () => {
    const graph = { edges: [edge('lib/runPhase.mjs', 'lib/someLib.mjs', 'static')] }
    expect(findReverseDependencies(graph, entrypoints)).toEqual([])
  })

  it('ignores a module importing itself when that module IS the entrypoint', () => {
    const graph = { edges: [edge('lib/runPhase.mjs', 'lib/runPhase.mjs', 'dynamic')] }
    expect(findReverseDependencies(graph, entrypoints)).toEqual([])
  })

  it('includes dynamic-kind reverse dependencies, not just static', () => {
    const graph = { edges: [edge('lib/refine.mjs', 'lib/runPhase.mjs', 'dynamic')] }
    expect(findReverseDependencies(graph, entrypoints)).toEqual([
      { from: 'lib/refine.mjs', to: 'lib/runPhase.mjs', kind: 'dynamic' },
    ])
  })
})

describe('diffFindings', () => {
  it('reports added for a finding present in current but not baseline', () => {
    const result = diffFindings([], [{ from: 'a', to: 'b', kind: 'static' }])
    expect(result.added).toEqual([{ from: 'a', to: 'b', kind: 'static' }])
    expect(result.removed).toEqual([])
  })

  it('reports removed for a finding present in baseline but not current', () => {
    const result = diffFindings([{ from: 'a', to: 'b', kind: 'static' }], [])
    expect(result.added).toEqual([])
    expect(result.removed).toEqual([{ from: 'a', to: 'b', kind: 'static' }])
  })

  it('reports empty/empty for identical inputs, compared by value not identity', () => {
    const baseline = [{ from: 'a', to: 'b', kind: 'static' }]
    const current = [{ from: 'a', to: 'b', kind: 'static' }] // structurally equal, different object
    const result = diffFindings(baseline, current)
    expect(result.added).toEqual([])
    expect(result.removed).toEqual([])
  })

  it('works for cycle findings (arrays of strings) too', () => {
    const baseline = [['a', 'b']]
    const current = [['a', 'b'], ['x', 'y']]
    const result = diffFindings(baseline, current)
    expect(result.added).toEqual([['x', 'y']])
    expect(result.removed).toEqual([])
  })

  // Minor: canonicalKey = JSON.stringify(finding) is key-order sensitive.
  // JSON.stringify preserves object-literal key insertion order, so a
  // hand-edited baseline.json with `{ to, from, kind }` instead of the
  // usual `{ from, to, kind }` is structurally identical but stringifies
  // differently — a false "added" (current's key order) AND a false
  // "removed" (baseline's key order) for the very same finding.
  it('treats reverse-dependency findings with different key order as identical, not simultaneously added+removed', () => {
    const baseline = [{ to: 'entry.mjs', from: 'a.mjs', kind: 'static' }]
    const current = [{ from: 'a.mjs', to: 'entry.mjs', kind: 'static' }]
    const result = diffFindings(baseline, current)
    expect(result.added).toEqual([])
    expect(result.removed).toEqual([])
  })
})

describe('CENTRAL_ENTRYPOINTS', () => {
  it('includes the central dispatchers and every top-level CLI root', () => {
    expect(CENTRAL_ENTRYPOINTS).toEqual(
      expect.arrayContaining([
        'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
        'skills/qa-plan-orchestrator/scripts/lib/refine.mjs',
        'skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs',
        'skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs',
        'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs',
        'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs',
      ])
    )
  })

  it('deliberately excludes the phase drivers runPhase2_5.mjs and runPhase4_5.mjs', () => {
    expect(CENTRAL_ENTRYPOINTS.some((p) => p.includes('runPhase2_5'))).toBe(false)
    expect(CENTRAL_ENTRYPOINTS.some((p) => p.includes('runPhase4_5'))).toBe(false)
  })
})
