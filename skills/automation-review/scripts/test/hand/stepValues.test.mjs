// F1f: the hand task names the literal values the script takes from its constants, so the agent
// never guesses them (live 2026-11-20: two agents guessed "Dossier-CustomApp-Test" for
// consts.testedDossier.name). Pure.
import { describe, expect, it } from 'vitest'
import { handTask } from '../../lib/hand/manifest.mjs'
import { selectHandChecks } from '../../lib/hand/select.mjs'
import { stepsWithValues, valueLines } from '../../lib/hand/stepValues.mjs'
import { prose } from '../handoff/fixtures.mjs'
import { qaItem } from './fixtures.mjs'

const NAME = { expr: 'consts.testedDossier.name', value: { value: '1.Dossier with multi-layer links', source: 'constant:info.testedDossier.name' } }
const MISSING = { expr: 'reportConstants.gone.id', value: { unresolved: 'need reportConstants.gone.id (gone is not exported by tests/wdio/constants/report.js)' } }

describe('stepsWithValues', () => {
  it('puts each resolved value after its expression in the step text; unresolved ones stay as written', () => {
    const steps = ['1. Open the info window of the tested dossier (consts.testedDossier.name)', '2. Open reportConstants.gone.id', '3. Close it']
    expect(stepsWithValues(steps, [NAME, MISSING])).toEqual([
      '1. Open the info window of the tested dossier (consts.testedDossier.name = "1.Dossier with multi-layer links")',
      '2. Open reportConstants.gone.id',
      '3. Close it',
    ])
  })

  it('matches the whole expression only (consts.testedDossier.nameX is another member)', () => {
    expect(stepsWithValues(['open consts.testedDossier.nameX'], [NAME])).toEqual(['open consts.testedDossier.nameX'])
  })

  it('no values → the steps unchanged', () => {
    expect(stepsWithValues(['1. a'], undefined)).toEqual(['1. a'])
  })
})

describe('valueLines', () => {
  it('one line per value: the literal, or the expression marked unresolved with its reason', () => {
    expect(valueLines([NAME, MISSING])).toEqual([
      'Values the script passes (literal constants from the spec sources at the failing commit; use them exactly, never guess another):',
      '- consts.testedDossier.name = "1.Dossier with multi-layer links"',
      '- reportConstants.gone.id: unresolved (need reportConstants.gone.id (gone is not exported by tests/wdio/constants/report.js))',
    ])
  })

  it('nothing to list → no lines', () => {
    expect(valueLines(undefined)).toEqual([])
    expect(valueLines([])).toEqual([])
  })
})

describe('handTask with step values', () => {
  it('the Steps carry the values and a Values block lists them; the Actions keep the exact script text', () => {
    const item = qaItem({ p: prose({ steps: ['Open x as {{login}}', '1. Open the info window of the tested dossier (consts.testedDossier.name)', '2. Expect total 42'] }) })
    const kase = { ...item.kase, actions: { ...item.kase.actions, value: ['libraryPage.openDossierInfoWindow(consts.testedDossier.name)'] }, stepValues: [NAME] }
    const group = selectHandChecks({ current: [{ ...item, kase }], earlier: [], maxCases: 6 }).selected[0]
    const lines = handTask({ group, runDir: '/data/run', repeats: 3, when: '2026-11-19' }).split('\n')
    expect(lines).toContain('1. Open the info window of the tested dossier (consts.testedDossier.name = "1.Dossier with multi-layer links")')
    expect(lines).toContain('- consts.testedDossier.name = "1.Dossier with multi-layer links"')
    expect(lines).toContain('1. libraryPage.openDossierInfoWindow(consts.testedDossier.name) — allowed (scripted)')
  })
})
