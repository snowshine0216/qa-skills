// Which function tabs show Cost by step, and how Automation review groups it into stages
// (SPEC-verify-areview-cost §4.1, §4.4). Pure data.
import { describe, expect, it } from 'vitest'
import { COST_STEP_VIEWS } from '../../lib/ui/costStepViews.mjs'

describe('COST_STEP_VIEWS', () => {
  it('Defect verify, New feature test and Formal verification are flat step views', () => {
    expect(COST_STEP_VIEWS['defect-verify']).toEqual({ byTicket: true }) // flat, each step split per ticket (C6)
    expect(COST_STEP_VIEWS['new-feature-test']).toEqual({})
    expect(COST_STEP_VIEWS['formal-verification']).toEqual({})
  })

  it('Automation review: analyze · hand check · file, by the run skill', () => {
    const { stageOf, stages } = COST_STEP_VIEWS['automation-review']
    expect(stages).toEqual(['analyze', 'hand check', 'file'])
    expect(['gather', 'judge', 'synth', 'render', 'publish', 'handoff', '(between steps)'].map((step) => stageOf('automation-review', step))).toEqual(Array(7).fill('analyze'))
    expect([stageOf('automation-review-hand', 'hand'), stageOf('automation-review-hand', 'render')]).toEqual(['hand check', 'hand check'])
    expect(stageOf('automation-review-file', 'file')).toBe('file')
    expect(stageOf('automation-review-hand', null)).toBe('hand check')
  })

  it('steps only the review does count as analyze whatever stamp window they fell in; hand is hand check', () => {
    // A review run inside a hand session with no review stamp (2026-11-21 "-2" runs) still bills its
    // judge and synth to analyze, not to hand check.
    const { stageOf } = COST_STEP_VIEWS['automation-review']
    expect(['gather', 'extract', 'rules', 'judge', 'synth', 'handoff'].map((step) => stageOf('automation-review-hand', step))).toEqual(Array(6).fill('analyze'))
    expect(stageOf('automation-review', 'hand')).toBe('hand check')
    expect([stageOf('automation-review-hand', 'render'), stageOf('automation-review-hand', '(between steps)')]).toEqual(['hand check', 'hand check'])
  })

  it('a skill with no stage keeps its own name, never dropped', () => {
    expect(COST_STEP_VIEWS['automation-review'].stageOf('some-new-skill', 'x')).toBe('some-new-skill')
  })
})
