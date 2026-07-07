import { describe, it, expect } from 'vitest'
import { saveObject } from '../lib/handlers/saveObject.mjs'

// Boundary mock: agent-browser is invoked via ctx.runCommand(argv, {cwd}). The handler uses native
// element/fn waits (`wait <nameInput>`, `wait --fn <isNew gone>`) and commits with a real-mouse click
// located via `eval` (pierceMouseClick → pierceCenterExpr returns the okButton center). The eval call
// returns a center so the commit succeeds; a failPrefix simulates a wait or click failing (non-zero exit).
function mockCtx({ failPrefix = null } = {}) {
  const calls = []
  const runCommand = (argv) => {
    calls.push(argv)
    const joined = argv.join(' ')
    if (typeof failPrefix === 'function' && failPrefix(argv, joined)) return { status: 1, stdout: '', stderr: 'boom' }
    if (typeof failPrefix === 'string' && joined.startsWith(failPrefix)) return { status: 1, stdout: '', stderr: 'boom' }
    if (argv[0] === 'eval') return { status: 0, stdout: JSON.stringify({ x: 700, y: 600, tag: 'DIV' }), stderr: '' }
    return { status: 0, stdout: '', stderr: '' }
  }
  return { runDir: '/tmp/run', runCommand, calls }
}

describe('saveObject', () => {
  it('opens the dialog, fills the name, commits, and returns ok', async () => {
    const ctx = mockCtx()
    const r = await saveObject({ name: 'D01_Lizhu_0604' }, ctx)
    expect(r.status).toBe('ok')
    // toolbar Save (generic DIV → stable .save-button), name fill, dialog Save commit via real mouse
    // (the okButton is a generic mstrmojo DIV that ignores CSS/DOM clicks).
    expect(ctx.calls).toContainEqual(['click', '.mstrmojo-VIToolbar .save-button'])
    expect(ctx.calls[1]).toEqual(['wait', '5000'])
    expect(ctx.calls).toContainEqual(['wait', '--fn', "!!document.querySelector('.mstrmojo-SaveAs-OB .mstrmojo-DropDownButton')"])
    expect(ctx.calls).toContainEqual(['fill', 'input.mstrmojo-SaveAsEditor-nameInput', 'D01_Lizhu_0604'])
    expect(ctx.calls.some((c) => c[0] === 'eval' && c[1].includes('okButton'))).toBe(true)
    expect(ctx.calls).toContainEqual(['mouse', 'down'])
    expect(ctx.calls).toContainEqual(['mouse', 'up'])
    const mouseUpIndex = ctx.calls.findIndex((c) => c[0] === 'mouse' && c[1] === 'up')
    expect(ctx.calls[mouseUpIndex + 1]).toEqual(['wait', '--fn', "!document.querySelector('input.mstrmojo-SaveAsEditor-nameInput')"])
  })

  it('selects the requested save folder before committing', async () => {
    const ctx = mockCtx()
    const r = await saveObject({ name: 'D01_Lizhu_0604', folder: 'My Reports' }, ctx)
    expect(r.status).toBe('ok')
    const folderClick = ctx.calls.find((c) => c[0] === 'eval' && c[1].includes('My Reports'))
    const dropdownClick = ctx.calls.find((c) => c[0] === 'eval' && c[1].includes('mstrmojo-DropDownButton'))
    const okClick = ctx.calls.find((c) => c[0] === 'eval' && c[1].includes('okButton'))
    const fillIndex = ctx.calls.findIndex((c) => c[0] === 'fill')
    expect(ctx.calls[fillIndex + 1]).toEqual(['wait', '5000'])
    expect(dropdownClick).toBeTruthy()
    expect(folderClick).toBeTruthy()
    expect(ctx.calls.indexOf(dropdownClick)).toBeLessThan(ctx.calls.indexOf(folderClick))
    expect(ctx.calls.indexOf(folderClick)).toBeLessThan(ctx.calls.indexOf(okClick))
  })

  it('falls back to the report-editor .save-btn when the dashboard opener fails', async () => {
    const ctx = mockCtx({ failPrefix: 'click .mstrmojo-VIToolbar .save-button' })
    const r = await saveObject({ name: 'D01' }, ctx)
    expect(r.status).toBe('ok')
    expect(ctx.calls).toContainEqual(['click', '.save-btn'])
  })

  it('fails when BOTH save openers cannot be clicked', async () => {
    const ctx = mockCtx({ failPrefix: 'click .' }) // fails .mstrmojo-VIToolbar AND .save-btn
    const r = await saveObject({ name: 'D01' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/save-button/i)
  })

  it('fails when the Save dialog name input never appears (native wait times out)', async () => {
    const ctx = mockCtx({ failPrefix: 'wait input.mstrmojo-SaveAsEditor-nameInput' })
    const r = await saveObject({ name: 'D01' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/name input/i)
  })

  it('fails when the name fill is rejected', async () => {
    const ctx = mockCtx({ failPrefix: 'fill input.mstrmojo-SaveAsEditor-nameInput' })
    const r = await saveObject({ name: 'D01' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/name fill/i)
  })

  it('fails when the save never completes (isNew --fn wait times out)', async () => {
    const ctx = mockCtx({ failPrefix: (argv) => argv[0] === 'wait' && argv[1] === '--fn' && argv[2].includes('isNew=true') })
    const r = await saveObject({ name: 'D01' }, ctx)
    expect(r.status).toBe('fail')
    expect(r.actual).toMatch(/isNew|did not complete/i)
  })
})
