// The rule board and the counterexample storyboard (SPEC formal-integration S3). Pure: the latest check run, the
// newest check run of each cfg, the Results table and the rules' plain words → one row per rule, one story per
// broken feature rule and reach target.
import { describe, expect, it } from 'vitest'
import { heldRunsOf, ruleBoardOf, storiesOf } from '../../lib/ui/formalRules.mjs'

const path = (n) => Array.from({ length: n }, (_, i) => ({ step: `step ${i + 1}`, state: `State ${i + 1}` }))
const CHECK = {
  module: 'XButton', cfg: 'XButton.cfg', purpose: 'check', startedAt: '2026-11-24T10:38:58Z', distinctStates: 17, rulesHeld: [],
  rulesBroken: [{ name: 'INV_NOLOSS', steps: 3 }, { name: 'INV_GONE_STAYS_GONE', steps: 3 }],
  featureRulesBroken: [{ name: 'INV_GONE_STAYS_GONE', steps: 3 }],
  reach: [{ name: 'REACH_RFR_WHILE_PAUSED', steps: 2 }],
  rulesNotChecked: ['TypeOK', 'INV_RFR_RESETS_UNDO', 'INV_LIVE'],
  paths: [
    { name: 'REACH_RFR_WHILE_PAUSED', steps: 2, start: 'Report closed', path: path(2) },
    { name: 'INV_NOLOSS', steps: 3, start: 'Report closed', path: path(3) },
    { name: 'INV_GONE_STAYS_GONE', steps: 3, start: 'Report closed', path: path(3) },
  ],
}
const HOLDS = { module: 'XButton', cfg: 'XButtonHolds.cfg', purpose: 'check', startedAt: '2026-11-24T10:40:22Z', distinctStates: 229095, rulesHeld: ['TypeOK', 'INV_RFR_RESETS_UNDO'], rulesBroken: [], reach: [], rulesNotChecked: [] }
const OLD_HOLDS = { ...HOLDS, startedAt: '2026-11-24T09:00:00Z', distinctStates: 5, rulesHeld: ['TypeOK', 'INV_LIVE'] }
const result = (text, wentTo) => ({ result: text, wentTo })
const RESULTS = [result('INV_GONE_STAYS_GONE', 'Q4, Align 4'), result('`INV_NOLOSS` (base): Back drops edits', 'BG-11, Q4'), result('REACH_RFR_WHILE_PAUSED', 'TC-17')]
const FEATURE_NOTES = { INV_GONE_STAYS_GONE: 'an object removed from the report never shows again', REACH_RFR_WHILE_PAUSED: 'Q5: a removal while paused.' }
const BASE_NOTES = { INV_NOLOSS: 'leaving the editor never drops your edits without asking.' }
const BASE_RULES = new Set(['TypeOK', 'INV_LIVE', 'INV_NOLOSS'])

describe('heldRunsOf', () => {
  it('the newest check run of each cfg of the module; able-to-fail runs and other modules are left out', () => {
    const atf = { ...HOLDS, cfg: 'XButtonAtf.cfg', purpose: 'able-to-fail' }
    const other = { ...HOLDS, module: 'Other' }
    expect(heldRunsOf([OLD_HOLDS, CHECK, HOLDS, atf, other], 'XButton')).toEqual([CHECK, HOLDS])
  })
})

describe('ruleBoardOf', () => {
  const board = ruleBoardOf({ check: CHECK, heldRuns: [CHECK, HOLDS], results: RESULTS, featureNotes: FEATURE_NOTES, baseNotes: BASE_NOTES, baseRules: BASE_RULES })

  it('one row per rule, feature rules first, then base rules, then reach targets', () => {
    expect(board.map((r) => [r.name, r.kind])).toEqual([
      ['INV_GONE_STAYS_GONE', 'feature'], ['INV_RFR_RESETS_UNDO', 'feature'],
      ['INV_NOLOSS', 'base'], ['TypeOK', 'base'], ['INV_LIVE', 'base'],
      ['REACH_RFR_WHILE_PAUSED', 'reach'],
    ])
  })

  it('result: breaks in N steps in the latest check run, else holds over the states of a run that held it, else not checked', () => {
    const byName = Object.fromEntries(board.map((r) => [r.name, r.result]))
    expect(byName).toEqual({
      INV_GONE_STAYS_GONE: { code: 'breaks', steps: 3 }, INV_NOLOSS: { code: 'breaks', steps: 3 }, REACH_RFR_WHILE_PAUSED: { code: 'breaks', steps: 2 },
      TypeOK: { code: 'holds', states: 229095, cfg: 'XButtonHolds.cfg' }, INV_RFR_RESETS_UNDO: { code: 'holds', states: 229095, cfg: 'XButtonHolds.cfg' },
      INV_LIVE: { code: 'not-checked' },
    })
  })

  it('plain words from the feature module, else the base module, else null; where it went from the Results table, else null', () => {
    const byName = Object.fromEntries(board.map((r) => [r.name, [r.plain, r.wentTo]]))
    expect(byName.INV_GONE_STAYS_GONE).toEqual(['an object removed from the report never shows again', 'Q4, Align 4'])
    expect(byName.INV_NOLOSS).toEqual(['leaving the editor never drops your edits without asking.', 'BG-11, Q4'])
    expect(byName.TypeOK).toEqual([null, null])
  })

  it('base rules unknown: a rule is base when the base module comments it, feature when the feature module does', () => {
    const rows = ruleBoardOf({ check: CHECK, heldRuns: [CHECK], results: [], featureNotes: FEATURE_NOTES, baseNotes: BASE_NOTES, baseRules: null })
    expect(Object.fromEntries(rows.map((r) => [r.name, r.kind]))).toMatchObject({ INV_NOLOSS: 'base', INV_GONE_STAYS_GONE: 'feature', TypeOK: null })
  })

  it('no check run: no board', () => {
    expect(ruleBoardOf({ check: null, heldRuns: [], results: [], featureNotes: null, baseNotes: null, baseRules: null })).toEqual([])
  })
})

describe('storiesOf', () => {
  const board = ruleBoardOf({ check: CHECK, heldRuns: [CHECK, HOLDS], results: RESULTS, featureNotes: FEATURE_NOTES, baseNotes: BASE_NOTES, baseRules: BASE_RULES })

  it('one story per broken feature rule and reach target (not base rules), with its numbered steps', () => {
    const stories = storiesOf(CHECK, board)
    expect(stories.map((s) => [s.name, s.kind, s.steps, s.start, s.path.length, s.wentTo])).toEqual([
      ['INV_GONE_STAYS_GONE', 'feature', 3, 'Report closed', 3, 'Q4, Align 4'],
      ['REACH_RFR_WHILE_PAUSED', 'reach', 2, 'Report closed', 2, 'TC-17'],
    ])
    expect(stories[0].plain).toBe('an object removed from the report never shows again')
  })

  it('a break with no recorded path keeps its step count and a null path', () => {
    const stories = storiesOf({ ...CHECK, paths: null }, board)
    expect(stories.map((s) => [s.name, s.steps, s.path])).toEqual([['INV_GONE_STAYS_GONE', 3, null], ['REACH_RFR_WHILE_PAUSED', 2, null]])
  })

  it('no check run: no story', () => {
    expect(storiesOf(null, [])).toEqual([])
  })
})
