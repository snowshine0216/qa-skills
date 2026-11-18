import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { buildProgram } from '../../../../lib/adapters/wdio-jenkins/resolve/context.mjs'
import { learnUrlShape, resolveOpenUrl } from '../../../../lib/adapters/wdio-jenkins/resolve/openUrl.mjs'
import { SHA8, SPEC_ROOT, fixtureFiles } from './fixtureSources.mjs'

const program = buildProgram({ files: fixtureFiles(), sha8: SHA8, specRoot: SPEC_ROOT })
const LP = 'tests/wdio/pageObjects/library/LibraryPage.js'
const CREATE = '/05B202B9999F4C1AB960DA6208CADF3D/K53--K46/edit?isNew=true&continue'

describe('learnUrlShape (from the page-object source)', () => {
  it.each([
    ['editReportByUrl', { kind: 'edit', suffix: '/edit' }],
    ['editDossierByUrl', { kind: 'edit', suffix: '/edit' }],
    ['openDossierById', { kind: 'open', suffix: '' }],
    ['openUrl', { kind: 'open', suffix: '' }],
    ['openReportByUrl', { kind: 'open', suffix: '' }],
    ['editReportByUrlRetryingTransientError', { kind: 'edit', suffix: '/edit' }],
    ['createNewReportByUrl', { kind: 'create', createPath: CREATE, projectDefault: { value: 'B628A31F11E7BD953EAE0080EF0583BD', line: 31 } }],
  ])('%s', (method, expected) => {
    expect(learnUrlShape(program, method)).toMatchObject({ path: LP, ...expected })
  })

  it('a method that builds no app/ URL is not a URL helper', () => {
    expect(learnUrlShape(program, 'openDossierByUrl')).toBeNull()
    expect(learnUrlShape(program, 'clickMenuItem')).toBeNull()
  })
})

const BASE = resolved('https://lib.example/MicroStrategyLibrary/', 'console:L349')
const P = resolved('B7CA92F04B9FAE8D941C3E9B7E0CD754', 'constant:report.tutorialProject.id')
const O = resolved('3BD964B01F4D3233EA24C095FC4B4EB1', 'constant:report.UIReportProductWithPageBy.id')
const SPEC_SRC = `spec:tests/wdio/specs/x.spec.js@${SHA8}:L38`

describe('resolveOpenUrl', () => {
  it('edit helper: derived base + app/P/O/edit', () => {
    expect(resolveOpenUrl({ baseUrl: BASE, project: { guid: P }, object: { guid: O }, shape: { kind: 'edit', suffix: '/edit' }, callSource: SPEC_SRC }))
      .toEqual({ value: `${BASE.value}app/${P.value}/${O.value}/edit`, source: 'derived:baseUrl,project.guid,object.guid' })
  })

  it('no helper (constant reference): derived base + app/P/O', () => {
    expect(resolveOpenUrl({ baseUrl: BASE, project: { guid: P }, object: { guid: O }, shape: null, callSource: null }).value)
      .toBe(`${BASE.value}app/${P.value}/${O.value}`)
  })

  it('create helper: the create path, sourced at the spec call, no object needed', () => {
    expect(resolveOpenUrl({ baseUrl: BASE, project: { guid: P }, object: { guid: unresolved('none') }, shape: { kind: 'create', createPath: CREATE }, callSource: SPEC_SRC }))
      .toEqual({ value: `${BASE.value}app/${P.value}${CREATE}`, source: SPEC_SRC })
  })

  it('any input unresolved → unresolved naming the inputs', () => {
    expect(resolveOpenUrl({ baseUrl: BASE, project: { guid: P }, object: { guid: unresolved('x') }, shape: { kind: 'edit', suffix: '/edit' }, callSource: SPEC_SRC }))
      .toEqual({ unresolved: 'need object.guid' })
    expect(resolveOpenUrl({ baseUrl: unresolved('x'), project: { guid: P }, object: {}, shape: { kind: 'create', createPath: CREATE }, callSource: SPEC_SRC }))
      .toEqual({ unresolved: 'need baseUrl' })
  })

  it('a helper whose URL shape is not established from source → unresolved with the reason', () => {
    expect(resolveOpenUrl({ baseUrl: BASE, project: { guid: P }, object: { guid: O }, shape: { kind: 'unknown', method: 'openThing' }, callSource: SPEC_SRC }))
      .toEqual({ unresolved: 'need the URL shape of openThing (no app/ URL template found in the page objects read)' })
  })
})
