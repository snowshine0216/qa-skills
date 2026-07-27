# runStage.mjs Decomposition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (3,744 lines) into a thin CLI entrypoint at its current, permanent path, and put it under a line-count ratchet so it cannot drift again.

**Architecture:** Extend the repo's existing `test-support/qpo-ratchet/` with a scope descriptor so it also measures `skills/qa-browser-test/scripts` (Slice 0), then move code out of `runStage.mjs` into the 15 domain directories that already exist under `scripts/lib/`, one PR per slice. Slice 1 relocates the three exports that form a real `runStage ↔ prepBatch ↔ dispatchBatch` import cycle. Slices 2–8 relocate stage handlers. The file's path never changes, so all 8 `node …/runStage.mjs` call sites in `run.sh`, all 63 referencing test files, and all 6 `SKILL.md` mentions keep working untouched.

**Tech Stack:** Node 22+ (repo runs v25.8.1) via nvm, ESM, vitest, `acorn` (the ratchet's AST parser, an explicit devDependency).

**Spec:** `docs/superpowers/specs/2026-07-27-runstage-decomposition-design.md`

## Global Constraints

- **`skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` must never move.** A stale `${SCRIPT_DIR}/…/*.mjs` path in `run.sh` is a silent no-op that exits 0, not an error.
- **Pure structural movement only.** A moved function body must be byte-identical modulo import lines. Never mix a behavior change into a slice.
- **Behavioral defects found en route are recorded, not fixed** — append to `docs/2026-07-27-qa-browser-test-runstage-decomposition/discovered-defects.md`.
- **Test baseline is 2 failed / 5,862 passed / 4 skipped across 379 files** for `npx vitest run skills/qa-browser-test lib`, measured on a fresh worktree at `origin/main` `e1ba0190`. The 2 failures are `lib/tests/qaSkillDocumentationDiagrams.test.mjs`, pre-existing and out of scope. Every task must land at that number or better.
- **Before treating any timeout as a regression, run `ps aux | grep vitest`.** This machine runs many concurrent worktree sessions.
- **In `runKnowledgeSave`, the idempotent-resume check runs BEFORE the strategy-test-run usability assertion. Do not reorder these.** Reversing them makes a legitimately finalized run get skipped instead of marked completed. This was a real bug caught by `runStageKnowledgeSave.test.mjs`.
- **Every slice from 1 onward requires a `baseline.json` hand-edit.** Moving a function changes its `path::name` baseline key, so the ratchet reports it as a NEW violation and `--update` refuses to write. This is documented behavior, not a bug.
- Node is sourced with `export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"` in any fresh shell.
- Run any skill's `run.sh` from the **main repo**, never a worktree — `run_dir()` derives paths from the script's own location.

---

## File Structure

**Slice 0 — ratchet scope (modify):**

| File | Responsibility after this slice |
| --- | --- |
| `test-support/qpo-ratchet/scopes.mjs` *(new)* | The scope registry. One record per measured skill: production root, entrypoints, baseline path, assignments path. Pure data + a `resolveScope` lookup. |
| `test-support/qpo-ratchet/scope.mjs` | `isProductionModule` / `listProductionModules` take an optional scope; default stays qpo so no existing caller changes. |
| `test-support/qpo-ratchet/graphAnalysis.mjs` | `CENTRAL_ENTRYPOINTS` keeps its current value and meaning (re-exported from `scopes.mjs`'s qpo record) so its existing test stays valid. |
| `test-support/qpo-ratchet/importGraph.mjs` | `resolveSpecifier` / `buildImportGraph` thread a scope through to `isProductionModule`. |
| `test-support/qpo-ratchet/inventory.mjs` | `buildInventory` threads a scope. |
| `test-support/qpo-ratchet/facadeImportAnalysis.mjs` | `deriveFacadeFindings` threads a scope through to `resolveSpecifier`. |
| `test-support/qpo-ratchet/cli.mjs` | Accepts a leading `--scope <id>`; resolves baseline/assignments paths from the scope record instead of two module constants. |
| `test-support/qbt-ratchet/baseline.json` *(new, data only)* | qa-browser-test's grandfathered violations. |
| `test-support/qbt-ratchet/assignments.json` *(new, data only)* | Which slice owns each qa-browser-test violation. |
| `test-support/tests/qbtRatchetGate.test.mjs` *(new)* | Makes the qa-browser-test ratchet enforcing inside the ordinary vitest run. |
| `package.json` | Adds `ratchet:qbt` and `ratchet:qbt:close`. |

**Slice 1 — cycle-break (new modules):**

| File | Responsibility |
| --- | --- |
| `skills/qa-browser-test/scripts/lib/pipeline/stageLimits.mjs` | The `MAX_SPAWN_ATTEMPTS` cap, so scheduling code no longer has to reach into the CLI entrypoint for it. |
| `skills/qa-browser-test/scripts/lib/progress-tracking/progressRead.mjs` | Tolerant progress reads: the `PROGRESS_MISSING`-swallowing wrappers over `progressRepository.readProgress`. |
| `skills/qa-browser-test/scripts/lib/coverage-contract/unitScheduling.mjs` | Pure scheduling predicates and the manifest→dependency-view projection. |
| `skills/qa-browser-test/scripts/lib/coverage-contract/eligibilityInputs.mjs` | The one shared construction of per-unit eligibility inputs, plus the resume-reopen probe. |
| `skills/qa-browser-test/scripts/lib/coverage-contract/blockedReasons.mjs` | Persisting *why* a unit did not run, across task.json and both progress-store shapes. |
| `skills/qa-browser-test/scripts/lib/scenario-execution/executionRequests.mjs` | The one shared prompt/scratch/lane assembly for already-selected units. |

Six modules rather than one, because the moved region is ~307 lines and **a brand-new file must never be born into the baseline**. Each of the six lands under 200 lines.

**Slices 2–8** create files listed in each task; none moves `runStage.mjs`.

---

## The Extraction Procedure

Slices 1–8 are all the same shape. Each slice's task spells out its own symbols, targets and imports; these are the mechanics they share. Read this once.

1. **Move, do not retype.** Cut the symbol's full region — its leading comment block through its closing brace — and paste it into the target file unchanged. The only permitted edits are: adding `export`, and rewriting the module's own `import` lines to reach dependencies from the new location.
2. **Import back into `runStage.mjs`.** Every remaining use site in `runStage.mjs` keeps compiling because the symbol is imported from its new home. The task lists the exact use-site line numbers as of `origin/main` `e1ba0190`.
3. **Never create a new violation.** After moving, run `npm run ratchet:qbt -- --report` and check the new file's `lines` and `oversizedFunctions`. If a new module exceeds 200 lines, split it before committing.
4. **Hand-edit the baseline for renames.** A moved oversized function changes key from `…/runStage.mjs::name` to `…/newFile.mjs::name`. Edit that entry's `path` in `test-support/qbt-ratchet/baseline.json` in place, keeping its recorded `lines`. Do not wait for `--update`; it refuses to write in this state.
5. **Verify, in this order:** full suite → `npm run ratchet:qbt` → commit.
6. **One PR per slice.** Never batch two slices into one PR.

`--close-batch slice-N` is only a meaningful gate for **slice-8**, where `runStage.mjs` itself must reach the absolute limits. For slices 1–7 the biting gates are the full suite plus `npm run ratchet:qbt`, which fails on any newly oversized module or function, any new cycle, and any new reverse dependency the extraction introduces. Do not report a vacuous `--close-batch slice-3` as evidence.

### Two conventions added during execution

These emerged from a contradiction in this plan's own constraints and were ruled on by the repository owner. They bind every remaining slice.

**Relocation-born module entries are sanctioned baseline additions.** Byte-identity forbids splitting a function, but `runObjectCreation` (268 AST lines) and `runExecution` (565) each exceed the 200-line *module* limit on their own — so any module housing one is born oversized, with no prior entry to rename. Adding an `oversizedModules` entry for such a module is categorically distinct from absorbing a genuine regression, and is permitted, provided each instance is recorded at its slice naming the source function and its line count. This does **not** sanction raising an existing entry's `lines`.

Such modules go in the **`relocated`** batch — not `slice-8` (which is reserved for `runStage.mjs` alone, so the terminal gate stays passable) and not `deferred` (which means the 45 pre-existing oversized modules this project never touches).

**What `relocated` actually holds** (widened in Slice 4, and worth stating precisely because `computeViolationPaths` unions module-level and function-level violations into one path list): **any path whose only ratchet violation is a byte-identically relocated function — whether or not the containing module is itself oversized.** Slice 4 put `initStage.mjs` (185 lines) and `dependencyClassificationStage.mjs` (148) in the batch even though both modules are comfortably compliant, because each still houses a relocated function over 50 lines, and `validateAssignments` fails on any unassigned violation path. Do not assign a path that is not a violation at all. The definition above is the reason — **not** the machinery, which will not catch you: `validateAssignments` computes `assignedButNotAViolation` but deliberately excludes it from `ok` (`ratchet.mjs:196-198`) and `formatComparison` never prints it, so a spurious assignment passes silently. Slice 4 correctly left the compliant `seedAwarePrompt.mjs` unassigned.

**Lower `runStage.mjs`'s recorded `lines` at every slice close.** `pruneBaseline` never lowers a still-present entry, so without this the file's shrink is invisible to its own gate and leaves regrowth headroom unprotected. This hand-edit tightens the gate and is the mirror image of the contested one that loosens it.

---

## Task 1: Scope registry

**Files:**
- Create: `test-support/qpo-ratchet/scopes.mjs`
- Test: `test-support/tests/qpoRatchetScopes.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `QPO_SCOPE`, `QBT_SCOPE`, `SCOPES`, `resolveScope(id)` — each scope record is `{ id, productionRoot, entrypoints, baselinePath, assignmentsPath }` with all paths POSIX and repo-relative.

- [ ] **Step 1: Write the failing test**

```javascript
// test-support/tests/qpoRatchetScopes.test.mjs
// The scope registry is the single source of truth for which trees the
// ratchet measures. A typo in a productionRoot silently measures nothing
// and reports a clean tree, so every field is pinned by value here.

import { describe, it, expect } from 'vitest'
import { QPO_SCOPE, QBT_SCOPE, SCOPES, resolveScope } from '../qpo-ratchet/scopes.mjs'

describe('scope registry', () => {
  it('QPO_SCOPE keeps the values the ratchet shipped with', () => {
    expect(QPO_SCOPE.id).toBe('qpo')
    expect(QPO_SCOPE.productionRoot).toBe('skills/qa-plan-orchestrator/scripts')
    expect(QPO_SCOPE.baselinePath).toBe('test-support/qpo-ratchet/baseline.json')
    expect(QPO_SCOPE.assignmentsPath).toBe('test-support/qpo-ratchet/assignments.json')
    expect(QPO_SCOPE.entrypoints).toEqual([
      'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
      'skills/qa-plan-orchestrator/scripts/lib/refine.mjs',
      'skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs',
      'skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs',
      'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs',
      'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs',
    ])
  })

  it('QBT_SCOPE names qa-browser-test and its single CLI entrypoint', () => {
    expect(QBT_SCOPE.id).toBe('qbt')
    expect(QBT_SCOPE.productionRoot).toBe('skills/qa-browser-test/scripts')
    expect(QBT_SCOPE.baselinePath).toBe('test-support/qbt-ratchet/baseline.json')
    expect(QBT_SCOPE.assignmentsPath).toBe('test-support/qbt-ratchet/assignments.json')
    expect(QBT_SCOPE.entrypoints).toEqual([
      'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs',
    ])
  })

  it('resolveScope returns the record for a known id', () => {
    expect(resolveScope('qpo')).toBe(QPO_SCOPE)
    expect(resolveScope('qbt')).toBe(QBT_SCOPE)
  })

  // Two assertions rather than one loose /nope.*qpo.*qbt/s: the first pins
  // that the rejected id is echoed back, the second pins the exact SORTED
  // listing. resolveScope sorts, like every other output in this ratchet, so
  // an ordering-coupled regex would be asserting the wrong thing.
  it('resolveScope throws on an unknown id, naming the bad id and the valid ids', () => {
    expect(() => resolveScope('nope')).toThrow(/Unknown ratchet scope "nope"/)
    expect(() => resolveScope('nope')).toThrow(/Valid scopes: qbt, qpo/)
  })

  it('SCOPES is keyed by id', () => {
    expect(Object.keys(SCOPES).sort()).toEqual(['qbt', 'qpo'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test-support/tests/qpoRatchetScopes.test.mjs`
Expected: FAIL — `Failed to resolve import "../qpo-ratchet/scopes.mjs"`

- [ ] **Step 3: Write the registry**

```javascript
// test-support/qpo-ratchet/scopes.mjs
// The registry of trees this ratchet measures. Each record is the complete
// set of facts that make the otherwise scope-agnostic measurement core
// (measure/parse/inventory/importGraph/facadeImportAnalysis/ratchet) point
// at one skill: which files are production, which are composition
// entrypoints nothing else may import, and where that scope's committed
// baseline + assignments live.
//
// Pure data. Adding a scope here plus its two JSON files and one gate test
// is the whole cost of putting another skill under the ratchet.

/** qa-plan-orchestrator — the original scope (WS0-1). */
export const QPO_SCOPE = {
  id: 'qpo',
  productionRoot: 'skills/qa-plan-orchestrator/scripts',
  entrypoints: [
    'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
    'skills/qa-plan-orchestrator/scripts/lib/refine.mjs',
    // every top-level CLI root under scripts/:
    'skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs',
    'skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs',
    'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs',
    'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs',
  ],
  baselinePath: 'test-support/qpo-ratchet/baseline.json',
  assignmentsPath: 'test-support/qpo-ratchet/assignments.json',
}

/** qa-browser-test — added for the runStage.mjs decomposition. Its single
 * entrypoint is the CLI run.sh invokes by literal path at 8 call sites. */
export const QBT_SCOPE = {
  id: 'qbt',
  productionRoot: 'skills/qa-browser-test/scripts',
  entrypoints: ['skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'],
  baselinePath: 'test-support/qbt-ratchet/baseline.json',
  assignmentsPath: 'test-support/qbt-ratchet/assignments.json',
}

export const SCOPES = { qpo: QPO_SCOPE, qbt: QBT_SCOPE }

/** Throws on an unknown id rather than defaulting — a mistyped --scope must
 * never silently measure the wrong tree and report it clean. */
export function resolveScope(id) {
  const scope = SCOPES[id]
  if (!scope) throw new Error(`Unknown ratchet scope "${id}". Valid scopes: ${Object.keys(SCOPES).sort().join(', ')}`)
  return scope
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test-support/tests/qpoRatchetScopes.test.mjs`
Expected: PASS, 5 tests

- [ ] **Step 5: Commit**

```bash
git add test-support/qpo-ratchet/scopes.mjs test-support/tests/qpoRatchetScopes.test.mjs
git commit -m "feat(ratchet): add the scope registry"
```

---

## Task 2: Thread the scope through the measurement core

**Files:**
- Modify: `test-support/qpo-ratchet/scope.mjs:10-11,20-44,66-70`
- Modify: `test-support/qpo-ratchet/importGraph.mjs:19,73-76,84-88,101-114`
- Modify: `test-support/qpo-ratchet/inventory.mjs:16,57-59`
- Modify: `test-support/qpo-ratchet/facadeImportAnalysis.mjs:120-127,136`
- Modify: `test-support/qpo-ratchet/graphAnalysis.mjs:14-22`
- Test: `test-support/tests/qpoRatchetScopeThreading.test.mjs`

**Interfaces:**
- Consumes: `QPO_SCOPE`, `QBT_SCOPE` from Task 1.
- Produces: `isProductionModule(relPath, scope = QPO_SCOPE)`, `listProductionModules(repoRoot, scope = QPO_SCOPE)`, `resolveSpecifier(fromRelPath, specifier, scope = QPO_SCOPE)`, `buildImportGraph(repoRoot, files, scope = QPO_SCOPE)`, `buildInventory(repoRoot, scope = QPO_SCOPE)`, `deriveFacadeFindings(modules, scope = QPO_SCOPE)`. Every default preserves today's behavior, so the 12 existing `test-support/tests/qpo*.test.mjs` files need no edits.

- [ ] **Step 1: Write the failing test**

```javascript
// test-support/tests/qpoRatchetScopeThreading.test.mjs
// Pins that the measurement core is genuinely scope-parameterized and that
// the qpo default is unchanged. Without the second assertion in each pair a
// scope argument that is accepted and then ignored would pass silently —
// and would report every other skill as having zero production files.

import { describe, it, expect } from 'vitest'
import { repoRoot } from '../testRoots.mjs'
import { QPO_SCOPE, QBT_SCOPE } from '../qpo-ratchet/scopes.mjs'
import { isProductionModule, listProductionModules } from '../qpo-ratchet/scope.mjs'
import { resolveSpecifier, buildImportGraph } from '../qpo-ratchet/importGraph.mjs'
import { buildInventory } from '../qpo-ratchet/inventory.mjs'

const REPO_ROOT = repoRoot()
const QBT_RUNSTAGE = 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'
const QPO_RUNPHASE = 'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs'

describe('isProductionModule is scope-parameterized, qpo by default', () => {
  it('defaults to qpo', () => {
    expect(isProductionModule(QPO_RUNPHASE)).toBe(true)
    expect(isProductionModule(QBT_RUNSTAGE)).toBe(false)
  })

  it('accepts an explicit qbt scope', () => {
    expect(isProductionModule(QBT_RUNSTAGE, QBT_SCOPE)).toBe(true)
    expect(isProductionModule(QPO_RUNPHASE, QBT_SCOPE)).toBe(false)
  })

  it('still excludes the scope-relative test subtree and .test.mjs files', () => {
    expect(isProductionModule('skills/qa-browser-test/scripts/test/foo.mjs', QBT_SCOPE)).toBe(false)
    expect(isProductionModule('skills/qa-browser-test/scripts/lib/a.test.mjs', QBT_SCOPE)).toBe(false)
    expect(isProductionModule('skills/qa-browser-test/scripts/lib/fixtures/a.mjs', QBT_SCOPE)).toBe(false)
  })
})

describe('listProductionModules honours the scope', () => {
  it('lists qa-browser-test production modules including runStage.mjs', async () => {
    const files = await listProductionModules(REPO_ROOT, QBT_SCOPE)
    expect(files).toContain(QBT_RUNSTAGE)
    expect(files.every((f) => f.startsWith('skills/qa-browser-test/scripts/'))).toBe(true)
    expect(files.some((f) => f.includes('/scripts/test/'))).toBe(false)
  })
})

describe('resolveSpecifier honours the scope', () => {
  it('resolves a qbt-internal relative import only under the qbt scope', () => {
    const from = 'skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs'
    expect(resolveSpecifier(from, '../pipeline/runStage.mjs', QBT_SCOPE)).toBe(QBT_RUNSTAGE)
    expect(resolveSpecifier(from, '../pipeline/runStage.mjs')).toBeNull()
  })
})

describe('the graph and inventory reach qa-browser-test under the qbt scope', () => {
  it('buildImportGraph produces real edges, not an empty graph', async () => {
    const files = await listProductionModules(REPO_ROOT, QBT_SCOPE)
    const graph = await buildImportGraph(REPO_ROOT, files, QBT_SCOPE)
    expect(graph.edges.length).toBeGreaterThan(100)
  })

  it('buildInventory measures runStage.mjs rather than reporting zero files', async () => {
    const inventory = await buildInventory(REPO_ROOT, QBT_SCOPE)
    expect(inventory.totals.files).toBeGreaterThan(100)
    const runStage = inventory.modules.find((m) => m.path === QBT_RUNSTAGE)
    expect(runStage).toBeDefined()
    expect(runStage.lines).toBeGreaterThan(1000)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test-support/tests/qpoRatchetScopeThreading.test.mjs`
Expected: FAIL — `isProductionModule` ignores its second argument, so `isProductionModule(QBT_RUNSTAGE, QBT_SCOPE)` returns `false`.

- [ ] **Step 3: Parameterize `scope.mjs`**

Replace the module-level `PRODUCTION_ROOT` / `PRODUCTION_ROOT_SEGMENT_COUNT` constants with per-call derivation from the scope argument:

```javascript
import { readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { QPO_SCOPE } from './scopes.mjs'

const PRUNED_DIR_NAMES = new Set(['node_modules', 'fixtures'])
const toPosix = (relPath) => relPath.split(sep).join('/')

export function isProductionModule(relPath, scope = QPO_SCOPE) {
  const root = scope.productionRoot
  const posixPath = toPosix(relPath)
  if (!posixPath.startsWith(`${root}/`)) return false
  if (!posixPath.endsWith('.mjs')) return false

  const segments = posixPath.split('/')
  const basename = segments[segments.length - 1]
  if (basename.endsWith('.test.mjs')) return false

  const afterRoot = segments.slice(root.split('/').length)
  if (afterRoot[0] === 'test') return false
  if (afterRoot.some((segment) => PRUNED_DIR_NAMES.has(segment))) return false

  return true
}

export async function listProductionModules(repoRoot, scope = QPO_SCOPE) {
  const rootDir = join(repoRoot, scope.productionRoot)
  const candidates = await walk(rootDir, repoRoot, scope)
  return candidates.filter((p) => isProductionModule(p, scope)).sort()
}

async function walk(dir, repoRoot, scope) {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (shouldPruneDir(entry.name, fullPath, repoRoot, scope)) return []
        return walk(fullPath, repoRoot, scope)
      }
      return [toPosix(relative(repoRoot, fullPath))]
    })
  )
  return nested.flat()
}

function shouldPruneDir(name, fullPath, repoRoot, scope) {
  if (PRUNED_DIR_NAMES.has(name)) return true
  const relPath = toPosix(relative(repoRoot, fullPath))
  return relPath === `${scope.productionRoot}/test`
}
```

Keep the existing header comment, updating "qa-plan-orchestrator size ratchet" to "the size ratchet, for whichever scope is passed".

- [ ] **Step 4: Thread the scope through `importGraph.mjs`**

Change three signatures and pass the argument down; nothing else in the file moves.

```javascript
import { QPO_SCOPE } from './scopes.mjs'

export function resolveSpecifier(fromRelPath, specifier, scope = QPO_SCOPE) {
  const resolved = resolveRelativeSpecifierPath(fromRelPath, specifier)
  return resolved !== null && isProductionModule(resolved, scope) ? resolved : null
}

export async function buildImportGraph(repoRoot, files, scope = QPO_SCOPE) {
  const sortedFiles = [...files].sort()
  const perFile = await Promise.all(sortedFiles.map((relPath) => readAndExtract(repoRoot, relPath)))

  const edges = dedupeEdges(perFile.flatMap(({ relPath, specifiers }) => edgesForFile(relPath, specifiers, scope)))
  const unresolvableDynamic = perFile
    .flatMap(({ relPath, specifiers }) => specifiers.unresolvableDynamic.map((u) => ({ file: relPath, line: u.line })))
    .sort(compareUnresolvable)

  return { nodes: sortedFiles, edges, unresolvableDynamic }
}

function edgesForFile(fromRelPath, specifiers, scope) {
  return [
    ...edgesForKind(fromRelPath, specifiers.static, 'static', scope),
    ...edgesForKind(fromRelPath, specifiers.reexport, 'reexport', scope),
    ...edgesForKind(fromRelPath, specifiers.dynamic, 'dynamic', scope),
  ]
}

function edgesForKind(fromRelPath, specifierList, kind, scope) {
  return specifierList
    .map((specifier) => resolveSpecifier(fromRelPath, specifier, scope))
    .filter((resolved) => resolved !== null)
    .map((to) => ({ from: fromRelPath, to, kind }))
}
```

- [ ] **Step 5: Thread the scope through `inventory.mjs` and `facadeImportAnalysis.mjs`**

```javascript
// inventory.mjs
import { QPO_SCOPE } from './scopes.mjs'

export async function buildInventory(repoRoot, scope = QPO_SCOPE) {
  const files = await listProductionModules(repoRoot, scope)
  const graph = await buildImportGraph(repoRoot, files, scope)
  const sources = await Promise.all(files.map((relPath) => readFile(join(repoRoot, relPath), 'utf8')))
  const modules = files
    .map((relPath, i) => buildModuleRecord(sources[i], relPath, graph))
    .sort((a, b) => (a.path < b.path ? -1 : 1))

  return {
    generatedFrom: { fileCount: files.length },
    modules,
    totals: {
      files: files.length,
      modulesOver200: modules.filter((m) => m.lines > 200).length,
      functionsOver50: modules.reduce((sum, m) => sum + m.oversizedFunctions.length, 0),
    },
  }
}
```

```javascript
// facadeImportAnalysis.mjs — deriveFacadeFindings threads scope down to
// analyzeModuleImports, which calls resolveSpecifier at line 136.
import { QPO_SCOPE } from './scopes.mjs'

export function deriveFacadeFindings(modules, scope = QPO_SCOPE) {
  const factsByPath = new Map(modules.map((m) => [m.path, m.exportBindings]))
  const classified = modules.flatMap((m) => analyzeModuleImports(m, factsByPath, scope))
  return {
    facadeRoutedImports: classified.filter((c) => c.type === 'facade').map(stripType).sort(compareFindings),
    unresolvableChains: classified.filter((c) => c.type === 'unresolvable').map(stripType).sort(compareFindings),
  }
}
```

Add the `scope` parameter to `analyzeModuleImports` and to whichever internal helper reaches the `resolveSpecifier(fromPath, binding.source)` call at line 136, passing it through. Do not change any other logic.

- [ ] **Step 6: Re-point `graphAnalysis.mjs`'s `CENTRAL_ENTRYPOINTS` at the registry**

The existing constant keeps its exact value and its existing test (`qpoRatchetGraphAnalysis.test.mjs`) keeps passing, but there is now one source of truth:

```javascript
import { QPO_SCOPE } from './scopes.mjs'

/** @deprecated for new code — pass `scope.entrypoints` explicitly.
 * Retained as the qpo default for `deriveFindings`. */
export const CENTRAL_ENTRYPOINTS = QPO_SCOPE.entrypoints
```

- [ ] **Step 7: Run the new test and the whole ratchet suite**

Run: `npx vitest run test-support/tests/`
Expected: PASS — the new threading test plus all 12 pre-existing `qpo*.test.mjs` files green, no edits to any of them.

- [ ] **Step 8: Commit**

```bash
git add test-support/qpo-ratchet/ test-support/tests/qpoRatchetScopeThreading.test.mjs
git commit -m "feat(ratchet): thread a scope descriptor through the measurement core"
```

---

## Task 3: `--scope` on the CLI

**Files:**
- Modify: `test-support/qpo-ratchet/cli.mjs:28-57,60-101,114-189`
- Modify: `package.json:30-31`
- Test: `test-support/tests/qpoRatchetScopeCli.test.mjs`

**Interfaces:**
- Consumes: `resolveScope` from Task 1; the scope-taking core from Task 2.
- Produces: `runCli(argv, options)` accepting an optional leading `--scope <id>`; `options.scope` is no longer needed because the flag carries it. Baseline and assignments paths come from the resolved scope record.

- [ ] **Step 1: Write the failing test**

```javascript
// test-support/tests/qpoRatchetScopeCli.test.mjs
// --scope must compose with every existing flag and must fail loudly on a
// bad id. A --scope that parsed as "unknown flag" would exit 2 and read as
// a usage error rather than as the wrong tree being measured.

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCli } from '../qpo-ratchet/cli.mjs'

const EMPTY_BASELINE = {
  oversizedModules: [], oversizedFunctions: [], cycles: [],
  reverseDeps: [], unresolvableDynamic: [], facadeRoutedImports: [],
}

function makeFakeRepo() {
  const fakeRoot = mkdtempSync(join(tmpdir(), 'ratchet-scope-cli-'))
  const qbtDir = join(fakeRoot, 'skills/qa-browser-test/scripts/lib')
  const qbtRatchetDir = join(fakeRoot, 'test-support/qbt-ratchet')
  mkdirSync(qbtDir, { recursive: true })
  mkdirSync(qbtRatchetDir, { recursive: true })
  return { fakeRoot, qbtDir, qbtRatchetDir }
}

const linesOf = (n, statement) =>
  `${Array.from({ length: n - 1 }, (_, i) => `// pad ${i}`).join('\n')}\n${statement}\n`

describe('cli.mjs --scope', () => {
  it('an unknown scope id exits 2 and lists the valid ids', async () => {
    const errors = []
    const code = await runCli(['--scope', 'nope'], { log: () => {}, logError: (s) => errors.push(s) })
    expect(code).toBe(2)
    expect(errors.join('\n')).toMatch(/nope/)
    expect(errors.join('\n')).toMatch(/qbt/)
  })

  it('--scope qbt reads the qbt baseline, not the qpo one', async () => {
    const { fakeRoot, qbtDir, qbtRatchetDir } = makeFakeRepo()
    try {
      // A 250-line module with an empty qbt baseline is a NEW violation.
      writeFileSync(join(qbtDir, 'big.mjs'), linesOf(250, 'export const x = 1'))
      writeFileSync(join(qbtRatchetDir, 'baseline.json'), `${JSON.stringify(EMPTY_BASELINE, null, 2)}\n`)
      writeFileSync(join(qbtRatchetDir, 'assignments.json'), `${JSON.stringify({ batches: [], assignments: {} }, null, 2)}\n`)

      const errors = []
      const code = await runCli(['--scope', 'qbt'], { repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s) })

      expect(code).toBe(1)
      expect(errors.join('\n')).toContain('skills/qa-browser-test/scripts/lib/big.mjs')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('--scope composes with --update and writes the qbt baseline only', async () => {
    const { fakeRoot, qbtDir, qbtRatchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(qbtDir, 'small.mjs'), linesOf(50, 'export const s = 1'))
      const stale = {
        ...EMPTY_BASELINE,
        oversizedModules: [{ path: 'skills/qa-browser-test/scripts/lib/small.mjs', lines: 210 }],
      }
      const baselinePath = join(qbtRatchetDir, 'baseline.json')
      writeFileSync(baselinePath, `${JSON.stringify(stale, null, 2)}\n`)

      const code = await runCli(['--scope', 'qbt', '--update'], { repoRoot: fakeRoot, log: () => {}, logError: () => {} })

      expect(code).toBe(0)
      expect(JSON.parse(readFileSync(baselinePath, 'utf8')).oversizedModules).toEqual([])
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('--scope composes with --close-batch', async () => {
    const { fakeRoot, qbtDir, qbtRatchetDir } = makeFakeRepo()
    try {
      writeFileSync(join(qbtDir, 'big.mjs'), linesOf(250, 'export const x = 1'))
      const baseline = {
        ...EMPTY_BASELINE,
        oversizedModules: [{ path: 'skills/qa-browser-test/scripts/lib/big.mjs', lines: 250 }],
      }
      writeFileSync(join(qbtRatchetDir, 'baseline.json'), `${JSON.stringify(baseline, null, 2)}\n`)
      writeFileSync(join(qbtRatchetDir, 'assignments.json'), `${JSON.stringify({
        batches: ['slice-1'],
        assignments: { 'skills/qa-browser-test/scripts/lib/big.mjs': 'slice-1' },
      }, null, 2)}\n`)

      const errors = []
      const code = await runCli(['--scope', 'qbt', '--close-batch', 'slice-1'], {
        repoRoot: fakeRoot, log: () => {}, logError: (s) => errors.push(s),
      })

      // 250 lines against the absolute 200 limit — the batch cannot close.
      expect(code).toBe(1)
      expect(errors.join('\n')).toContain('big.mjs')
    } finally {
      rmSync(fakeRoot, { recursive: true, force: true })
    }
  })

  it('with no --scope, every existing invocation still means qpo', async () => {
    const logs = []
    const code = await runCli(['--help'], { log: (s) => logs.push(s), logError: () => {} })
    expect(code).toBe(0)
    expect(logs.join('\n')).toMatch(/Usage: node test-support\/qpo-ratchet\/cli\.mjs/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test-support/tests/qpoRatchetScopeCli.test.mjs`
Expected: FAIL — `parseFlag` classifies `['--scope','nope']` as `{kind:'unknown'}` and the message never mentions `qbt`.

- [ ] **Step 3: Strip a leading `--scope <id>` in `parseFlag`, then parse as before**

```javascript
import { resolveScope, QPO_SCOPE } from './scopes.mjs'

// A leading `--scope <id>` is consumed here and the REMAINING argv is parsed
// exactly as before, so every pre-existing invocation and every pinned
// parseFlag behavior (unknown flag -> exit 2, bare --update, --close-batch
// <id>) is byte-identical when the flag is absent.
function splitScope(argv) {
  if (argv[0] !== '--scope') return { scopeId: QPO_SCOPE.id, rest: argv }
  return { scopeId: argv[1], rest: argv.slice(2) }
}
```

`runCli` resolves the scope before dispatching, and returns 2 with the thrown message when the id is unknown:

```javascript
export async function runCli(argv, options = {}) {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT
  const log = options.log ?? console.log
  const logError = options.logError ?? console.error

  const { scopeId, rest } = splitScope(argv)
  let scope
  try {
    scope = resolveScope(scopeId)
  } catch (err) {
    logError(`${err.message}\n\n${USAGE}`)
    return 2
  }

  const flag = parseFlag(rest)
  if (flag.kind === 'unknown') {
    logError(`Unknown flag: ${flag.name}\n\n${USAGE}`)
    return 2
  }
  if (flag.kind === 'help') { log(USAGE); return 0 }
  if (flag.kind === 'report') { log(JSON.stringify(await buildInventory(repoRoot, scope), null, 2)); return 0 }
  if (flag.kind === 'update') return runUpdate(repoRoot, scope, log, logError)
  if (flag.kind === 'close-batch') return runCloseBatch(repoRoot, scope, flag.batchId, log, logError)
  return runCheck(repoRoot, scope, log, logError)
}
```

- [ ] **Step 4: Resolve baseline/assignments from the scope**

Delete `BASELINE_RELATIVE_PATH` and `ASSIGNMENTS_RELATIVE_PATH`. Thread `scope` into `loadCurrentFindings`, `runCheck`, `runUpdate` and `runCloseBatch`, replacing each `join(repoRoot, BASELINE_RELATIVE_PATH)` with `join(repoRoot, scope.baselinePath)` and each `join(repoRoot, ASSIGNMENTS_RELATIVE_PATH)` with `join(repoRoot, scope.assignmentsPath)`:

```javascript
async function loadCurrentFindings(repoRoot, scope) {
  const inventory = await buildInventory(repoRoot, scope)
  const files = await listProductionModules(repoRoot, scope)
  const graph = await buildImportGraph(repoRoot, files, scope)
  return {
    inventory,
    findings: deriveFindings(inventory.modules, graph, scope.entrypoints),
    facade: deriveFacadeFindings(inventory.modules, scope),
  }
}
```

Add `--scope <id>` to `USAGE` above the `(no flag)` line: `  --scope <id>  Which tree to measure: qpo (default) or qbt.` Leave the rest of `USAGE` — including the rename hard-block note that `qpoRatchetGate.test.mjs` asserts on — untouched.

- [ ] **Step 5: Add the npm scripts**

In `package.json`, after the two existing `ratchet:qpo*` entries:

```json
    "ratchet:qbt": "node test-support/qpo-ratchet/cli.mjs --scope qbt",
    "ratchet:qbt:close": "node test-support/qpo-ratchet/cli.mjs --scope qbt --close-batch"
```

- [ ] **Step 6: Run the whole ratchet suite**

Run: `npx vitest run test-support/tests/`
Expected: PASS, including all 12 pre-existing `qpo*.test.mjs` files unedited.

- [ ] **Step 7: Commit**

```bash
git add test-support/qpo-ratchet/cli.mjs package.json test-support/tests/qpoRatchetScopeCli.test.mjs
git commit -m "feat(ratchet): add --scope to the CLI and wire ratchet:qbt"
```

---

## Task 4: Seed the qa-browser-test baseline and assignments

**Files:**
- Create: `test-support/qbt-ratchet/baseline.json`
- Create: `test-support/qbt-ratchet/assignments.json`

**Interfaces:**
- Consumes: `npm run ratchet:qbt -- --report` from Task 3.
- Produces: the two committed JSON artifacts every later slice checks against. `assignments.json` uses batch ids `slice-1` … `slice-8` plus `deferred`.

- [ ] **Step 1: Generate the current findings**

```bash
node test-support/qpo-ratchet/cli.mjs --scope qbt --report > /tmp/qbt-inventory.json
```

Expected shape: `totals.files` around 153, `totals.modulesOver200` around 46, `totals.functionsOver50` around 49. These are the values measured at `origin/main` `e1ba0190`; if they differ materially, main has moved and the numbers in this plan and the spec need re-measuring before continuing.

- [ ] **Step 2: Write `baseline.json` from those findings**

Create `test-support/qbt-ratchet/` and write the six-key baseline recording current reality exactly. Build it with the ratchet's own derivation rather than by hand so the shapes cannot drift:

```bash
node --input-type=module -e "
import { writeFile, mkdir } from 'node:fs/promises'
import { buildInventory } from './test-support/qpo-ratchet/inventory.mjs'
import { listProductionModules } from './test-support/qpo-ratchet/scope.mjs'
import { buildImportGraph } from './test-support/qpo-ratchet/importGraph.mjs'
import { deriveFindings } from './test-support/qpo-ratchet/ratchet.mjs'
import { deriveFacadeFindings } from './test-support/qpo-ratchet/facadeImportAnalysis.mjs'
import { QBT_SCOPE } from './test-support/qpo-ratchet/scopes.mjs'

const repoRoot = process.cwd()
const inventory = await buildInventory(repoRoot, QBT_SCOPE)
const files = await listProductionModules(repoRoot, QBT_SCOPE)
const graph = await buildImportGraph(repoRoot, files, QBT_SCOPE)
const f = deriveFindings(inventory.modules, graph, QBT_SCOPE.entrypoints)
const facade = deriveFacadeFindings(inventory.modules, QBT_SCOPE)

const baseline = {
  oversizedModules: f.oversizedModules,
  oversizedFunctions: f.oversizedFunctions,
  cycles: f.cycles,
  reverseDeps: f.reverseDeps,
  unresolvableDynamic: f.unresolvableDynamic,
  facadeRoutedImports: facade.facadeRoutedImports,
}
await mkdir('test-support/qbt-ratchet', { recursive: true })
await writeFile('test-support/qbt-ratchet/baseline.json', JSON.stringify(baseline, null, 2) + '\n')
console.log(JSON.stringify({
  modules: baseline.oversizedModules.length,
  functions: baseline.oversizedFunctions.length,
  cycles: baseline.cycles.length,
  reverseDeps: baseline.reverseDeps.length,
  facade: baseline.facadeRoutedImports.length,
}))
"
```

Expected output: `{"modules":46,"functions":49,"cycles":3,"reverseDeps":2,"facade":8}`

- [ ] **Step 3: Write `assignments.json`**

Every violation path must be assigned to a known batch or the gate fails. `runStage.mjs` belongs to `slice-8`, where it must finally reach the absolute limits; the other 45 oversized modules are explicitly deferred and out of scope for this project. (A third batch, `relocated`, was added during execution — see The Extraction Procedure.)

```bash
node --input-type=module -e "
import { writeFile, readFile } from 'node:fs/promises'
import { computeViolationPaths } from './test-support/qpo-ratchet/ratchet.mjs'

const baseline = JSON.parse(await readFile('test-support/qbt-ratchet/baseline.json', 'utf8'))
const RUNSTAGE = 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'
const paths = computeViolationPaths(baseline)
const assignments = Object.fromEntries(
  paths.sort().map((p) => [p, p === RUNSTAGE ? 'slice-8' : 'deferred'])
)
await writeFile('test-support/qbt-ratchet/assignments.json', JSON.stringify({
  batches: ['slice-1','slice-2','slice-3','slice-4','slice-5','slice-6','slice-7','slice-8','deferred'],
  assignments,
}, null, 2) + '\n')
console.log('assigned', paths.length, 'violation paths')
"
```

Expected output: `assigned 52 violation paths`

- [ ] **Step 4: Verify the seeded gate is green**

Run: `npm run ratchet:qbt`
Expected: `OK — no ratchet regressions, all violations assigned.`, exit 0.

- [ ] **Step 5: Commit**

```bash
git add test-support/qbt-ratchet/
git commit -m "feat(ratchet): seed the qa-browser-test baseline and slice assignments"
```

---

## Task 5: Make the qa-browser-test ratchet enforcing, and prove it bites

**Files:**
- Create: `test-support/tests/qbtRatchetGate.test.mjs`
- Create: `docs/2026-07-27-qa-browser-test-runstage-decomposition/progress.md`
- Create: `docs/2026-07-27-qa-browser-test-runstage-decomposition/discovered-defects.md`

**Interfaces:**
- Consumes: everything from Tasks 1–4.
- Produces: the vitest gate that runs on every `npx vitest run`. No exported symbols.

- [ ] **Step 1: Write the gate test**

```javascript
// test-support/tests/qbtRatchetGate.test.mjs
// The repo test that makes the qa-browser-test size + dependency ratchet
// ENFORCING rather than descriptive: it builds current findings from the
// real tree and compares them against the committed
// test-support/qbt-ratchet/{baseline,assignments}.json. A regression — a
// module or function that grew, a new cycle, a new reverse dependency, an
// unassigned violation, or a baseline entry that should have been pruned —
// fails here naming the file/metric/values.
//
// Mirrors qpoRatchetGate.test.mjs's first three cases. The CLI-behavior
// cases are NOT duplicated: cli.mjs is one implementation shared by both
// scopes and is already covered there and in qpoRatchetScopeCli.test.mjs.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../testRoots.mjs'
import { spawnResilient } from '../spawnResilient.mjs'
import { buildInventory } from '../qpo-ratchet/inventory.mjs'
import { listProductionModules } from '../qpo-ratchet/scope.mjs'
import { buildImportGraph } from '../qpo-ratchet/importGraph.mjs'
import { compareToBaseline, deriveFindings, computeViolationPaths, validateAssignments } from '../qpo-ratchet/ratchet.mjs'
import { QBT_SCOPE } from '../qpo-ratchet/scopes.mjs'

const REPO_ROOT = repoRoot()
const BASELINE_PATH = join(REPO_ROOT, QBT_SCOPE.baselinePath)
const ASSIGNMENTS_PATH = join(REPO_ROOT, QBT_SCOPE.assignmentsPath)

async function loadRealFindings() {
  const inventory = await buildInventory(REPO_ROOT, QBT_SCOPE)
  const files = await listProductionModules(REPO_ROOT, QBT_SCOPE)
  const graph = await buildImportGraph(REPO_ROOT, files, QBT_SCOPE)
  return deriveFindings(inventory.modules, graph, QBT_SCOPE.entrypoints)
}

describe('the committed qa-browser-test baseline is enforcing against the real tree', () => {
  it('compareToBaseline reports ok:true, naming any regression concretely on failure', async () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
    const comparison = compareToBaseline(baseline, await loadRealFindings())
    expect(comparison.ok, `Ratchet regressions found:\n${JSON.stringify({
      newOversizedModules: comparison.newOversizedModules,
      grownModules: comparison.grownModules,
      newOversizedFunctions: comparison.newOversizedFunctions,
      grownFunctions: comparison.grownFunctions,
      newCycles: comparison.newCycles,
      newReverseDeps: comparison.newReverseDeps,
    }, null, 2)}`).toBe(true)
  })

  it('validateAssignments passes against the committed assignments.json', async () => {
    const assignments = JSON.parse(readFileSync(ASSIGNMENTS_PATH, 'utf8'))
    const result = validateAssignments(assignments, computeViolationPaths(await loadRealFindings()))
    expect(result, `assignments.json is out of sync:\n${JSON.stringify(result, null, 2)}`)
      .toEqual(expect.objectContaining({ ok: true, unassigned: [], unknownBatch: [] }))
  })

  it('the baseline contains no stale entries — everything that reached compliance has been pruned', async () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
    const comparison = compareToBaseline(baseline, await loadRealFindings())
    expect(comparison.staleBaselineEntries,
      `baseline.json has already-compliant entries — run 'npm run ratchet:qbt -- --update':\n${JSON.stringify(comparison.staleBaselineEntries, null, 2)}`
    ).toEqual([])
  })

  it('exits 0 as a real subprocess against the committed tree', () => {
    const result = spawnResilient(process.execPath,
      ['test-support/qpo-ratchet/cli.mjs', '--scope', 'qbt'],
      { cwd: REPO_ROOT, encoding: 'utf8' })
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
  })
})
```

- [ ] **Step 2: Run it against the seeded baseline**

Run: `npx vitest run test-support/tests/qbtRatchetGate.test.mjs`
Expected: PASS, 4 tests.

- [ ] **Step 3: Prove the gate bites — mutate**

Append 60 lines of comments to a currently-compliant qa-browser-test module so it crosses 200 lines:

```bash
node -e "
const fs=require('fs');
const p='skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs';
fs.appendFileSync(p, '\n'+Array.from({length:400},(_,i)=>'// ratchet bite probe '+i).join('\n')+'\n');
console.log('grew', p, 'to', fs.readFileSync(p,'utf8').split('\n').length, 'lines');
"
```

- [ ] **Step 4: Observe red**

Run: `npx vitest run test-support/tests/qbtRatchetGate.test.mjs`
Expected: **FAIL** on the first case, with a message naming `skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs` under `newOversizedModules`.

Also run: `npm run ratchet:qbt`
Expected: exit 1, `RATCHET REGRESSIONS:` naming the same file.

Record the observed failure text in `progress.md` — this is the evidence that the gate is live, and it is the one thing a later reader cannot reconstruct.

- [ ] **Step 5: Revert and re-confirm green**

```bash
git checkout -- skills/qa-browser-test/scripts/lib/coverage-contract/eligibility.mjs
npx vitest run test-support/tests/qbtRatchetGate.test.mjs
npm run ratchet:qbt
```
Expected: PASS and exit 0. Confirm `git status --porcelain` shows no residue from the probe.

- [ ] **Step 6: Start the project doc set**

Create `docs/2026-07-27-qa-browser-test-runstage-decomposition/progress.md` with a "Slice 0" entry recording: the seeded baseline counts, the exact mutation used in Step 3, the exact failure text observed in Step 4, and confirmation of the revert.

Create `docs/2026-07-27-qa-browser-test-runstage-decomposition/discovered-defects.md` with its first entry, which is already known and must not be fixed:

> **D1 — `runStage.mjs` hand-rolls its main guard and is unguarded against the symlink failure mode.**
> `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs:3621-3626` compares `import.meta.url` against `realpathSync(process.argv[1])` locally instead of using the shared `lib/isMainModule.mjs`, and the file is **absent** from `test-support/tests/mainGuardSymlink.test.mjs`'s hand-maintained `ENTRY_POINTS` list. That list exists precisely to catch entrypoints that silently exit 0 when reached through this repo's `.claude/skills/<name> → skills/<name>` symlink. Not fixed here: this project is structural-movement-only. Fixing it is a one-line import swap plus one `ENTRY_POINTS` entry, and deserves its own PR and its own reviewer.

- [ ] **Step 7: Run the full suite**

Run: `npx vitest run skills/qa-browser-test lib test-support`
Expected: the 2 known `qaSkillDocumentationDiagrams` failures and nothing else.

- [ ] **Step 8: Commit and open the PR**

```bash
git add test-support/tests/qbtRatchetGate.test.mjs docs/2026-07-27-qa-browser-test-runstage-decomposition/
git commit -m "feat(ratchet): make the qa-browser-test gate enforcing, with bite proof"
git push -u origin claude/qa-browser-runstage-decomp-plan
gh pr create --title "feat(ratchet): put qa-browser-test under the size + dependency ratchet" --body "Slice 0 of the runStage.mjs decomposition. Adds a scope descriptor to the existing ratchet, seeds qa-browser-test's baseline (46 oversized modules, 49 oversized functions, 3 cycles, 2 reverse deps, 8 facade-routed imports across 153 files), and makes it enforcing via a vitest gate. Includes the mutate-observe-revert proof that the gate bites. No production code changed."
```

---

## Task 6: Slice 1 — break the `runStage ↔ prepBatch ↔ dispatchBatch` cycle

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/pipeline/stageLimits.mjs`
- Create: `skills/qa-browser-test/scripts/lib/progress-tracking/progressRead.mjs`
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/unitScheduling.mjs`
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/eligibilityInputs.mjs`
- Create: `skills/qa-browser-test/scripts/lib/coverage-contract/blockedReasons.mjs`
- Create: `skills/qa-browser-test/scripts/lib/scenario-execution/executionRequests.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` — remove the moved regions, add imports
- Modify: `skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs` — repoint its `../pipeline/runStage.mjs` import
- Modify: `skills/qa-browser-test/scripts/lib/batch/dispatchBatch.mjs` — repoint its `../pipeline/runStage.mjs` import
- Modify: `test-support/qbt-ratchet/baseline.json` — hand-edit one key, then prune
- Test: the existing suite; add `skills/qa-browser-test/scripts/test/coverage-contract/eligibilityInputs.test.mjs` only if a moved symbol loses its only test

**Interfaces:**
- Consumes: the ratchet from Tasks 1–5.
- Produces:
  - `stageLimits.mjs` → `MAX_SPAWN_ATTEMPTS: number`
  - `progressRead.mjs` → `readProgressOrNull(runDir)`, `readProgressTextOrNull(runDir)`, `resolveProgressPath(runDir)`
  - `unitScheduling.mjs` → `SCHEDULING_BLOCK_CODES: Set<string>`, `isSchedulingBlocked(scenario)`, `statusForScheduling(scenario)`, `isObjectEntryReady(entry)`, `buildDependencyView(manifest, unitId)`
  - `eligibilityInputs.mjs` → `computeSetupBlockedUnits(runDir, manifest)`, `buildEligibilityInputs({task, runDir, coverageManifest})`, `hasReopenableBlockedUnit({task, runDir})`
  - `blockedReasons.mjs` → `persistBlockedReasons({task, runDir, blocked, coverageManifest})`
  - `executionRequests.mjs` → `buildExecutionRequests({run}, opts)`

  `runStage.mjs` re-exports **nothing**; every consumer imports from the physical home. That is what dissolves the cycle.

- [ ] **Step 1: Record the pre-move measurement**

```bash
npm run ratchet:qbt -- --report | node -e "
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
  const inv=JSON.parse(s);
  const m=inv.modules.find(x=>x.path.endsWith('pipeline/runStage.mjs'));
  console.log('runStage.mjs lines:', m.lines, '| oversized fns:', m.oversizedFunctions.length);
});"
```
Expected: `runStage.mjs lines: 3744 | oversized fns: 14`

- [ ] **Step 2: Create `stageLimits.mjs`**

```javascript
// skills/qa-browser-test/scripts/lib/pipeline/stageLimits.mjs
// Shared pipeline limits. Extracted from runStage.mjs so scheduling and
// batch code can read the spawn cap without importing the CLI entrypoint —
// that import direction was half of the runStage <-> prepBatch/dispatchBatch
// cycle.

// Max times a stage can emit SPAWN_MANIFEST before erroring out
export const MAX_SPAWN_ATTEMPTS = 3
```

Delete `runStage.mjs:103-104` (the comment and the `const`) and add to its import block:

```javascript
import { MAX_SPAWN_ATTEMPTS } from './stageLimits.mjs'
```

`runStage.mjs` still uses it at lines 285, 594, 601, 625, 633, 991, 1142, 1150, 1674 and elsewhere — all keep working via the import.

- [ ] **Step 3: Create `progressRead.mjs`**

Move `readProgressOrNull`, `readProgressTextOrNull` and `resolveProgressPath` — each with its full leading comment block — out of `runStage.mjs` (the region ending at line 234) into the new file, adding `export` to `readProgressOrNull` and `resolveProgressPath` (they are currently module-private). The file's only import is `import { readProgress } from './progressRepository.mjs'`.

Then in `runStage.mjs` add:

```javascript
import { readProgressOrNull, readProgressTextOrNull, resolveProgressPath } from '../progress-tracking/progressRead.mjs'
```

Remaining `runStage.mjs` use sites that this keeps alive: `readProgressOrNull` at 1224; `readProgressTextOrNull` at 1135, 2587, 2616, 3294; `resolveProgressPath` at 2757, 3023.

- [ ] **Step 4: Create `unitScheduling.mjs`**

Move, verbatim with their comment blocks: `SCHEDULING_BLOCK_CODES` (from line 2145), `isSchedulingBlocked`, `statusForScheduling`, `isObjectEntryReady`, and `buildDependencyView` (from line 955). Its imports are `deriveStatusFromComponents` from `../object-provisioning/componentReadiness.mjs`.

`runStage.mjs` adds:

```javascript
import { SCHEDULING_BLOCK_CODES, isSchedulingBlocked, statusForScheduling, isObjectEntryReady, buildDependencyView } from '../coverage-contract/unitScheduling.mjs'
```

Remaining use sites kept alive: `isSchedulingBlocked` at 2681, 2984, 3252; `isObjectEntryReady` at 3029, 3034; `buildDependencyView` at 978 (inside `isUnitEligibleInRun`, which stays until Slice 7).

- [ ] **Step 5: Create `eligibilityInputs.mjs`**

Move `computeSetupBlockedUnits` (from line 1017), `buildEligibilityInputs` (from line 2293) and `hasReopenableBlockedUnit` (from line 2386), each with its full comment block. Its imports: `MAX_SPAWN_ATTEMPTS` from `../pipeline/stageLimits.mjs`; `statusForScheduling`, `buildDependencyView` from `./unitScheduling.mjs`; `evaluateUnitEligibility`, `findBlockingSetupCheck` from `./eligibility.mjs`; `resolveRequirements`, `buildObjectEntryLookup` from `./objectRequirements.mjs`; `readObjectsManifest` from `../object-provisioning/objectsManifest.mjs`; `readEvents` from `../unit-commit/eventsLogger.mjs`; `unitCheckJournalPath`, `scenarioContainerDir` from `../unit-commit/unitContainer.mjs`; `readJson` from `../../../../../lib/json-io.mjs`; `join` from `node:path`. Keep the lazy `await import('../test-plan/subObjectV1.mjs')` exactly as it is — it is deliberate, and the reason is documented at `runStage.mjs:36-38`.

`runStage.mjs` adds:

```javascript
import { computeSetupBlockedUnits, buildEligibilityInputs, hasReopenableBlockedUnit } from '../coverage-contract/eligibilityInputs.mjs'
```

Remaining use sites kept alive: `buildEligibilityInputs` at 2930; `hasReopenableBlockedUnit` at 2570.

- [ ] **Step 6: Create `blockedReasons.mjs` and `executionRequests.mjs`**

`blockedReasons.mjs` takes `persistBlockedReasons` (from line 2212) plus the module-private `V2_MONOLITH_MARKER_RE` (line 2192) it depends on, with both comment blocks. Its imports: `SCHEDULING_BLOCK_CODES` from `./unitScheduling.mjs`; `updateScenarioStatus` from `../run-context/workflowState.mjs`; `readProgressOrNull` from `../progress-tracking/progressRead.mjs`; `writeLegacyProgress` from `../progress-tracking/progressRepository.mjs`. Its four `await import(...)` calls move unchanged.

`executionRequests.mjs` takes `buildExecutionRequests` (from line 2420) with its comment block. Its imports: `derivePhase2PromptOpts` from `./phase2Wiring.mjs`; `buildScenarioPrompt` from `./scenarioRunner.mjs`; `assignLanes` from `../browser-session/laneScheduler.mjs`; `attemptScratchDir` from `../unit-commit/unitContainer.mjs`; `mkdir` from `node:fs/promises`.

`runStage.mjs` adds:

```javascript
import { persistBlockedReasons } from '../coverage-contract/blockedReasons.mjs'
import { buildExecutionRequests } from '../scenario-execution/executionRequests.mjs'
```

Remaining use site kept alive: `persistBlockedReasons` at 2961.

- [ ] **Step 7: Repoint the two batch modules — this is the actual cycle-break**

In both `skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs` and `skills/qa-browser-test/scripts/lib/batch/dispatchBatch.mjs`, delete the `import { buildEligibilityInputs, buildExecutionRequests, readProgressTextOrNull } from '../pipeline/runStage.mjs'` line and replace it with:

```javascript
import { buildEligibilityInputs } from '../coverage-contract/eligibilityInputs.mjs'
import { buildExecutionRequests } from '../scenario-execution/executionRequests.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
```

Neither file may retain any import of `../pipeline/runStage.mjs`. Verify:

```bash
grep -n "pipeline/runStage" skills/qa-browser-test/scripts/lib/batch/*.mjs
```
Expected: no output.

- [ ] **Step 8: Check no new module was born oversized**

```bash
npm run ratchet:qbt -- --report | node -e "
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
  const inv=JSON.parse(s);
  ['pipeline/stageLimits','progress-tracking/progressRead','coverage-contract/unitScheduling','coverage-contract/eligibilityInputs','coverage-contract/blockedReasons','scenario-execution/executionRequests']
    .forEach(n=>{const m=inv.modules.find(x=>x.path.includes(n));
      console.log((m?String(m.lines).padStart(5):'  ???'), n, m?('fns>50: '+m.oversizedFunctions.map(f=>f.name+'='+f.lines).join(',')||'none'):'MISSING');});
});"
```
Expected: every one of the six under 200 lines. `eligibilityInputs.mjs` is expected to report `buildEligibilityInputs=78` — that one moved function is still oversized, and Step 9 handles it. If any module exceeds 200, split it along the pure-predicate / I/O seam before continuing; never add a brand-new file to the baseline.

- [ ] **Step 9: Hand-edit the baseline for the moved oversized function**

`buildEligibilityInputs` changed key from `…/pipeline/runStage.mjs::buildEligibilityInputs` to `…/coverage-contract/eligibilityInputs.mjs::buildEligibilityInputs`. The ratchet reports that as a NEW violation and `--update` refuses to write. Edit `test-support/qbt-ratchet/baseline.json` in place: find the `oversizedFunctions` entry whose `path` ends `pipeline/runStage.mjs` and whose `name` is `buildEligibilityInputs`, and change only its `path` to `skills/qa-browser-test/scripts/lib/coverage-contract/eligibilityInputs.mjs`. Keep its recorded `lines` value unchanged.

Then add the new path to `test-support/qbt-ratchet/assignments.json` under `"deferred"` — it is a violation this project does not undertake to fix.

- [ ] **Step 10: Prune the resolved cycle and reverse dependencies**

```bash
npm run ratchet:qbt -- --update
```
Expected: exit 0, `Pruned 3 stale baseline entries.` — the `runStage ↔ prepBatch ↔ dispatchBatch` cycle plus both `batch/* → runStage.mjs` reverse dependencies.

Confirm in the rewritten `test-support/qbt-ratchet/baseline.json` that `cycles` now holds 2 entries (the two object-provisioning ones, out of scope) and `reverseDeps` is `[]`.

- [ ] **Step 11: Run the gate and the full suite**

```bash
npm run ratchet:qbt
npx vitest run skills/qa-browser-test lib test-support
```
Expected: exit 0 from the ratchet; the suite at 2 failed / 5,862 passed / 4 skipped or better. Before treating any timeout as a regression, run `ps aux | grep vitest`.

- [ ] **Step 12: Verify the moved code is byte-identical**

```bash
git diff -M --stat HEAD
git diff -M HEAD -- skills/qa-browser-test/scripts/lib | grep -E "^[+-]" | grep -vE "^[+-]{3}" | grep -vE "^[+-](import |export |$|//)" | head -40
```
Expected: no surviving line that changes a statement. Anything that appears here is a behavior change smuggled into a structural slice — revert it.

- [ ] **Step 13: Log progress and commit**

Append a "Slice 1" section to `docs/2026-07-27-qa-browser-test-runstage-decomposition/progress.md` recording `runStage.mjs`'s new line count, the six new modules with their line counts, and the pruned findings.

```bash
git add skills/qa-browser-test/scripts/lib test-support/qbt-ratchet docs/2026-07-27-qa-browser-test-runstage-decomposition/progress.md
git commit -m "refactor(qa-browser-test): break the runStage/prepBatch/dispatchBatch import cycle

Moves the three exports batch/ consumed from the CLI entrypoint into six
physical homes under coverage-contract/, scenario-execution/,
progress-tracking/ and pipeline/. Pure relocation: no statement changed.
Prunes 1 cycle and both domain->entrypoint reverse dependencies from the
qa-browser-test baseline."
```

Open the PR for Slice 1 before starting Slice 2.

---

## Tasks 7–13: Slices 2–8

> **Every line number below is stale.** They were measured at `origin/main` `e1ba0190`. Slice 1 removed 419 lines from `runStage.mjs` and Slice 2 removed another 425; each later slice shifts them again. **Locate every symbol by name and re-measure before cutting.** Treat the line numbers as historical orientation only.
>
> **The symbol groupings are also unverified.** They were derived from a declaration map, not a call graph, and two have already proved wrong: Slice 2's findings helpers turned out to serve later-slice stages rather than `runObjectCreation`, and `runObjectCreation` depended on an unlisted local (`spawnSignal`) whose naive import-back would have re-created the cycle Slice 1 removed. Before cutting, map each listed symbol's real callers and its own dependencies, and escalate anything the list does not cover rather than improvising.

Each of these is one PR and follows **The Extraction Procedure** above in full: measure before, move verbatim, check no new module is born oversized, hand-edit the baseline for every renamed oversized function, run the gate, run the full suite, verify byte-identity with `git diff -M`, log progress, commit.

For each slice below, the symbols listed are the complete set to move — a symbol not listed stays in `runStage.mjs` until its own slice.

### Task 7 — Slice 2: object creation

**Files:** Create `skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs`; modify `runStage.mjs`.

**Move:** `runObjectCreation` (line 1765, 268 AST lines), `buildFindingsSectionForReport` (2034), `collectZeroFindingObjectEntries` (2079), `hasAnyScenarioResult` (2097), `findJustCompletedZeroFindingsScenario` (2107), `warnIncompleteObjectsAtHandoff` (262), `mergeProfilesTransform` (1752 — despite its name it belongs here, not with `runProfileCollection`; its only use site is line 1854, inside `runObjectCreation`).

**Baseline hand-edit:** `runObjectCreation` (268 lines) moves key to `object-provisioning/objectCreationStage.mjs::runObjectCreation`.

**Watch:** `runObjectCreation` has **3 direct importers** (`skills/qa-browser-test/scripts/test/*`) plus 1 subprocess test file. Repoint the 3 import statements in the same commit; the subprocess test needs no change because the path is stable.

**Expected new-module size:** ~500 lines, so it must split. Seam: the stage driver (`runObjectCreation`) in `objectCreationStage.mjs`, and the findings/zero-finding helpers in their own module. `runObjectCreation` is 268 AST lines and cannot be split without breaking byte-identity, so its module is **born oversized** — a relocation-born entry, assigned to the `relocated` batch (see The Extraction Procedure).

> **Corrected after execution.** This paragraph originally sent the helpers to `object-provisioning/objectCreationFindings.mjs` and assigned the new module to `slice-8` "until Slice 8 work reduces it." Both were wrong. Three of the four helpers (`buildFindingsSectionForReport`, `hasAnyScenarioResult`, `findJustCompletedZeroFindingsScenario`) are called from `runFinalReport` and `runExecution`, not from `runObjectCreation`, so they went to `unit-commit/findingsSummary.mjs` beside the existing `findingsTracker.mjs`. And nothing in slices 3–8 touches `runObjectCreation`, so parking it in `slice-8` made the terminal gate permanently unpassable. Also: `runObjectCreation` calls `spawnSignal`, an unlisted local dependency, which was hoisted to `pipeline/spawnSignal.mjs` as an authorized 8th symbol.

### Task 8 — Slice 3: review and gate routing

**Files:** Create `skills/qa-browser-test/scripts/lib/review/reviewStage.mjs`; modify `runStage.mjs`.

**Move:** `runReview` (1558, 176 lines), `runCoverageGate` (1220), `handleGateViolation` (1251), `routeShardedGateViolation` (1349), `stopOnUnroutableGateViolation` (1396), `promptReviewExhaustion` (1418), `grantReviewExhaustionBatch` (1438), `grantReviewExhaustionWaiver` (1454), `handleReviewExhausted` (1475), `dispatchShardedReview` (1528), `materializeReviewResultSnapshot` (247).

**Baseline hand-edit:** `runReview` (176 lines).

**Watch:** `runReview` has 1 direct importer. The moved block is ~530 lines — split into `reviewStage.mjs` (the driver) and `review/gateViolationRouting.mjs` (the six gate/exhaustion handlers).

### Task 9 — Slice 4: init and dependency classification

**Files:** Create `skills/qa-browser-test/scripts/lib/pipeline/initStage.mjs` and `skills/qa-browser-test/scripts/lib/object-provisioning/dependencyClassificationStage.mjs`; modify `runStage.mjs`.

**Move to `initStage.mjs`:** `runInit` (382, 169 lines), `buildStage2SeedAwarePrompt` (316), `assertSeedEntriesPreserved` (335).
**Move to `dependencyClassificationStage.mjs`:** `runDependencyClassification` (552, 125 lines).

**Baseline hand-edits:** `runInit` (169), `runDependencyClassification` (125).

**Watch:** `buildStage2SeedAwarePrompt` and `assertSeedEntriesPreserved` each have 1 direct importer (`stage2SeedBranch.test.mjs`). The lazy `inventoryQuery.mjs` import inside `buildStage2SeedAwarePrompt` must stay lazy — `runStage.mjs:36-38` documents why: partial test fixtures do not ship the strategy-object-inventory skill.

### Task 10 — Slice 5: test plan and manifest generation

**Files:** Create `skills/qa-browser-test/scripts/lib/test-plan/testPlanStage.mjs` and `skills/qa-browser-test/scripts/lib/coverage-contract/manifestGeneration.mjs`; modify `runStage.mjs`.

**Move to `testPlanStage.mjs`:** `runTestPlan` (1083, 119 lines), `loadPendingRewriteRequests` (1073).
**Move to `manifestGeneration.mjs`:** `generateCoverageExecutionManifest` (803, 119 lines), `isCoverageContractV2` (775), `resolveExecutionContractForRun` (794), `assertManifestNotStale` (933).

**Baseline hand-edits:** `runTestPlan` (119), `generateCoverageExecutionManifest` (119).

**Watch:** `generateCoverageExecutionManifest` has **5 direct importers** — the largest import fan-out of any single export in the file. Repoint all five in the same commit: `bcin8194Compat.e2e.test.mjs`, `coverageContractE2E.test.mjs`, and the three under `test/coverage-contract/`.

### Task 11 — Slice 6: reporting stages

**Files:** Create `skills/qa-browser-test/scripts/lib/run-reporting/reportingStages.mjs`; modify `runStage.mjs`.

**Move:** `runFinalReport` (3194, 154 lines), `runKnowledgeSave` (3135, 52 lines), `runReproReport` (3358), `runSuggestionGeneration` (3349), `runGithubIssues` (3365), `maybeWriteDerivedRunUsage` (3188).

**Baseline hand-edits:** `runFinalReport` (154), `runKnowledgeSave` (52).

**Watch — this is the one ordering hazard in the whole project.** Inside `runKnowledgeSave`, the idempotent-resume check runs **before** the strategy-test-run usability assertion, and it uses the non-throwing `resolveStrategyTestRunDir`. **Do not reorder them.** Reversing the two makes a legitimately finalized strategy-test run get skipped instead of marked completed. `runStageKnowledgeSave.test.mjs` catches it; do not "fix" a failure there by weakening the test.

### Task 12 — Slice 7: execution

**Files:** Create `skills/qa-browser-test/scripts/lib/pipeline/executionStage.mjs` plus sub-modules; modify `runStage.mjs`.

**Move:** `runExecution` (2559, **565 AST lines**), `runV3Execution` (2499, 59), `v3DispatchEntries` (2451), `emitV3ExecutionManifest` (2469), `assertV3RolloutMode` (2489), `applyV2SchedulerSideEffects` (1037), `emitExpansionForTerminalFailures` (987), `isUnitEligibleInRun` (974).

**Baseline hand-edits:** `runExecution` (565), `runV3Execution` (59).

**Watch:** the best-covered stage in the file — **13 test files** drive `execution` through a real subprocess — but also the most entangled: v1/v2/v3 branching, the v3 execution runtime, scheduler side-effects, lane assignment, gate waivers. **Expect to split this into two PRs**: 7a moves the v3 cluster (`runV3Execution`, `v3DispatchEntries`, `emitV3ExecutionManifest`, `assertV3RolloutMode`) and the v2 scheduler side-effects into `coverage-contract/v3ExecutionDispatch.mjs`; 7b moves `runExecution` itself. Splitting is the expected outcome here, not a failure.

`isUnitEligibleInRun` has 1 direct importer (`runStageArtifactReady.test.mjs`) — repoint it.

### Task 13 — Slice 8: the entrypoint itself

**Files:** Create `skills/qa-browser-test/scripts/lib/pipeline/cliArgs.mjs` and `skills/qa-browser-test/scripts/lib/pipeline/stageDispatch.mjs`; move the deprecated meta-writers into `skills/qa-browser-test/scripts/lib/unit-commit/legacyMeta.mjs` and the session closers into `skills/qa-browser-test/scripts/lib/browser-session/sharedSession.mjs`; modify `runStage.mjs`.

**Move to `cliArgs.mjs`:** `parseArgs` (107, 77 lines).
**Move to `stageDispatch.mjs`:** `STAGE_HANDLERS` (3409) and the verb-dispatch chain out of `main` (3425, 195 lines), leaving `main` as load-state → dispatch → save-state.
**Move to `legacyMeta.mjs`:** `writeScenarioMeta` (3679), `writeObjectMeta` (3701), `verifyScenarioMeta` (3729).
**Move to `sharedSession.mjs`:** `closeSharedSession` (3376), `closeOnceIfNeeded` (3389).
**Move to `pipeline/resumePolicy.mjs`:** `shouldRetrySkipped`, `liftSkippedToPending`. (`spawnSignal` was listed here originally; Slice 2 already hoisted it to `pipeline/spawnSignal.mjs` because `runObjectCreation` depended on it. It is no longer in `runStage.mjs`.)
**Move to `environment/profileCollectionStage.mjs`:** `runProfileCollection` (678, 72 lines).

**Baseline hand-edits:** `main` (195), `parseArgs` (77), `runProfileCollection` (72).

**Watch:**
- `runStage.mjs`'s main guard (3621-3626) and its `run-stage profile_collection` subprocess-testing branch (3628-3654) **stay in `runStage.mjs`** — they are the entrypoint's own identity. The branch calls `runProfileCollection`, so it imports it back.
- `main`'s error handling must keep its exact current semantics and ordering: the `SpawnSignal` catch, the `LEGACY_LAYOUT` exit-2 branch, the `strategy_test_run_dir == null` resume guard with its exit 2, the `isRunCompleted` short-circuit with its `POST_COMPLETION_STAGES` bypass, and the `debugAppend`-then-rethrow tail.
- All 8 `run.sh` call sites and all **14** bypass verbs (`update-meta`, `reconcile`, `mark-object-dispatched`, `mark-scenario-dispatched`, `write-object-meta`, `write-meta`, `write-standalone-usage`, `ensure-lanes-authed`, `prep-batch`, `dispatch-batch`, `commit-batch`, `waive-gate`, `reingest-unit`, `reset-dependency-classification`) must keep working. They are spread across 12 `opts.stage === '…'` lines because three lines test two verbs each — count verbs, not lines, when checking the moved dispatch chain is complete. Verify each with a real subprocess before committing.
- `writeScenarioMeta` / `verifyScenarioMeta` each have 1 direct importer; `closeSharedSession` / `closeOnceIfNeeded` share 1.

**Terminal gate — this is the only slice where `--close-batch` is a meaningful check:**

```bash
npm run ratchet:qbt:close slice-8
```
Expected: exit 0, proving `runStage.mjs` meets the **absolute** limits — module ≤ 200 lines, every function ≤ 50 — not merely that it did not regress.

If `runStage.mjs` cannot reach 200 lines because of its residual import block, record the final figure and the reason in `progress.md` and keep the module (but not its functions) as an explicit, justified baseline entry. Do not quietly redefine success.

---

## Self-Review

**Spec coverage.** Every spec section maps to a task: Slice 0 → Tasks 1–5 (registry, threading, CLI, seed, enforcing gate + bite proof); Slice 1 → Task 6; Slices 2–8 → Tasks 7–13. The spec's two rules are in Global Constraints and The Extraction Procedure. The known defect D1 is written in Task 5 Step 6. The project doc set is created in Task 5 Step 6. Verification (full suite + `ratchet:qbt` + `--close-batch slice-8`) appears in Task 5 Step 7, Task 6 Step 11, The Extraction Procedure, and Task 13.

**Placeholder scan.** No "TBD"/"TODO"/"similar to Task N". Tasks 7–13 give complete symbol lists with source line numbers rather than code blocks, because the work is verbatim relocation — the bytes to move are identified by location, which is the concrete instruction for a move-only refactor.

**Type consistency.** `scope` records carry `{id, productionRoot, entrypoints, baselinePath, assignmentsPath}` and are used with exactly those field names in Tasks 2, 3, 4 and 5. `isProductionModule(relPath, scope)`, `listProductionModules(repoRoot, scope)`, `resolveSpecifier(from, spec, scope)`, `buildImportGraph(repoRoot, files, scope)`, `buildInventory(repoRoot, scope)` and `deriveFacadeFindings(modules, scope)` keep the same argument order everywhere they appear. `deriveFindings(modules, graph, entrypoints)` is called with `scope.entrypoints` in Tasks 3, 4 and 5 consistently. Batch ids are `slice-1` … `slice-8` plus `deferred` in Tasks 4, 6, 7 and 13.

**Known open question carried from the spec, not resolved here.** Whether `runStage.mjs` lands at ≤ 200 lines and whether Slice 7 fits one PR. Task 13 and Task 12 each state what to do in the negative case rather than assuming the positive one.
