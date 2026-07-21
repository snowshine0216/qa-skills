// Pins the import-graph extraction contract for the qa-plan-orchestrator
// dependency ratchet (WS0-2). extractSpecifiers/resolveSpecifier are pure;
// buildImportGraph is the one function in this module allowed to touch the
// filesystem, verified here against throwaway temp trees so these tests
// never depend on (or mutate) the real skills/ directory.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { extractSpecifiers, resolveSpecifier, buildImportGraph } from '../qpo-ratchet/importGraph.mjs'
import { ModuleParseError } from '../qpo-ratchet/parse.mjs'

describe('extractSpecifiers — static imports', () => {
  it('classifies a default import as static', () => {
    const { static: statics } = extractSpecifiers("import x from './a.mjs'\n", 'f.mjs')
    expect(statics).toEqual(['./a.mjs'])
  })

  it('classifies named and namespace imports as static', () => {
    const src = "import { a, b } from './a.mjs'\nimport * as ns from './a.mjs'\n"
    const { static: statics } = extractSpecifiers(src, 'f.mjs')
    expect(statics).toEqual(['./a.mjs', './a.mjs'])
  })

  it('classifies a side-effect-only import (no bindings) as static', () => {
    const { static: statics } = extractSpecifiers("import './a.mjs'\n", 'f.mjs')
    expect(statics).toEqual(['./a.mjs'])
  })
})

describe('extractSpecifiers — re-exports', () => {
  it('classifies export * from, export {a} from, and export * as ns from as reexport', () => {
    const src = ["export * from './a.mjs'", "export { a } from './b.mjs'", "export * as ns from './c.mjs'", ''].join(
      '\n'
    )
    const { reexport } = extractSpecifiers(src, 'f.mjs')
    expect(reexport).toEqual(['./a.mjs', './b.mjs', './c.mjs'])
  })

  it('does NOT treat a local re-export (no from clause) as an edge', () => {
    const src = 'const a = 1\nexport { a }\n'
    const result = extractSpecifiers(src, 'f.mjs')
    expect(result.reexport).toEqual([])
    expect(result.static).toEqual([])
    expect(result.dynamic).toEqual([])
  })
})

describe('extractSpecifiers — dynamic imports', () => {
  it('classifies await import(...) and import(...).then(...) as dynamic', () => {
    const src = "async function f() {\n  await import('./a.mjs')\n  import('./b.mjs').then(() => {})\n}\n"
    const { dynamic } = extractSpecifiers(src, 'f.mjs')
    expect(dynamic).toEqual(['./a.mjs', './b.mjs'])
  })

  it('reports a non-literal dynamic import as unresolvableDynamic with the right line, not a resolved edge', () => {
    const src = ['function f(someVariable, x) {', "  import(someVariable)", '  import(`./${x}.mjs`)', '}', ''].join(
      '\n'
    )
    const result = extractSpecifiers(src, 'f.mjs')
    expect(result.dynamic).toEqual([])
    expect(result.unresolvableDynamic).toEqual([{ line: 2 }, { line: 3 }])
  })

  it('finds a dynamic import nested in a function, a callback, and a conditional', () => {
    const src = [
      'function outer() {',
      '  arr.forEach(function (item) {',
      '    if (item.ready) {',
      "      import('./nested.mjs')",
      '    }',
      '  })',
      '}',
      '',
    ].join('\n')
    const { dynamic } = extractSpecifiers(src, 'f.mjs')
    expect(dynamic).toEqual(['./nested.mjs'])
  })
})

describe('extractSpecifiers — external and out-of-scope specifiers are still extracted (classification is not resolution)', () => {
  it('extracts bare package and node: specifiers as static — resolution happens separately', () => {
    const src = "import { x } from 'node:fs'\nimport y from 'acorn'\n"
    const { static: statics } = extractSpecifiers(src, 'f.mjs')
    expect(statics).toEqual(['node:fs', 'acorn'])
  })
})

describe('extractSpecifiers — determinism and ordering', () => {
  it('extracts specifiers in source order regardless of category interleaving', () => {
    const src = [
      "import './first.mjs'",
      "export * from './second.mjs'",
      'async function f() {',
      "  await import('./third.mjs')",
      '}',
      '',
    ].join('\n')
    const result = extractSpecifiers(src, 'f.mjs')
    expect(result.static).toEqual(['./first.mjs'])
    expect(result.reexport).toEqual(['./second.mjs'])
    expect(result.dynamic).toEqual(['./third.mjs'])
  })

  it('is deterministic across repeated calls on the same source', () => {
    const src = "import a from './a.mjs'\nimport b from './b.mjs'\nimport c from './c.mjs'\n"
    const first = extractSpecifiers(src, 'f.mjs')
    const second = extractSpecifiers(src, 'f.mjs')
    expect(first).toEqual(second)
    expect(first.static).toEqual(['./a.mjs', './b.mjs', './c.mjs'])
  })
})

describe('resolveSpecifier', () => {
  it('resolves a sibling-directory specifier under scripts/lib', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', './b.mjs')).toBe(
      'skills/qa-plan-orchestrator/scripts/lib/b.mjs'
    )
  })

  it('resolves a parent-directory specifier up to a top-level CLI root', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', '../run-eval-orchestrator.mjs')).toBe(
      'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs'
    )
  })

  it('resolves into a subdirectory correctly', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', './sibling/ranker.mjs')).toBe(
      'skills/qa-plan-orchestrator/scripts/lib/sibling/ranker.mjs'
    )
  })

  it('returns POSIX-separated output', () => {
    const result = resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', './sibling/ranker.mjs')
    expect(result).not.toContain('\\')
    expect(result.split('/').length).toBeGreaterThan(1)
  })

  it('returns null for a bare package specifier', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', 'acorn')).toBeNull()
  })

  it('returns null for a node: builtin specifier', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', 'node:fs')).toBeNull()
  })

  it('returns null for a relative specifier that resolves outside production scope entirely', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', '../../../lib/foo.mjs')).toBeNull()
  })

  it('returns null for a relative specifier that resolves into scripts/test/**', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', '../test/fixtures/bar.mjs')).toBeNull()
  })

  // I4: Node ESM allows a `?query` or `#hash` suffix on a relative specifier
  // (e.g. for cache-busting); `isProductionModule` requires `.endsWith('.mjs')`,
  // so an un-stripped suffix makes a real edge silently disappear — an
  // evasion vector, not just a missed feature.
  it('resolves a sibling specifier carrying a ?query suffix, stripping it before scope-checking', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', './b.mjs?v=1')).toBe(
      'skills/qa-plan-orchestrator/scripts/lib/b.mjs'
    )
  })

  it('resolves a sibling specifier carrying a #hash suffix, stripping it before scope-checking', () => {
    expect(resolveSpecifier('skills/qa-plan-orchestrator/scripts/lib/a.mjs', './b.mjs#fragment')).toBe(
      'skills/qa-plan-orchestrator/scripts/lib/b.mjs'
    )
  })
})

describe('buildImportGraph — real temp tree', () => {
  const makeRepo = () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-importgraph-'))
    const scriptsDir = join(repoRoot, 'skills/qa-plan-orchestrator/scripts')
    mkdirSync(join(scriptsDir, 'lib'), { recursive: true })
    return { repoRoot, scriptsDir }
  }

  it('builds sorted nodes, classified edges (dedup by from/to/kind), and sorted unresolvableDynamic', async () => {
    const { repoRoot, scriptsDir } = makeRepo()
    try {
      writeFileSync(
        join(scriptsDir, 'lib/a.mjs'),
        [
          "import { b } from './b.mjs'",
          "import { b as b2 } from './b.mjs'", // duplicate static edge -> deduped
          "export * from './b.mjs'", // separate kind -> kept
          "async function f(x) {",
          "  await import('./b.mjs')", // dynamic edge, distinct kind -> kept
          '  import(x)', // unresolvable
          '}',
          '',
        ].join('\n')
      )
      writeFileSync(join(scriptsDir, 'lib/b.mjs'), '// leaf\nexport const b = 1\n')

      const files = [
        'skills/qa-plan-orchestrator/scripts/lib/a.mjs',
        'skills/qa-plan-orchestrator/scripts/lib/b.mjs',
      ]
      const graph = await buildImportGraph(repoRoot, files)

      expect(graph.nodes).toEqual([
        'skills/qa-plan-orchestrator/scripts/lib/a.mjs',
        'skills/qa-plan-orchestrator/scripts/lib/b.mjs',
      ])
      expect(graph.edges).toEqual(
        expect.arrayContaining([
          {
            from: 'skills/qa-plan-orchestrator/scripts/lib/a.mjs',
            to: 'skills/qa-plan-orchestrator/scripts/lib/b.mjs',
            kind: 'static',
          },
          {
            from: 'skills/qa-plan-orchestrator/scripts/lib/a.mjs',
            to: 'skills/qa-plan-orchestrator/scripts/lib/b.mjs',
            kind: 'reexport',
          },
          {
            from: 'skills/qa-plan-orchestrator/scripts/lib/a.mjs',
            to: 'skills/qa-plan-orchestrator/scripts/lib/b.mjs',
            kind: 'dynamic',
          },
        ])
      )
      // Two static import statements to the same target collapse to one edge.
      expect(graph.edges.filter((e) => e.kind === 'static')).toHaveLength(1)
      expect(graph.unresolvableDynamic).toEqual([
        { file: 'skills/qa-plan-orchestrator/scripts/lib/a.mjs', line: 6 },
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('propagates ModuleParseError for an unparseable file and never returns a partial graph', async () => {
    const { repoRoot, scriptsDir } = makeRepo()
    try {
      writeFileSync(join(scriptsDir, 'lib/good.mjs'), 'export const ok = 1\n')
      writeFileSync(join(scriptsDir, 'lib/broken.mjs'), 'function broken( {\n  return 1\n}\n')

      const files = [
        'skills/qa-plan-orchestrator/scripts/lib/broken.mjs',
        'skills/qa-plan-orchestrator/scripts/lib/good.mjs',
      ]

      let caught
      let resolved
      try {
        resolved = await buildImportGraph(repoRoot, files)
      } catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(ModuleParseError)
      expect(resolved).toBeUndefined()
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
