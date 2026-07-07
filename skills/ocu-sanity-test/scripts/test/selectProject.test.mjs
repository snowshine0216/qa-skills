import { describe, it, expect } from 'vitest'
import { selectProject } from '../lib/handlers/selectProject.mjs'

// Boundary mock: agent-browser is invoked via ctx.runCommand(argv). The handler reads the picker's
// current selection via `eval`, opens the Ant Select by clicking its `.ant-select-selector`, polls an
// `eval` open-check, clicks the matching `.ant-select-item-option` (via eval), and re-reads the
// selection to confirm. The mock is stateful: clicking the selector opens the dropdown, and the
// option click flips the recorded selection to the requested project.
function mockCtx({ initial = 'MicroStrategy Tutorial', selectorFails = false, dropdownFails = false, optionMissing = false } = {}) {
  const calls = []
  let selected = initial
  let dropdownOpen = false
  const runCommand = (argv) => {
    calls.push(argv)
    const joined = argv.join(' ')
    if (argv[0] === 'click' && joined.includes('project-selector')) {
      if (selectorFails) return { status: 1, stdout: '', stderr: 'boom' }
      dropdownOpen = !dropdownFails
      return { status: 0, stdout: '', stderr: '' }
    }
    if (argv[0] === 'eval') {
      const expr = argv[1]
      if (expr.includes('ant-select-selection-item')) return { status: 0, stdout: JSON.stringify(selected), stderr: '' }
      if (expr.includes('!!') && expr.includes('ant-select-dropdown')) return { status: 0, stdout: JSON.stringify(dropdownOpen), stderr: '' }
      if (expr.includes('ant-select-item-option')) {
        if (!dropdownOpen) return { status: 0, stdout: JSON.stringify('no-dropdown'), stderr: '' }
        if (optionMissing) return { status: 0, stdout: JSON.stringify('no-option'), stderr: '' }
        selected = 'Platform Analytics'
        return { status: 0, stdout: JSON.stringify('ok'), stderr: '' }
      }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls }
}

describe('selectProject', () => {
  it('no-ops when the picker already shows the target project', async () => {
    const ctx = mockCtx({ initial: 'Platform Analytics' })
    const r = await selectProject({ name: 'Platform Analytics' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'click' && c.join(' ').includes('project-selector'))).toBe(false)
  })

  it('opens the picker and selects the target project', async () => {
    const ctx = mockCtx({ initial: 'MicroStrategy Tutorial' })
    const r = await selectProject({ name: 'Platform Analytics' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['click', '.ant-select.project-selector .ant-select-selector'])
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('ant-select-item-option'))).toBe(true)
  })

  it('accepts Platform Analysis as an alias for the live Platform Analytics option', async () => {
    const ctx = mockCtx({ initial: 'MicroStrategy Tutorial' })
    const r = await selectProject({ name: 'Platform Analysis' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('Platform Analytics'))).toBe(true)
  })

  it('fails when the picker cannot be clicked', async () => {
    const ctx = mockCtx({ initial: 'MicroStrategy Tutorial', selectorFails: true })
    const r = await selectProject({ name: 'Platform Analytics' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/picker not found/i)
  })

  it('fails when the dropdown never opens', async () => {
    const ctx = mockCtx({ initial: 'MicroStrategy Tutorial', dropdownFails: true })
    const r = await selectProject({ name: 'Platform Analytics' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/did not open/i)
  })

  it('fails when the target project is not an option', async () => {
    const ctx = mockCtx({ initial: 'MicroStrategy Tutorial', optionMissing: true })
    const r = await selectProject({ name: 'Nonexistent Project' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/not found/i)
  })

  it('fails when no project name is given', async () => {
    const ctx = mockCtx()
    const r = await selectProject({}, ctx)
    expect(r.status).toBe('fail')
  })
})
