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
