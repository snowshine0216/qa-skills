// One model plan's integration visuals (SPEC formal-integration S3). Pure. The fixture path is covered by
// formalTab.test.mjs; here: a plan with nothing recorded, and a plan whose check run names no surface.
import { describe, expect, it } from 'vitest'
import { planModelOf } from '../../lib/ui/formalModel.mjs'

const row = (kind, facts) => ({ id: `formal:${kind}:x`, lane: 'formal', facts: { kind, ...facts } })

describe('planModelOf', () => {
  it('nothing recorded: no heatmap, no board, no story, no walks (the tab says "not recorded")', () => {
    expect(planModelOf({ rows: [], allRows: [], folder: 'X-1', check: null, bases: new Map() })).toEqual({ heatmap: null, rules: [], stories: [], walks: null })
  })

  it('a check run with no surface takes the only registered surface\'s base rules and words', () => {
    const check = row('tlc-run', { folder: 'X-1', module: 'M', cfg: 'M.cfg', purpose: 'check', surface: null, rulesBroken: [{ name: 'INV_ASK', steps: 3 }], reach: [], rulesHeld: [], rulesNotChecked: [] })
    const surface = row('surface', { id: 'report-editor', baseRules: ['INV_ASK'], ruleNotes: { INV_ASK: 'asks only when something would be lost.' } })
    const model = planModelOf({ rows: [check], allRows: [check, surface], folder: 'X-1', check, bases: new Map([['report-editor', new Set(['INV_ASK'])]]) })
    expect(model.rules).toEqual([{ name: 'INV_ASK', kind: 'base', plain: 'asks only when something would be lost.', result: { code: 'breaks', steps: 3 }, wentTo: null }])
    expect(model.stories).toEqual([])
  })
})
