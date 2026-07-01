import { describe, it, expect } from 'vitest'
import { addObjectToRows } from '../lib/handlers/addObjectToRows.mjs'

// Boundary mock: agent-browser via ctx.runCommand(argv). The handler scopes the ALL OBJECTS panel to
// the desired object type using the type tree-select (`.ant-select.ant-tree-select.tree-select-style`
// — a dropdown of `.ant-select-tree-title` nodes), then `fill`s the search input + Enter and invokes
// the row's React onDoubleClick (via eval, matched by aria-label `<Kind>, <field>.`). The mock is
// stateful: clicking the type selector opens the tree; clicking a tree node flips the recorded type.
function mockCtx({ initialType = 'Attributes', hasTypeDropdown = true, dblclickResult = 'ok' } = {}) {
  const calls = []
  let type = initialType
  let treeOpen = false
  const runCommand = (argv) => {
    calls.push(argv)
    const joined = argv.join(' ')
    if (argv[0] === 'click' && joined.includes('tree-select-style')) {
      treeOpen = true
      return { status: 0, stdout: '', stderr: '' }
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
        type = expr.includes('"Metrics"') ? 'Metrics' : 'Attributes'
        return { status: 0, stdout: JSON.stringify('ok'), stderr: '' }
      }
      if (expr.includes('object-item-container')) {
        return { status: 0, stdout: JSON.stringify(dblclickResult), stderr: '' }
      }
      // shortcut-tile root check (fallback path)
      if (expr.includes('Shortcut')) return { status: 0, stdout: JSON.stringify(false), stderr: '' }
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

  it('fails when the row never resolves', async () => {
    const ctx = mockCtx({ dblclickResult: 'not-found' })
    const r = await addObjectToRows({ field: 'Actions', kind: 'Metric' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/not-found/)
  })
})
