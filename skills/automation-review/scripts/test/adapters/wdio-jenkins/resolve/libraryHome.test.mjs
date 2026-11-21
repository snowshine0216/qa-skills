// SPEC-hand-check F1h, coordinator decision 3: when the script's only way into the object is
// opening it by name from the Library home, the open path is the Library home URL the script uses
// (`<baseUrl>app`), sourced `library-home (script opens "<name>" by name)`. Project and object stay
// candidates (the candidate rule is unchanged).
import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { LIBRARY_DIR, SPECS, SPEC_ROOT, fixtureFiles, fixtureSpecSources } from './fixtureSources.mjs'

const BASE = 'https://lib.example/MicroStrategyLibrary/'
const ENV = Object.freeze({
  baseUrl: resolved(BASE, 'console:L349'),
  ciUser: resolved('ci_user', 'console:L349'),
  password: unresolved('none', { secret: true }),
})
const RESET = 'tests/wdio/specs/regression/dossier/Reset.spec.js'
const MAIN = 'tests/wdio/specs/regression/library/MainPage.spec.js'
const SYNTH = 'tests/wdio/specs/regression/library/Synthetic_libraryHome.spec.js'
const sources = fixtureSpecSources(fixtureFiles(LIBRARY_DIR))
const program = programOf(sources, SPEC_ROOT)
const fieldsOf = (specPath, tcId, env = ENV) => resolveSpecFields({ program, specSources: sources, specPath: resolved(specPath, 'console:L1'), tcId, frames: [], env })
const home = (name) => resolved(`${BASE}app`, `library-home (script opens "${name}" by name)`)

describe('resolveSpecFields: Library home open by name (decision 3)', () => {
  it('TC84221 (delegated body): openDossier(dossier3.name) from the Library home', () => {
    const out = fieldsOf(RESET, 'TC84221')
    expect(out.openUrl).toEqual(home('Dossier sanity_General'))
    expect(out.actions.value[0]).toBe('libraryPage.openDossier(dossier3.name)')
    expect(out.object.guid.unresolved).toMatch(/not confirmed as the opened object/)
  })

  it('TC23913: the first by-name call (moveDossierIntoViewPort) names the object', () => {
    expect(fieldsOf(MAIN, 'TC23913').openUrl).toEqual(home('Dossier General'))
  })

  it('a literal name works the same', () => {
    expect(fieldsOf(SYNTH, 'TC70001_04').openUrl).toEqual(home('Dossier Literal'))
  })

  it('reading the current URL (currentURL, getUrl) is not a navigation (live BCIN-8733_05 shape)', () => {
    expect(fieldsOf(SYNTH, 'TC70001_06').openUrl).toEqual(home('Dossier General'))
  })

  // Coordinator decision (b): no URL navigation, no object opened, Library page / sidebar actions.
  it('TC70001_02 (sidebar only): the script stays on the Library home; project and object are not needed', () => {
    const out = fieldsOf(SYNTH, 'TC70001_02')
    expect(out.openUrl).toEqual(resolved(`${BASE}app`, 'library-home (script stays on the Library home)'))
    expect(out.project.guid).toEqual(unresolved('not needed: the script stays on the Library home'))
    expect(out.object.name).toEqual(unresolved('not needed: the script stays on the Library home'))
  })

  it('TC70001_07: no Library page or sidebar action keeps the open URL unresolved', () => {
    expect(fieldsOf(SYNTH, 'TC70001_07').openUrl.unresolved).toBeTruthy()
  })

  it.each([
    ['TC70001_01', 'a URL navigation in the it block'],
    ['TC70001_03', 'a runtime name'],
    ['TC70001_05', 'a before hook that navigates by URL'],
  ])('%s: %s keeps the open URL unresolved', (tcId) => {
    expect(fieldsOf(SYNTH, tcId).openUrl.unresolved).toBeTruthy()
  })

  it('no base URL: unresolved, naming it', () => {
    expect(fieldsOf(RESET, 'TC84221', { ...ENV, baseUrl: unresolved('no baseUrl on the env line') }).openUrl).toEqual(unresolved('need baseUrl (library-home: script opens "Dossier sanity_General" by name)'))
  })

  it('an open helper call keeps its own path (reset fixture TC56739 has none: candidate only, unchanged)', () => {
    const own = fixtureSpecSources()
    const out = resolveSpecFields({ program: programOf(own, SPEC_ROOT), specSources: own, specPath: resolved(SPECS.menubar, 'console:L1'), tcId: 'TC85654', frames: [], env: ENV })
    expect(out.openUrl.source).toMatch(/^spec:/)
  })
})
