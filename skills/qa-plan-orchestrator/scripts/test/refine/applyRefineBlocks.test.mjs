// New direct coverage (batch-7, step 7: scenario transformation / apply) for
// lib/refine/applyRefineBlocks.mjs's editScenarioBlocks — previously exercised
// only indirectly through applyRefine (lib/refine/applyRefine.mjs), which
// still covers it thoroughly at the integration level (../applyRefine.test.mjs,
// ../applyRefine.priorityTagPosition.test.mjs). This file calls
// editScenarioBlocks directly, without applyRefine's disposition-vocabulary
// validation wrapper, isolating the pure markdown-editing mechanics.
import { describe, it, expect } from 'vitest'
import { editScenarioBlocks } from '../../lib/refine/applyRefineBlocks.mjs'

const BASELINE = ['Plan', '    - Cat', '        - Sub', '            - A <P1>', '                - s', '            - B <P1>', '                - s'].join('\n')

describe('editScenarioBlocks', () => {
  it('no-change rows are inert — byte-identical output', () => {
    expect(editScenarioBlocks(BASELINE, [{ scenario_title: 'A', disposition: 'no-change' }])).toBe(BASELINE)
  })

  it('removes a merge-into/supersede block and appends an add block, in one pass', () => {
    const result = editScenarioBlocks(BASELINE, [
      { scenario_title: 'B', disposition: 'merge-into', target_title: 'A' },
      { scenario_title: 'C <P2>', disposition: 'add', category: 'Cat', subcategory: 'Sub' },
    ])
    expect(result).not.toContain('B <P1>')
    expect(result).toContain('C <P2>')
  })

  it('an empty rows array leaves the baseline untouched', () => {
    expect(editScenarioBlocks(BASELINE, [])).toBe(BASELINE)
  })
})
