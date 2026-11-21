import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { CUSTOMAPP_DIR, LIBRARY_DIR, SHA8, SPECS, SPEC_ROOT, fixtureFiles, fixtureSpecSources, spec } from './fixtureSources.mjs'

const BASE = 'https://lib.example/MicroStrategyLibrary/'
const ENV = Object.freeze({
  baseUrl: resolved(BASE, 'console:L349'),
  ciUser: resolved('ci_user', 'console:L349'),
  password: unresolved('no --params.credentials.password on the env line', { secret: true }),
})
const MENUBAR_PO = 'tests/wdio/pageObjects/report/reportEditor/ReportMenubar.js'
const FRAMES = [
  { path: SPECS.menubar, line: 41, col: 9, fn: 'UserContext.<anonymous>', consoleLine: 37 },
  { path: MENUBAR_PO, line: 37, col: 9, fn: 'ReportMenubar.clickMenuItem', consoleLine: 36 },
  { path: 'tests/wdio/pageObjects/base/BasePage.js', line: 1859, col: 9, fn: 'DossierPage.waitForElementClickable', consoleLine: 41 },
]

const sources = fixtureSpecSources()
const program = programOf(sources, SPEC_ROOT)
const fieldsOf = (specPath, tcId, extra = {}) => resolveSpecFields({ program, specSources: sources, specPath: resolved(specPath, 'console:L1'), tcId, frames: [], env: ENV, ...extra })

describe('resolveSpecFields', () => {
  it('menubar TC85654: account, create-path open URL, actions, refs and evidence', () => {
    const out = fieldsOf(SPECS.menubar, 'TC85654', { frames: FRAMES })
    expect(out.user).toEqual({ value: 'tqmsuser', source: 'constant:report.reportUser.username' })
    expect(out.password).toEqual({ value: '', source: 'constant:report.reportUser.password', secret: true })
    expect(out.openUrl).toEqual({ value: `${BASE}app/B628A31F11E7BD953EAE0080EF0583BD/05B202B9999F4C1AB960DA6208CADF3D/K53--K46/edit?isNew=true&continue`, source: spec('menubar', 38) })
    expect(out.actions.value[0]).toBe('libraryPage.createNewReportByUrl({})')
    expect(out.actual).toEqual({ unresolved: 'not extracted yet (judgment)' })
    expect(out.specRefs).toEqual({
      itBlock: { path: SPECS.menubar, file: `evidence/_spec/${SHA8}/${SPECS.menubar}`, from: 36, to: 50 },
      helpers: [{ path: MENUBAR_PO, file: `evidence/_spec/${SHA8}/${MENUBAR_PO}`, fn: 'ReportMenubar.clickMenuItem', from: 35, to: 39 }],
    })
    expect(out.evidence.map((e) => [e.kind, e.path, e.url])).toEqual([
      ['spec-source', `evidence/_spec/${SHA8}/${SPECS.menubar}`, null],
      ['spec-source', `evidence/_spec/${SHA8}/${MENUBAR_PO}`, null],
    ])
    expect(out.evidence[0].sha256).toBe(sources.files[SPECS.menubar].sha256)
  })

  it('dnd TC99679_01: an edit open URL derived from the resolved GUIDs', () => {
    const out = fieldsOf(SPECS.dnd, 'TC99679_01')
    expect(out.openUrl).toEqual({ value: `${BASE}app/B7CA92F04B9FAE8D941C3E9B7E0CD754/3BD964B01F4D3233EA24C095FC4B4EB1/edit`, source: 'derived:baseUrl,project.guid,object.guid' })
  })

  // F1h: TC56739's customCredentials('_new') login now resolves; a helper with two returns still cannot be followed.
  const LIBRARY = fixtureSpecSources(fixtureFiles(LIBRARY_DIR))
  const runtimeLogin = (extra = {}) => fieldsOf('tests/wdio/specs/regression/library/Synthetic_credentials.spec.js', 'TC23913_97', { program: programOf(LIBRARY, SPEC_ROOT), specSources: LIBRARY, ...extra })

  it('a login the resolver cannot follow keeps the console CI password', () => {
    expect(runtimeLogin().password).toBe(ENV.password)
  })

  it('that CI-password fallback says so in its source', () => {
    const env = { ...ENV, password: resolved('ci-pw', 'console:L349', { secret: true }) }
    expect(runtimeLogin({ env }).password).toEqual({ value: 'ci-pw', source: 'derived:account.ciPassword', secret: true })
  })

  // F1h decision 3: the script opens dossier3 by name from the Library home; the candidate rule is unchanged.
  it('no helper call: object and project stay candidates; the open path is the Library home it opens dossier3 from', () => {
    const out = fieldsOf(SPECS.reset, 'TC56739')
    expect(out.object.guid.unresolved).toMatch(/^no open\/edit helper call in the it block; first referenced constant: dossier3/)
    expect(out.openUrl).toEqual({ value: `${BASE}app`, source: 'library-home (script opens "Reset - New" by name)' })
  })

  it('no spec sources gathered → null (the case keeps its default reasons)', () => {
    expect(resolveSpecFields({ program: null, specSources: null, specPath: resolved(SPECS.menubar, 'console:L1'), tcId: 'TC85654', frames: [], env: ENV })).toBeNull()
  })

  it('a missing commit or spec names the reason on every spec field', () => {
    const error = { ...sources, error: 'test repo commit 0123abcd not in the clone after fetch origin m2021' }
    const a = resolveSpecFields({ program: null, specSources: error, specPath: resolved(SPECS.menubar, 'console:L1'), tcId: 'TC85654', frames: [], env: ENV })
    expect(a.object.guid).toEqual({ unresolved: 'spec source unresolved: test repo commit 0123abcd not in the clone after fetch origin m2021' })
    expect(a.openUrl.unresolved).toMatch(/^spec source unresolved/)
    const b = fieldsOf('tests/wdio/specs/gone.spec.js', 'TC1')
    expect(b.user).toEqual({ unresolved: `need spec source tests/wdio/specs/gone.spec.js at ${SHA8}` })
    expect(b.evidence).toEqual([])
  })

  it('an unresolved spec path is named', () => {
    const out = resolveSpecFields({ program, specSources: sources, specPath: unresolved('spec path not found in the console'), tcId: 'TC1', frames: [], env: ENV })
    expect(out.project.guid).toEqual({ unresolved: 'spec source unresolved: spec path not found in the console' })
  })
})

// SPEC-hand-check F1 shape (a): web-dossier m2021 custom-app shapes (fixtures/m2021-customapp).
const PER_BUILD = 'tests/wdio/specs/regression/customapp/CustomApp_perBuild.spec.js'
const IOS = '2B5D3B2BE7BB447BBD4D76FF9482E700'
const customSources = fixtureSpecSources(fixtureFiles(CUSTOMAPP_DIR))
const customProgram = programOf(customSources, SPEC_ROOT)
const customFieldsOf = (tcId) => resolveSpecFields({ program: customProgram, specSources: customSources, specPath: resolved(PER_BUILD, 'console:L1'), tcId, frames: [], env: ENV })

describe('resolveSpecFields: CustomApp_perBuild (m2021 shapes)', () => {
  it('TC82384: config.libraryAsHomeiOS resolves the open URL, with the spec line of the const', () => {
    const out = customFieldsOf('TC82384')
    expect(out.openUrl).toEqual({ value: `${BASE}app/config/${IOS}`, source: `spec:${PER_BUILD}@${SHA8}:L24` })
    expect(out.object.guid).toEqual({ value: IOS, source: `spec:${PER_BUILD}@${SHA8}:L6` })
    expect(out.project.guid.unresolved).toMatch(/custom app/)
  })

  it('an id computed at runtime stays unresolved (shape (b) or a tool gap)', () => {
    const out = customFieldsOf('TC82385_99')
    expect(out.openUrl).toEqual({ unresolved: 'need object.guid' })
    expect(out.object.guid.unresolved).toMatch(/runtimeId/)
  })
})
