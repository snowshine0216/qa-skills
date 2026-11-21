// F1h: an it block that hands its work to a local function (web-dossier m2021 `Reset.spec.js`
// TC84221: `runWithCleanState(dossier3CleanState, runTC84221)`) is resolved from that function's
// body: actions, expected, the object candidate and the step values.
import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { LIBRARY_DIR, SPEC_ROOT, fixtureFiles, fixtureSpecSources } from './fixtureSources.mjs'

const RESET = 'tests/wdio/specs/regression/dossier/Reset.spec.js'
const MAIN = 'tests/wdio/specs/regression/library/MainPage.spec.js'
const ENV = Object.freeze({
  baseUrl: resolved('https://lib.example/MicroStrategyLibrary/', 'console:L349'),
  ciUser: resolved('ci_user', 'console:L349'),
  password: unresolved('none', { secret: true }),
})
const sources = fixtureSpecSources(fixtureFiles(LIBRARY_DIR))
const program = programOf(sources, SPEC_ROOT)
const fieldsOf = (specPath, tcId) => resolveSpecFields({ program, specSources: sources, specPath: resolved(specPath, 'console:L1'), tcId, frames: [], env: ENV })

describe('resolveSpecFields: delegated it bodies (F1h)', () => {
  it('TC84221: the actions and expectations of the local function the wrapper runs', () => {
    const out = fieldsOf(RESET, 'TC84221')
    expect(out.actions.value).toEqual([
      'libraryPage.openDossier(dossier3.name)',
      'dossierPage.waitForDossierLoading()',
      'libraryAuthoringPage.editDossierFromLibraryWithNoWait()',
      'promptEditor.run()',
      'dossierAuthoringPage.clickCloseDossierButton()',
      'toc.openMenu()',
      "takeScreenshotByElement(toc.getTOCPanel(), 'TC84221', 'TOC Panel')",
    ])
    expect(out.expected.value).toBe("screenshot 'TC84221' matches its baseline (TOC Panel)")
  })

  it('TC84221: the dossier it opens by name is the object candidate, and its name a step value', () => {
    const out = fieldsOf(RESET, 'TC84221')
    expect(out.object.guid.unresolved).toMatch(/first referenced constant: dossier3 at .*Reset\.spec\.js:L9 \(Dossier sanity_General, 957A9C7B462A52FA24A07B8BA02F788F\)/)
    expect(out.stepValues).toEqual([{ expr: 'dossier3.name', value: resolved('Dossier sanity_General', `spec:${RESET}@${sources.sha8}:L10`) }])
  })

  it('an inline function given to a plain wrapper call counts as the body too', () => {
    expect(fieldsOf(MAIN, 'TC23913_98').actions.value).toEqual(['libraryPage.openDossierInfoWindow(dossier.name)'])
  })

  it('an it block that does its own work is unchanged (TC23913)', () => {
    expect(fieldsOf(MAIN, 'TC23913').actions.value).toEqual([
      'libraryPage.moveDossierIntoViewPort(dossier.name)',
      'libraryPage.openDossierInfoWindow(dossier.name)',
      'infoWindow.clickViewMoreButton()',
      'infoWindow.openDossierFromRecommendationsListByIndex(1)',
      'dossierPage.goToLibrary()',
    ])
  })
})
