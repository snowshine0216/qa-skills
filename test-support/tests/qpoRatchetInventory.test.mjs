// Pins the side-effect classifier and the per-module/whole-repo inventory
// builder for the qa-plan-orchestrator size + dependency ratchet (WS0-3).
// classifySideEffects is a pure AST-based heuristic (never string matching —
// a category name inside a comment or a string literal must never trigger a
// classification). buildModuleRecord/buildInventory compose the four
// already-committed ratchet-core modules (scope/parse/measure/importGraph)
// into the machine-readable inventory record.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifySideEffects } from '../qpo-ratchet/sideEffects.mjs'
import { buildModuleRecord, buildInventory } from '../qpo-ratchet/inventory.mjs'
import { buildImportGraph } from '../qpo-ratchet/importGraph.mjs'
import { ModuleParseError } from '../qpo-ratchet/parse.mjs'

describe('classifySideEffects — pure', () => {
  it('classifies a module with no signals as pure', () => {
    const src = 'export function add(a, b) {\n  return a + b\n}\n'
    expect(classifySideEffects(src, 'pure.mjs')).toBe('pure')
  })

  it('classifies an import of node:fs/promises as filesystem', () => {
    const src = "import { readFile } from 'node:fs/promises'\nexport async function f() { return readFile('x') }\n"
    expect(classifySideEffects(src, 'fs.mjs')).toBe('filesystem')
  })

  it('classifies a bare call to a filesystem-shaped identifier as filesystem, even imported from a wrapper', () => {
    const src = "import { writeJsonAtomic as writeFile } from '../../../../lib/json-io.mjs'\nwriteFile('a', 'b')\n"
    expect(classifySideEffects(src, 'wrap.mjs')).toBe('filesystem')
  })

  it('classifies fetch usage as network', () => {
    const src = 'export async function f() { return fetch("https://example.com") }\n'
    expect(classifySideEffects(src, 'net.mjs')).toBe('network')
  })

  it('classifies an import of node:http as network', () => {
    const src = "import http from 'node:http'\nexport function f() { return http }\n"
    expect(classifySideEffects(src, 'http.mjs')).toBe('network')
  })

  it('classifies an import of node:child_process as spawn', () => {
    const src = "import { spawn } from 'node:child_process'\nexport function f() { return spawn }\n"
    expect(classifySideEffects(src, 'spawn.mjs')).toBe('spawn')
  })

  it('classifies a spawnSync call as spawn', () => {
    const src = 'export function f() { return spawnSync("ls") }\n'
    expect(classifySideEffects(src, 'spawnsync.mjs')).toBe('spawn')
  })

  it('classifies process.env access as process/env', () => {
    const src = 'export const flag = process.env.FOO\n'
    expect(classifySideEffects(src, 'env.mjs')).toBe('process/env')
  })

  it('classifies process.argv access as process/env', () => {
    const src = 'export const arg = process.argv[2]\n'
    expect(classifySideEffects(src, 'argv.mjs')).toBe('process/env')
  })

  it('classifies process.exit as process/env', () => {
    const src = 'export function f() { process.exit(1) }\n'
    expect(classifySideEffects(src, 'exit.mjs')).toBe('process/env')
  })

  it('classifies Date.now() as process/env', () => {
    const src = 'export const t = Date.now()\n'
    expect(classifySideEffects(src, 'now.mjs')).toBe('process/env')
  })

  it('classifies new Date() as process/env', () => {
    const src = 'export const t = new Date()\n'
    expect(classifySideEffects(src, 'newdate.mjs')).toBe('process/env')
  })

  it('classifies Math.random() as process/env', () => {
    const src = 'export const r = Math.random()\n'
    expect(classifySideEffects(src, 'rand.mjs')).toBe('process/env')
  })

  it('classifies two distinct categories together as mixed', () => {
    const src = "import { readFile } from 'node:fs/promises'\nexport async function f() { return fetch('x') }\n"
    expect(classifySideEffects(src, 'mixed.mjs')).toBe('mixed')
  })

  it('does NOT classify from a category name inside a comment', () => {
    const src = '// this module uses fetch and node:fs and spawn and process.env internally, allegedly\nexport const x = 1\n'
    expect(classifySideEffects(src, 'comment.mjs')).toBe('pure')
  })

  it('does NOT classify from a category name inside a string literal', () => {
    const src = 'export const label = "fetch spawn node:fs process.env Math.random Date.now"\n'
    expect(classifySideEffects(src, 'stringlit.mjs')).toBe('pure')
  })

  it('propagates ModuleParseError on unparseable source — never returns a silent classification', () => {
    expect(() => classifySideEffects('function broken( {', 'broken.mjs')).toThrow(ModuleParseError)
  })
})

describe('buildModuleRecord', () => {
  const emptyGraph = { nodes: [], edges: [] }

  it('reports path, lines, and sideEffects together', () => {
    const src = 'export function f() {\n  return 1\n}\n'
    const record = buildModuleRecord(src, 'skills/qa-plan-orchestrator/scripts/lib/f.mjs', emptyGraph)
    expect(record.path).toBe('skills/qa-plan-orchestrator/scripts/lib/f.mjs')
    expect(record.lines).toBe(3)
    expect(record.sideEffects).toBe('pure')
  })

  it('extracts export function f', () => {
    const src = 'export function f() {}\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['f'])
  })

  it('extracts export const x', () => {
    const src = 'export const x = 1\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['x'])
  })

  it('extracts multiple declarators on one export const', () => {
    const src = 'export const x = 1, y = 2\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['x', 'y'])
  })

  it('extracts export class C', () => {
    const src = 'export class C {}\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['C'])
  })

  it('extracts export { a, b }', () => {
    const src = 'const a = 1\nconst b = 2\nexport { a, b }\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['a', 'b'])
  })

  it('extracts export { a as b }, recording the exported name b', () => {
    const src = 'const a = 1\nexport { a as b }\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['b'])
  })

  it('records a default export as "default"', () => {
    const src = 'export default function f() {}\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['default'])
  })

  it('records export * from as *:specifier', () => {
    const src = "export * from './x.mjs'\n"
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['*:./x.mjs'])
  })

  it('sorts exports', () => {
    const src = 'export function z() {}\nexport function a() {}\n'
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.exports).toEqual(['a', 'z'])
  })

  it('reports internalImports from the supplied graph, sorted, filtered to this file', () => {
    const graph = {
      nodes: ['a.mjs', 'b.mjs', 'c.mjs'],
      edges: [
        { from: 'a.mjs', to: 'c.mjs', kind: 'static' },
        { from: 'a.mjs', to: 'b.mjs', kind: 'static' },
        { from: 'b.mjs', to: 'c.mjs', kind: 'static' },
      ],
    }
    const record = buildModuleRecord('export const x = 1\n', 'a.mjs', graph)
    expect(record.internalImports).toEqual(['b.mjs', 'c.mjs'])
  })

  it('dedupes internalImports when two edge kinds target the same file', () => {
    const graph = {
      nodes: ['a.mjs', 'b.mjs'],
      edges: [
        { from: 'a.mjs', to: 'b.mjs', kind: 'static' },
        { from: 'a.mjs', to: 'b.mjs', kind: 'dynamic' },
      ],
    }
    const record = buildModuleRecord('export const x = 1\n', 'a.mjs', graph)
    expect(record.internalImports).toEqual(['b.mjs'])
  })

  it('reports only functions over 50 lines as oversizedFunctions', () => {
    const bodyLines = Array.from({ length: 55 }, (_, i) => `  const v${i} = ${i}`).join('\n')
    const src = `export function big() {\n${bodyLines}\n  return 1\n}\nexport function small() {\n  return 1\n}\n`
    const record = buildModuleRecord(src, 'a.mjs', emptyGraph)
    expect(record.oversizedFunctions).toHaveLength(1)
    expect(record.oversizedFunctions[0]).toMatchObject({ name: 'big', kind: 'function' })
    expect(record.oversizedFunctions[0].lines).toBeGreaterThan(50)
    expect(record.oversizedFunctions[0]).toHaveProperty('startLine')
    expect(record.oversizedFunctions[0]).toHaveProperty('endLine')
  })

  it('propagates ModuleParseError on unparseable source', () => {
    expect(() => buildModuleRecord('function broken( {', 'broken.mjs', emptyGraph)).toThrow(ModuleParseError)
  })
})

describe('buildInventory — filesystem boundary over a throwaway tree', () => {
  const makeRepo = () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-inventory-'))
    const scriptsDir = join(repoRoot, 'skills/qa-plan-orchestrator/scripts')
    mkdirSync(join(scriptsDir, 'lib'), { recursive: true })
    return { repoRoot, scriptsDir }
  }

  it('builds a sorted, complete inventory with accurate totals', async () => {
    const { repoRoot, scriptsDir } = makeRepo()
    try {
      writeFileSync(join(scriptsDir, 'lib/small.mjs'), 'export function ok() {\n  return 1\n}\n')
      const bigLines = Array.from({ length: 205 }, (_, i) => `// line ${i}`).join('\n')
      writeFileSync(join(scriptsDir, 'lib/big.mjs'), `${bigLines}\nexport const x = 1\n`)
      const bigFnBody = Array.from({ length: 55 }, (_, i) => `  const v${i} = ${i}`).join('\n')
      writeFileSync(
        join(scriptsDir, 'lib/bigfn.mjs'),
        `export function huge() {\n${bigFnBody}\n  return 1\n}\n`
      )

      const inventory = await buildInventory(repoRoot)

      expect(inventory.generatedFrom.fileCount).toBe(3)
      expect(inventory.modules.map((m) => m.path)).toEqual([
        'skills/qa-plan-orchestrator/scripts/lib/big.mjs',
        'skills/qa-plan-orchestrator/scripts/lib/bigfn.mjs',
        'skills/qa-plan-orchestrator/scripts/lib/small.mjs',
      ])
      expect(inventory.modules).toEqual([...inventory.modules].sort((a, b) => (a.path < b.path ? -1 : 1)))
      expect(inventory.totals).toEqual({ files: 3, modulesOver200: 1, functionsOver50: 1 })
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('produces internalImports consistent with buildImportGraph over the same tree', async () => {
    const { repoRoot, scriptsDir } = makeRepo()
    try {
      writeFileSync(join(scriptsDir, 'lib/leaf.mjs'), 'export const leaf = 1\n')
      writeFileSync(join(scriptsDir, 'lib/root.mjs'), "import { leaf } from './leaf.mjs'\nexport const root = leaf\n")

      const inventory = await buildInventory(repoRoot)
      const root = inventory.modules.find((m) => m.path.endsWith('root.mjs'))
      expect(root.internalImports).toEqual(['skills/qa-plan-orchestrator/scripts/lib/leaf.mjs'])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('propagates ModuleParseError when a production file fails to parse — fails closed, no silent skip', async () => {
    const { repoRoot, scriptsDir } = makeRepo()
    try {
      writeFileSync(join(scriptsDir, 'lib/broken.mjs'), 'function broken( {\n')
      await expect(buildInventory(repoRoot)).rejects.toThrow(ModuleParseError)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})

// Cross-check: buildImportGraph is imported here only to prove buildInventory
// is not silently diverging from the already-committed graph builder it
// composes — no duplicated graph logic in inventory.mjs itself.
describe('inventory.mjs composes importGraph.mjs rather than reimplementing it', () => {
  it('buildImportGraph and buildInventory agree on the edge set for the same tree', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-inventory-cross-'))
    const scriptsDir = join(repoRoot, 'skills/qa-plan-orchestrator/scripts')
    try {
      mkdirSync(join(scriptsDir, 'lib'), { recursive: true })
      writeFileSync(join(scriptsDir, 'lib/leaf.mjs'), 'export const leaf = 1\n')
      writeFileSync(join(scriptsDir, 'lib/root.mjs'), "import { leaf } from './leaf.mjs'\nexport const root = leaf\n")

      const files = [
        'skills/qa-plan-orchestrator/scripts/lib/leaf.mjs',
        'skills/qa-plan-orchestrator/scripts/lib/root.mjs',
      ]
      const graph = await buildImportGraph(repoRoot, files)
      const inventory = await buildInventory(repoRoot)
      const root = inventory.modules.find((m) => m.path.endsWith('root.mjs'))
      const graphEdgesFromRoot = graph.edges.filter((e) => e.from === root.path).map((e) => e.to).sort()
      expect(root.internalImports).toEqual(graphEdgesFromRoot)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
