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
} from '../../lib/test-plan/subObjectV1.mjs'
import { selectNextUnblockedScenario } from '../../lib/scenario-execution/scenarioRunner.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const readFixture = (name) =>
  JSON.parse(readFileSync(join(HERE, '..', 'fixtures', 'subObjectV1', name), 'utf8'))
const matrix = () => readFixture('matrix.json')
const legacy = () => readFixture('legacy.json')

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

  // F4 — missing/empty chapters must throw
  it('F4: throws when chapters is missing on a sub-object-v1 manifest', () => {
    const { chapters: _c, ...noChapters } = withPageObjects(['V1', 'S1'])
    expect(() => parseMatrix(noChapters)).toThrow(/chapters/i)
  })
  it('F4: throws when chapters is an empty array on a sub-object-v1 manifest', () => {
    const m = { ...withPageObjects(['V1', 'S1']), chapters: [] }
    expect(() => parseMatrix(m)).toThrow(/chapters/i)
  })

  // F5 — chapter→page reference validation
  // The spec says chaptersInOrder[].pages is an array of page id strings extracted from nested chapter.pages[].id.
  // formatMatrixInventory calls model.pages.find(p => p.id === pid) for every pid in chaptersInOrder[].pages.
  // If a chapter has a page whose id references an object that doesn't exist in objects[], parseMatrix
  // should surface a clear error. We simulate this by having a chapter page that references an object not
  // in objects[] — this is the cross-check between chapter page object ids and the objects[] array.
  it('F5: throws a clear error when a chapter page references an object id not in objects[]', () => {
    const m = {
      schema_version: 'sub-object-v1',
      environment: { target_location: '/x/' },
      chapters: [
        {
          n: 1, name: 'C1', kind: 'k', scope: 'selector',
          pages: [{ id: '1.1', label: 'L', placement: 'page', layout: 'auto', objects: ['V1', 'S1'], operations: ['Duplicate'] }],
        },
        {
          n: 2, name: 'C2', kind: 'k2', scope: 'selector',
          pages: [{ id: '2.1', label: 'L2', placement: 'page', layout: 'auto', objects: ['MISSING_OBJ'], operations: ['Copy To'] }],
        },
      ],
      objects: [
        { id: 'DB1', type: 'dashboard', name: 'D', status: 'planned', created: false },
        { id: 'V1', type: 'viz', kind: 'Grid', parent: 'DB1', status: 'planned', created: false },
        { id: 'S1', type: 'selector', kind: 'Element / Value Filter', parent: 'DB1', status: 'planned', created: false },
      ],
    }
    expect(() => parseMatrix(m)).toThrow(/MISSING_OBJ.*not in objects|page.*2\.1.*MISSING_OBJ/i)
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

describe('pageBuildUnits — F6 zero-object pages', () => {
  it('F6: pageBuildUnits includes zero-object pages; the runObjectCreation pageDone logic skips them as done', () => {
    // Build a minimal manifest with one page that has no objects
    const m = {
      schema_version: 'sub-object-v1',
      environment: { target_location: '/x/' },
      chapters: [{ n: 1, name: 'C', kind: 'k', scope: 'selector',
        pages: [
          { id: '1.1', label: 'Full', placement: 'page', layout: 'auto', objects: ['V1'], operations: ['Duplicate'] },
          { id: '1.2', label: 'Empty', placement: 'page', layout: 'auto', objects: [], operations: ['Copy To'] },
        ],
      }],
      objects: [
        { id: 'DB1', type: 'dashboard', name: 'D', status: 'planned', created: false },
        { id: 'V1', type: 'viz', kind: 'Grid', parent: 'DB1', status: 'planned', created: false },
      ],
    }
    const model = parseMatrix(m)
    const units = pageBuildUnits(model)
    const emptyUnit = units.find(u => u.pageId === '1.2')
    expect(emptyUnit).toBeDefined()
    expect(emptyUnit.objects).toHaveLength(0)
    // The runObjectCreation pageDone logic: pageDone = (u) => u.objects.length === 0 || u.objects.every(...)
    // Verify the semantics: zero-object unit is "done" (must not stay pending forever)
    const pageDone = (u) => u.objects.length === 0 || u.objects.every((o) => o.created === true)
    expect(pageDone(emptyUnit)).toBe(true)
    // Non-empty, un-created page is NOT done
    const fullUnit = units.find(u => u.pageId === '1.1')
    expect(pageDone(fullUnit)).toBe(false)
  })
})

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

// F1 + F7 — selectNextUnblockedScenario: chapter gate is enforced; scenarios precomputed once
describe('selectNextUnblockedScenario', () => {
  it('F1/F7: chapter-2 scenario NOT selected while a chapter-1 scenario is still pending', () => {
    const model = parseMatrix(matrix())
    const allScenarios = scenariosFromMatrix(model)
    const ch2 = allScenarios.filter(s => s.chapter === 2)
    // All scenarios pending
    const taskScenarios = allScenarios.map(s => ({ id: s.id, status: 'pending' }))
    const selected = selectNextUnblockedScenario(allScenarios, taskScenarios, model)
    // Must select from chapter 1, not chapter 2
    expect(selected).not.toBeNull()
    expect(selected.chapter).toBe(1)
    expect(ch2.some(s => s.id === selected.id)).toBe(false)
  })
  it('F1/F7: chapter-2 scenario IS selected once all chapter-1 scenarios pass', () => {
    const model = parseMatrix(matrix())
    const allScenarios = scenariosFromMatrix(model)
    const ch1 = allScenarios.filter(s => s.chapter === 1)
    // All chapter-1 pass, rest pending
    const taskScenarios = allScenarios.map(s => ({
      id: s.id,
      status: s.chapter === 1 ? 'pass' : 'pending',
    }))
    const selected = selectNextUnblockedScenario(allScenarios, taskScenarios, model)
    expect(selected).not.toBeNull()
    expect(selected.chapter).toBe(2)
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

// F9: Stage-1 validation surfaces clear error for structurally-invalid matrix seeds.
// The clean error message is produced by parseMatrix (which Stage 1 now calls up-front).
describe('parseMatrix — F9 empty objects array', () => {
  it('F9: throws a clear error for a sub-object-v1 manifest with objects:[] (no dashboard)', () => {
    const m = {
      schema_version: 'sub-object-v1',
      environment: { target_location: '/x/' },
      chapters: [{ n: 1, name: 'C', kind: 'k', scope: 'selector', pages: [] }],
      objects: [],
    }
    // With F4 fix (empty chapters are rejected), we need at least one chapter page.
    // But with objects:[], chapters with pages is still invalid because of the zero-dashboard check.
    // Test the empty-objects case via isSubObjectV1 + parseMatrix path:
    expect(isSubObjectV1(m)).toBe(true)
    // parseMatrix should throw — either the chapters-must-be-non-empty guard (F4 — chapters has 1 entry
    // but the page list inside is empty, so flattenPages returns [] and chapters is non-empty → passes F4)
    // then the 0-dashboard guard fires.
    expect(() => parseMatrix(m)).toThrow(/dashboard|chapters/i)
  })
  it('F9: the error message from parseMatrix is clear and actionable (not a raw TypeError)', () => {
    const m = {
      schema_version: 'sub-object-v1',
      environment: { target_location: '/x/' },
      chapters: [{ n: 1, name: 'C', kind: 'k', scope: 'selector',
        pages: [{ id: '1.1', label: 'L', placement: 'page', layout: 'auto', objects: [], operations: [] }],
      }],
      objects: [],
    }
    expect(isSubObjectV1(m)).toBe(true)
    let caughtMessage = ''
    try { parseMatrix(m) } catch (e) { caughtMessage = e.message }
    // Must NOT be a raw TypeError (e.g. "Cannot read properties of undefined")
    expect(caughtMessage).not.toMatch(/TypeError|Cannot read/i)
    // Must be a clear semantic error
    expect(caughtMessage).toMatch(/dashboard|chapters/i)
  })
})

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

describe('isScenarioUnblocked — dropChapterOrdering option (Plan C)', () => {
  it('with default opts (chapter-asc), a chapter-2 scenario is blocked while chapter-1 is unpassed', () => {
    const model = parseMatrix(matrix())
    const scenarios = scenariosFromMatrix(model)
    const ch2 = scenarios.find((s) => s.chapter === 2)
    expect(isScenarioUnblocked(ch2, new Set(), model, scenarios)).toBe(false)
  })

  it('with dropChapterOrdering=true, the same chapter-2 scenario is NOT blocked by chapter order', () => {
    const model = parseMatrix(matrix())
    const scenarios = scenariosFromMatrix(model)
    const ch2 = scenarios.find((s) => s.chapter === 2)
    expect(isScenarioUnblocked(ch2, new Set(), model, scenarios, { dropChapterOrdering: true })).toBe(true)
  })

  it('with dropChapterOrdering=true, the prerequisite-capability gate STILL blocks an unverified-recipe layout', () => {
    const model = parseMatrix(matrix())
    // Same construction as the existing :271-276 test: an unverified prerequisite recipe.
    const noPrereqModel = { ...model, gate: { type: 'chapter-asc', prerequisites: [{ name: 'made-up-recipe', blocksLayout: 'freeform-layout' }] } }
    const scenarios = scenariosFromMatrix(model)
    const ff = scenarios.find((s) => s.page === '1.3') // chapter-1 freeform page
    expect(ff.layout).toBe('freeform-layout')
    expect(isScenarioUnblocked(ff, new Set(), noPrereqModel, scenarios, { dropChapterOrdering: true })).toBe(false)
  })
})
