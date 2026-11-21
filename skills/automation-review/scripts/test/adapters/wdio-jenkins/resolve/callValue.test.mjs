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

  // Decision (c) admits `const` locals before the return; any other statement still stays at runtime.
  it('a body with another statement is computed at runtime', () => {
    expect(valueOf("const f = (a) => { a.x = 1; return a; };\nexport const x = f('q');\n", 'x')).toMatchObject({ kind: 'unknown', reason: "f('q') is computed at runtime" })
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

  it('a template with the CI user is an envTemplate; the CI credentials are kind ci', () => {
    expect(valueOf("export const x = `${browsers.params.credentials.username}_home`;\n", 'x')).toMatchObject({ kind: 'envTemplate', pieces: [{ text: '' }, { ci: 'username' }, { text: '_home' }], line: 1 })
    expect(valueOf('export const x = browsers.params.credentials;\n', 'x')).toEqual({ kind: 'ci', field: 'credentials' })
  })
})

// Coordinator decisions (a) and (c), 2026-11-21: URLs built from the base URL and constants.
describe('URLs from the base URL and constants', () => {
  const API = 'tests/wdio/api'
  const valueIn = (files, path, name) => exportOf(buildProgram({ files, sha8: 'aaaaaaaa', specRoot: 'tests/wdio' }), path, name)
  const X = "const X = { id: '957A9C7B462A52FA24A07B8BA02F788F', project: { id: '9D8A49D54E04E0BE62C877ACC18A5A0A' } };\n"

  it('a + chain of the base URL and constants is an envTemplate of the base URL and the joined text', () => {
    const v = valueOf(`${X}export const x = browser.options.baseUrl + 'app/' + X.project.id + '/' + X.id + '/edit';\n`, 'x')
    expect(v).toMatchObject({ kind: 'envTemplate', pieces: [{ base: true }, { text: 'app/9D8A49D54E04E0BE62C877ACC18A5A0A/957A9C7B462A52FA24A07B8BA02F788F/edit' }], line: 2 })
  })

  it('a template literal of the base URL and constants is the same', () => {
    const v = valueOf(`${X}export const x = \`\${browser.options.baseUrl}app/\${X.project.id}/\${X.id}\`;\n`, 'x')
    expect(v).toMatchObject({ kind: 'envTemplate', pieces: [{ text: '' }, { base: true }, { text: 'app/9D8A49D54E04E0BE62C877ACC18A5A0A/957A9C7B462A52FA24A07B8BA02F788F' }] })
  })

  it.each([
    ["export const x = 'a' + 'b' + 1;\n", 'ab1'],
    ["export const x = 1 + 2;\n", 3],
    ["export const x = ['app', 'P', 'O'].join('/');\n", 'app/P/O'],
  ])('%j', (text, value) => {
    expect(valueOf(text, 'x')).toMatchObject({ kind: 'lit', value })
  })

  it('a runtime part keeps the + chain unknown', () => {
    expect(valueOf("export const x = 'a' + readIt();\n", 'x').kind).toBe('unknown')
  })

  it('a function with const locals before its one return; await of a static call is its value', () => {
    const text = "async function link(d) {\n  const p = d.project.id;\n  const o = d.id;\n  return ['app', p, o].join('/');\n}\n" + X + 'export const x = await link(X);\n'
    expect(valueOf(text, 'x')).toMatchObject({ kind: 'lit', value: 'app/9D8A49D54E04E0BE62C877ACC18A5A0A/957A9C7B462A52FA24A07B8BA02F788F' })
  })

  it('a let local (it may change) keeps the function at runtime', () => {
    expect(valueOf("function f(a) {\n  let b = a;\n  return b;\n}\nexport const x = f('q');\n", 'x').kind).toBe('unknown')
  })

  it('a default-imported function, and the test repo\'s urlParser of the base URL (TC84218: generateViewDossierLink)', () => {
    const files = {
      [`${API}/urlParser.js`]: "export default function urlParser(baseUrl) {\n  let newUrl = baseUrl;\n  if (!newUrl.endsWith('/')) {\n    newUrl = newUrl + '/';\n  }\n  return newUrl;\n}\n",
      [`${API}/generateViewDossierLink.js`]: "import urlParser from './urlParser.js';\nexport default async function generateViewDossierLink(dossier) {\n  const baseUrl = urlParser(browser.options.baseUrl);\n  const projectId = dossier.project.id;\n  const docId = dossier.id;\n  return baseUrl + ['app', projectId, docId].join('/');\n}\n",
      [PATH]: `import generateViewDossierLink from '../api/generateViewDossierLink.js';\n${X}export const x = await generateViewDossierLink(X);\n`,
    }
    expect(valueIn(files, PATH, 'x')).toMatchObject({ kind: 'envTemplate', pieces: [{ base: true, parsed: true }, { text: 'app/9D8A49D54E04E0BE62C877ACC18A5A0A/957A9C7B462A52FA24A07B8BA02F788F' }] })
  })
})
