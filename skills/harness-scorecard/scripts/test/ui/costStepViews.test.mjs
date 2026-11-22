// Which function tabs show Cost by step, and how Automation review groups it into stages
// (SPEC-verify-areview-cost §4.1, §4.4). Pure data.
import { describe, expect, it } from 'vitest'
import { COST_STEP_VIEWS } from '../../lib/ui/costStepViews.mjs'

describe('COST_STEP_VIEWS', () => {
  it('RTT verify is a flat step view; New feature test has none', () => {
    expect(COST_STEP_VIEWS['rtt-verify']).toEqual({})
    expect(Object.hasOwn(COST_STEP_VIEWS, 'new-feature-test')).toBe(false)
  })

  it('Automation review: analyze · hand check · file, by the run skill', () => {
    const { stageOf, stages } = COST_STEP_VIEWS['automation-review']
    expect(stages).toEqual(['analyze', 'hand check', 'file'])
    expect(['gather', 'judge', 'synth', 'render', 'publish', 'handoff', '(between steps)'].map((step) => stageOf('automation-review', step))).toEqual(Array(7).fill('analyze'))
    expect([stageOf('automation-review-hand', 'hand'), stageOf('automation-review-hand', 'render')]).toEqual(['hand check', 'hand check'])
    expect(stageOf('automation-review-file', 'file')).toBe('file')
    expect(stageOf('automation-review-hand', null)).toBe('hand check')
  })

  it('a skill with no stage keeps its own name, never dropped', () => {
    expect(COST_STEP_VIEWS['automation-review'].stageOf('some-new-skill', 'x')).toBe('some-new-skill')
  })
})
