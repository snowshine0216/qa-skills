// Batch-7 code-review Job 3: closes the gap that hid the Job 1 regression —
// vitest only ever loads `*.test.mjs`, so the rest of
// skills/qa-plan-orchestrator/benchmarks/** (scenario modules, perPhase
// evaluators, run-eval.mjs harnesses) is never imported by anything the
// suite runs, and a bad relative import in one of them (a name that no
// longer exists at its target, or a path that doesn't resolve at all) can
// sit undetected through 400+ green test files — exactly what happened when
// batch 7 shrank refine.mjs's exports and left two phase2_5-integration
// scenarios importing a name it no longer provides.
//
// Two kinds of coverage here:
//   1. Unit tests for the pure extraction helpers (extractImports,
//      extractLocalExports) against small inline ASTs — fast, no I/O.
//   2. Integration tests for checkBenchmarksLink against real throwaway
//      trees (mkdtempSync) that deliberately contain a broken relative
//      import / broken re-export / missing file, proving the mechanism
//      itself catches each failure mode, plus a "clean tree passes" control.
// A separate, single "the real benchmarks/ tree links cleanly" assertion at
// the bottom is the actual production gate — it walks and cross-checks every
// real file, so a batch-8/9 regression of the same shape (runPhase.mjs's own
// upcoming decomposition, which these same scenarios also import) goes red
// here instead of silently passing 400+ unrelated tests again.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseModuleSource } from '../../../../test-support/qpo-ratchet/parse.mjs'
import { checkBenchmarksLink, extractImports, extractLocalExports, formatFindings } from './benchmarksLinkCheck.mjs'

const parse = (src) => parseModuleSource(src, 'inline.mjs')

// skills/qa-plan-orchestrator/scripts/test/ -> up to skills/qa-plan-orchestrator/, then into benchmarks/.
const BENCHMARKS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'benchmarks')

describe('extractImports (pure)', () => {
  it('captures named import bindings (pre-alias name) with their specifier and line', () => {
    const ast = parse("import { a, b as c } from '../x.mjs'\n")
    expect(extractImports(ast)).toEqual([{ specifier: '../x.mjs', named: ['a', 'b'], hasDefault: false, hasNamespace: false, line: 1 }])
  })

  it('flags default and namespace imports without treating them as named', () => {
    const ast = parse("import def, { a } from '../x.mjs'\nimport * as ns from '../y.mjs'\n")
    const imports = extractImports(ast)
    expect(imports[0]).toMatchObject({ specifier: '../x.mjs', named: ['a'], hasDefault: true, hasNamespace: false })
    expect(imports[1]).toMatchObject({ specifier: '../y.mjs', named: [], hasDefault: false, hasNamespace: true })
  })

  it('ignores bare/node: specifiers at the caller level (isRelativeSpecifier filters them, not this function)', () => {
    const ast = parse("import { describe } from 'vitest'\nimport { readFile } from 'node:fs/promises'\n")
    expect(extractImports(ast).map((i) => i.specifier)).toEqual(['vitest', 'node:fs/promises'])
  })

  it('extracts a multi-line named-import list identically to a single-line one', () => {
    const ast = parse("import {\n  a,\n  b,\n} from '../x.mjs'\n")
    expect(extractImports(ast)[0].named).toEqual(['a', 'b'])
  })
})

describe('extractLocalExports (pure)', () => {
  it('collects function/class/const declaration names', () => {
    const ast = parse('export function a() {}\nexport class B {}\nexport const c = 1\n')
    const { names, hasDefault } = extractLocalExports(ast)
    expect(names).toEqual(new Set(['a', 'B', 'c']))
    expect(hasDefault).toBe(false)
  })

  it('collects a local export list (no source) directly, with aliasing', () => {
    const ast = parse('const a = 1\nexport { a as b }\n')
    expect(extractLocalExports(ast).names).toEqual(new Set(['b']))
  })

  it('records a re-export-with-source as a reExports entry, not a local name', () => {
    const ast = parse("export { a as b } from '../x.mjs'\n")
    const { names, reExports } = extractLocalExports(ast)
    expect(names).toEqual(new Set())
    expect(reExports).toEqual([{ specifier: '../x.mjs', items: [{ sourceName: 'a', exportedAs: 'b' }] }])
  })
})

describe('checkBenchmarksLink — synthetic trees (proves the mechanism, independent of the real tree state)', () => {
  const dirs = []
  const tempDir = () => {
    const d = mkdtempSync(join(tmpdir(), 'qpo-linkcheck-'))
    dirs.push(d)
    return d
  }
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

  it('reports ok:true for a tree of files whose relative imports all resolve to real exports', async () => {
    const root = tempDir()
    writeFileSync(join(root, 'target.mjs'), 'export function used() { return 1 }\n')
    writeFileSync(join(root, 'consumer.mjs'), "import { used } from './target.mjs'\nused()\n")

    const result = await checkBenchmarksLink(root)
    expect(result.ok, formatFindings(result.findings, root)).toBe(true)
    expect(result.fileCount).toBe(2)
  })

  it('catches exactly the batch-7 bug shape: a named import the target no longer exports', async () => {
    const root = tempDir()
    // Mirrors the real incident: target used to export two names, now exports one.
    writeFileSync(join(root, 'target.mjs'), 'export function stillHere() { return 1 }\n')
    writeFileSync(join(root, 'consumer.mjs'), "import { stillHere, longGone } from './target.mjs'\n")

    const result = await checkBenchmarksLink(root)
    expect(result.ok).toBe(false)
    expect(result.findings).toEqual([
      { file: join(root, 'consumer.mjs'), message: "'./target.mjs' (line 1) does not provide an export named 'longGone'" },
    ])
  })

  it('catches a relative import whose target file does not exist at all', async () => {
    const root = tempDir()
    writeFileSync(join(root, 'consumer.mjs'), "import { anything } from './missing.mjs'\n")

    const result = await checkBenchmarksLink(root)
    expect(result.ok).toBe(false)
    expect(result.findings).toEqual([
      { file: join(root, 'consumer.mjs'), message: "imports './missing.mjs' (line 1) — no such file" },
    ])
  })

  it('resolves a re-export chain across a subdirectory and validates the final name transitively', async () => {
    const root = tempDir()
    mkdirSync(join(root, 'lib'))
    writeFileSync(join(root, 'lib', 'leaf.mjs'), 'export function real() { return 1 }\n')
    writeFileSync(join(root, 'lib', 'facade.mjs'), "export { real as reExported } from './leaf.mjs'\n")
    writeFileSync(join(root, 'consumer.mjs'), "import { reExported } from './lib/facade.mjs'\n")

    const result = await checkBenchmarksLink(root)
    expect(result.ok, formatFindings(result.findings, root)).toBe(true)
  })

  it('catches a broken re-export chain (facade re-exports a name its own target never provided)', async () => {
    const root = tempDir()
    mkdirSync(join(root, 'lib'))
    writeFileSync(join(root, 'lib', 'leaf.mjs'), 'export function real() { return 1 }\n')
    writeFileSync(join(root, 'lib', 'facade.mjs'), "export { neverExisted as reExported } from './leaf.mjs'\n")
    writeFileSync(join(root, 'consumer.mjs'), "import { reExported } from './lib/facade.mjs'\n")

    const result = await checkBenchmarksLink(root)
    expect(result.ok).toBe(false)
    expect(result.findings.some((f) => f.message.includes("does not provide an export named 'neverExisted'"))).toBe(true)
  })

  it('a benchmark file with a genuine syntax error is reported by name, not thrown past the caller', async () => {
    const root = tempDir()
    writeFileSync(join(root, 'broken.mjs'), 'export function (' /* invalid syntax */)

    const result = await checkBenchmarksLink(root)
    expect(result.ok).toBe(false)
    expect(result.findings[0].file).toBe(join(root, 'broken.mjs'))
    expect(result.findings[0].message).toMatch(/fails to parse/)
  })
})

// The actual production gate: every real file under
// skills/qa-plan-orchestrator/benchmarks/ must statically link. This is what
// goes red the next time a decomposition (batch 8's runPhase.mjs, etc.)
// narrows an export surface out from under a benchmark scenario without
// updating the scenario's import.
describe('checkBenchmarksLink — the real skills/qa-plan-orchestrator/benchmarks/ tree', () => {
  it('links cleanly: every relative import resolves to a file that really exports the named binding', async () => {
    const result = await checkBenchmarksLink(BENCHMARKS_ROOT)
    expect(result.ok, formatFindings(result.findings, BENCHMARKS_ROOT)).toBe(true)
    // Sanity floor so a future refactor of walkMjsFiles that silently under-walks
    // (e.g. an over-eager prune) cannot make this test vacuously pass on zero files.
    expect(result.fileCount).toBeGreaterThan(100)
  })
})
