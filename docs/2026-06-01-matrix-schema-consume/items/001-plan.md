# sub-object-v1 Matrix Schema Consumption — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teach the qa-browser-test pipeline and its three core agents to consume the `sub-object-v1` matrix schema (`chapters[]` / `objects[]` keyed by `id`, single dashboard `DB1`), via one central pure adapter module, leaving the legacy `strategy_objects[]`/`standalone_files[]` path untouched.

**Architecture:** One new pure module `subObjectV1.mjs` owns ALL matrix knowledge (detection, parse + structural validation, per-page build order, scenario derivation, chapter-gate, id-keyed status update, rollup, recipe-status mismatch). Stage runners detect the schema at the read edge via `isSubObjectV1()` and branch to the adapter; otherwise the existing legacy code runs unchanged. Two new dispatch primitives: per-page build unit (Stage 5) and chapter-gate (Stage 6).

**Tech Stack:** Node 22+ ESM, pure functions, vitest (`npx vitest run`), bash subprocess smoke tests via `spawnSync(process.execPath, ...)`. No live browser in tests.

**Source spec:** `docs/2026-06-01-matrix-schema-consume/items/001-spec.md` (binding §3 decisions and §10 out-of-scope).

**Conventions (from CLAUDE.md — encode in every task):** pure functions, no arg mutation, spread not push/splice, `const` by default, small focused functions (< 20 lines ideal), TDD red-green-refactor (tests BEFORE implementation), ESM, test files live in `skills/qa-browser-test/scripts/test/*.test.mjs` mirroring source under `scripts/lib/`. Commit after every green step.

---

## Fixture & terminology reference (read once before starting)

The canonical matrix fixture is the live build file `output/qa-browser-test/BCED-4819/objects_to_create.json`. Because that file is rewritten by an active build, **Task 0 snapshots a frozen copy into the test fixtures dir** so tests are deterministic. Confirmed facts about the matrix fixture (used by test assertions below — do NOT invent other ids/fields):

- Top-level keys: `feature`, `title`, `schema_version: "sub-object-v1"`, `description`, `environment`, `source_matrix`, `conventions`, `deferred`, `open_questions`, `chapters` (8), `objects` (102).
- `environment`: `{ role:"library", slot:"default", url, username:"mstr1", project:"MicroStrategy Tutorial", target_location:"/Shared Reports/BCED-4819/", version:"Library 26.07" }`.
- Object fields (union across all 102): `id`, `name`, `type`, `kind`, `chapter`, `page`, `parent`, `targets`, `members`, `layout`, `status`, `notes`, `created`.
- `type` distribution: `dataset:1` (`DS1`), `dashboard:1` (`DB1`), `parameter:1` (`P1`), `viz:30`, `selector:24`, `panel-stack:21`, `information-window:2`, `other:16`, `group:6`.
- `status` enum (exactly): `planned` | `insert_verified` | `creation_recipe_unverified` | `product_gap`. Fixture counts: `planned:74`, `insert_verified:12`, `creation_recipe_unverified:16`.
- **Three NON-PAGE objects** (referenced by NO page): `DB1` (dashboard, no `parent`), `DS1` (dataset, no `parent`), `P1` (parameter, `parent:"DB1"`). Every page object DOES have a `parent`. Structural validation must treat dashboard/dataset/parameter as legitimately page-less.
- Containment examples (load-bearing for build-order tests):
  - Page `1.1` objects `[V1_1, S1_1]`; both `parent:"DB1"`; `V1_1.created === true`, `S1_1.created === false`.
  - Page `1.2` objects `[PS1_2, V1_2, S1_2]`; `PS1_2.parent:"DB1"`, `V1_2.parent:"PS1_2"`, `S1_2.parent:"PS1_2"`. `S1_2.targets:["V1_2"]`.
  - Page `5.1` objects `[PS5_1, V5_1, IW5_1, S5_1]`; chain `PS5_1(DB1) → IW5_1(PS5_1) → S5_1(IW5_1)`, `V5_1.parent:"PS5_1"`. `IW5_1.status === "insert_verified"`.
  - Page `7.1` objects `[IMG7_1, TXT7_1, HTML7_1, S7_1, V7_1, G7_1]`; group `G7_1.parent:"DB1"`, members `IMG7_1/TXT7_1/HTML7_1/S7_1/V7_1` all `parent:"G7_1"`. `G7_1.members === ["IMG7_1","TXT7_1","HTML7_1","S7_1","V7_1"]`, `G7_1.layout === "freeform-layout"`. `IMG7_1/TXT7_1/HTML7_1.status === "creation_recipe_unverified"`. NOTE: in the page's `objects[]`, the group `G7_1` is listed LAST even though its members reference it as parent — topo sort by parent MUST emit `G7_1` before its members.
- Chapters carry `n`, `name`, `kind`, `scope`, `pages[]`. Pages carry `id` (e.g. `"1.1"`), `label`, `placement` (`page`|`panel`), `layout` (`auto`|`freeform-layout`), `objects[]` (object ids), `operations[]`.
- Operations seen: `Duplicate`, `Copy To`, `Format-preserve` (ch1–6); `Copy Group`, `Format-preserve` (ch7); `Move Group`, `Format-preserve` (ch8).
- `conventions.freeform-layout_layout_prereq` names freeform-layout pages; `open_questions` flags the responsive/freeform-layout authoring recipe as the one prerequisite, keyed `freeform-layout-authoring` in our gate.

There is **no** top-level `gate` field in the fixture, so the adapter synthesizes `chapter-asc`.

---

## File Structure

**New:**
- `skills/qa-browser-test/scripts/lib/subObjectV1.mjs` — the pure matrix adapter (all matrix knowledge; < 200 lines).
- `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs` — unit tests for the adapter.
- `skills/qa-browser-test/scripts/test/fixtures/subObjectV1/matrix.json` — frozen snapshot of the BCED-4819 matrix file.
- `skills/qa-browser-test/scripts/test/fixtures/subObjectV1/legacy.json` — a legacy-shape file (no `schema_version`, has `strategy_objects[]`).

**Modified (matrix branch only; legacy path untouched):**
- `skills/qa-browser-test/scripts/lib/runStage.mjs` — Stage 1 RECOGNIZED gate; Stage 5 `runObjectCreation` routing.
- `skills/qa-browser-test/scripts/lib/seedNormalizer.mjs` — sub-object-v1 pass-through.
- `skills/qa-browser-test/scripts/lib/objectsManifest.mjs` — id-keyed + matrix-aware status update/summary.
- `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs` — "build a page into DB1" request.
- `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs` — matrix branch in `formatObjectsContext`.
- `skills/qa-browser-test/scripts/lib/reconciler.mjs` — matrix-aware reconcile.
- `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` — chapter-gate filter.
- Agent docs: `.claude/agents/qa-dep-classifier.agent.md`, `.claude/agents/qa-object-creator.agent.md` (+ `.github/agents/qa-object-creator.agent.md`), `.claude/agents/qa-scenario-executor.agent.md` (+ `.github/agents/qa-scenario-executor.agent.md`), `.claude/agents/qa-test-planner.agent.md`. (NOTE: dep-classifier and test-planner have NO `.github/agents` mirror — do not create one.)
- Docs: `skills/qa-browser-test/templates/objects_to_create.md`, `skills/qa-browser-test/templates/test_progress.md`, `skills/qa-browser-test/SKILL.md`, `TODOS.md`.

---

## Phase A — Pure adapter `subObjectV1.mjs` + unit tests (TDD)

> All Phase A tests live in one file `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`. The module is built function-by-function: write the failing test, run it (red), implement the minimal function, run it (green), commit. The full module is assembled incrementally; the final function bodies appear in Task A9 for reference but each is added in its own task.

### Task A0: Snapshot the fixtures

**Files:**
- Create: `skills/qa-browser-test/scripts/test/fixtures/subObjectV1/matrix.json`
- Create: `skills/qa-browser-test/scripts/test/fixtures/subObjectV1/legacy.json`

- [ ] **Step 1: Create the fixtures directory and snapshot the live matrix file**

```bash
mkdir -p skills/qa-browser-test/scripts/test/fixtures/subObjectV1
cp output/qa-browser-test/BCED-4819/objects_to_create.json \
   skills/qa-browser-test/scripts/test/fixtures/subObjectV1/matrix.json
cp output/qa-browser-test/BCED-4819/legacy/objects_to_create.legacy.json \
   skills/qa-browser-test/scripts/test/fixtures/subObjectV1/legacy.json
```

- [ ] **Step 2: Verify the snapshots match the documented facts**

Run:
```bash
node -e '
const m=require("./skills/qa-browser-test/scripts/test/fixtures/subObjectV1/matrix.json");
const l=require("./skills/qa-browser-test/scripts/test/fixtures/subObjectV1/legacy.json");
const c=Object.fromEntries(["planned","insert_verified","creation_recipe_unverified","product_gap"].map(s=>[s,0]));
for(const o of m.objects) c[o.status]=(c[o.status]||0)+1;
console.log("schema_version", m.schema_version, "chapters", m.chapters.length, "objects", m.objects.length, JSON.stringify(c));
console.log("legacy has strategy_objects", Array.isArray(l.strategy_objects), "schema_version", l.schema_version);
'
```
Expected output:
```
schema_version sub-object-v1 chapters 8 objects 102 {"planned":74,"insert_verified":12,"creation_recipe_unverified":16,"product_gap":0}
legacy has strategy_objects true schema_version undefined
```
If counts differ, the live file was rebuilt — re-snapshot and update the assertion constants in A2 accordingly (this is expected drift; the fixture is the contract once snapshotted).

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/fixtures/subObjectV1/
git commit -m "test(qa-browser-test): snapshot sub-object-v1 matrix + legacy fixtures"
```

### Task A1: `isSubObjectV1` detection

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

- [ ] **Step 1: Write the failing test**

Create the test file with this header + the first test:

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  isSubObjectV1,
  parseMatrix,
  buildOrderWithinPage,
  pageBuildUnits,
  scenariosFromMatrix,
  isScenarioUnblocked,
  updateObjectCreated,
  statusRollup,
  recipeStatusMismatches,
  KNOWN_VERIFIED_KINDS,
} from '../lib/subObjectV1.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const readFixture = (name) =>
  JSON.parse(readFileSync(join(HERE, 'fixtures', 'subObjectV1', name), 'utf8'))
const matrix = () => readFixture('matrix.json')
const legacy = () => readFixture('legacy.json')

describe('isSubObjectV1', () => {
  it('detects the matrix fixture', () => {
    expect(isSubObjectV1(matrix())).toBe(true)
  })
  it('rejects the legacy fixture', () => {
    expect(isSubObjectV1(legacy())).toBe(false)
  })
  it('rejects null / non-object / missing objects array', () => {
    expect(isSubObjectV1(null)).toBe(false)
    expect(isSubObjectV1({ schema_version: 'sub-object-v1' })).toBe(false)
    expect(isSubObjectV1({ schema_version: 'sub-object-v1', objects: 'x' })).toBe(false)
    expect(isSubObjectV1({ objects: [] })).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t isSubObjectV1`
Expected: FAIL — `Failed to resolve import "../lib/subObjectV1.mjs"`.

- [ ] **Step 3: Write minimal implementation**

Create `skills/qa-browser-test/scripts/lib/subObjectV1.mjs` with the module header + `isSubObjectV1` (and export stubs for the not-yet-implemented functions so the import resolves):

```javascript
// Pure: the single home for sub-object-v1 (matrix variant) knowledge.
// No I/O. Detection, structural parse, per-page build order, scenario derivation,
// chapter-gate, id-keyed status update, rollup, and recipe-status reconciliation.
// Stage runners detect via isSubObjectV1() at the read edge and route here; the
// legacy strategy_objects[]/standalone_files[] path is never touched.

export function isSubObjectV1(manifest) {
  return !!manifest
    && typeof manifest === 'object'
    && manifest.schema_version === 'sub-object-v1'
    && Array.isArray(manifest.objects)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t isSubObjectV1`
Expected: PASS (3 tests). The other named imports will be `undefined` until later tasks — that is fine; vitest only errors on a missing *file*, not a missing export, and no other test runs yet.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1.isSubObjectV1 detection"
```

### Task A2: `parseMatrix` happy path

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

- [ ] **Step 1: Write the failing test** (append to the test file)

```javascript
describe('parseMatrix — happy path', () => {
  it('builds the Model with dashboard, chapters, pages, objectsById', () => {
    const model = parseMatrix(matrix())
    expect(model.schema).toBe('sub-object-v1')
    expect(model.dashboard.id).toBe('DB1')
    expect(model.dashboard.name).toBe('QA-BCED4819-TestBench')
    expect(model.dashboard.target_location).toBe('/Shared Reports/BCED-4819/')
    expect(model.chaptersInOrder).toHaveLength(8)
    expect(model.chaptersInOrder[0]).toMatchObject({ n: 1, kind: 'Element / Value Filter', scope: 'selector' })
    expect(model.chaptersInOrder[0].pages).toEqual(['1.1', '1.2', '1.3', '1.4'])
    // pages indexed flat, in chapter→page order
    expect(model.pages.find(p => p.id === '1.1')).toMatchObject({
      chapter: 1, placement: 'page', layout: 'auto', objectIds: ['V1_1', 'S1_1'],
    })
    expect(model.pages.find(p => p.id === '1.1').operations).toEqual(['Duplicate', 'Copy To', 'Format-preserve'])
    expect(model.objectsById.DB1.type).toBe('dashboard')
    expect(model.objectsById.S1_2.targets).toEqual(['V1_2'])
    expect(model.objectsById.G7_1.members).toEqual(['IMG7_1', 'TXT7_1', 'HTML7_1', 'S7_1', 'V7_1'])
    expect(Object.keys(model.objectsById)).toHaveLength(102)
  })
  it('synthesizes a chapter-asc gate with the freeform-layout prerequisite', () => {
    const model = parseMatrix(matrix())
    expect(model.gate.type).toBe('chapter-asc')
    expect(model.gate.prerequisites).toEqual([
      { name: 'freeform-layout-authoring', blocksLayout: 'freeform-layout' },
    ])
  })
  it('honors an explicit top-level gate when present', () => {
    const raw = matrix()
    const withGate = { ...raw, gate: { type: 'chapter-asc', prerequisites: [] } }
    expect(parseMatrix(withGate).gate).toEqual({ type: 'chapter-asc', prerequisites: [] })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t parseMatrix`
Expected: FAIL — `parseMatrix is not a function`.

- [ ] **Step 3: Write minimal implementation** (append to `subObjectV1.mjs`)

```javascript
const NON_PAGE_TYPES = new Set(['dashboard', 'dataset', 'parameter'])

const DEFAULT_GATE = {
  type: 'chapter-asc',
  prerequisites: [{ name: 'freeform-layout-authoring', blocksLayout: 'freeform-layout' }],
}

function indexObjects(objects) {
  const byId = {}
  for (const o of objects) {
    if (byId[o.id]) throw new Error(`parseMatrix: duplicate object id "${o.id}"`)
    byId[o.id] = o
  }
  return byId
}

function flattenPages(chapters) {
  return chapters.flatMap((c) =>
    (c.pages || []).map((p) => ({
      id: p.id,
      label: p.label,
      chapter: c.n,
      placement: p.placement,
      layout: p.layout,
      operations: p.operations || [],
      objectIds: p.objects || [],
    })),
  )
}

export function parseMatrix(manifest) {
  if (!isSubObjectV1(manifest)) {
    throw new Error('parseMatrix: not a sub-object-v1 manifest')
  }
  const objectsById = indexObjects(manifest.objects)
  const dashboards = manifest.objects.filter((o) => o.type === 'dashboard')
  if (dashboards.length !== 1) {
    throw new Error(`parseMatrix: expected exactly 1 dashboard, found ${dashboards.length}`)
  }
  const dash = dashboards[0]
  const chapters = manifest.chapters || []
  const chaptersInOrder = chapters.map((c) => ({
    n: c.n, name: c.name, kind: c.kind, scope: c.scope,
    pages: (c.pages || []).map((p) => p.id),
  }))
  const pages = flattenPages(chapters)
  validateStructure(pages, objectsById)
  return {
    schema: 'sub-object-v1',
    dashboard: {
      id: dash.id, name: dash.name,
      target_location: manifest.environment?.target_location ?? null,
      status: dash.status, created: dash.created === true,
    },
    chaptersInOrder,
    pages,
    objectsById,
    gate: manifest.gate ?? DEFAULT_GATE,
  }
}
```

Add a temporary no-op `validateStructure` (Task A3 implements it for real):

```javascript
function validateStructure(/* pages, objectsById */) { /* implemented in Task A3 */ }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t parseMatrix`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1.parseMatrix happy path + gate synthesis"
```

### Task A3: `parseMatrix` structural-error throws

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

- [ ] **Step 1: Write the failing test** (append)

```javascript
describe('parseMatrix — structural errors', () => {
  const withPageObjects = (ids) => ({
    schema_version: 'sub-object-v1',
    environment: { target_location: '/x/' },
    chapters: [{ n: 1, name: 'C', kind: 'k', scope: 'selector',
      pages: [{ id: '1.1', label: 'L', placement: 'page', layout: 'auto', objects: ids, operations: ['Duplicate'] }] }],
    objects: [
      { id: 'DB1', type: 'dashboard', name: 'D', status: 'planned', created: false },
      { id: 'V1', type: 'viz', kind: 'Grid', parent: 'DB1', status: 'planned', created: false },
      { id: 'S1', type: 'selector', kind: 'Element / Value Filter', parent: 'DB1', status: 'planned', created: false },
    ],
  })

  it('throws when a page references an object id absent from objects[]', () => {
    expect(() => parseMatrix(withPageObjects(['V1', 'GHOST'])))
      .toThrow(/page "1\.1".*"GHOST".*not in objects/i)
  })
  it('throws when a parent points at a non-existent id', () => {
    const m = withPageObjects(['V1', 'S1'])
    m.objects = m.objects.map(o => o.id === 'V1' ? { ...o, parent: 'NOPE' } : o)
    expect(() => parseMatrix(m)).toThrow(/parent.*"NOPE".*non-existent/i)
  })
  it('throws on a containment cycle', () => {
    const m = withPageObjects(['V1', 'S1'])
    m.objects = m.objects.map(o =>
      o.id === 'V1' ? { ...o, parent: 'S1' } : o.id === 'S1' ? { ...o, parent: 'V1' } : o)
    expect(() => parseMatrix(m)).toThrow(/cycle/i)
  })
  it('throws when there are zero dashboards', () => {
    const m = withPageObjects(['V1', 'S1'])
    m.objects = m.objects.filter(o => o.type !== 'dashboard')
    expect(() => parseMatrix(m)).toThrow(/expected exactly 1 dashboard, found 0/i)
  })
  it('throws when there are two dashboards', () => {
    const m = withPageObjects(['V1', 'S1'])
    m.objects = [...m.objects, { id: 'DB2', type: 'dashboard', name: 'D2', status: 'planned', created: false }]
    expect(() => parseMatrix(m)).toThrow(/expected exactly 1 dashboard, found 2/i)
  })
  it('does NOT throw for page-less dashboard/dataset/parameter objects', () => {
    const m = withPageObjects(['V1', 'S1'])
    m.objects = [
      ...m.objects,
      { id: 'DS1', type: 'dataset', name: 'cube', status: 'planned', created: false },
      { id: 'P1', type: 'parameter', kind: 'Value (Number)', parent: 'DB1', status: 'planned', created: false },
    ]
    expect(() => parseMatrix(m)).not.toThrow()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t "structural errors"`
Expected: FAIL — the absent-page-object and parent-cycle cases throw nothing (no-op validate). Dashboard-count cases already pass (Task A2 logic).

- [ ] **Step 3: Write minimal implementation** — replace the no-op `validateStructure`

```javascript
function detectCycle(objectsById) {
  const state = {} // id -> 'visiting' | 'done'
  const walk = (id) => {
    if (state[id] === 'done') return
    if (state[id] === 'visiting') throw new Error(`parseMatrix: containment cycle at "${id}"`)
    state[id] = 'visiting'
    const parent = objectsById[id]?.parent
    if (parent && objectsById[parent]) walk(parent)
    state[id] = 'done'
  }
  for (const id of Object.keys(objectsById)) walk(id)
}

function validateStructure(pages, objectsById) {
  for (const page of pages) {
    for (const oid of page.objectIds) {
      if (!objectsById[oid]) {
        throw new Error(`parseMatrix: page "${page.id}" references object "${oid}" not in objects[]`)
      }
    }
  }
  for (const o of Object.values(objectsById)) {
    if (o.parent != null && !objectsById[o.parent]) {
      throw new Error(`parseMatrix: object "${o.id}" parent "${o.parent}" is non-existent`)
    }
  }
  detectCycle(objectsById)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t parseMatrix`
Expected: PASS (all parseMatrix tests, both happy path and structural errors).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1.parseMatrix structural validation"
```

### Task A4: `buildOrderWithinPage` (topo by parent)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

- [ ] **Step 1: Write the failing test** (append)

```javascript
describe('buildOrderWithinPage', () => {
  it('orders containers before contents on page 1.2 (PS before its grid+selector)', () => {
    const model = parseMatrix(matrix())
    const page = model.pages.find(p => p.id === '1.2')
    const order = buildOrderWithinPage(page, model.objectsById).map(o => o.id)
    expect(order.indexOf('PS1_2')).toBeLessThan(order.indexOf('V1_2'))
    expect(order.indexOf('PS1_2')).toBeLessThan(order.indexOf('S1_2'))
    expect(order).toHaveLength(3)
  })
  it('emits the group before its members on page 7.1 even though it is listed last', () => {
    const model = parseMatrix(matrix())
    const page = model.pages.find(p => p.id === '7.1')
    const order = buildOrderWithinPage(page, model.objectsById).map(o => o.id)
    expect(order.indexOf('G7_1')).toBeLessThan(order.indexOf('IMG7_1'))
    expect(order.indexOf('G7_1')).toBeLessThan(order.indexOf('V7_1'))
    expect(order.indexOf('G7_1')).toBeLessThan(order.indexOf('S7_1'))
  })
  it('orders the deep chain PS5_1 → IW5_1 → S5_1 on page 5.1', () => {
    const model = parseMatrix(matrix())
    const page = model.pages.find(p => p.id === '5.1')
    const order = buildOrderWithinPage(page, model.objectsById).map(o => o.id)
    expect(order.indexOf('PS5_1')).toBeLessThan(order.indexOf('IW5_1'))
    expect(order.indexOf('IW5_1')).toBeLessThan(order.indexOf('S5_1'))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t buildOrderWithinPage`
Expected: FAIL — `buildOrderWithinPage is not a function`.

- [ ] **Step 3: Write minimal implementation** (append). Topo sort restricted to the page's own object set; parents outside the page (e.g. `DB1`) are roots.

```javascript
export function buildOrderWithinPage(page, objectsById) {
  const onPage = new Set(page.objectIds)
  const sorted = []
  const placed = new Set()
  const visiting = new Set()
  const visit = (id) => {
    if (placed.has(id)) return
    if (visiting.has(id)) throw new Error(`buildOrderWithinPage: cycle at "${id}" on page "${page.id}"`)
    visiting.add(id)
    const parent = objectsById[id]?.parent
    if (parent && onPage.has(parent)) visit(parent)
    visiting.delete(id)
    placed.add(id)
    sorted.push(objectsById[id])
  }
  for (const id of page.objectIds) visit(id)
  return sorted
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t buildOrderWithinPage`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1.buildOrderWithinPage topo-by-parent"
```

### Task A5: `pageBuildUnits` (pages in chapter→page order, topo-sorted objects)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

- [ ] **Step 1: Write the failing test** (append)

```javascript
describe('pageBuildUnits', () => {
  it('returns one unit per page in chapter→page order', () => {
    const model = parseMatrix(matrix())
    const units = pageBuildUnits(model)
    expect(units[0].pageId).toBe('1.1')
    expect(units[1].pageId).toBe('1.2')
    expect(units.map(u => u.pageId).slice(0, 5)).toEqual(['1.1', '1.2', '1.3', '1.4', '2.1'])
    // total page count across 8 chapters = 4+4+4+4+2+2+2+4 = 26
    expect(units).toHaveLength(26)
  })
  it('each unit carries chapter, layout, operations, and topo-ordered objects', () => {
    const model = parseMatrix(matrix())
    const unit = pageBuildUnits(model).find(u => u.pageId === '7.1')
    expect(unit.chapter).toBe(7)
    expect(unit.layout).toBe('freeform-layout')
    expect(unit.operations).toEqual(['Copy Group', 'Format-preserve'])
    expect(unit.objects[0].id).toBe('G7_1') // container first
    expect(unit.objects.map(o => o.id)).toContain('IMG7_1')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t pageBuildUnits`
Expected: FAIL — `pageBuildUnits is not a function`.

- [ ] **Step 3: Write minimal implementation** (append)

```javascript
export function pageBuildUnits(model) {
  return model.pages.map((page) => ({
    pageId: page.id,
    label: page.label,
    chapter: page.chapter,
    placement: page.placement,
    layout: page.layout,
    operations: page.operations,
    objects: buildOrderWithinPage(page, model.objectsById),
  }))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t pageBuildUnits`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1.pageBuildUnits chapter-page order"
```

### Task A6: `scenariosFromMatrix` (one scenario per page × operation)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

- [ ] **Step 1: Write the failing test** (append)

Scenario id format: `c<chapter>p<pageMinor>-<op-slug>` where `pageMinor` is the page id's part after the dot (so `1.2` → `c1p2`) and `op-slug` is the operation lowercased with non-alphanumerics → `-` (so `Copy To` → `copy-to`, `Format-preserve` → `format-preserve`, `Copy Group` → `copy-group`).

```javascript
describe('scenariosFromMatrix', () => {
  it('emits one scenario per (page × operation) with deterministic ids', () => {
    const model = parseMatrix(matrix())
    const scenarios = scenariosFromMatrix(model)
    // 26 pages: ch1-6 pages have 3 ops each, ch7-8 pages have 2 ops each.
    // ch1-6 page count = 4+4+4+4+2+2 = 20 → 60 scenarios; ch7-8 = 2+4 = 6 → 12 scenarios. Total 72.
    expect(scenarios).toHaveLength(72)
    const s = scenarios.find(x => x.id === 'c1p1-duplicate')
    expect(s).toMatchObject({ chapter: 1, page: '1.1', operation: 'Duplicate' })
    expect(s.uses).toEqual(['V1_1', 'S1_1'])
    expect(scenarios.some(x => x.id === 'c1p2-copy-to')).toBe(true)
    expect(scenarios.some(x => x.id === 'c1p1-format-preserve')).toBe(true)
    expect(scenarios.some(x => x.id === 'c7p1-copy-group')).toBe(true)
    expect(scenarios.some(x => x.id === 'c8p1-move-group')).toBe(true)
  })
  it('orders scenarios by chapter then page then operation', () => {
    const model = parseMatrix(matrix())
    const ids = scenariosFromMatrix(model).map(s => s.id)
    expect(ids.slice(0, 3)).toEqual(['c1p1-duplicate', 'c1p1-copy-to', 'c1p1-format-preserve'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t scenariosFromMatrix`
Expected: FAIL — `scenariosFromMatrix is not a function`.

- [ ] **Step 3: Write minimal implementation** (append)

```javascript
function opSlug(op) {
  return op.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function pageMinor(pageId) {
  return pageId.includes('.') ? pageId.split('.').slice(1).join('.') : pageId
}

export function scenariosFromMatrix(model) {
  return model.pages.flatMap((page) =>
    page.operations.map((op) => ({
      id: `c${page.chapter}p${pageMinor(page.id)}-${opSlug(op)}`,
      chapter: page.chapter,
      page: page.id,
      label: page.label,
      operation: op,
      layout: page.layout,
      uses: [...page.objectIds],
    })),
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t scenariosFromMatrix`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1.scenariosFromMatrix per page-operation"
```

### Task A7: `KNOWN_VERIFIED_KINDS` + `isScenarioUnblocked` (chapter-gate + freeform prereq)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

`isScenarioUnblocked(scenario, passedSet, model)`: returns `true` iff (a) every scenario in a strictly-lower chapter has PASSED, AND (b) if the scenario's page layout is `freeform-layout`, the gate prerequisite `freeform-layout-authoring` is satisfied (a static coverage check against `KNOWN_VERIFIED_KINDS` — keyed `freeform-layout-authoring`; satisfied today because `layout-modes.md` is verified). `passedSet` is a `Set<scenarioId>`.

- [ ] **Step 1: Write the failing test** (append)

```javascript
describe('isScenarioUnblocked', () => {
  it('blocks a chapter-2 scenario until ALL chapter-1 scenarios pass', () => {
    const model = parseMatrix(matrix())
    const all = scenariosFromMatrix(model)
    const ch1Ids = all.filter(s => s.chapter === 1).map(s => s.id)
    const ch2 = all.find(s => s.chapter === 2)
    expect(isScenarioUnblocked(ch2, new Set([]), model)).toBe(false)
    const allButOne = new Set(ch1Ids.slice(0, -1))
    expect(isScenarioUnblocked(ch2, allButOne, model)).toBe(false)
    expect(isScenarioUnblocked(ch2, new Set(ch1Ids), model)).toBe(true)
  })
  it('chapter-1 scenarios are unblocked from the start (no lower chapter)', () => {
    const model = parseMatrix(matrix())
    const ch1 = scenariosFromMatrix(model).find(s => s.chapter === 1 && s.layout === 'auto')
    expect(isScenarioUnblocked(ch1, new Set([]), model)).toBe(true)
  })
  it('freeform-layout prerequisite is satisfied by default (KNOWN_VERIFIED_KINDS has freeform-layout-authoring)', () => {
    const model = parseMatrix(matrix())
    // a chapter-1 freeform page (1.3) — no lower chapter, so only the prereq matters
    const ff = scenariosFromMatrix(model).find(s => s.page === '1.3')
    expect(ff.layout).toBe('freeform-layout')
    expect(isScenarioUnblocked(ff, new Set([]), model)).toBe(true)
  })
  it('blocks a freeform scenario when the prereq is NOT in the coverage set', () => {
    const model = parseMatrix(matrix())
    const noPrereqModel = { ...model, gate: { type: 'chapter-asc', prerequisites: [{ name: 'made-up-recipe', blocksLayout: 'freeform-layout' }] } }
    const ff = scenariosFromMatrix(model).find(s => s.page === '1.3')
    expect(isScenarioUnblocked(ff, new Set([]), noPrereqModel)).toBe(false)
  })
})

describe('KNOWN_VERIFIED_KINDS', () => {
  it('includes the freeform-layout-authoring prerequisite key and the verified create kinds', () => {
    expect(KNOWN_VERIFIED_KINDS.has('freeform-layout-authoring')).toBe(true)
    expect(KNOWN_VERIFIED_KINDS.has('Element / Value Filter')).toBe(true)
    expect(KNOWN_VERIFIED_KINDS.has('Panel Stack')).toBe(true)
    // genuinely-partial / unverified kinds are NOT verified
    expect(KNOWN_VERIFIED_KINDS.has('Text')).toBe(false)
    expect(KNOWN_VERIFIED_KINDS.has('Image')).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t "isScenarioUnblocked|KNOWN_VERIFIED_KINDS"`
Expected: FAIL — `isScenarioUnblocked is not a function` / `KNOWN_VERIFIED_KINDS` undefined.

- [ ] **Step 3: Write minimal implementation** (append). `KNOWN_VERIFIED_KINDS` is data sourced from strategy-test docs — each entry commented with its source file. Text/Image/HTML are intentionally excluded (their create recipes are flagged unverified in the fixture `notes` and §3 lists no closed widget recipe).

```javascript
// Data, not behavior. Each entry = a `kind` (or gate-prerequisite key) with a VERIFIED
// create/bind recipe in skills/strategy-test. Sourced from the dashboard-authoring topics.
// Keep small; add a comment naming the strategy-test file each derives from.
export const KNOWN_VERIFIED_KINDS = new Set([
  'Element / Value Filter',       // selector-catalog.md (insert + source/target bind)
  'Attribute / Metric Selector',  // selector-catalog.md
  'Panel Selector',               // panel-stack.md
  'Information Window',            // dashboard-authoring/information-window.md (insert verified)
  'Selector Window',              // dashboard-authoring/information-window.md
  'Panel Stack',                  // dashboard-authoring/panel-stack.md
  'Grid',                         // dashboard-authoring/default-grid.md + panel-grid-bind.md
  'freeform-layout user-group',   // dashboard-authoring/groups.md
  'freeform-layout-authoring',    // dashboard-authoring/layout-modes.md (gate prerequisite key)
])

export function isScenarioUnblocked(scenario, passedSet, model) {
  if (model.gate?.type === 'chapter-asc') {
    const lower = scenariosFromMatrix(model).filter((s) => s.chapter < scenario.chapter)
    if (!lower.every((s) => passedSet.has(s.id))) return false
  }
  const prereqs = model.gate?.prerequisites || []
  for (const pre of prereqs) {
    if (pre.blocksLayout === scenario.layout && !KNOWN_VERIFIED_KINDS.has(pre.name)) {
      return false
    }
  }
  return true
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t "isScenarioUnblocked|KNOWN_VERIFIED_KINDS"`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1 chapter-gate + freeform prereq + KNOWN_VERIFIED_KINDS"
```

### Task A8: `updateObjectCreated`, `statusRollup`, `recipeStatusMismatches`

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`

- [ ] **Step 1: Write the failing test** (append)

```javascript
describe('updateObjectCreated', () => {
  it('id-keyed, immutable update over objects[]', () => {
    const m = matrix()
    const next = updateObjectCreated(m, 'S1_1', { created: true, result_path: 'objects/1.1/result.json' })
    expect(next).not.toBe(m)
    expect(m.objects.find(o => o.id === 'S1_1').created).toBe(false) // input unchanged
    const updated = next.objects.find(o => o.id === 'S1_1')
    expect(updated.created).toBe(true)
    expect(updated.result_path).toBe('objects/1.1/result.json')
    // unrelated object untouched
    expect(next.objects.find(o => o.id === 'V1_1').created).toBe(true)
  })
  it('throws on unknown id', () => {
    expect(() => updateObjectCreated(matrix(), 'NOPE', { created: true })).toThrow(/unknown object id "NOPE"/i)
  })
})

describe('statusRollup', () => {
  it('tallies created + status per page and per chapter', () => {
    const model = parseMatrix(matrix())
    const roll = statusRollup(model)
    // page 1.1: V1_1 created=true, S1_1 created=false → created 1 / total 2
    expect(roll.byPage['1.1']).toMatchObject({ total: 2, created: 1 })
    // chapter 1 spans pages 1.1-1.4
    expect(roll.byChapter[1].total).toBeGreaterThan(0)
    expect(roll.byChapter[1]).toHaveProperty('created')
    // status tally across whole model matches the fixture
    expect(roll.byStatus).toMatchObject({ planned: 74, insert_verified: 12, creation_recipe_unverified: 16 })
  })
})

describe('recipeStatusMismatches', () => {
  it('flags creation_recipe_unverified objects whose kind IS known-verified', () => {
    const model = parseMatrix(matrix())
    // Force a mismatch: mark a Grid (known-verified) as creation_recipe_unverified
    const tampered = {
      ...model,
      objectsById: { ...model.objectsById, V1_1: { ...model.objectsById.V1_1, status: 'creation_recipe_unverified' } },
    }
    const report = recipeStatusMismatches(tampered, KNOWN_VERIFIED_KINDS)
    expect(report.some(r => r.id === 'V1_1' && r.kind === 'Grid')).toBe(true)
  })
  it('does NOT flag genuinely-unverified kinds (Text/Image/HTML) in the real fixture', () => {
    const model = parseMatrix(matrix())
    const report = recipeStatusMismatches(model, KNOWN_VERIFIED_KINDS)
    expect(report.find(r => r.id === 'IMG7_1')).toBeUndefined()
    expect(report.find(r => r.id === 'TXT7_1')).toBeUndefined()
    // the unmodified fixture has no Grid/selector flagged unverified → empty report
    expect(report).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs -t "updateObjectCreated|statusRollup|recipeStatusMismatches"`
Expected: FAIL — these three functions are not defined.

- [ ] **Step 3: Write minimal implementation** (append)

```javascript
export function updateObjectCreated(manifest, id, fields) {
  if (!manifest.objects.some((o) => o.id === id)) {
    throw new Error(`updateObjectCreated: unknown object id "${id}"`)
  }
  const objects = manifest.objects.map((o) => (o.id === id ? { ...o, ...fields } : o))
  return { ...manifest, objects }
}

export function statusRollup(model) {
  const byPage = {}
  const byChapter = {}
  const byStatus = {}
  const tally = (bucket, key) => {
    bucket[key] = (bucket[key] || 0) + 1
  }
  for (const page of model.pages) {
    const p = { total: 0, created: 0 }
    for (const oid of page.objectIds) {
      const o = model.objectsById[oid]
      p.total += 1
      if (o.created === true) p.created += 1
      tally(byStatus, o.status)
    }
    byPage[page.id] = p
    const c = byChapter[page.chapter] || { total: 0, created: 0 }
    byChapter[page.chapter] = { total: c.total + p.total, created: c.created + p.created }
  }
  return { byPage, byChapter, byStatus }
}

export function recipeStatusMismatches(model, coverageMap) {
  return Object.values(model.objectsById)
    .filter((o) => o.status === 'creation_recipe_unverified' && coverageMap.has(o.kind))
    .map((o) => ({ id: o.id, kind: o.kind, status: o.status }))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`
Expected: PASS — the entire `subObjectV1.test.mjs` suite is green.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
git commit -m "feat(qa-browser-test): subObjectV1 updateObjectCreated/statusRollup/recipeStatusMismatches"
```

### Task A9: Adapter reference (verification only — no new code)

The complete `subObjectV1.mjs` export surface after Phase A:
`isSubObjectV1`, `parseMatrix`, `buildOrderWithinPage`, `pageBuildUnits`, `scenariosFromMatrix`, `isScenarioUnblocked`, `updateObjectCreated`, `statusRollup`, `recipeStatusMismatches`, `KNOWN_VERIFIED_KINDS`.

- [ ] **Step 1: Confirm the module is < 200 lines and pure (no imports of node:fs / network)**

Run:
```bash
wc -l skills/qa-browser-test/scripts/lib/subObjectV1.mjs
grep -nE "import .*node:(fs|child_process|net|http)|fetch\(|console\." skills/qa-browser-test/scripts/lib/subObjectV1.mjs || echo "PURE: no I/O imports or logging"
```
Expected: line count < 200; second command prints `PURE: no I/O imports or logging`.

- [ ] **Step 2: Run the full adapter suite once more**

Run: `npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`
Expected: PASS, all describe blocks green.

---

## Phase B — Stage 1 seed ingestion (matrix accepted + passed through)

### Task B1: `seedNormalizer` passes sub-object-v1 through (test first)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/seedNormalizer.mjs`
- Test: `skills/qa-browser-test/scripts/test/seedNormalizer.test.mjs`

`normalizeSeed` must detect sub-object-v1 (via `isSubObjectV1`) and return a pass-through object preserving `chapters`, `objects`, `environment`, `conventions`, `open_questions` (and `deferred`, `source_matrix`, `feature`, `title`, `description`, `schema_version`), stamping `seed_metadata.schema = 'sub-object-v1'` plus counts, and emitting `strategy_objects: []`, `standalone_files: []`, `typed_index` empty, so downstream readers that key off those arrays see no legacy entries. It must NOT flatten objects into `strategy_objects`.

- [ ] **Step 1: Write the failing test** (append to `seedNormalizer.test.mjs`)

```javascript
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const HERE_SN = dirname(fileURLToPath(import.meta.url))
const matrixSeed = () => JSON.parse(readFileSync(join(HERE_SN, 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8'))

describe('normalizeSeed — sub-object-v1 pass-through', () => {
  it('preserves chapters/objects/environment/conventions and does not flatten', () => {
    const out = normalizeSeed(matrixSeed(), 'BCED-4819')
    expect(out.schema_version).toBe('sub-object-v1')
    expect(out.chapters).toHaveLength(8)
    expect(out.objects).toHaveLength(102)
    expect(out.environment.target_location).toBe('/Shared Reports/BCED-4819/')
    expect(out.conventions).toBeDefined()
    expect(out.open_questions).toBeDefined()
    // legacy arrays present but empty so downstream readers see nothing legacy
    expect(out.strategy_objects).toEqual([])
    expect(out.standalone_files).toEqual([])
    expect(out.seed_metadata.schema).toBe('sub-object-v1')
    expect(out.seed_metadata.objects_count).toBe(102)
    expect(out.seed_metadata.chapters_count).toBe(8)
  })
  it('does not throw on the matrix object lacking a top-level name', () => {
    expect(() => normalizeSeed(matrixSeed(), 'BCED-4819')).not.toThrow()
  })
})
```

NOTE: ensure the existing `import { normalizeSeed } from '../lib/seedNormalizer.mjs'` is at the top of `seedNormalizer.test.mjs` (it already is). Add the new `readFileSync`/path imports only if not already present.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/seedNormalizer.test.mjs -t "pass-through"`
Expected: FAIL — the current `normalizeSeed` returns `{ standalone_files:[], strategy_objects:[], typed_index, seed_metadata, warnings }` with no `chapters`/`objects`, so `out.chapters` is undefined.

- [ ] **Step 3: Write minimal implementation** — add the branch at the top of `normalizeSeed`

In `seedNormalizer.mjs`, add the import and a guard clause at the start of `normalizeSeed`:

```javascript
import { isSubObjectV1 } from './subObjectV1.mjs'
```

```javascript
export function normalizeSeed(raw, issueKey) { // issueKey reserved for future use
  if (isSubObjectV1(raw)) {
    return {
      schema_version: 'sub-object-v1',
      feature: raw.feature,
      title: raw.title,
      description: raw.description,
      environment: raw.environment,
      source_matrix: raw.source_matrix,
      conventions: raw.conventions,
      deferred: raw.deferred,
      open_questions: raw.open_questions,
      chapters: raw.chapters,
      objects: raw.objects,
      // legacy arrays kept empty so id-keyed readers see no legacy entries
      strategy_objects: [],
      standalone_files: [],
      typed_index: { dashboard: [], personal_view: [], document: [], user: [] },
      seed_metadata: {
        schema: 'sub-object-v1',
        chapters_count: (raw.chapters || []).length,
        objects_count: (raw.objects || []).length,
      },
      warnings: [],
    }
  }
  // ----- existing legacy normalization below (unchanged) -----
  const warnings = []
  // ... rest of the existing function body, untouched ...
}
```

- [ ] **Step 4: Run test to verify it passes (and legacy normalizer tests stay green)**

Run: `npx vitest run skills/qa-browser-test/scripts/test/seedNormalizer.test.mjs`
Expected: PASS — new pass-through tests AND all existing legacy normalization tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/seedNormalizer.mjs skills/qa-browser-test/scripts/test/seedNormalizer.test.mjs
git commit -m "feat(qa-browser-test): seedNormalizer passes sub-object-v1 through losslessly"
```

### Task B2: Stage 1 RECOGNIZED gate accepts sub-object-v1 (subprocess smoke)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs:312-318`
- Test: `skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs`

- [ ] **Step 1: Write the failing test** (append to `seedIngestion.integration.test.mjs`)

```javascript
import { readFileSync as _rf } from 'node:fs'
const MATRIX_FIXTURE = new URL('./fixtures/subObjectV1/matrix.json', import.meta.url).pathname

describe('Stage 1 accepts a sub-object-v1 matrix seed', () => {
  let runDir
  beforeEach(() => { runDir = setupRunDir() })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('does not reject the matrix file and writes a normalized sidecar preserving objects', () => {
    const planPath = writeQaPlan(runDir)
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', MATRIX_FIXTURE])
    expect(r.status, r.stderr).toBe(0)
    expect(existsSync(join(runDir, 'objects_to_create.seed.json'))).toBe(true)
    const normalized = JSON.parse(readFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), 'utf8'))
    expect(normalized.schema_version).toBe('sub-object-v1')
    expect(normalized.objects).toHaveLength(102)
    expect(normalized.chapters).toHaveLength(8)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs -t "sub-object-v1 matrix seed"`
Expected: FAIL — the `init` process exits non-zero: `Stage 1: --objects-to-create has no recognized top-level array` (RECOGNIZED has no `objects`).

- [ ] **Step 3: Write minimal implementation** — broaden the validity check in `runStage.mjs`

In `runInit`, replace the RECOGNIZED block (currently lines ~312-318):

```javascript
      const RECOGNIZED = ['dashboards', 'personal_views', 'documents', 'users', 'standalone_files', 'strategy_objects']
      const hasAny = RECOGNIZED.some(k => Array.isArray(raw[k]) && raw[k].length > 0)
      if (!hasAny) {
        throw new Error(
          `Stage 1: --objects-to-create has no recognized top-level array (expected one of: ${RECOGNIZED.join(', ')}). ` +
          `Found keys: ${Object.keys(raw).join(', ') || '(none)'}`
        )
      }
```

with (add the `objects` recognizer + an explicit sub-object-v1 acceptance):

```javascript
      const RECOGNIZED = ['dashboards', 'personal_views', 'documents', 'users', 'standalone_files', 'strategy_objects', 'objects']
      const isMatrix = raw.schema_version === 'sub-object-v1' && Array.isArray(raw.objects)
      const hasAny = isMatrix || RECOGNIZED.some(k => Array.isArray(raw[k]) && raw[k].length > 0)
      if (!hasAny) {
        throw new Error(
          `Stage 1: --objects-to-create has no recognized top-level array (expected one of: ${RECOGNIZED.join(', ')}, ` +
          `or schema_version "sub-object-v1" with an objects[] array). ` +
          `Found keys: ${Object.keys(raw).join(', ') || '(none)'}`
        )
      }
```

Also update the debug-log block that follows `const normalized = normalizeSeed(...)` so it does not assume legacy arrays. Replace:

```javascript
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:seed', {
        seed_source: opts.objectsToCreate,
        strategy_objects_count: normalized.strategy_objects.length,
        standalone_files_count: normalized.standalone_files.length,
        typed_index: normalized.typed_index,
        warnings: normalized.warnings,
      }))
```

with (schema-aware counts):

```javascript
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:seed', {
        seed_source: opts.objectsToCreate,
        schema: normalized.schema_version || 'legacy',
        strategy_objects_count: (normalized.strategy_objects || []).length,
        standalone_files_count: (normalized.standalone_files || []).length,
        objects_count: (normalized.objects || []).length,
        chapters_count: (normalized.chapters || []).length,
        typed_index: normalized.typed_index,
        warnings: normalized.warnings || [],
      }))
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs`
Expected: PASS — the new matrix-seed test AND all existing seed-ingestion tests (legacy seeds still accepted, malformed/null/array/unrecognized still rejected).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs
git commit -m "feat(qa-browser-test): Stage 1 accepts sub-object-v1 matrix seed"
```

### Task B3: Resume guard — re-normalize when normalized sidecar is missing/corrupt

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (`runInit`, the resume branch where `existsSync(seedTargetPath)` is true)
- Test: `skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs`

Today `runInit` no-ops on resume when `seedTargetPath` exists (`objects_to_create.seed.json`). If the normalized sidecar is absent/corrupt, downstream Stage 2 has nothing to read. Add a guard: on resume, if the locked seed exists but the normalized sidecar is missing or not parseable JSON, re-normalize from the locked seed.

- [ ] **Step 1: Write the failing test** (append)

```javascript
describe('Stage 1 resume re-normalizes a missing/corrupt normalized sidecar', () => {
  let runDir
  beforeEach(() => { runDir = setupRunDir() })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('rebuilds objects_to_create.seed.normalized.json from the locked seed', () => {
    const planPath = writeQaPlan(runDir)
    expect(runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', MATRIX_FIXTURE]).status).toBe(0)
    // simulate a lost/corrupt sidecar
    writeFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), '{ corrupt')
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', MATRIX_FIXTURE])
    expect(r.status, r.stderr).toBe(0)
    const normalized = JSON.parse(readFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), 'utf8'))
    expect(normalized.objects).toHaveLength(102)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs -t "re-normalizes a missing/corrupt"`
Expected: FAIL — the resume branch no-ops, so the corrupt sidecar remains and `JSON.parse` throws in the test.

- [ ] **Step 3: Write minimal implementation** — in `runInit`, expand the resume no-op branch

Replace this block:

```javascript
    if (existsSync(seedTargetPath)) {
      // Same seed on resume — no-op (already normalized on first run).
      // Mismatch case is caught by the pre-check above.
    } else {
```

with:

```javascript
    if (existsSync(seedTargetPath)) {
      // Same seed on resume. Re-normalize only if the deterministic sidecar is
      // missing or corrupt (Stage 2 reads it; a lost sidecar would strand the run).
      let sidecarOk = false
      if (existsSync(seedNormalizedPath)) {
        try { JSON.parse(await readFile(seedNormalizedPath, 'utf8')); sidecarOk = true } catch { sidecarOk = false }
      }
      if (!sidecarOk) {
        const lockedRaw = JSON.parse(await readFile(seedTargetPath, 'utf8'))
        await writeJson(seedNormalizedPath, normalizeSeed(lockedRaw, updatedTask.run_id || 'UNKNOWN'))
      }
    } else {
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs`
Expected: PASS — all seed-ingestion tests including the new resume guard.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs
git commit -m "feat(qa-browser-test): Stage 1 resume re-normalizes missing/corrupt seed sidecar"
```

---

## Phase C — Stage 5 per-page build (id-keyed, matrix-aware)

### Task C1: `objectsManifest` becomes id-keyed + matrix-aware

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/objectsManifest.mjs`
- Test: `skills/qa-browser-test/scripts/test/objectsManifest.test.mjs`

Add matrix branches WITHOUT changing the legacy functions' behavior: `updateEntryStatus` and `summarizeStatus` detect `isSubObjectV1(manifest)` and operate on `objects[]` by `id`; otherwise the existing name-keyed `strategy_objects`/`standalone_files` logic runs.

- [ ] **Step 1: Write the failing test** (append to `objectsManifest.test.mjs`)

```javascript
import { isSubObjectV1 } from '../lib/subObjectV1.mjs'

describe('objectsManifest — sub-object-v1 (matrix) mode', () => {
  const matrixManifest = () => ({
    schema_version: 'sub-object-v1',
    objects: [
      { id: 'DB1', type: 'dashboard', status: 'planned', created: false },
      { id: 'V1_1', type: 'viz', status: 'planned', created: true },
      { id: 'S1_1', type: 'selector', status: 'pending', created: false },
    ],
  })
  it('updateEntryStatus updates by id, immutably, on a matrix manifest', () => {
    const m = matrixManifest()
    const next = updateEntryStatus(m, 'S1_1', { status: 'created', created: true })
    expect(next).not.toBe(m)
    expect(m.objects.find(o => o.id === 'S1_1').status).toBe('pending')
    expect(next.objects.find(o => o.id === 'S1_1')).toMatchObject({ status: 'created', created: true })
    expect(next.objects.find(o => o.id === 'V1_1').created).toBe(true) // untouched
  })
  it('summarizeStatus counts matrix objects by status', () => {
    const counts = summarizeStatus(matrixManifest())
    expect(counts.total).toBe(3)
    // 'planned' (DB1, V1_1) maps to pending bucket; 'pending' (S1_1) too → pending 3
    expect(counts.pending).toBe(3)
  })
  it('legacy manifests still work unchanged', () => {
    const legacy = { strategy_objects: [{ name: 'A', status: 'created' }], standalone_files: [] }
    expect(summarizeStatus(legacy)).toMatchObject({ total: 1, created: 1 })
    expect(updateEntryStatus(legacy, 'A', { status: 'failed' }).strategy_objects[0].status).toBe('failed')
  })
})
```

NOTE on status mapping: matrix `status` enum (`planned`/`insert_verified`/`creation_recipe_unverified`/`product_gap`) is NOT the runtime enum (`pending`/`in_progress`/`created`/`partial`/`failed`). For `summarizeStatus`, map any matrix status that is not a runtime terminal (`created`/`partial`/`failed`/`in_progress`) to `pending`. The `created:true` boolean is the resume signal, but the summary buckets purely on status here (planned→pending).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectsManifest.test.mjs -t "matrix"`
Expected: FAIL — `updateEntryStatus`/`summarizeStatus` read `.strategy_objects`/`.name`; matrix manifest has neither so nothing updates and counts are 0.

- [ ] **Step 3: Write minimal implementation** — add matrix branches to `objectsManifest.mjs`

Add the import and branch each function. Keep the runtime-status guard only for the legacy path; in matrix mode, accept arbitrary status writes (matrix status is a different enum and reconciler writes runtime values like `created`/`partial`/`failed`).

```javascript
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { isSubObjectV1 } from './subObjectV1.mjs'
```

```javascript
export function updateEntryStatus(manifest, idOrName, fields) {
  if (isSubObjectV1(manifest)) {
    if (!manifest.objects.some((o) => o.id === idOrName)) return manifest
    const objects = manifest.objects.map((o) => (o.id === idOrName ? { ...o, ...fields } : o))
    return { ...manifest, objects }
  }
  if (fields.status !== undefined && !isValidStatus(fields.status)) {
    throw new Error(`updateEntryStatus: invalid status "${fields.status}"`)
  }
  const replace = (arr) => arr.map((e) => e.name === idOrName ? { ...e, ...fields } : e)
  const strategy_objects = replace(manifest.strategy_objects || [])
  const standalone_files = replace(manifest.standalone_files || [])
  return { ...manifest, strategy_objects, standalone_files }
}

const RUNTIME_TERMINAL = new Set(['in_progress', 'created', 'partial', 'failed'])

export function summarizeStatus(manifest) {
  if (isSubObjectV1(manifest)) {
    const counts = { total: manifest.objects.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
    for (const o of manifest.objects) {
      const s = RUNTIME_TERMINAL.has(o.status) ? o.status : 'pending'
      counts[s] += 1
    }
    return counts
  }
  const all = [
    ...(manifest.strategy_objects || []),
    ...(manifest.standalone_files || []),
  ]
  const counts = { total: all.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
  for (const entry of all) {
    const s = isValidStatus(entry.status) ? entry.status : 'pending'
    counts[s] += 1
  }
  return counts
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectsManifest.test.mjs`
Expected: PASS — new matrix tests AND every existing objectsManifest test.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/objectsManifest.mjs skills/qa-browser-test/scripts/test/objectsManifest.test.mjs
git commit -m "feat(qa-browser-test): objectsManifest id-keyed matrix mode (legacy unchanged)"
```

### Task C2: `objectCreatorBuilder` — "build a page into DB1" request

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs`
- Test: `skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`

Add a NEW exported function `buildPageBuilderRequest(pageUnit, model, runDir, index, opts)` that returns an openclaw manifest for `qa-object-creator` to build one page's objects into the shared `DB1` session. Container dir is `objects/<pageId>/` (use `objectContainerDir(runDir, pageUnit.pageId)` — pageIds like `1.1` are safe unit names). The existing `buildObjectCreatorPrompt`/`buildObjectCreatorRequest` (per-object, name-keyed) stay UNCHANGED for the legacy path.

- [ ] **Step 1: Write the failing test** (append to `objectCreatorBuilder.test.mjs`)

```javascript
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join as pjoin } from 'node:path'
import { buildPageBuilderRequest } from '../lib/objectCreatorBuilder.mjs'
import { parseMatrix, pageBuildUnits } from '../lib/subObjectV1.mjs'

const HERE_OCB = dirname(fileURLToPath(import.meta.url))
const matrixModel = () => parseMatrix(JSON.parse(readFileSync(pjoin(HERE_OCB, 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8')))

describe('buildPageBuilderRequest (matrix per-page build)', () => {
  it('targets qa-object-creator, page container dir, and lists objects in build order', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model).find(u => u.pageId === '1.2')
    const req = buildPageBuilderRequest(unit, model, '/run', 1, { strategyTestRunDir: '/st' })
    expect(req.openclaw.agentName).toBe('qa-object-creator')
    expect(req.openclaw.args.label).toContain('1.2')
    expect(req.openclaw.args.output_file).toBe('/run/objects/1.2/result.json')
    expect(req.openclaw.env.QA_BROWSER_UNIT_ID).toBe('1.2')
    // prompt names the dashboard, the page, build-order ids, parent containment, and save
    const task = req.openclaw.args.task
    expect(task).toContain('QA-BCED4819-TestBench')
    expect(task).toContain('PS1_2')
    expect(task).toMatch(/parent/i)
    expect(task).toMatch(/PS1_2.*before|build order|containment order/i)
    expect(task).toMatch(/save/i)
  })
  it('throws without strategyTestRunDir', () => {
    const model = matrixModel()
    const unit = pageBuildUnits(model)[0]
    expect(() => buildPageBuilderRequest(unit, model, '/run', 0, {})).toThrow(/strategyTestRunDir/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs -t "per-page build"`
Expected: FAIL — `buildPageBuilderRequest is not a function`.

- [ ] **Step 3: Write minimal implementation** — append to `objectCreatorBuilder.mjs`

```javascript
// Pure: build a "build one page into DB1" request for the matrix (sub-object-v1) path.
// Multi-object, containment-ordered, single shared DB1 authoring session. Distinct from
// the legacy per-object buildObjectCreatorRequest, which is unchanged.
export function buildPageBuilderPrompt(pageUnit, model, runDir, opts = {}) {
  const { strategyTestRunDir, headless = true } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildPageBuilderPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const containerDir = objectContainerDir(runDir, pageUnit.pageId)
  const outputFile = unitResultPath(containerDir)
  const dash = model.dashboard
  const objectLines = pageUnit.objects.map((o, i) => {
    const parent = o.parent ? `parent=${o.parent}` : 'parent=(page root)'
    const bind = o.targets?.length ? ` targets=[${o.targets.join(', ')}]`
      : o.members?.length ? ` members=[${o.members.join(', ')}]` : ''
    return `${i + 1}. ${o.id} — "${o.name}" (type=${o.type}${o.kind ? `, kind=${o.kind}` : ''}, ${parent}, status=${o.status})${bind}\n   notes: ${o.notes || ''}`
  }).join('\n')

  return `You are a test object creator working on ONE page of a single test-bench dashboard.

${preamble}

${buildSessionBootstrapBlock({ headless })}
## Dashboard (shared session)

**Name:** ${dash.name} (id ${dash.id})
**Target Location:** ${dash.target_location}

Open or CONTINUE the existing ${dash.name} authoring session (do NOT create a second dashboard).

## Page to build

**Page:** ${pageUnit.pageId} — ${pageUnit.label}
**Placement:** ${pageUnit.placement}   **Layout:** ${pageUnit.layout}
**Operations this page will be tested with (Stage 6):** ${pageUnit.operations.join(', ')}

Ensure page ${pageUnit.pageId} exists at the right placement and layout. If layout is \`freeform-layout\`, set the page/panel to free-form per the strategy-test layout-modes recipe.

## Objects to build — IN THIS ORDER (containers before contents, honoring \`parent\`)

${objectLines}

For each object, follow the strategy-test recipe for its \`kind\`. Build it INSIDE its \`parent\` (the dashboard ${dash.id}, a panel-stack, an information window, or a group). Bind \`targets\` (selector → viz) and \`members\` (group contents) as listed. Objects already \`created:true\` are done — skip them.

After all objects on this page are built, SAVE the dashboard.

## Bookkeeping target

- Objects manifest: ${join(runDir, 'objects_to_create.json')}
- Output file (write your result here): ${outputFile}

${screenshotBlock()}

## Result format

Write JSON listing each object's outcome:

\`\`\`json
{
  "page_id": "${pageUnit.pageId}",
  "status": "created" | "partial" | "failed",
  "objects": [
    { "id": "<object id>", "status": "created" | "partial" | "failed", "errors": [] }
  ],
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

Mark the page \`partial\` if any object failed; record per-object errors with the \`{ component, code, message, screenshot, captured_at }\` shape. Failed objects keep \`created:false\` for resume.
`
}

export function buildPageBuilderRequest(pageUnit, model, runDir, index, opts = {}) {
  const prompt = buildPageBuilderPrompt(pageUnit, model, runDir, opts)
  const containerDir = objectContainerDir(runDir, pageUnit.pageId)
  return {
    openclaw: {
      agentName: 'qa-object-creator',
      args: {
        label: `build-page-${index + 1}-${pageUnit.pageId}`,
        task: prompt,
        output_file: unitResultPath(containerDir),
        output_format: 'json',
      },
      env: {
        QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
        QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
        QA_BROWSER_UNIT_ID: pageUnit.pageId,
        QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
      },
    },
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs`
Expected: PASS — new per-page tests AND existing per-object tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/objectCreatorBuilder.mjs skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs
git commit -m "feat(qa-browser-test): objectCreatorBuilder build-a-page-into-DB1 request"
```

### Task C3: `runObjectCreation` routes matrix → per-page units

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/runStage.mjs` (`runObjectCreation`, ~836-973)
- Test: `skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`

When `objects_to_create.json` is a matrix file, `runObjectCreation` must: parse the model; build one `buildPageBuilderRequest` per `pageBuildUnits` whose objects are not all `created:true`; write `spawn_manifest_objects.json` with those requests; skip the legacy snapshot-merge + standalone/strategy split. A page is "done" (skip) when every object on it has `created === true`. If all pages are done → complete; if file present but no pages pending and none created → handled by status. Legacy files take the existing path verbatim.

- [ ] **Step 1: Write the failing test** (append to `runStageObjectCreationManifest.test.mjs` — match the file's existing setup/imports; this sketch shows the new assertions)

```javascript
import { readFileSync } from 'node:fs'
const MATRIX = new URL('./fixtures/subObjectV1/matrix.json', import.meta.url).pathname

describe('runObjectCreation — matrix per-page manifest', () => {
  // Reuse this file's existing helper to build a runDir with task.json/run.json and a
  // strategy_test_run_dir set (copy the pattern already used by the legacy manifest test
  // in this file). Then drop the matrix fixture in as objects_to_create.json:
  it('emits one request per non-done page targeting qa-object-creator', async () => {
    const { runDir } = await setupMatrixRunDir(MATRIX) // local helper added in this test file
    await expectSpawnManifest(runDir)                  // runs Stage object_creation, asserts SPAWN_MANIFEST
    const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_objects.json'), 'utf8'))
    expect(manifest.requests.length).toBeGreaterThan(0)
    expect(manifest.requests.every(r => r.openclaw.agentName === 'qa-object-creator')).toBe(true)
    // page 1.1 has V1_1 created:true but S1_1 created:false → still pending → present
    expect(manifest.requests.some(r => r.openclaw.args.label.includes('1.1'))).toBe(true)
    expect(manifest.objects_to_create_path).toBe(join(runDir, 'objects_to_create.json'))
  })
})
```

Implementation note for the test helper: build the runDir exactly as the existing legacy test in this file does (it already constructs `task.json` with `stages.object_creation.status='pending'` and a `run.json` with `strategy_test_run_dir`), then `cp` the matrix fixture to `objects_to_create.json`. Invoke via the same subprocess/`runObjectCreation` call the legacy test uses. If the existing test calls `runObjectCreation` directly (imported), call it the same way and assert on the thrown `SpawnSignal` + written manifest.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs -t "matrix per-page"`
Expected: FAIL — current `runObjectCreation` reads `objectsToCreate.strategy_objects`/`standalone_files` (both undefined for the matrix file) → emits an empty/legacy manifest, no per-page requests.

- [ ] **Step 3: Write minimal implementation** — add a matrix branch at the top of `runObjectCreation`

After the `if (!objectsToCreate) { ... skip ... }` guard and BEFORE the Stage 3.5 snapshot-merge block, insert:

```javascript
  // --- Matrix (sub-object-v1) per-page build path ---
  const { isSubObjectV1, parseMatrix, pageBuildUnits } = await import('./subObjectV1.mjs')
  if (isSubObjectV1(objectsToCreate)) {
    const strategyTestRunDir = run.strategy_test_run_dir
    if (!strategyTestRunDir) throw new Error('runObjectCreation: run.strategy_test_run_dir is missing — Stage 1 must complete first')
    const model = parseMatrix(objectsToCreate)
    const headless = task.flags?.headless ?? true
    const units = pageBuildUnits(model)
    const pageDone = (u) => u.objects.length > 0 && u.objects.every((o) => o.created === true)
    const pendingUnits = units.filter((u) => !pageDone(u))

    if (pendingUnits.length === 0) {
      const anyCreated = units.some((u) => u.objects.some((o) => o.created === true))
      const status = anyCreated ? 'completed' : 'skipped'
      const finishOpts = anyCreated
        ? { runDir: opts.runDir, status }
        : { runDir: opts.runDir, status, skipped_reason: 'No pending pages in matrix objects_to_create.json' }
      const { task: t, run: r } = await finishStageWithEvent(task, run, 'object_creation', finishOpts)
      return { ...state, task: t, run: r }
    }

    const { buildPageBuilderRequest } = await import('./objectCreatorBuilder.mjs')
    const requests = pendingUnits.map((u, i) => buildPageBuilderRequest(u, model, opts.runDir, i, { strategyTestRunDir, headless }))
    const manifest = {
      orchestrator_preamble: buildPreamble({ runDir: strategyTestRunDir }),
      requests,
      objects_to_create_path: join(opts.runDir, 'objects_to_create.json'),
      test_progress_md_path: join(opts.runDir, 'test_progress.md'),
      schema: 'sub-object-v1',
      pending_pages: pendingUnits.map((u) => ({ page_id: u.pageId, label: u.label, chapter: u.chapter, object_ids: u.objects.map((o) => o.id) })),
    }
    const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
    await writeJson(manifestPath, manifest)
    const { task: t, run: r } = await beginStageWithEvent(task, run, 'object_creation', { runDir: opts.runDir })
    await saveState({ ...state, task: t, run: r })
    throw spawnSignal(manifestPath)
  }
  // --- end matrix path; legacy path continues below ---
```

(`buildPreamble`, `writeJson`, `join`, `beginStageWithEvent`, `finishStageWithEvent`, `saveState`, `spawnSignal` are already imported at the top of `runStage.mjs`.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs`
Expected: PASS — new matrix manifest test AND existing legacy manifest tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/runStage.mjs skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs
git commit -m "feat(qa-browser-test): Stage 5 routes matrix file to per-page build units"
```

### Task C4: `reconciler` is matrix-aware (id-keyed, page result.json)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/reconciler.mjs`
- Test: `skills/qa-browser-test/scripts/test/reconciler.test.mjs`

For a matrix manifest, `reconcileFromDisk` must read `objects/<pageId>/result.json` (whose `objects[]` list per-object outcomes), and apply id-keyed `updateEntryStatus` per object — marking `created:true` and writing `status` (`created`/`partial`/`failed`) for objects that succeeded. The legacy object/standalone reconcile path stays unchanged. `summarizeStatus` already handles matrix (Task C1).

- [ ] **Step 1: Write the failing test** (append to `reconciler.test.mjs`, matching its existing temp-dir setup)

```javascript
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const MATRIX_FX = new URL('./fixtures/subObjectV1/matrix.json', import.meta.url).pathname

describe('reconcileFromDisk — matrix per-page results', () => {
  // setup pattern: mkdtemp runDir, write task.json (minimal {stages:{},scenarios:[]}),
  // cp matrix fixture to objects_to_create.json, then write objects/1.1/result.json.
  it('marks page objects created from objects/<pageId>/result.json by id', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'recon-mx-'))
    writeFileSync(join(runDir, 'objects_to_create.json'), readFileSync(MATRIX_FX))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'X', stages: {}, scenarios: [] }))
    mkdirSync(join(runDir, 'objects', '1.1'), { recursive: true })
    writeFileSync(join(runDir, 'objects', '1.1', 'result.json'), JSON.stringify({
      page_id: '1.1', status: 'created',
      objects: [{ id: 'S1_1', status: 'created' }],
      completed_at: '2026-06-01T00:00:00Z',
    }))
    await reconcileFromDisk(runDir)
    const manifest = JSON.parse(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8'))
    const s11 = manifest.objects.find(o => o.id === 'S1_1')
    expect(s11.created).toBe(true)
    expect(s11.status).toBe('created')
    // an object on an un-built page is unchanged
    expect(manifest.objects.find(o => o.id === 'S2_1').created).toBe(false)
    rmSync(runDir, { recursive: true, force: true })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reconciler.test.mjs -t "matrix per-page"`
Expected: FAIL — `reconcileFromDisk` reads `objects/<name>/result.json` as single-object results and calls `updateEntryStatus(manifest, name, ...)` keyed by the DIR name (`1.1`), not by object id, and never reads the result's `objects[]`. So `S1_1` stays `created:false`.

- [ ] **Step 3: Write minimal implementation** — add a matrix branch in `reconcileFromDisk`

Add the import `import { isSubObjectV1 } from './subObjectV1.mjs'` at the top. After `let manifest = await readObjectsManifest(runDir)` and inside `if (manifest) {`, branch:

```javascript
  if (manifest && isSubObjectV1(manifest)) {
    for (const { name: pageId, result } of objectResults) {
      for (const objResult of result.objects || []) {
        const status = isValidStatus(objResult.status) ? objResult.status : 'created'
        manifest = updateEntryStatus(manifest, objResult.id, {
          status,
          created: status === 'created' || status === 'partial',
          errors: objResult.errors || [],
          result_path: `objects/${pageId}/result.json`,
          last_attempt_at: result.completed_at ?? result.started_at ?? null,
        })
      }
    }
    await writeObjectsManifest(runDir, manifest)
    // matrix runs do not use the legacy standalone_files path; fall through to the
    // shared events/task reconcile below using summarizeStatus (already matrix-aware).
  } else if (manifest) {
    // ----- existing legacy reconcile block, unchanged -----
  }
```

Wrap the EXISTING legacy reconcile body (the `standaloneResults` loop, the `objectResults` name-keyed loop, the `object_start → in_progress` loop, and `writeObjectsManifest`) in the `else if (manifest)` branch so it only runs for legacy manifests. The trailing event/task reconcile (the `for (const { id, result } of scenarioResults)` and the `task` block at the bottom) stays OUTSIDE the branch and runs for both — `summarizeStatus` and the `pendingNames` derivation must tolerate a matrix manifest:

In the bottom `task` block, replace the `pendingNames` derivation:

```javascript
    const pendingNames = manifest
      ? [
          ...(manifest.strategy_objects || []),
          ...(manifest.standalone_files || []),
        ].filter(e => e.status === 'pending' || e.status === 'in_progress').map(e => e.name)
      : []
```

with:

```javascript
    const pendingNames = manifest && isSubObjectV1(manifest)
      ? manifest.objects.filter(o => o.created !== true).map(o => o.id)
      : manifest
        ? [
            ...(manifest.strategy_objects || []),
            ...(manifest.standalone_files || []),
          ].filter(e => e.status === 'pending' || e.status === 'in_progress').map(e => e.name)
        : []
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/reconciler.test.mjs`
Expected: PASS — new matrix reconcile test AND every existing reconciler test.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/reconciler.mjs skills/qa-browser-test/scripts/test/reconciler.test.mjs
git commit -m "feat(qa-browser-test): reconciler id-keyed matrix per-page result reconcile"
```

### Task C5: `progressMdWriter` matrix-aware status helper

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/progressMdWriter.mjs`
- Test: `skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs`

The legacy prerequisite-row updaters key off object NAME in tables that don't exist in the matrix plan. Add ONE new pure helper `updateMatrixObjectRow(md, objectId)` that ticks a matrix build-inventory row (`| <objectId> | ... | ⏳ |` → `✅`) without touching the legacy `updateStrategyObjectStatus`/`updateStandaloneFileStatus`.

- [ ] **Step 1: Write the failing test** (append to `progressMdWriter.test.mjs`)

```javascript
describe('updateMatrixObjectRow', () => {
  it('ticks a matrix build-inventory row by object id', () => {
    const md = [
      '| Object | Kind | Parent | Built |',
      '| --- | --- | --- | --- |',
      '| S1_1 | Element / Value Filter | DB1 | ⏳ |',
      '| V1_1 | Grid | DB1 | ✅ |',
    ].join('\n')
    const out = updateMatrixObjectRow(md, 'S1_1')
    expect(out).toContain('| S1_1 | Element / Value Filter | DB1 | ✅ |')
    expect(out).toContain('| V1_1 | Grid | DB1 | ✅ |') // untouched
  })
  it('is a no-op when the id is absent', () => {
    const md = '| Object | Kind | Parent | Built |\n| S9_9 | x | DB1 | ⏳ |'
    expect(updateMatrixObjectRow(md, 'NOPE')).toBe(md)
  })
})
```

Add `updateMatrixObjectRow` to the existing import line in this test file.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs -t updateMatrixObjectRow`
Expected: FAIL — `updateMatrixObjectRow is not a function`.

- [ ] **Step 3: Write minimal implementation** — append to `progressMdWriter.mjs`

```javascript
/**
 * Pure: tick a matrix build-inventory row's Built column by object id.
 * Matches `| <id> | <kind> | <parent> | ⏳ |` and replaces the glyph with ✅.
 * No-op when the id is not present. Legacy prereq-row updaters are untouched.
 */
export function updateMatrixObjectRow(md, objectId) {
  const escaped = objectId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`(\\| ${escaped} \\| [^|]+ \\| [^|]+ \\|) ⏳ (\\|)`, 'm')
  return md.replace(pattern, '$1 ✅ $2')
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs`
Expected: PASS — new test AND existing progressMdWriter tests.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/progressMdWriter.mjs skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs
git commit -m "feat(qa-browser-test): progressMdWriter matrix build-inventory row updater"
```

---

## Phase D — Stage 3/6 (planner matrix branch + chapter-gate executor)

### Task D1: `testPlanBuilder.formatObjectsContext` matrix branch (DB1 build-inventory)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs`
- Test: `skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs` (create if absent — check first; if absent, create with the standard header)

For a matrix `objectsToCreate`, `formatObjectsContext` must emit a `## DB1 Build Inventory` tree grouped by **chapter → page**, listing object ids/names/kinds, instead of the two flat prerequisite tables. The chapter→page→operation scenario sections are guidance the planner agent follows (Task E4); the builder's job is the context block.

- [ ] **Step 1: Write the failing test**

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildTestPlanPrompt } from '../lib/testPlanBuilder.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const matrix = () => JSON.parse(readFileSync(join(HERE, 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8'))
const parsedPlan = { title: 'BCED-4819', scenarios: [] }

describe('formatObjectsContext — matrix branch (via buildTestPlanPrompt)', () => {
  it('emits a DB1 build inventory grouped by chapter → page', () => {
    const prompt = buildTestPlanPrompt(parsedPlan, { project: 'BCED-4819' }, { strategyTestRunDir: '/st' }, matrix(), '')
    expect(prompt).toContain('## DB1 Build Inventory')
    expect(prompt).toContain('QA-BCED4819-TestBench')
    expect(prompt).toMatch(/Chapter 1.*Element \/ Value Filter/s)
    expect(prompt).toContain('1.1') // page id
    expect(prompt).toContain('S1_1')
    // it does NOT emit the legacy flat tables for a matrix file
    expect(prompt).not.toContain('### Standalone Files')
  })
  it('legacy objects_to_create still renders the two flat tables', () => {
    const legacy = { strategy_objects: [{ name: 'A', object_type: 'dashboard', when_to_use: 'x' }], standalone_files: [] }
    const prompt = buildTestPlanPrompt(parsedPlan, { project: 'X' }, { strategyTestRunDir: '/st' }, legacy, '')
    expect(prompt).toContain('### Strategy Objects')
    expect(prompt).toContain('| A | dashboard | x |')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs -t "matrix branch"`
Expected: FAIL — current `formatObjectsContext` reads `standalone_files`/`strategy_objects` (both undefined for matrix), so it prints "No dependencies identified" and there is no `## DB1 Build Inventory`.

- [ ] **Step 3: Write minimal implementation** — add a matrix branch to `formatObjectsContext`

Add the import `import { isSubObjectV1, parseMatrix } from './subObjectV1.mjs'` at the top of `testPlanBuilder.mjs`, then make `formatObjectsContext` branch first:

```javascript
function formatMatrixInventory(objectsToCreate) {
  const model = parseMatrix(objectsToCreate)
  const lines = ['## DB1 Build Inventory', '',
    `Single dashboard **${model.dashboard.name}** (id ${model.dashboard.id}) at ${model.dashboard.target_location}. ` +
    `All objects below are nested inside it via \`parent\`. Build per page in chapter→page order.`, '']
  for (const ch of model.chaptersInOrder) {
    lines.push(`### Chapter ${ch.n} — ${ch.name} (${ch.scope})`)
    for (const pid of ch.pages) {
      const page = model.pages.find((p) => p.id === pid)
      lines.push(`- **Page ${page.id}** — ${page.label} (${page.placement} · ${page.layout}); operations: ${page.operations.join(', ')}`)
      for (const oid of page.objectIds) {
        const o = model.objectsById[oid]
        const rel = o.targets?.length ? ` → targets ${o.targets.join(', ')}`
          : o.members?.length ? ` → members ${o.members.join(', ')}` : ''
        lines.push(`  - \`${o.id}\` ${o.name} (${o.type}${o.kind ? `/${o.kind}` : ''}, parent ${o.parent ?? '(none)'}, ${o.status})${rel}`)
      }
    }
    lines.push('')
  }
  return lines.join('\n')
}

function formatObjectsContext(objectsToCreate) {
  if (!objectsToCreate) return ''
  if (isSubObjectV1(objectsToCreate)) return formatMatrixInventory(objectsToCreate)
  // ----- existing legacy body below, unchanged -----
  const prefix = (e) => (e.source === 'audit_inferred' ? '🆕' : '')
  // ... rest unchanged ...
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs`
Expected: PASS — matrix branch AND legacy table rendering.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/testPlanBuilder.mjs skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs
git commit -m "feat(qa-browser-test): testPlanBuilder matrix DB1 build-inventory context"
```

### Task D2: `scenarioRunner` chapter-gate filter

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`
- Test: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs` (check the existing scenarioRunner test file name; if it is `playwrightSkillRef.test.mjs` or similar, create `scenarioRunnerGate.test.mjs`)

Add a NEW pure export `selectNextUnblockedScenario(scenarios, taskScenarios, model)` that returns the first scenario whose status is pending/error AND `isScenarioUnblocked(scenario, passedSet, model)` is true, where `passedSet` = ids of `taskScenarios` with status `pass`. This is matrix-only; the legacy `buildExecutionPlan`/`sortByDependency` path is untouched.

- [ ] **Step 1: Write the failing test**

```javascript
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { selectNextUnblockedScenario } from '../lib/scenarioRunner.mjs'
import { parseMatrix, scenariosFromMatrix } from '../lib/subObjectV1.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const model = () => parseMatrix(JSON.parse(readFileSync(join(HERE, 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8')))

describe('selectNextUnblockedScenario (chapter-gate)', () => {
  it('returns a chapter-1 scenario first, never a chapter-2 one, until ch1 all-pass', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map(s => ({ id: s.id, status: 'pending' }))
    const next = selectNextUnblockedScenario(scenarios, taskScenarios, m)
    expect(next.chapter).toBe(1)
  })
  it('unblocks chapter 2 once every chapter-1 scenario passes', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const ch1 = scenarios.filter(s => s.chapter === 1)
    const taskScenarios = scenarios.map(s => ({
      id: s.id,
      status: s.chapter === 1 ? 'pass' : 'pending',
    }))
    const next = selectNextUnblockedScenario(scenarios, taskScenarios, m)
    expect(next.chapter).toBe(2)
  })
  it('returns null when nothing is pending', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map(s => ({ id: s.id, status: 'pass' }))
    expect(selectNextUnblockedScenario(scenarios, taskScenarios, m)).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs`
Expected: FAIL — `selectNextUnblockedScenario is not a function`.

- [ ] **Step 3: Write minimal implementation** — append to `scenarioRunner.mjs`

```javascript
import { isScenarioUnblocked } from './subObjectV1.mjs'

// Pure: pick the next pending/error scenario that the chapter-gate allows to run.
// passedSet = scenario ids whose task status is 'pass'. Matrix-only; legacy execution
// continues to use buildExecutionPlan/sortByDependency.
export function selectNextUnblockedScenario(scenarios, taskScenarios, model) {
  const statusById = new Map((taskScenarios || []).map((s) => [s.id, s.status]))
  const passedSet = new Set((taskScenarios || []).filter((s) => s.status === 'pass').map((s) => s.id))
  for (const scenario of scenarios) {
    const status = statusById.get(scenario.id) || 'pending'
    if (status !== 'pending' && status !== 'error') continue
    if (isScenarioUnblocked(scenario, passedSet, model)) return scenario
  }
  return null
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs
git commit -m "feat(qa-browser-test): scenarioRunner chapter-gate next-scenario selector"
```

---

## Phase E — Agent docs

> Agent docs are markdown, not code — these tasks have no unit test of their own. After each edit, the verification is a `grep` that the new section text is present, plus the regression suite stays green (the docs are not imported by tests). Commit each doc edit.

### Task E1: `qa-dep-classifier.agent.md` — sub-object-v1 mode + status reconciliation

**Files:**
- Modify: `.claude/agents/qa-dep-classifier.agent.md` (NO `.github` mirror exists — do not create one)

- [ ] **Step 1: Append a new section** to the end of the file:

```markdown
## sub-object-v1 (matrix) mode

If your `## Seed` section's JSON has `schema_version: "sub-object-v1"` with a `chapters[]`
and an `objects[]` array, you are in **matrix mode**. The schema:

- One dashboard `DB1` (the only `type: "dashboard"`); every other object is nested inside it
  via `parent` (containment). `targets[]` = the objects a selector drives; `members[]` = a
  group's contents. `chapters[]` = Excel rows (one selector/group kind each); `pages[]` =
  placement × layout columns; `objects[]` keyed by **`id`** (not `name`).
- `status` enum: `planned` | `insert_verified` | `creation_recipe_unverified` | `product_gap`.

In matrix mode: **enrich, never reshape.**

1. Re-emit `chapters` and `objects` intact (same ids, parents, targets, members, pages).
2. Fill missing `notes` only.
3. **Reconcile `status`** by consulting strategy-test recipe coverage (read the topic map via
   `Skill({skill:"strategy-test"})`): if an object's `kind` has a verified create+bind recipe
   in `skills/strategy-test` but its status is `creation_recipe_unverified`, correct it to
   `planned` (or `insert_verified` if only INSERT is proven). Do NOT downgrade a verified status.
   Leave genuinely-partial kinds (Parameter Selector target-bind, Selector Panel source-bind,
   Form Panel commit, and Text/Image/HTML widgets with no verified create recipe) as-is.
4. Do NOT emit `strategy_objects`/`standalone_files` for a matrix seed — keep the matrix shape.
5. Output only valid JSON.
```

- [ ] **Step 2: Verify**

Run: `grep -c "sub-object-v1 (matrix) mode" .claude/agents/qa-dep-classifier.agent.md`
Expected: `1`.

- [ ] **Step 3: Commit**

```bash
git add .claude/agents/qa-dep-classifier.agent.md
git commit -m "docs(qa-browser-test): qa-dep-classifier sub-object-v1 mode + status reconciliation"
```

### Task E2: `qa-object-creator.agent.md` (+ `.github` mirror) — "build a page into DB1" mode

**Files:**
- Modify: `.claude/agents/qa-object-creator.agent.md`
- Modify: `.github/agents/qa-object-creator.agent.md` (mirror — apply the same edit)

- [ ] **Step 1: Append the new section** to BOTH files:

```markdown
## Build a page into DB1 (sub-object-v1 matrix mode)

When your task says "build ONE page of a single test-bench dashboard", you are in matrix mode:

1. Open or **continue** the existing shared dashboard authoring session named in the task
   (`QA-BCED4819-TestBench` / `DB1`). NEVER create a second dashboard.
2. Ensure the named page exists at the right `placement` (page-level vs inside a panel-stack
   panel) and `layout` (`auto` vs `freeform-layout`). For `freeform-layout`, set free-form per
   the strategy-test `layout-modes.md` recipe.
3. Build the listed objects **in the given order** — containers before contents — honoring each
   object's `parent` (the dashboard, a panel-stack, an information window, or a group). For each
   object follow the strategy-test recipe for its `kind`. Bind `targets` (selector → viz) and
   `members` (group contents) as listed.
4. Skip objects already marked `created:true` (resume).
5. SAVE the dashboard after the page is built.
6. Write the per-page `result.json` listing every object's outcome (`{ page_id, status,
   objects: [{ id, status, errors }], started_at, completed_at }`). Page status is `partial`
   if any object failed; failed objects keep `created:false`.
```

- [ ] **Step 2: Verify both files**

Run: `grep -l "Build a page into DB1" .claude/agents/qa-object-creator.agent.md .github/agents/qa-object-creator.agent.md`
Expected: both paths printed.

- [ ] **Step 3: Commit**

```bash
git add .claude/agents/qa-object-creator.agent.md .github/agents/qa-object-creator.agent.md
git commit -m "docs(qa-browser-test): qa-object-creator build-a-page-into-DB1 mode (+ mirror)"
```

### Task E3: `qa-scenario-executor.agent.md` (+ `.github` mirror) — chapter-gate framing

**Files:**
- Modify: `.claude/agents/qa-scenario-executor.agent.md`
- Modify: `.github/agents/qa-scenario-executor.agent.md` (mirror)

- [ ] **Step 1: Append the new section** to BOTH files:

```markdown
## Matrix (sub-object-v1) scenarios — single file, chapter-gated

For BCED-4819-style matrix runs there is ONE `test_progress.md`. Scenarios are derived per
(page × operation) and tagged with a `chapter`. The orchestrator enforces a **chapter-order
gate**: it will not dispatch a chapter N+1 scenario until every chapter N scenario has PASSED.
There is NO two-file `test_progress.atomic.md` / `test_progress.composite.md` split — that model
is superseded.

Each scenario you receive carries its page context: the objects on the page (by id and name),
their recipe notes, and the operation under test (`Duplicate`, `Copy To`, `Format-preserve`,
`Copy Group`, `Move Group`). Execute exactly that operation against those objects in the shared
`DB1` session and report PASS/FAIL/BLOCKED as usual. If a step's recipe is genuinely unverified
(e.g. group `Move to`, freeform widget authoring) and the UI element is structurally absent,
mark the scenario BLOCKED and record the gap rather than forcing a pass.
```

- [ ] **Step 2: Verify both files**

Run: `grep -l "chapter-order" .claude/agents/qa-scenario-executor.agent.md .github/agents/qa-scenario-executor.agent.md`
Expected: both paths printed.

- [ ] **Step 3: Commit**

```bash
git add .claude/agents/qa-scenario-executor.agent.md .github/agents/qa-scenario-executor.agent.md
git commit -m "docs(qa-browser-test): qa-scenario-executor chapter-gate framing (+ mirror)"
```

### Task E4: `qa-test-planner.agent.md` — matrix awareness

**Files:**
- Modify: `.claude/agents/qa-test-planner.agent.md` (NO `.github` mirror exists — do not create one)

- [ ] **Step 1: Append the new section**:

```markdown
## sub-object-v1 (matrix) awareness

When the dependency context is a `## DB1 Build Inventory` (chapter → page tree) rather than the
two flat prerequisite tables, the run is a matrix run. In that case:

- Write the Prerequisites section as the DB1 build inventory grouped by **chapter → page**
  (one dashboard, objects nested via `parent`) — not the two flat tables.
- Generate scenario sections in **chapter → page → operation** order. One scenario per
  (page × operation), where operations are `Duplicate` / `Copy To` / `Format-preserve` (chapters
  1–6) or `Copy Group` / `Move Group` / `Format-preserve` (chapters 7–8).
- Scenario ids follow `c<chapter>p<page-minor>-<op-slug>` (e.g. `c1p1-duplicate`,
  `c1p2-copy-to`, `c7p1-copy-group`).
- The **Uses:** line references the page's object ids and names.
- Keep `### scenario-…`/`**Status:**`/`**Uses:**`/`**Steps:**` anchors stable.
```

- [ ] **Step 2: Verify**

Run: `grep -c "sub-object-v1 (matrix) awareness" .claude/agents/qa-test-planner.agent.md`
Expected: `1`.

- [ ] **Step 3: Commit**

```bash
git add .claude/agents/qa-test-planner.agent.md
git commit -m "docs(qa-browser-test): qa-test-planner matrix chapter→page→operation awareness"
```

---

## Phase F — Docs & TODOs reconciliation

### Task F1: `SKILL.md` Stage 5 per-page note

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md`

- [ ] **Step 1: Insert a note** right after the "Resume semantics:" paragraph in the "## Stage 5 Protocol" section (after line ~259):

```markdown
### Stage 5 — sub-object-v1 (matrix) per-page builds

When `objects_to_create.json` is a `sub-object-v1` matrix file (single dashboard `DB1` +
`chapters[]`/`objects[]`), Stage 5 emits **one `qa-object-creator` request per page** (not per
object). Each request asks the subagent to open/continue the shared `DB1` session, ensure the
page exists at its placement+layout, build that page's objects in containment order (honoring
`parent`), bind `targets`/`members`, and SAVE. Per-page output lands in `objects/<pageId>/`
(`result.json` lists per-object `created`/`partial`/`failed`). A page already fully `created`
is skipped on resume; the reconciler marks objects `created` by **id** from each page result.
The legacy per-object / per-standalone-file dispatch is unchanged for non-matrix files.
```

- [ ] **Step 2: Verify**

Run: `grep -c "sub-object-v1 (matrix) per-page builds" skills/qa-browser-test/SKILL.md`
Expected: `1`.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): SKILL.md Stage 5 matrix per-page build note"
```

### Task F2: Templates document the matrix shape

**Files:**
- Modify: `skills/qa-browser-test/templates/objects_to_create.md`
- Modify: `skills/qa-browser-test/templates/test_progress.md`

- [ ] **Step 1: Append to `templates/objects_to_create.md`** (after the existing `## seed_metadata` section):

```markdown
## sub-object-v1 (matrix) shape (alongside the legacy shape above)

A matrix seed describes ONE dashboard plus its nested sub-objects, instead of the
`strategy_objects[]`/`standalone_files[]` arrays. Top-level keys: `feature`, `title`,
`schema_version: "sub-object-v1"`, `description`, `environment`, `source_matrix`,
`conventions`, `deferred`, `open_questions`, `chapters[]`, `objects[]`.

```json
{
  "schema_version": "sub-object-v1",
  "environment": { "role": "library", "target_location": "/Shared Reports/BCED-4819/", "version": "Library 26.07" },
  "chapters": [
    { "n": 1, "name": "Element / Value Filter", "kind": "Element / Value Filter", "scope": "selector",
      "pages": [
        { "id": "1.1", "label": "1.1 … This Page · Auto", "placement": "page", "layout": "auto",
          "objects": ["V1_1", "S1_1"], "operations": ["Duplicate", "Copy To", "Format-preserve"] }
      ] }
  ],
  "objects": [
    { "id": "DB1", "name": "QA-BCED4819-TestBench", "type": "dashboard", "status": "planned", "created": false },
    { "id": "V1_1", "name": "C1.1 Grid (target)", "type": "viz", "kind": "Grid", "chapter": 1, "page": "1.1 …", "parent": "DB1", "status": "planned", "created": true },
    { "id": "S1_1", "name": "C1.1 Element / Value Filter", "type": "selector", "kind": "Element / Value Filter", "chapter": 1, "page": "1.1 …", "parent": "DB1", "targets": ["V1_1"], "status": "planned", "created": false }
  ]
}
```

Object fields: `id` (the key — not `name`), `name`, `type` (`dashboard`/`dataset`/`parameter`/
`viz`/`selector`/`panel-stack`/`information-window`/`group`/`other`), `kind`, `chapter`, `page`,
`parent` (containment → another id or `DB1`), `targets[]` (selector → viz ids), `members[]`
(group member ids), `layout`, `status`, `notes`, `created`. Exactly one `type:"dashboard"`
(`DB1`); `dashboard`/`dataset`/`parameter` objects need not appear on any page.

Matrix `status` enum: `planned` | `insert_verified` | `creation_recipe_unverified` |
`product_gap` (distinct from the runtime `pending`/`in_progress`/`created`/`partial`/`failed`
enum the pipeline writes during Stage 5).
```

- [ ] **Step 2: Append to `templates/test_progress.md`** (after the Step Checkbox Legend note):

```markdown
## sub-object-v1 (matrix) plans

For a matrix run the Prerequisites section is a **DB1 Build Inventory** grouped by chapter →
page (one dashboard, objects nested via `parent`) instead of the two flat tables. Scenarios are
generated in **chapter → page → operation** order, one per (page × operation), with ids
`c<chapter>p<page-minor>-<op-slug>` (e.g. `c1p1-duplicate`). Stage 6 enforces a chapter-order
gate (chapter N+1 scenarios stay blocked until every chapter N scenario PASSES).
```

- [ ] **Step 3: Verify**

Run: `grep -l "sub-object-v1 (matrix)" skills/qa-browser-test/templates/objects_to_create.md skills/qa-browser-test/templates/test_progress.md`
Expected: both paths printed.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-browser-test/templates/objects_to_create.md skills/qa-browser-test/templates/test_progress.md
git commit -m "docs(qa-browser-test): templates document the sub-object-v1 matrix shape"
```

### Task F3: `TODOS.md` reconciliation

**Files:**
- Modify: `TODOS.md` (lines 3–21, the BCED-4819 block)

- [ ] **Step 1: Replace the BCED-4819 block** (lines 3–21) with the reconciled version:

Replace the existing block:

```markdown
## BCED-4819 sub-object schema — teach the creator/executor agents to consume it

`output/qa-browser-test/BCED-4819/objects_to_create.json` was rewritten to a new
`sub-object-v1` schema: a single dashboard (`DB1`) plus fine-grained sub-objects
(viz, selector, selector-group, group, panel-stack, information-window) with
`kind`, `phase` (atomic/composite), `chapter`, `page`, `parent` (containment),
`targets`/`members`, and `status`. The existing pipeline agents only understand the
old `strategy_objects[]` shape (top-level dashboards/users with `creation_steps` prose).

Follow-ups:
- [ ] Update `.claude/agents/qa-dep-classifier.agent.md` (+ `.github/agents/` mirror) so it
      can emit the `sub-object-v1` schema (single-dashboard, sub-object list, atomic/composite phases).
- [ ] Update `qa-object-creator` to build a single dashboard chapter-by-chapter/page-by-page from
      the `objects[]` list, honoring `parent` containment and `phase` build order.
- [ ] Update `qa-scenario-executor` to read the two-file gated plan
      (`test_progress.atomic.md` must pass before `test_progress.composite.md`).
- [ ] Provide verified create+bind recipes (in `skills/strategy-test`) for the kinds currently
      flagged `creation_recipe_unverified`: Attribute/Metric Selector, Panel Selector,
      Parameter Selector, Selector Panel, Form Panel, Information Window, Selector Window.
```

with:

```markdown
## BCED-4819 sub-object schema — teach the creator/executor agents to consume it

**Canonical model = matrix.** `output/qa-browser-test/BCED-4819/objects_to_create.json` uses the
`sub-object-v1` **matrix** schema: one dashboard (`DB1`) + `chapters[]` (Excel rows / kinds) +
`pages[]` (placement × layout) + `objects[]` keyed by `id` with `parent` (containment),
`targets`/`members`, `kind`, and `status`. The earlier **atomic/composite** variant (per-object
`phase` + a two-file gate) is **superseded** and archived under
`output/qa-browser-test/BCED-4819/legacy/objects_to_create.prematrix.json`.

Follow-ups:
- [x] Teach the pipeline + agents to consume the matrix schema (central pure adapter
      `skills/qa-browser-test/scripts/lib/subObjectV1.mjs`; Stage 1/5/6 routing; agent docs).
- [ ] **#3 (reframed): chapter-gate, not two-file.** Stage 6 runs a single matrix
      `test_progress.md` with a **chapter-order gate** (chapter N+1 stays blocked until every
      chapter N scenario PASSES) via `subObjectV1.isScenarioUnblocked`. The stale
      `test_progress.atomic.md`/`test_progress.composite.md` split is dropped.
- [x] **#4 (mostly done): recipes exist.** Verified create+bind recipes are in `skills/strategy-test`
      for Element/Value, Attribute/Metric, Panel Selector, Information/Selector Window, Panel Stack,
      free-form layout, and groups. **Remaining genuine partials** (out of scope here, kept
      accurately flagged): Parameter Selector target-bind (product UI blocker), Selector Panel
      source-bind (tooling blocker), Form Panel commit; plus Text/Image/HTML widget create recipes
      (build-risk — capture during execution).
```

- [ ] **Step 2: Verify**

Run: `grep -n "Canonical model = matrix\|chapter-gate, not two-file\|mostly done" TODOS.md`
Expected: three matching lines.

- [ ] **Step 3: Commit**

```bash
git add TODOS.md
git commit -m "docs: reconcile BCED-4819 TODOs — matrix canonical, chapter-gate, recipes mostly done"
```

---

## Phase G — Full regression + final verification

### Task G1: Full qa-browser-test + repo test suite stays green (regression guarantee)

- [ ] **Step 1: Run the entire qa-browser-test vitest suite**

Run: `npx vitest run skills/qa-browser-test`
Expected: ALL tests pass — the new matrix tests plus every pre-existing test (legacy path is the regression baseline; no legacy test changed behavior).

- [ ] **Step 2: Run the new adapter + routing tests together (focused confirmation)**

Run:
```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/subObjectV1.test.mjs \
  skills/qa-browser-test/scripts/test/seedNormalizer.test.mjs \
  skills/qa-browser-test/scripts/test/seedIngestion.integration.test.mjs \
  skills/qa-browser-test/scripts/test/objectsManifest.test.mjs \
  skills/qa-browser-test/scripts/test/objectCreatorBuilder.test.mjs \
  skills/qa-browser-test/scripts/test/runStageObjectCreationManifest.test.mjs \
  skills/qa-browser-test/scripts/test/reconciler.test.mjs \
  skills/qa-browser-test/scripts/test/progressMdWriter.test.mjs \
  skills/qa-browser-test/scripts/test/testPlanBuilder.test.mjs \
  skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs
```
Expected: PASS — all listed files green.

- [ ] **Step 3: Run the whole repo vitest suite to confirm no cross-skill breakage**

Run: `npm run test:vitest`
Expected: PASS (no failures introduced; `subObjectV1.mjs` is pure and only imported by the qa-browser-test modules touched here).

- [ ] **Step 4: Confirm the legacy fixture path is genuinely unchanged**

Run:
```bash
node -e '
const { isSubObjectV1 } = await import("./skills/qa-browser-test/scripts/lib/subObjectV1.mjs");
const { readFileSync } = await import("node:fs");
const legacy = JSON.parse(readFileSync("./skills/qa-browser-test/scripts/test/fixtures/subObjectV1/legacy.json","utf8"));
console.log("legacy detected as matrix?", isSubObjectV1(legacy), "(must be false)");
' --input-type=module
```
Expected: `legacy detected as matrix? false (must be false)`.

- [ ] **Step 5: Final commit (only if any uncommitted touch-ups remain)**

```bash
git status --short
# if clean, nothing to do; otherwise:
git add -A && git commit -m "test(qa-browser-test): finalize sub-object-v1 matrix consumption"
```

---

## Self-Review notes (spec coverage)

- §4.1 adapter surface → Phase A (every listed function has a task + tests).
- §5 Stage 1 → Phase B (RECOGNIZED gate, pass-through normalize, resume guard).
- §5 Stage 3 → Task D1 (DB1 build inventory). Stage 5 → Phase C (per-page routing, id-keyed manifest/reconciler/progress). Stage 6 → Task D2 + Task E3 (chapter-gate selector + executor framing).
- §6 gate model → Tasks A2/A7 (synthesized `chapter-asc` + freeform prereq, honors explicit gate).
- §7 status reconciliation → Task E1 (semantic, agent) + Task A8 (`recipeStatusMismatches` deterministic net).
- §8 error handling → Task A3 (parse throws) + Task A4 (topo cycle) + Task C2/C3 (per-page partial result shape).
- §9 testing strategy → unit (Phase A), routing (B2/C3/D1), subprocess smoke (B2/B3), regression (G1).
- §11 docs → Phase F. §12 affected files → all covered.

**Judgment calls on spec ambiguities (flagged for the executor):**
1. **§3 vs fixture on Text/Image/HTML widgets.** §3 prose lists "Text/Image/HTML widgets" among verified kinds, but the live fixture marks all 16 of them `creation_recipe_unverified` and `open_questions` says their create recipe is unverified. `KNOWN_VERIFIED_KINDS` (Task A7) therefore EXCLUDES Text/Image/HTML so `recipeStatusMismatches` does not false-flag the real fixture (Task A8 asserts the report is empty for the unmodified fixture). If the executor confirms widget create recipes are in fact verified in strategy-test, add those kinds to the set and update the A8 assertion.
2. **Scenario id `page-minor` scheme (§4.1 says `c<ch>p<page>-<op-slug>`).** Page ids are `"1.2"`; the chosen id is `c1p2-...` (chapter from the integer, page-minor = part after the dot). This keeps ids unique and matches §3's example shape; documented in Task A6 and the planner agent doc (E4).
3. **`summarizeStatus` status mapping (§ not explicit).** Matrix `status` (planned/insert_verified/…) is a different enum from the runtime one; `summarizeStatus` maps any non-runtime-terminal matrix status to `pending` (Task C1). The `created:true` boolean remains the resume signal used by Stage 5 routing.
