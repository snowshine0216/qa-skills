import { describe, it, expect } from 'vitest'
import {
  pierceCenterExpr,
  pierceClickExpr,
  pierceRowCheckboxExpr,
  evalValue,
  pierceMouseClick,
  pierceDomClick,
  pierceCheckRow,
} from '../lib/handlers/domHelpers.mjs'

// A fake agent-browser boundary: returns a scripted stdout per command verb.
const fakeCtx = (responder) => {
  const calls = []
  return {
    runDir: '/tmp/run',
    calls,
    runCommand: (args) => {
      calls.push(args)
      return responder(args)
    },
  }
}

describe('pierce expression builders (pure)', () => {
  it('pierceCenterExpr embeds the spec and pierces shadow roots', () => {
    const expr = pierceCenterExpr({ text: 'Import', tag: 'div' })
    expect(expr).toContain('__walk') // recursive shadowRoot walker
    expect(expr).toContain('shadowRoot')
    expect(expr).toContain('"text":"Import"')
    expect(expr).toContain('"tag":"div"')
  })

  it('pierceClickExpr calls .click() on the matched element', () => {
    const expr = pierceClickExpr({ contains: 'Sample Files', cls: 'mstr-datasource-custom-row' })
    expect(expr).toContain('.click()')
    expect(expr).toContain('"contains":"Sample Files"')
    expect(expr).toContain('"cls":"mstr-datasource-custom-row"')
  })

  it('pierceRowCheckboxExpr targets a checkbox in the tightest matching row', () => {
    const expr = pierceRowCheckboxExpr('Airline Sample Data')
    expect(expr).toContain('"Airline Sample Data"')
    expect(expr).toContain('checkbox')
    expect(expr).toContain('bestArea') // picks the smallest (tightest) row
  })
})

describe('evalValue (effectful parse)', () => {
  it('parses pretty-printed JSON from stdout', () => {
    const ctx = fakeCtx(() => ({ status: 0, stdout: '{\n  "x": 5,\n  "y": 6\n}\n' }))
    expect(evalValue(ctx, 'expr')).toEqual({ x: 5, y: 6 })
  })

  it('returns null on literal null, empty, or non-zero exit', () => {
    expect(evalValue(fakeCtx(() => ({ status: 0, stdout: 'null\n' })), 'e')).toBeNull()
    expect(evalValue(fakeCtx(() => ({ status: 0, stdout: '' })), 'e')).toBeNull()
    expect(evalValue(fakeCtx(() => ({ status: 1, stdout: '{"x":1}' })), 'e')).toBeNull()
  })
})

describe('pierce click helpers (effectful)', () => {
  it('pierceMouseClick drives a real mouse click at the located center', () => {
    const ctx = fakeCtx((args) =>
      args[0] === 'eval' ? { status: 0, stdout: '{"x":120,"y":480}' } : { status: 0, stdout: '' },
    )
    expect(pierceMouseClick(ctx, { text: 'Import' })).toBe(true)
    expect(ctx.calls).toContainEqual(['mouse', 'move', '120', '480'])
    expect(ctx.calls).toContainEqual(['mouse', 'down'])
    expect(ctx.calls).toContainEqual(['mouse', 'up'])
  })

  it('pierceMouseClick returns false when the element is not found', () => {
    const ctx = fakeCtx(() => ({ status: 0, stdout: 'null' }))
    expect(pierceMouseClick(ctx, { text: 'Nope' })).toBe(false)
    expect(ctx.calls.some((c) => c[0] === 'mouse')).toBe(false)
  })

  it('pierceDomClick reports success when the element was clicked', () => {
    const ctx = fakeCtx(() => ({ status: 0, stdout: '{"clicked":true,"tag":"SPAN"}' }))
    expect(pierceDomClick(ctx, { contains: 'Sample Files' })).toBe(true)
  })

  it('pierceCheckRow mouse-clicks the located row checkbox', () => {
    const ctx = fakeCtx((args) =>
      args[0] === 'eval' ? { status: 0, stdout: '{"x":133,"y":585}' } : { status: 0, stdout: '' },
    )
    expect(pierceCheckRow(ctx, 'Airline Sample Data')).toBe(true)
    expect(ctx.calls).toContainEqual(['mouse', 'move', '133', '585'])
  })
})
