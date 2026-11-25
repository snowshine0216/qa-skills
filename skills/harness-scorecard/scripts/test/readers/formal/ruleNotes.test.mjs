// Each rule's plain words from a TLA+ module: the "\* RULE (sources): text" comment lines just before its
// definition. Pure.
import { describe, expect, it } from 'vitest'
import { parseRuleNotes } from '../../../lib/readers/formal/ruleNotes.mjs'

const tla = [
  '---- MODULE XButton ----',
  'EXTENDS ReportWorkingInstance',
  '\\* INV_GRID_IN_REPORT: every grid object is a report object (S1: Report Objects is the base template).',
  'INV_GRID_IN_REPORT == G(wVer) \\subseteq R(wVer)',
  '\\* INV_GONE_STAYS_GONE (J "Expected Behavior": "fully remove items"): an object removed from',
  '\\* the report never shows in Report Objects again unless it is added back.',
  'INV_GONE_STAYS_GONE == screen \\in {"author"} => ext.gone \\cap R(wVer) = {}',
  '\\* Q5: a removal from the report while data retrieval is paused.',
  'REACH_RFR_WHILE_PAUSED == ~(RfrNow /\\ retrieval = "paused")',
  '',
  'TypeOK ==',
  '  /\\ screen \\in Screens',
  '\\* A helper, not a rule.',
  'RfrNow == kind[wVer] = "feature"',
  '\\* INV_EMPTY:',
  'INV_EMPTY == TRUE',
  '====',
].join('\n')

describe('parseRuleNotes', () => {
  const rules = ['INV_GRID_IN_REPORT', 'INV_GONE_STAYS_GONE', 'REACH_RFR_WHILE_PAUSED', 'TypeOK', 'INV_EMPTY', 'INV_ABSENT']

  it('the comment block above each named rule, its "NAME (sources):" lead taken off, lines joined', () => {
    expect(parseRuleNotes(tla, rules)).toEqual({
      INV_GRID_IN_REPORT: 'every grid object is a report object (S1: Report Objects is the base template).',
      INV_GONE_STAYS_GONE: 'an object removed from the report never shows in Report Objects again unless it is added back.',
      REACH_RFR_WHILE_PAUSED: 'Q5: a removal from the report while data retrieval is paused.',
    })
  })

  it('only the named rules; a rule with no comment or an empty one is left out', () => {
    const notes = parseRuleNotes(tla, rules)
    expect(notes).not.toHaveProperty('RfrNow')
    expect(notes).not.toHaveProperty('TypeOK')
    expect(notes).not.toHaveProperty('INV_EMPTY')
  })

  it('no text or no names: no notes', () => {
    expect(parseRuleNotes(null, rules)).toEqual({})
    expect(parseRuleNotes(tla, [])).toEqual({})
  })
})
