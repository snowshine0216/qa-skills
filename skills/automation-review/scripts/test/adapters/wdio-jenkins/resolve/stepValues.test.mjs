// F1f: the literal values the script's action calls take from spec / constants objects
// (`consts.testedDossier.name`), resolved from the saved sources so the hand task names them.
// Unresolvable members stay as the expression with the reason; runtime objects (page objects,
// browsers.*) and credential paths are not listed.
import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { CUSTOMAPP_DIR, SPECS, SPEC_ROOT, fixtureFiles, fixtureSpecSources } from './fixtureSources.mjs'

const TOOLBAR = 'tests/wdio/specs/regression/customapp/CustomAppShowToolBar.spec.js'
const ENV = Object.freeze({
  baseUrl: resolved('https://lib.example/MicroStrategyLibrary/', 'console:L349'),
  ciUser: resolved('ci_user', 'console:L349'),
  password: unresolved('none', { secret: true }),
})
const fieldsIn = (dir, specPath, tcId) => {
  const sources = fixtureSpecSources(fixtureFiles(dir))
  return resolveSpecFields({ program: programOf(sources, SPEC_ROOT), specSources: sources, specPath: resolved(specPath, 'console:L1'), tcId, frames: [], env: ENV })
}

describe('resolveSpecFields: stepValues (F1f)', () => {
  it('TC78888: consts.testedDossier.name resolves to its literal, sourced at the constant', () => {
    expect(fieldsIn(CUSTOMAPP_DIR, TOOLBAR, 'TC78888').stepValues).toEqual([
      { expr: 'consts.testedDossier.name', value: resolved('1.Dossier with multi-layer links', 'constant:info.testedDossier.name') },
    ])
  })

  it('a member that does not resolve to a literal keeps the expression and says why', () => {
    const [first] = fieldsIn(undefined, SPECS.dnd, 'TC99679_03').stepValues
    expect(first.expr).toBe('reportConstants.NotInTheConstantsModule.id')
    expect(first.value.unresolved).toMatch(/^need reportConstants\.NotInTheConstantsModule\.id \(.*not exported/)
  })

  it('runtime objects and identifiers are not listed (TC76714: setWindowSize(browserWindow), ids from createCustomApp)', () => {
    expect(fieldsIn(CUSTOMAPP_DIR, TOOLBAR, 'TC76714')).not.toHaveProperty('stepValues')
  })
})
