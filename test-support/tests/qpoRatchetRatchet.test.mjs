// Pins the pure comparison contract for the qa-plan-orchestrator size +
// dependency ratchet (WS0-3): compareToBaseline (baseline vs current
// Findings), deriveFindings (inventory + graph -> the reduced Findings shape
// compareToBaseline consumes), computeViolationPaths, and validateAssignments
// (the assignments.json binding rule). Every case here is constructed as
// plain inline data — no filesystem — so these tests stay fast and instant,
// except the I3 evasion-guard integration test below, which needs a real
// temp tree to drive the actual extraction + gating pipeline end-to-end.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  compareToBaseline,
  deriveFindings,
  computeViolationPaths,
  validateAssignments,
} from '../qpo-ratchet/ratchet.mjs'
import { buildImportGraph } from '../qpo-ratchet/importGraph.mjs'

const emptyFindings = () => ({
  oversizedModules: [],
  oversizedFunctions: [],
  cycles: [],
  reverseDeps: [],
  unresolvableDynamic: [],
})

describe('compareToBaseline — identical baseline and current', () => {
  it('reports ok: true and every list empty', () => {
    const findings = {
      oversizedModules: [{ path: 'a.mjs', lines: 210 }],
      oversizedFunctions: [{ path: 'a.mjs', name: 'f', lines: 55 }],
      cycles: [['a.mjs', 'b.mjs']],
      reverseDeps: [{ from: 'a.mjs', to: 'entry.mjs', kind: 'static' }],
      unresolvableDynamic: [{ file: 'a.mjs', line: 5 }],
    }
    const result = compareToBaseline(findings, findings)
    expect(result.ok).toBe(true)
    expect(result.newOversizedModules).toEqual([])
    expect(result.grownModules).toEqual([])
    expect(result.newOversizedFunctions).toEqual([])
    expect(result.grownFunctions).toEqual([])
    expect(result.newCycles).toEqual([])
    expect(result.newReverseDeps).toEqual([])
    expect(result.newUnresolvableDynamic).toEqual([])
    expect(result.resolved).toEqual({ modules: [], functions: [], cycles: [], reverseDeps: [], unresolvableDynamic: [] })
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

// C1: two functions sharing the same `path::name` key must never collapse
// into a single Map entry — that would let one of them grow silently, or
// spuriously flag the other as grown. Regression coverage for a bare
// `path::name` key collapsing duplicates via `new Map(list.map(...))`.
describe('compareToBaseline — duplicate function names in one file (C1)', () => {
  it('detects growth of the SMALLER-named-duplicate even though an identically-named, larger function exists in the same file', () => {
    // baseline: two functions named `handler` in p.mjs, 55 and 200 lines.
    // current: the 55-line one grew to 199; the 200-line one is unchanged.
    // A key collapse (last-entry-wins) would see baseline={handler:200},
    // current={handler:200} and report no growth at all.
    const baseline = {
      ...emptyFindings(),
      oversizedFunctions: [
        { path: 'p.mjs', name: 'handler', lines: 55 },
        { path: 'p.mjs', name: 'handler', lines: 200 },
      ],
    }
    const current = {
      ...emptyFindings(),
      oversizedFunctions: [
        { path: 'p.mjs', name: 'handler', lines: 199 },
        { path: 'p.mjs', name: 'handler', lines: 200 },
      ],
    }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(false)
    expect(result.grownFunctions).toEqual([{ path: 'p.mjs', name: 'handler', lines: 199, baselineLines: 55 }])
  })

  it('does NOT report a spurious GROWN when an identical duplicate-named pair is unchanged', () => {
    // baseline and current both have `handler` at [100, 55] (same multiset,
    // listed in the same order). A key collapse would see baselineByKey
    // built from the list end up holding just one of the two lines value
    // and mis-pair it against the other current entry, reporting a fake
    // "baseline 55 -> current 100" growth.
    const baseline = {
      ...emptyFindings(),
      oversizedFunctions: [
        { path: 'p.mjs', name: 'handler', lines: 100 },
        { path: 'p.mjs', name: 'handler', lines: 55 },
      ],
    }
    const current = {
      ...emptyFindings(),
      oversizedFunctions: [
        { path: 'p.mjs', name: 'handler', lines: 100 },
        { path: 'p.mjs', name: 'handler', lines: 55 },
      ],
    }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(true)
    expect(result.grownFunctions).toEqual([])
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

// I3: a non-literal dynamic import (e.g. `const p = './runPhase.mjs'; await
// import(p)`) is invisible to the static import graph — extractSpecifiers
// already surfaces it as unresolvableDynamic (importGraph.mjs), but nothing
// gated it, so rewriting a literal `await import('./runPhase.mjs')` this way
// makes the real edge (and any cycle/reverse-dependency it carried) vanish
// from `current`, and `--update` would then prune it from baseline.json
// permanently — while the runtime dependency still exists. Gating new
// unresolvableDynamic entries as a regression closes that hole.
describe('compareToBaseline — unresolvableDynamic (I3)', () => {
  it('reports a new unresolvableDynamic entry as a regression, ok: false', () => {
    const baseline = emptyFindings()
    const current = { ...emptyFindings(), unresolvableDynamic: [{ file: 'featureKeywordBag.mjs', line: 5 }] }
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(false)
    expect(result.newUnresolvableDynamic).toEqual([{ file: 'featureKeywordBag.mjs', line: 5 }])
  })

  it('resolves an unresolvableDynamic entry no longer present in current', () => {
    const baseline = { ...emptyFindings(), unresolvableDynamic: [{ file: 'a.mjs', line: 5 }] }
    const current = emptyFindings()
    const result = compareToBaseline(baseline, current)
    expect(result.ok).toBe(true)
    expect(result.resolved.unresolvableDynamic).toEqual([{ file: 'a.mjs', line: 5 }])
    expect(result.staleBaselineEntries).toEqual([{ type: 'unresolvableDynamic', file: 'a.mjs', line: 5 }])
  })
})

describe('deriveFindings — carries unresolvableDynamic from the graph (I3)', () => {
  it('surfaces graph.unresolvableDynamic in the derived Findings shape, sorted by file then line', () => {
    const modules = [{ path: 'a.mjs', lines: 10, oversizedFunctions: [] }]
    const graph = {
      nodes: ['a.mjs'],
      edges: [],
      unresolvableDynamic: [
        { file: 'b.mjs', line: 9 },
        { file: 'a.mjs', line: 3 },
      ],
    }
    const findings = deriveFindings(modules, graph)
    expect(findings.unresolvableDynamic).toEqual([
      { file: 'a.mjs', line: 3 },
      { file: 'b.mjs', line: 9 },
    ])
  })

  it('is an empty list when the graph has no unresolvable dynamic imports', () => {
    const modules = [{ path: 'a.mjs', lines: 10, oversizedFunctions: [] }]
    const graph = { nodes: ['a.mjs'], edges: [], unresolvableDynamic: [] }
    expect(deriveFindings(modules, graph).unresolvableDynamic).toEqual([])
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

// I3 evasion guard, end-to-end: rewriting a literal dynamic import as a
// non-literal specifier makes its edge (and any reverse-dependency it
// carried) vanish from the graph — this is the actual mechanism the finding
// describes, verified here with a real import graph rather than hand-built
// Findings objects. Before the fix this passed silently (ok: true); after
// the fix, the newly-unresolvable dynamic import is itself flagged as a
// regression, so the evasion can no longer sneak a real dependency edge past
// the gate merely by making it un-graphable.
describe('unresolvableDynamic evasion guard, end-to-end (I3)', () => {
  const makeRepo = () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-i3-'))
    const scriptsDir = join(repoRoot, 'skills/qa-plan-orchestrator/scripts/lib')
    mkdirSync(scriptsDir, { recursive: true })
    return { repoRoot, scriptsDir }
  }
  const files = [
    'skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs',
    'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
  ]
  const modules = files.map((path) => ({ path, lines: 5, oversizedFunctions: [] }))
  const entrypoints = ['skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs']

  it('flags the rewrite as a regression instead of letting the reverse dependency silently resolve away', async () => {
    const { repoRoot, scriptsDir } = makeRepo()
    try {
      writeFileSync(join(scriptsDir, 'runPhase.mjs'), 'export const runPhase = 1\n')

      // Before: a literal dynamic import -> a real, graphed reverse dependency.
      writeFileSync(
        join(scriptsDir, 'featureKeywordBag.mjs'),
        "export async function f() {\n  await import('./runPhase.mjs')\n}\n"
      )
      const beforeGraph = await buildImportGraph(repoRoot, files)
      const beforeFindings = deriveFindings(modules, beforeGraph, entrypoints)
      expect(beforeFindings.reverseDeps).toEqual([
        {
          from: 'skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs',
          to: 'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
          kind: 'dynamic',
        },
      ])
      expect(beforeFindings.unresolvableDynamic).toEqual([])

      // After: the exact evasion from the finding — same target, non-literal specifier.
      writeFileSync(
        join(scriptsDir, 'featureKeywordBag.mjs'),
        "export async function f() {\n  const p = './runPhase.mjs'\n  await import(p)\n}\n"
      )
      const afterGraph = await buildImportGraph(repoRoot, files)
      const afterFindings = deriveFindings(modules, afterGraph, entrypoints)

      // The edge really does vanish -- this is the mechanism, not the bug.
      expect(afterFindings.reverseDeps).toEqual([])
      // But it is no longer invisible: it shows up as a new unresolvableDynamic.
      expect(afterFindings.unresolvableDynamic).toEqual([
        { file: 'skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs', line: 3 },
      ])

      const comparison = compareToBaseline(beforeFindings, afterFindings)
      expect(comparison.ok).toBe(false)
      expect(comparison.newUnresolvableDynamic).toEqual([
        { file: 'skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs', line: 3 },
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
