// Pins the pure comparison contract for the qa-plan-orchestrator size +
// dependency ratchet (WS0-3): compareToBaseline (baseline vs current
// Findings), deriveFindings (inventory + graph -> the reduced Findings shape
// compareToBaseline consumes), computeViolationPaths, and validateAssignments
// (the assignments.json binding rule). Every case here is constructed as
// plain inline data — no filesystem — so these tests stay fast and instant.

import { describe, it, expect } from 'vitest'
import {
  compareToBaseline,
  deriveFindings,
  computeViolationPaths,
  validateAssignments,
} from '../qpo-ratchet/ratchet.mjs'

const emptyFindings = () => ({ oversizedModules: [], oversizedFunctions: [], cycles: [], reverseDeps: [] })

describe('compareToBaseline — identical baseline and current', () => {
  it('reports ok: true and every list empty', () => {
    const findings = {
      oversizedModules: [{ path: 'a.mjs', lines: 210 }],
      oversizedFunctions: [{ path: 'a.mjs', name: 'f', lines: 55 }],
      cycles: [['a.mjs', 'b.mjs']],
      reverseDeps: [{ from: 'a.mjs', to: 'entry.mjs', kind: 'static' }],
    }
    const result = compareToBaseline(findings, findings)
    expect(result.ok).toBe(true)
    expect(result.newOversizedModules).toEqual([])
    expect(result.grownModules).toEqual([])
    expect(result.newOversizedFunctions).toEqual([])
    expect(result.grownFunctions).toEqual([])
    expect(result.newCycles).toEqual([])
    expect(result.newReverseDeps).toEqual([])
    expect(result.resolved).toEqual({ modules: [], functions: [], cycles: [], reverseDeps: [] })
    expect(result.staleBaselineEntries).toEqual([])
  })
})

describe('compareToBaseline — module size', () => {
  it('reports a module that grew from 210 to 220 as grownModules, ok: false', () => {
    const baseline = { ...emptyFindings(), oversizedModules: [{ path: 'a.mjs', lines: 210 }] }
    const current = { ...emptyFindings(), oversizedModules: [{ path: 'a.mjs', lines: 220 }] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(false)
    expect(result.grownModules).toEqual([{ path: 'a.mjs', lines: 220, baselineLines: 210 }])
    expect(result.newOversizedModules).toEqual([])
  })

  it('does NOT flag a module that shrank from 210 to 205 but is still over 200', () => {
    const baseline = { ...emptyFindings(), oversizedModules: [{ path: 'a.mjs', lines: 210 }] }
    const current = { ...emptyFindings(), oversizedModules: [{ path: 'a.mjs', lines: 205 }] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(true)
    expect(result.grownModules).toEqual([])
    expect(result.resolved.modules).toEqual([])
  })

  it('reports a module that dropped from 210 to 190 (no longer oversized) as resolved + stale, ok: true', () => {
    const baseline = { ...emptyFindings(), oversizedModules: [{ path: 'a.mjs', lines: 210 }] }
    const current = { ...emptyFindings(), oversizedModules: [] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(true)
    expect(result.resolved.modules).toEqual([{ path: 'a.mjs', lines: 210 }])
    expect(result.staleBaselineEntries).toEqual([{ type: 'module', path: 'a.mjs', lines: 210 }])
  })

  it('reports a brand-new module at 250 lines, absent from baseline, as newOversizedModules, ok: false', () => {
    const baseline = emptyFindings()
    const current = { ...emptyFindings(), oversizedModules: [{ path: 'new.mjs', lines: 250 }] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(false)
    expect(result.newOversizedModules).toEqual([{ path: 'new.mjs', lines: 250 }])
  })
})

describe('compareToBaseline — function size', () => {
  it('reports a function that grew 55 -> 60 as grownFunctions, ok: false', () => {
    const baseline = { ...emptyFindings(), oversizedFunctions: [{ path: 'a.mjs', name: 'f', lines: 55 }] }
    const current = { ...emptyFindings(), oversizedFunctions: [{ path: 'a.mjs', name: 'f', lines: 60 }] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(false)
    expect(result.grownFunctions).toEqual([{ path: 'a.mjs', name: 'f', lines: 60, baselineLines: 55 }])
  })

  it('resolves a function that drops out of the oversized set', () => {
    const baseline = { ...emptyFindings(), oversizedFunctions: [{ path: 'a.mjs', name: 'f', lines: 55 }] }
    const current = emptyFindings()
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(true)
    expect(result.resolved.functions).toEqual([{ path: 'a.mjs', name: 'f', lines: 55 }])
  })
})

describe('compareToBaseline — cycles', () => {
  it('reports a new cycle absent from baseline as newCycles, ok: false', () => {
    const baseline = emptyFindings()
    const current = { ...emptyFindings(), cycles: [['a.mjs', 'b.mjs']] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(false)
    expect(result.newCycles).toEqual([['a.mjs', 'b.mjs']])
  })

  it('reports a cycle present in baseline but gone from current as resolved.cycles, ok: true', () => {
    const baseline = { ...emptyFindings(), cycles: [['a.mjs', 'b.mjs']] }
    const current = emptyFindings()
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(true)
    expect(result.resolved.cycles).toEqual([['a.mjs', 'b.mjs']])
    expect(result.staleBaselineEntries).toEqual([{ type: 'cycle', cycle: ['a.mjs', 'b.mjs'] }])
  })
})

describe('compareToBaseline — reverse dependencies', () => {
  it('reports a new reverse dependency as newReverseDeps, ok: false', () => {
    const baseline = emptyFindings()
    const current = { ...emptyFindings(), reverseDeps: [{ from: 'a.mjs', to: 'entry.mjs', kind: 'static' }] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(false)
    expect(result.newReverseDeps).toEqual([{ from: 'a.mjs', to: 'entry.mjs', kind: 'static' }])
  })

  it('resolves a reverse dependency no longer present in current', () => {
    const baseline = { ...emptyFindings(), reverseDeps: [{ from: 'a.mjs', to: 'entry.mjs', kind: 'static' }] }
    const current = emptyFindings()
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(true)
    expect(result.resolved.reverseDeps).toEqual([{ from: 'a.mjs', to: 'entry.mjs', kind: 'static' }])
  })
})

describe('compareToBaseline — does not mutate its inputs', () => {
  it('leaves baseline and current untouched', () => {
    const baseline = { ...emptyFindings(), oversizedModules: [{ path: 'a.mjs', lines: 210 }] }
    const current = { ...emptyFindings(), oversizedModules: [{ path: 'a.mjs', lines: 220 }] }
    const baselineCopy = JSON.parse(JSON.stringify(baseline))
    const currentCopy = JSON.parse(JSON.stringify(current))
    compareToBaseline(baseline, current)
    expect(baseline).toEqual(baselineCopy)
    expect(current).toEqual(currentCopy)
  })
})

describe('deriveFindings', () => {
  it('derives oversizedModules/oversizedFunctions from module records, and cycles/reverseDeps from the graph', () => {
    const modules = [
      { path: 'a.mjs', lines: 210, oversizedFunctions: [{ name: 'f', kind: 'function', startLine: 1, endLine: 60, lines: 60 }] },
      { path: 'b.mjs', lines: 50, oversizedFunctions: [] },
    ]
    const graph = { nodes: ['a.mjs', 'b.mjs'], edges: [{ from: 'a.mjs', to: 'b.mjs', kind: 'static' }] }
    const findings = deriveFindings(modules, graph)
    expect(findings.oversizedModules).toEqual([{ path: 'a.mjs', lines: 210 }])
    expect(findings.oversizedFunctions).toEqual([{ path: 'a.mjs', name: 'f', lines: 60 }])
    expect(findings.cycles).toEqual([])
    expect(findings.reverseDeps).toEqual([])
  })

  it('finds a reverse dependency into a supplied central entrypoint', () => {
    const modules = [
      { path: 'domain.mjs', lines: 10, oversizedFunctions: [] },
      { path: 'entry.mjs', lines: 10, oversizedFunctions: [] },
    ]
    const graph = { nodes: ['domain.mjs', 'entry.mjs'], edges: [{ from: 'domain.mjs', to: 'entry.mjs', kind: 'static' }] }
    const findings = deriveFindings(modules, graph, ['entry.mjs'])
    expect(findings.reverseDeps).toEqual([{ from: 'domain.mjs', to: 'entry.mjs', kind: 'static' }])
  })
})

describe('computeViolationPaths', () => {
  it('returns the sorted union of oversized-module paths and oversized-function paths', () => {
    const findings = {
      oversizedModules: [{ path: 'b.mjs', lines: 210 }],
      oversizedFunctions: [
        { path: 'a.mjs', name: 'f', lines: 55 },
        { path: 'b.mjs', name: 'g', lines: 60 },
      ],
      cycles: [],
      reverseDeps: [],
    }
    expect(computeViolationPaths(findings)).toEqual(['a.mjs', 'b.mjs'])
  })
})

describe('validateAssignments', () => {
  const batches = ['batch-1', 'batch-2']

  it('passes when every violation is assigned to a known batch', () => {
    const assignments = { batches, assignments: { 'a.mjs': 'batch-1', 'b.mjs': 'batch-2' } }
    const result = validateAssignments(assignments, ['a.mjs', 'b.mjs'])
    expect(result).toEqual({ ok: true, unassigned: [], unknownBatch: [], assignedButNotAViolation: [] })
  })

  it('fails on an unassigned violation', () => {
    const assignments = { batches, assignments: { 'a.mjs': 'batch-1' } }
    const result = validateAssignments(assignments, ['a.mjs', 'b.mjs'])
    expect(result.ok).toBe(false)
    expect(result.unassigned).toEqual(['b.mjs'])
  })

  it('fails when an assignment names a batch outside the batches list', () => {
    const assignments = { batches, assignments: { 'a.mjs': 'batch-99' } }
    const result = validateAssignments(assignments, ['a.mjs'])
    expect(result.ok).toBe(false)
    expect(result.unknownBatch).toEqual([{ path: 'a.mjs', batch: 'batch-99' }])
  })

  it('reports (but does not fail on) an assignment for a path that is not currently a violation', () => {
    const assignments = { batches, assignments: { 'a.mjs': 'batch-1', 'stale.mjs': 'batch-1' } }
    const result = validateAssignments(assignments, ['a.mjs'])
    expect(result.ok).toBe(true)
    expect(result.assignedButNotAViolation).toEqual(['stale.mjs'])
  })
})
