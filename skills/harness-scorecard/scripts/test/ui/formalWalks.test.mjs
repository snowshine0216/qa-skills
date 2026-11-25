// The walks summary (SPEC formal-integration S3): walks, total steps, arrows covered of target, and the walks
// themselves. Pure. No walks.json → null ("not recorded").
import { describe, expect, it } from 'vitest'
import { walksOf } from '../../lib/ui/formalWalks.mjs'

const step = (arrow, newArrow, kase = null) => ({ step: 's', to: 'T', arrow, newArrow, case: kase })
const FACTS = {
  kind: 'walks', folder: 'F-1', at: '2026-11-25T06:19:55Z', module: 'XButton', target: 'cases', maxSteps: 12, graphStates: 229095,
  targetArrows: 62, coveredArrows: 61,
  walks: [
    { id: 'W1', fixture: [{ path: 'ext.setting', value: '"grid"' }], start: 'Report closed', steps: [step(false, false), step(true, true, 'TC-17'), step(true, false, 'TC-17')] },
    { id: 'W2', fixture: [], start: null, steps: [step(true, true, 'TC-02')] },
  ],
  uncovered: [{ from: 'A', step: 's', to: 'B' }],
}

describe('walksOf', () => {
  it('the totals and each walk with its step count, new arrows and cases', () => {
    const w = walksOf(FACTS)
    expect(w).toMatchObject({ at: '2026-11-25T06:19:55Z', target: 'cases', maxSteps: 12, graphStates: 229095, targetArrows: 62, coveredArrows: 61, walks: 2, steps: 4, uncovered: FACTS.uncovered })
    expect(w.list.map((x) => [x.id, x.stepCount, x.newArrows, x.cases])).toEqual([['W1', 3, 1, ['TC-17']], ['W2', 1, 1, ['TC-02']]])
    expect(w.list[0]).toMatchObject({ start: 'Report closed', fixture: [{ path: 'ext.setting', value: '"grid"' }], steps: FACTS.walks[0].steps })
  })

  it('no walks record: null', () => {
    expect(walksOf(null)).toBe(null)
  })
})
