// Pins the facade-routed-import check for the qa-plan-orchestrator dependency
// ratchet: a module imports a name through a compatibility facade (a module
// that only re-exports it) rather than from the name's physical home. This
// recurred in three consecutive decomposition batches and is a latent hard
// break once Batch 9 removes the facades.
//
// Section 1: facadeImportExtraction.mjs — per-module fact extraction (which
// names are physically declared vs merely forwarded), covering every physical
// form (function/const/class/let/var, a local declaration later exported via
// `export { X }`, default) and every forwarding form (`export { a as b } from`,
// `export * from`, `export * as ns from`, and the two-statement
// import-then-bare-export idiom this codebase actually uses throughout).
//
// Section 2: facadeImportAnalysis.mjs — the pure physical-home resolver
// (resolveImportedNamePhysicalHome) against hand-built factsByPath maps, and
// the end-to-end deriveFacadeFindings over real temp-file trees (mirrors
// qpoRatchetImportGraph.test.mjs's buildImportGraph real-tree pattern),
// covering every RED-test category: direct physical (clean), one-level
// `export {X} from`, `export * from`, a two-level chain, physical-wins-over-
// reexport in the same module, a default export, a namespace import (skipped
// — the whole module is the target, not a name), and a genuine unresolvable
// cycle (reported, never silently passed).
//
// Section 3: cli.mjs wiring — facade-routed imports are baselined and gated
// exactly like every other finding type; --update prunes resolved entries and
// refuses to absorb a new one; the real committed tree passes with zero
// unbaselined facade-routed imports (Part 2 emptied that baseline).

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'
import { extractModuleFacts } from '../qpo-ratchet/facadeImportExtraction.mjs'
import {
  resolveImportedNamePhysicalHome,
  deriveFacadeFindings,
  compareFacadeToBaseline,
} from '../qpo-ratchet/facadeImportAnalysis.mjs'
import { buildInventory } from '../qpo-ratchet/inventory.mjs'
import { runCli } from '../qpo-ratchet/cli.mjs'
import { ModuleParseError } from '../qpo-ratchet/parse.mjs'

const REPO_ROOT = repoRoot()

// ---------------------------------------------------------------------------
// Section 1: facadeImportExtraction.mjs
// ---------------------------------------------------------------------------

describe('extractModuleFacts — physical declarations', () => {
  it('a function declaration is physical', () => {
    const facts = extractModuleFacts('export function f() {}\n', 'a.mjs')
    expect(facts.physicalNames).toContain('f')
  })

  it('a const declaration is physical', () => {
    const facts = extractModuleFacts('export const x = 1\n', 'a.mjs')
    expect(facts.physicalNames).toContain('x')
  })

  it('a class declaration is physical', () => {
    const facts = extractModuleFacts('export class C {}\n', 'a.mjs')
    expect(facts.physicalNames).toContain('C')
  })

  it('a let and a var declaration are physical', () => {
    const facts = extractModuleFacts('let a = 1\nvar b = 2\nexport { a, b }\n', 'a.mjs')
    expect(facts.physicalNames).toEqual(['a', 'b'])
  })

  it('a local declaration later exported via export { X } is physical', () => {
    const facts = extractModuleFacts('const a = 1\nexport { a }\n', 'a.mjs')
    expect(facts.physicalNames).toContain('a')
    expect(facts.namedReexports).toEqual([])
  })

  it('a default export (function form) is physical as "default"', () => {
    const facts = extractModuleFacts('export default function f() {}\n', 'a.mjs')
    expect(facts.physicalNames).toContain('default')
  })

  it('a default export (expression form) is physical as "default"', () => {
    const facts = extractModuleFacts('const x = 1\nexport default x\n', 'a.mjs')
    expect(facts.physicalNames).toContain('default')
  })
})

describe('extractModuleFacts — re-export forms', () => {
  it('a direct `export { a as b } from` is a namedReexport, not physical', () => {
    const facts = extractModuleFacts("export { a as b } from './other.mjs'\n", 'a.mjs')
    expect(facts.namedReexports).toEqual([{ exportedName: 'b', importedName: 'a', from: './other.mjs' }])
    expect(facts.physicalNames).toEqual([])
  })

  it('`export * from` is a starReexport', () => {
    const facts = extractModuleFacts("export * from './other.mjs'\n", 'a.mjs')
    expect(facts.starReexports).toEqual(['./other.mjs'])
  })

  it('`export * as ns from` is a namespaceReexport, keyed by the exported name', () => {
    const facts = extractModuleFacts("export * as ns from './other.mjs'\n", 'a.mjs')
    expect(facts.namespaceReexports).toEqual([{ exportedName: 'ns', from: './other.mjs' }])
    expect(facts.starReexports).toEqual([])
  })

  // The actual idiom this codebase uses throughout its facades (e.g.
  // capabilityDraftPersist.mjs, spineResolverInputs.mjs): import a name, then
  // forward it with a BARE local `export { X }` — no `from` clause on the
  // export itself. The local name was never declared in this module, only
  // imported into it, so it must classify as a re-export, not physical.
  it('the import-then-bare-export idiom classifies as a namedReexport sourced from the ORIGINAL import', () => {
    const src = "import { validateThing } from './grounding.mjs'\nexport { validateThing }\n"
    const facts = extractModuleFacts(src, 'facade.mjs')
    expect(facts.physicalNames).toEqual([])
    expect(facts.namedReexports).toEqual([{ exportedName: 'validateThing', importedName: 'validateThing', from: './grounding.mjs' }])
  })

  it('the import-then-bare-export idiom, aliased on both sides, tracks the ORIGINAL imported name', () => {
    const src = "import { validateThing as localName } from './grounding.mjs'\nexport { localName as PublicName }\n"
    const facts = extractModuleFacts(src, 'facade.mjs')
    expect(facts.namedReexports).toEqual([
      { exportedName: 'PublicName', importedName: 'validateThing', from: './grounding.mjs' },
    ])
  })

  it('a default import forwarded via bare export tracks importedName "default"', () => {
    const src = "import Foo from './grounding.mjs'\nexport { Foo as Bar }\n"
    const facts = extractModuleFacts(src, 'facade.mjs')
    expect(facts.namedReexports).toEqual([{ exportedName: 'Bar', importedName: 'default', from: './grounding.mjs' }])
  })
})

describe('extractModuleFacts — physical wins when a module both declares AND star-reexports', () => {
  it('records the physical declaration AND the star reexport independently (resolution decides precedence)', () => {
    const src = "export const X = 1\nexport * from './other.mjs'\n"
    const facts = extractModuleFacts(src, 'a.mjs')
    expect(facts.physicalNames).toContain('X')
    expect(facts.starReexports).toEqual(['./other.mjs'])
  })
})

describe('extractModuleFacts — importedBindings', () => {
  it('extracts a default import, a named import (with alias), and a namespace import, each with its statement line', () => {
    const src = ["import Def from './a.mjs'", "import { x as y } from './b.mjs'", "import * as ns from './c.mjs'", ''].join(
      '\n'
    )
    const facts = extractModuleFacts(src, 'f.mjs')
    expect(facts.importedBindings).toEqual([
      { source: './a.mjs', line: 1, local: 'Def', kind: 'default', imported: 'default' },
      { source: './b.mjs', line: 2, local: 'y', kind: 'named', imported: 'x' },
      { source: './c.mjs', line: 3, local: 'ns', kind: 'namespace', imported: null },
    ])
  })

  it('a side-effect-only import (no specifiers) contributes no bindings', () => {
    const facts = extractModuleFacts("import './a.mjs'\n", 'f.mjs')
    expect(facts.importedBindings).toEqual([])
  })

  it('a combined default+named import in one statement extracts both, same line', () => {
    const facts = extractModuleFacts("import Def, { a, b } from './x.mjs'\n", 'f.mjs')
    expect(facts.importedBindings).toEqual([
      { source: './x.mjs', line: 1, local: 'Def', kind: 'default', imported: 'default' },
      { source: './x.mjs', line: 1, local: 'a', kind: 'named', imported: 'a' },
      { source: './x.mjs', line: 1, local: 'b', kind: 'named', imported: 'b' },
    ])
  })
})

describe('extractModuleFacts — fails closed', () => {
  it('propagates ModuleParseError on unparseable source', () => {
    expect(() => extractModuleFacts('function broken( {', 'broken.mjs')).toThrow(ModuleParseError)
  })
})

// ---------------------------------------------------------------------------
// Section 2: facadeImportAnalysis.mjs — resolveImportedNamePhysicalHome
// (hand-built factsByPath — no filesystem)
// ---------------------------------------------------------------------------

const emptyBindings = () => ({ physicalNames: [], namedReexports: [], starReexports: [], namespaceReexports: [] })

describe('resolveImportedNamePhysicalHome — direct physical (clean)', () => {
  it('resolves to the module itself when the name is physically declared there', () => {
    const facts = new Map([['a.mjs', { ...emptyBindings(), physicalNames: ['X'] }]])
    expect(resolveImportedNamePhysicalHome('X', 'a.mjs', facts)).toEqual({ kind: 'physical', path: 'a.mjs' })
  })
})

describe('resolveImportedNamePhysicalHome — one-level named reexport chain', () => {
  it('follows `export { X } from` to the physical home', () => {
    const facts = new Map([
      ['facade.mjs', { ...emptyBindings(), namedReexports: [{ exportedName: 'X', importedName: 'X', from: './real.mjs' }] }],
      ['real.mjs', { ...emptyBindings(), physicalNames: ['X'] }],
    ])
    expect(resolveImportedNamePhysicalHome('X', 'facade.mjs', facts)).toEqual({ kind: 'physical', path: 'real.mjs' })
  })

  it('follows an aliased chain (exportedName differs from importedName) to the ORIGINAL name at the target', () => {
    const facts = new Map([
      ['facade.mjs', { ...emptyBindings(), namedReexports: [{ exportedName: 'Public', importedName: 'Internal', from: './real.mjs' }] }],
      ['real.mjs', { ...emptyBindings(), physicalNames: ['Internal'] }],
    ])
    expect(resolveImportedNamePhysicalHome('Public', 'facade.mjs', facts)).toEqual({ kind: 'physical', path: 'real.mjs' })
  })
})

describe('resolveImportedNamePhysicalHome — export * from chain', () => {
  it('resolves a name through a single `export * from` hop', () => {
    const facts = new Map([
      ['facade.mjs', { ...emptyBindings(), starReexports: ['./real.mjs'] }],
      ['real.mjs', { ...emptyBindings(), physicalNames: ['X'] }],
    ])
    expect(resolveImportedNamePhysicalHome('X', 'facade.mjs', facts)).toEqual({ kind: 'physical', path: 'real.mjs' })
  })

  it('a two-level `export * from` chain resolves through BOTH hops to the final physical home', () => {
    const facts = new Map([
      ['a.mjs', { ...emptyBindings(), starReexports: ['./b.mjs'] }],
      ['b.mjs', { ...emptyBindings(), starReexports: ['./c.mjs'] }],
      ['c.mjs', { ...emptyBindings(), physicalNames: ['X'] }],
    ])
    expect(resolveImportedNamePhysicalHome('X', 'a.mjs', facts)).toEqual({ kind: 'physical', path: 'c.mjs' })
  })

  it('a two-level chain mixing a named reexport hop then a star hop resolves through both', () => {
    const facts = new Map([
      ['a.mjs', { ...emptyBindings(), namedReexports: [{ exportedName: 'X', importedName: 'X', from: './b.mjs' }] }],
      ['b.mjs', { ...emptyBindings(), starReexports: ['./c.mjs'] }],
      ['c.mjs', { ...emptyBindings(), physicalNames: ['X'] }],
    ])
    expect(resolveImportedNamePhysicalHome('X', 'a.mjs', facts)).toEqual({ kind: 'physical', path: 'c.mjs' })
  })
})

describe('resolveImportedNamePhysicalHome — physical declaration wins over a re-export in the SAME module', () => {
  it('does not chase `export * from` when the name is also physically declared here', () => {
    const facts = new Map([
      ['a.mjs', { ...emptyBindings(), physicalNames: ['X'], starReexports: ['./other.mjs'] }],
      // other.mjs deliberately has NO physicalNames for X — if resolution
      // chased the star reexport instead of stopping at the physical
      // declaration, this would resolve to 'unresolvable', not 'a.mjs'.
      ['other.mjs', emptyBindings()],
    ])
    expect(resolveImportedNamePhysicalHome('X', 'a.mjs', facts)).toEqual({ kind: 'physical', path: 'a.mjs' })
  })
})

describe('resolveImportedNamePhysicalHome — default export', () => {
  it('resolves "default" physically when the module has a default export', () => {
    const facts = new Map([['a.mjs', { ...emptyBindings(), physicalNames: ['default'] }]])
    expect(resolveImportedNamePhysicalHome('default', 'a.mjs', facts)).toEqual({ kind: 'physical', path: 'a.mjs' })
  })

  it('follows a facade default forward to its physical home', () => {
    const facts = new Map([
      ['facade.mjs', { ...emptyBindings(), namedReexports: [{ exportedName: 'default', importedName: 'default', from: './real.mjs' }] }],
      ['real.mjs', { ...emptyBindings(), physicalNames: ['default'] }],
    ])
    expect(resolveImportedNamePhysicalHome('default', 'facade.mjs', facts)).toEqual({ kind: 'physical', path: 'real.mjs' })
  })
})

describe('resolveImportedNamePhysicalHome — export * as ns from', () => {
  it('resolves a name matching the namespace export to the namespace target', () => {
    const facts = new Map([
      ['facade.mjs', { ...emptyBindings(), namespaceReexports: [{ exportedName: 'ns', from: './real.mjs' }] }],
      ['real.mjs', emptyBindings()],
    ])
    expect(resolveImportedNamePhysicalHome('ns', 'facade.mjs', facts)).toEqual({ kind: 'reexport-namespace', path: 'real.mjs' })
  })
})

describe('resolveImportedNamePhysicalHome — unresolvable, reported rather than silently passed', () => {
  it('a genuine cycle (a star-reexports b, b star-reexports a, name never declared) is reported unresolvable', () => {
    const facts = new Map([
      ['a.mjs', { ...emptyBindings(), starReexports: ['./b.mjs'] }],
      ['b.mjs', { ...emptyBindings(), starReexports: ['./a.mjs'] }],
    ])
    const result = resolveImportedNamePhysicalHome('X', 'a.mjs', facts)
    expect(result.kind).toBe('unresolvable')
    expect(result.reason).toBe('cycle')
  })

  it('a name absent from a module with no reexports at all is reported unresolvable (name-not-found)', () => {
    const facts = new Map([['a.mjs', emptyBindings()]])
    const result = resolveImportedNamePhysicalHome('X', 'a.mjs', facts)
    expect(result).toEqual({ kind: 'unresolvable', reason: 'name-not-found', chain: ['a.mjs'] })
  })
})

// ---------------------------------------------------------------------------
// Section 2b: deriveFacadeFindings — end to end over real temp-file trees
// ---------------------------------------------------------------------------

function makeFacadeRepo() {
  const repoRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-facade-'))
  const scriptsDir = join(repoRoot, 'skills/qa-plan-orchestrator/scripts/lib')
  mkdirSync(scriptsDir, { recursive: true })
  return { repoRoot, scriptsDir }
}

const LIB = 'skills/qa-plan-orchestrator/scripts/lib'

async function inventoryFor(repoRoot) {
  return buildInventory(repoRoot)
}

describe('deriveFacadeFindings — end to end, real temp-file trees', () => {
  it('a direct physical import is clean (no finding)', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './real.mjs'\nvalidateThing()\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([])
      expect(facade.unresolvableChains).toEqual([])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('an import through a one-level `export { X } from` facade is reported with file/line/name/importedFrom/physicalHome', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export { validateThing } from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './facade.mjs'\nvalidateThing()\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([
        {
          file: `${LIB}/consumer.mjs`,
          line: 1,
          name: 'validateThing',
          importedFrom: `${LIB}/facade.mjs`,
          physicalHome: `${LIB}/real.mjs`,
        },
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('an import through `export * from` is reported the same way', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export * from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './facade.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([
        expect.objectContaining({ name: 'validateThing', importedFrom: `${LIB}/facade.mjs`, physicalHome: `${LIB}/real.mjs` }),
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('a two-level chain resolves to the FINAL physical home, not the intermediate facade', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'middle.mjs'), "export * from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export { validateThing } from './middle.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './facade.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([
        expect.objectContaining({ importedFrom: `${LIB}/facade.mjs`, physicalHome: `${LIB}/real.mjs` }),
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('a name both physically declared AND re-exported in the same module is clean — physical wins', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'other.mjs'), 'export const unrelated = 1\n')
      writeFileSync(
        join(scriptsDir, 'mixed.mjs'),
        "export function validateThing() {}\nexport * from './other.mjs'\n"
      )
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './mixed.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('a default export imported directly is clean', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export default function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import validateThing from './real.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('a default export forwarded through a facade is reported, naming "default"', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export default function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export { default } from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import validateThing from './facade.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([
        expect.objectContaining({ name: 'default', importedFrom: `${LIB}/facade.mjs`, physicalHome: `${LIB}/real.mjs` }),
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('a namespace import is skipped entirely — the whole module is the target, not a single name', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      // facade.mjs is PURELY a re-export facade — no physical declarations —
      // yet the namespace import must produce zero findings.
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export * from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import * as ns from './facade.mjs'\nns.validateThing()\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([])
      expect(facade.unresolvableChains).toEqual([])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  // The real-world idiom (this codebase's facades): import a name, then
  // forward it with a bare local `export { X }` (no `from` clause). This is
  // what capabilityDraftPersist.mjs / spineResolverInputs.mjs / every other
  // real facade in skills/qa-plan-orchestrator actually does — it must be
  // caught exactly like the direct `export {X} from` form.
  it('the import-then-bare-export idiom is caught exactly like `export {X} from`', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(
        join(scriptsDir, 'facade.mjs'),
        "import { validateThing } from './real.mjs'\nexport { validateThing }\n"
      )
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './facade.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([
        expect.objectContaining({ importedFrom: `${LIB}/facade.mjs`, physicalHome: `${LIB}/real.mjs` }),
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('a genuine unresolvable re-export cycle is reported as an unresolvableChain, never silently clean', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      writeFileSync(join(scriptsDir, 'a.mjs'), "export * from './b.mjs'\n")
      writeFileSync(join(scriptsDir, 'b.mjs'), "export * from './a.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { ghost } from './a.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([])
      expect(facade.unresolvableChains).toEqual([
        expect.objectContaining({ file: `${LIB}/consumer.mjs`, name: 'ghost', importedFrom: `${LIB}/a.mjs` }),
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('a re-export chain stepping outside production scope resolves to that out-of-scope path as a terminal physical home', async () => {
    const { repoRoot, scriptsDir } = makeFacadeRepo()
    try {
      // The facade re-exports from something outside skills/qa-plan-orchestrator/scripts —
      // e.g. a repo-shared lib/ leaf. We have no module record for it, but it
      // is still a real, actionable physical home (this is the exact shape of
      // workflowState.mjs -> lib/json-io.mjs in the real repo).
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export { helper } from '../../../../lib/shared.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { helper } from './facade.mjs'\n")
      const inventory = await inventoryFor(repoRoot)
      const facade = deriveFacadeFindings(inventory.modules)
      expect(facade.facadeRoutedImports).toEqual([
        expect.objectContaining({ name: 'helper', importedFrom: `${LIB}/facade.mjs`, physicalHome: 'lib/shared.mjs' }),
      ])
      expect(facade.unresolvableChains).toEqual([])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})

// ---------------------------------------------------------------------------
// Section 3: compareFacadeToBaseline + cli.mjs wiring
// ---------------------------------------------------------------------------

describe('compareFacadeToBaseline', () => {
  it('ok:true when baseline and current are identical', () => {
    const list = [{ file: 'a.mjs', line: 1, name: 'X', importedFrom: 'f.mjs', physicalHome: 'r.mjs' }]
    expect(compareFacadeToBaseline(list, list)).toEqual({ ok: true, added: [], removed: [] })
  })

  it('reports a new entry as added, ok:false', () => {
    const entry = { file: 'a.mjs', line: 1, name: 'X', importedFrom: 'f.mjs', physicalHome: 'r.mjs' }
    const result = compareFacadeToBaseline([], [entry])
    expect(result.ok).toBe(false)
    expect(result.added).toEqual([entry])
  })

  it('reports a fixed (no-longer-present) baseline entry as removed, ok:true', () => {
    const entry = { file: 'a.mjs', line: 1, name: 'X', importedFrom: 'f.mjs', physicalHome: 'r.mjs' }
    const result = compareFacadeToBaseline([entry], [])
    expect(result.ok).toBe(true)
    expect(result.removed).toEqual([entry])
  })
})

describe('cli.mjs — facade-routed imports gated exactly like other findings', () => {
  function makeFakeRepo() {
    const fakeRoot = mkdtempSync(join(tmpdir(), 'qpo-ratchet-cli-facade-'))
    const scriptsDir = join(fakeRoot, 'skills/qa-plan-orchestrator/scripts/lib')
    const ratchetDir = join(fakeRoot, 'test-support/qpo-ratchet')
    mkdirSync(scriptsDir, { recursive: true })
    mkdirSync(ratchetDir, { recursive: true })
    return { fakeRoot, scriptsDir, ratchetDir }
  }
  const emptyBaseline = () => ({
    oversizedModules: [],
    oversizedFunctions: [],
    cycles: [],
    reverseDeps: [],
    unresolvableDynamic: [],
    facadeRoutedImports: [],
  })
  function writeRatchetFixture(ratchetDir, { baseline, assignments }) {
    writeFileSync(join(ratchetDir, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`)
    writeFileSync(join(ratchetDir, 'assignments.json'), `${JSON.stringify(assignments, null, 2)}\n`)
  }

  it('exits 1 naming the file/name/physical home when a NEW facade-routed import is unbaselined', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export { validateThing } from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './facade.mjs'\n")
      writeRatchetFixture(ratchetDir, {
        baseline: emptyBaseline(),
        assignments: { batches: ['batch-1'], assignments: {} },
      })

      const errors = []
      const code = await runCli([], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })
      expect(code).toBe(1)
      const output = errors.join('\n')
      expect(output).toContain('NEW facade-routed import')
      expect(output).toContain('consumer.mjs')
      expect(output).toContain('validateThing')
      expect(output).toContain('real.mjs')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('exits 0 when the SAME facade-routed import is already baselined', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export { validateThing } from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './facade.mjs'\n")
      const path = 'skills/qa-plan-orchestrator/scripts/lib/consumer.mjs'
      writeRatchetFixture(ratchetDir, {
        baseline: {
          ...emptyBaseline(),
          facadeRoutedImports: [
            {
              file: path,
              line: 1,
              name: 'validateThing',
              importedFrom: 'skills/qa-plan-orchestrator/scripts/lib/facade.mjs',
              physicalHome: 'skills/qa-plan-orchestrator/scripts/lib/real.mjs',
            },
          ],
        },
        assignments: { batches: ['batch-1'], assignments: {} },
      })

      const logs = []
      const code = await runCli([], { repoRoot: fakeRoot, log: (s) => logs.push(s), logError: () => {} })
      expect(code, logs.join('\n')).toBe(0)
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('--update prunes a resolved facade-routed import (the import was fixed)', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      // The import is now DIRECT (fixed) — the baselined finding no longer applies.
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'consumer.mjs'), "import { validateThing } from './real.mjs'\n")
      const path = 'skills/qa-plan-orchestrator/scripts/lib/consumer.mjs'
      writeRatchetFixture(ratchetDir, {
        baseline: {
          ...emptyBaseline(),
          facadeRoutedImports: [
            { file: path, line: 1, name: 'validateThing', importedFrom: 'x.mjs', physicalHome: 'y.mjs' },
          ],
        },
        assignments: { batches: ['batch-1'], assignments: {} },
      })

      const logs = []
      const code = await runCli(['--update'], { repoRoot: fakeRoot, log: (s) => logs.push(s), logError: () => {} })
      expect(code, logs.join('\n')).toBe(0)
      const rewritten = JSON.parse(readFileSync(join(ratchetDir, 'baseline.json'), 'utf8'))
      expect(rewritten.facadeRoutedImports).toEqual([])
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('--update refuses (exits 1, writes nothing) when a NEW facade-routed import appears alongside a resolved one', async () => {
    const { fakeRoot, scriptsDir, ratchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(scriptsDir, 'real.mjs'), 'export function otherThing() {}\nexport function validateThing() {}\n')
      writeFileSync(join(scriptsDir, 'facade.mjs'), "export { validateThing } from './real.mjs'\n")
      // consumer1 now imports directly (resolved); consumer2 is a brand NEW facade-routed import.
      writeFileSync(join(scriptsDir, 'consumer1.mjs'), "import { otherThing } from './real.mjs'\n")
      writeFileSync(join(scriptsDir, 'consumer2.mjs'), "import { validateThing } from './facade.mjs'\n")
      const path1 = 'skills/qa-plan-orchestrator/scripts/lib/consumer1.mjs'
      const baseline = {
        ...emptyBaseline(),
        facadeRoutedImports: [{ file: path1, line: 1, name: 'otherThing', importedFrom: 'x.mjs', physicalHome: 'y.mjs' }],
      }
      const baselinePath = join(ratchetDir, 'baseline.json')
      const originalBytes = `${JSON.stringify(baseline, null, 2)}\n`
      writeFileSync(baselinePath, originalBytes)
      writeFileSync(join(ratchetDir, 'assignments.json'), `${JSON.stringify({ batches: ['batch-1'], assignments: {} }, null, 2)}\n`)

      const errors = []
      const code = await runCli(['--update'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })
      expect(code).toBe(1)
      expect(errors.join('\n')).toMatch(/refused/i)
      expect(readFileSync(baselinePath, 'utf8')).toBe(originalBytes)
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })
})

describe('the committed ratchet baseline is enforcing for facade-routed imports against the real tree', () => {
  it('every facade-routed import found in the real tree is accounted for in baseline.json', async () => {
    const baseline = JSON.parse(readFileSync(join(REPO_ROOT, 'test-support/qpo-ratchet/baseline.json'), 'utf8'))
    const inventory = await buildInventory(REPO_ROOT)
    const facade = deriveFacadeFindings(inventory.modules)
    const comparison = compareFacadeToBaseline(baseline.facadeRoutedImports, facade.facadeRoutedImports)
    expect(comparison.ok, `Unbaselined facade-routed imports:\n${JSON.stringify(comparison.added, null, 2)}`).toBe(true)
    expect(facade.unresolvableChains, `Unresolvable facade chains:\n${JSON.stringify(facade.unresolvableChains, null, 2)}`).toEqual([])
  })

  it('the facade baseline has no stale entries', async () => {
    const baseline = JSON.parse(readFileSync(join(REPO_ROOT, 'test-support/qpo-ratchet/baseline.json'), 'utf8'))
    const inventory = await buildInventory(REPO_ROOT)
    const facade = deriveFacadeFindings(inventory.modules)
    const comparison = compareFacadeToBaseline(baseline.facadeRoutedImports, facade.facadeRoutedImports)
    expect(comparison.removed, `Stale facade baseline entries:\n${JSON.stringify(comparison.removed, null, 2)}`).toEqual([])
  })
})
