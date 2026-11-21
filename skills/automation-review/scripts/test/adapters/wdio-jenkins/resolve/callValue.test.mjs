// F1h: static calls and operators of the evaluator (callValue.mjs), over inline modules.
import { describe, it, expect } from 'vitest'
import { buildProgram } from '../../../../lib/adapters/wdio-jenkins/resolve/context.mjs'
import { exportOf } from '../../../../lib/adapters/wdio-jenkins/resolve/evaluate.mjs'

const PATH = 'tests/wdio/constants/x.js'
const valueOf = (text, name) => exportOf(buildProgram({ files: { [PATH]: text }, sha8: 'aaaaaaaa', specRoot: 'tests/wdio' }), PATH, name)

describe('static calls', () => {
  it('an arrow with an expression body, a missing argument taking the default', () => {
    const v = valueOf("const f = (a, b = 'dflt') => ({ a, b });\nexport const x = f('one');\n", 'x')
    expect(v.kind).toBe('obj')
  })

  it('a function declaration with one return, parameters bound', () => {
    expect(valueOf("function f(a) { return `p-${a}`; }\nexport const x = f('q');\n", 'x')).toMatchObject({ kind: 'lit', value: 'p-q' })
  })

  it('a body with another statement is computed at runtime', () => {
    expect(valueOf("const f = (a) => { const b = a; return b; };\nexport const x = f('q');\n", 'x')).toMatchObject({ kind: 'unknown', reason: "f('q') is computed at runtime" })
  })

  it('a callee that is not a function value is computed at runtime', () => {
    expect(valueOf("export const x = readIt('q');\n", 'x')).toMatchObject({ kind: 'unknown', reason: "readIt('q') is computed at runtime" })
  })
})

describe('operators on constants', () => {
  it.each([
    ["const u = undefined;\nexport const x = u || 'b';\n", 'b'],
    ["export const x = 'a' || 'b';\n", 'a'],
    ["export const x = null ?? 'b';\n", 'b'],
    ["export const x = '' ?? 'b';\n", ''],
    ["export const x = 'a' && 'b';\n", 'b'],
    ["export const x = 0 ? 'y' : 'n';\n", 'n'],
    ["const k = 'K';\nexport const x = `${k}-${2}`;\n", 'K-2'],
  ])('%j', (text, value) => {
    expect(valueOf(text, 'x')).toMatchObject({ kind: 'lit', value })
  })

  it('a runtime test or template part stays unknown', () => {
    expect(valueOf("export const x = readIt() ? 'y' : 'n';\n", 'x').kind).toBe('unknown')
    expect(valueOf("export const x = `a${readIt()}`;\n", 'x')).toMatchObject({ kind: 'unknown', reason: '`a${readIt()}` is computed at runtime' })
  })

  it('a template with the CI user is a ciTemplate; the CI credentials are kind ci', () => {
    expect(valueOf("export const x = `${browsers.params.credentials.username}_home`;\n", 'x')).toMatchObject({ kind: 'ciTemplate', pieces: [{ text: '' }, { ci: 'username' }, { text: '_home' }], line: 1 })
    expect(valueOf('export const x = browsers.params.credentials;\n', 'x')).toEqual({ kind: 'ci', field: 'credentials' })
  })
})
