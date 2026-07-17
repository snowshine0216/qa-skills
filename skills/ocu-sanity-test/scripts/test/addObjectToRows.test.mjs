import { describe, it, expect } from 'vitest'
import { addObjectToRows } from '../lib/handlers/addObjectToRows.mjs'

// Boundary mock: agent-browser via ctx.runCommand(argv). The handler scopes the ALL OBJECTS panel to
// the desired object type using the type tree-select (`.ant-select.ant-tree-select.tree-select-style`
// — a dropdown of `.ant-select-tree-title` nodes), then `fill`s the search input + Enter and invokes
// the row's React onDoubleClick (via eval, matched by aria-label `<Kind>, <field>.`). The mock is
// stateful: clicking the type selector opens the tree; clicking a tree node flips the recorded type.
function mockCtx({
  initialType = 'Attributes',
  hasTypeDropdown = true,
  dblclickResult = 'ok',
  // 'ok' = the tree-select is the object-type picker. 'no-node' = it is some OTHER tree-select (e.g.
  // the ALL OBJECTS folder picker on 10.23.39.109), so no Attributes/Metrics node is ever offered.
  typeNodeResult = 'ok',
  shortcutAtRoot = false,
  // The remaining ways scopeViaTypeSelect can bail — each must fall through to the shortcut tile,
  // not abort the handler, because a working path may still be on screen.
  typeSelectClickFails = false, // the `.ant-select-selector` click itself is rejected
  dropdownOpens = true, // the dropdown container never appears after the click
  typeSwitches = true, // the node click reports 'ok' but the selection never actually changes
  shortcutFindFails = false, // the shortcut tile is present but its click is rejected
  searchFillFails = false, // the panel search input is absent
  // Number of dblclick attempts that miss before the row resolves — search results are slow on busy
  // envs, and the handler re-issues the search at attempt 8 in case the first raced the panel init.
  resolveAfterEvals = 0,
} = {}) {
  const calls = []
  let type = initialType
  let treeOpen = false
  let rowEvals = 0
  const runCommand = (argv) => {
    calls.push(argv)
    const joined = argv.join(' ')
    if (argv[0] === 'fill' && searchFillFails) return { status: 1, stdout: '', stderr: 'no such element' }
    if (argv[0] === 'click' && joined.includes('tree-select-style')) {
      if (typeSelectClickFails) return { status: 1, stdout: '', stderr: 'no such element' }
      treeOpen = dropdownOpens
      return { status: 0, stdout: '', stderr: '' }
    }
    if (argv[0] === 'find' && joined.includes('Shortcut') && shortcutFindFails) {
      return { status: 1, stdout: '', stderr: 'click intercepted' }
    }
    if (argv[0] === 'eval') {
      const expr = argv[1]
      if (expr.includes("!!document.querySelector('.ant-select.ant-tree-select.tree-select-style')")) {
        return { status: 0, stdout: JSON.stringify(hasTypeDropdown), stderr: '' }
      }
      if (expr.includes('tree-select-style') && expr.includes('ant-select-selection-item')) {
        return { status: 0, stdout: JSON.stringify(type), stderr: '' }
      }
      if (expr.includes('!!') && expr.includes('ant-select-dropdown')) {
        return { status: 0, stdout: JSON.stringify(treeOpen), stderr: '' }
      }
      if (expr.includes('ant-select-tree-title')) {
        // selecting the type node
        if (typeNodeResult !== 'ok') return { status: 0, stdout: JSON.stringify(typeNodeResult), stderr: '' }
        if (typeSwitches) type = expr.includes('"Metrics"') ? 'Metrics' : 'Attributes'
        return { status: 0, stdout: JSON.stringify('ok'), stderr: '' }
      }
      if (expr.includes('object-item-container')) {
        rowEvals += 1
        if (rowEvals <= resolveAfterEvals) return { status: 0, stdout: JSON.stringify('not-found'), stderr: '' }
        return { status: 0, stdout: JSON.stringify(dblclickResult), stderr: '' }
      }
      // shortcut-tile root check (fallback path)
      if (expr.includes('Shortcut')) return { status: 0, stdout: JSON.stringify(shortcutAtRoot), stderr: '' }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls }
}

describe('addObjectToRows', () => {
  it('switches the type dropdown to Metrics before searching for a metric', async () => {
    const ctx = mockCtx({ initialType: 'Attributes' })
    const r = await addObjectToRows({ field: 'Actions', kind: 'Metric' }, ctx)
    expect(r.status).toBe('ok')
    // opened the type tree-select
    expect(ctx.calls.some((c) => c[0] === 'click' && c.join(' ').includes('tree-select-style'))).toBe(true)
    // clicked the "Metrics" tree node
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('ant-select-tree-title') && c[1].includes('"Metrics"'))).toBe(true)
    // searched + double-clicked the exact metric row
    expect(ctx.calls).toContainEqual(['fill', 'input[aria-label="Type text and hit enter to search."]', 'Actions'])
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('Metric, Actions.'))).toBe(true)
  })

  it('does not re-switch the type when already scoped to the desired type', async () => {
    const ctx = mockCtx({ initialType: 'Metrics' })
    const r = await addObjectToRows({ field: 'Actions', kind: 'Metric' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'click' && c.join(' ').includes('tree-select-style'))).toBe(false)
  })

  it('adds an attribute by switching to Attributes and searching', async () => {
    const ctx = mockCtx({ initialType: 'Metrics' })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('ant-select-tree-title') && c[1].includes('"Attributes"'))).toBe(true)
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('Attribute, Year.'))).toBe(true)
  })

  it('falls back to the shortcut tile when the type dropdown is absent', async () => {
    const ctx = mockCtx({ hasTypeDropdown: false })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('ok')
    // no tree-select interaction on the fallback path
    expect(ctx.calls.some((c) => c[0] === 'click' && c.join(' ').includes('tree-select-style'))).toBe(false)
  })

  it('falls back to the shortcut tile when the tree-select is not the object-type picker', async () => {
    // 10.23.39.109 renders only a FOLDER tree-select in ALL OBJECTS, so "Attributes" is never a node.
    // The handler must not commit to the tree-select branch — the shortcut tile still works there.
    const ctx = mockCtx({ initialType: 'Platform Analytics', typeNodeResult: 'no-node', shortcutAtRoot: true })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'find' && c.join(' ').includes('Shortcut, Attributes.'))).toBe(true)
    // the abandoned dropdown is dismissed so it cannot swallow the search input's clicks
    expect(ctx.calls).toContainEqual(['press', 'Escape'])
  })

  it('reports WHY the type-select path failed when the fall-through also fails to find the row', async () => {
    // A product regression that breaks the type dropdown must not be reported as "row not found":
    // the type-select diagnostic is the real signal, so the fall-through has to carry it forward.
    const ctx = mockCtx({
      initialType: 'Platform Analytics',
      dropdownOpens: false,
      shortcutAtRoot: false,
      dblclickResult: 'not-found',
    })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/not-found/)
    expect(r.actual).toMatch(/object-type dropdown did not open/)
  })

  it('does not mention a type-select diagnostic when that path was never tried', async () => {
    const ctx = mockCtx({ hasTypeDropdown: false, dblclickResult: 'not-found' })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).not.toMatch(/type-select path/)
  })

  it('falls back to the shortcut tile when the type-select click is rejected', async () => {
    const ctx = mockCtx({ initialType: 'Platform Analytics', typeSelectClickFails: true, shortcutAtRoot: true })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'find' && c.join(' ').includes('Shortcut, Attributes.'))).toBe(true)
  })

  it('falls back to the shortcut tile when the type dropdown never opens', async () => {
    const ctx = mockCtx({ initialType: 'Platform Analytics', dropdownOpens: false, shortcutAtRoot: true })
    const r = await addObjectToRows({ field: 'Actions', kind: 'Metric' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'find' && c.join(' ').includes('Shortcut, Metrics.'))).toBe(true)
    expect(ctx.calls).toContainEqual(['press', 'Escape'])
  })

  it('falls back to the shortcut tile when the node click reports ok but the type never switches', async () => {
    const ctx = mockCtx({ initialType: 'Platform Analytics', typeSwitches: false, shortcutAtRoot: true })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'find' && c.join(' ').includes('Shortcut, Attributes.'))).toBe(true)
  })

  it('proceeds to search when neither the type-select nor the shortcut tile can scope the panel', async () => {
    // Not at root and the tree-select is the wrong control: scoping is a no-op, but an unscoped
    // search still resolves the row by exact aria-label, so the handler must not abort here.
    const ctx = mockCtx({ initialType: 'Platform Analytics', typeNodeResult: 'no-node', shortcutAtRoot: false })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'find' && c.join(' ').includes('Shortcut'))).toBe(false)
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('Attribute, Year.'))).toBe(true)
  })

  it('fails when the shortcut tile is present but its click is rejected', async () => {
    const ctx = mockCtx({ hasTypeDropdown: false, shortcutAtRoot: true, shortcutFindFails: true })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/Shortcut, Attributes\. not found/)
    // aborted before searching — the panel is in an unknown scope, so a search would be misleading
    expect(ctx.calls.some((c) => c[0] === 'fill')).toBe(false)
  })

  it('fails when the panel search input is missing', async () => {
    const ctx = mockCtx({ searchFillFails: true })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toBe('panel search input not found')
  })

  it('re-issues the search midway when results are slow to arrive', async () => {
    // A first search that raced the panel init leaves an empty result list forever; the handler
    // re-fills + re-presses Enter at attempt 8 to recover instead of polling a dead panel.
    const ctx = mockCtx({ resolveAfterEvals: 10 })
    const r = await addObjectToRows({ field: 'Year', kind: 'Attribute' }, ctx)
    expect(r.status).toBe('ok')
    const fills = ctx.calls.filter((c) => c[0] === 'fill' && c[2] === 'Year')
    expect(fills).toHaveLength(2)
  })

  it('fails when the row never resolves', async () => {
    const ctx = mockCtx({ dblclickResult: 'not-found' })
    const r = await addObjectToRows({ field: 'Actions', kind: 'Metric' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/not-found/)
  })
})
