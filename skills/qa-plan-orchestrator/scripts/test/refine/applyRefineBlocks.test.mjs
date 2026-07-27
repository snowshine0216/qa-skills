// New direct coverage (batch-7, step 7: scenario transformation / apply) for
// lib/refine/applyRefineBlocks.mjs's editScenarioBlocks — previously exercised
// only indirectly through applyRefine (lib/refine/applyRefine.mjs), which
// still covers it thoroughly at the integration level (../applyRefine.test.mjs,
// ../applyRefine.priorityTagPosition.test.mjs). This file calls
// editScenarioBlocks directly, without applyRefine's disposition-vocabulary
// validation wrapper, isolating the pure markdown-editing mechanics.
import { describe, it, expect } from 'vitest'
import { editScenarioBlocks } from '../../lib/refine/applyRefineBlocks.mjs'
import { lintRefinedPlan } from '../../lib/refine/lintRefinedPlan.mjs'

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

  it('places BCIN-8194 additions inside the existing category without duplicating its top-level section', () => {
    const baseline = [
      '# Plan',
      '- Core Functional Flows',
      '    - Edit-Mode Delivery Constraints',
      '        * <P1> Existing delivery constraint',
      '            - Configure the constraint',
    ].join('\n')

    const result = editScenarioBlocks(baseline, [
      {
        scenario_title: '<P1> Add a delivery constraint', disposition: 'add',
        category: 'Core Functional Flows', subcategory: 'Edit-Mode Delivery Constraints',
        steps: [{ action: 'Open delivery settings', expected: 'The constraint editor is available' }],
      },
      {
        scenario_title: '<P1> Create an edit-mode schedule', disposition: 'add',
        category: 'Core Functional Flows', subcategory: 'Edit-Mode Scheduling',
        steps: [{ action: 'Create a schedule', expected: 'The schedule is saved' }],
      },
    ])

    expect(result.match(/^- Core Functional Flows$/gm)).toHaveLength(1)
    expect(result).toContain('    - Edit-Mode Scheduling')
    expect(result).toContain('        * <P1> Add a delivery constraint')
    expect(result).toContain('        * <P1> Create an edit-mode schedule')
    expect(result).toContain('            - Open delivery settings\n                - The constraint editor is available')
  })

  it('adds a missing ATX subsection inside its matched heading category', () => {
    const baseline = [
      '# Plan',
      '## Pre-Requisites',
      '### Test Users',
      '        * <P1> Existing user setup',
      '            - Create the user',
    ].join('\n')

    const result = editScenarioBlocks(baseline, [{
      scenario_title: '<P1> Create a new user', disposition: 'add',
      category: 'Pre-Requisites', subcategory: 'New User',
      steps: [{ action: 'Create the user', expected: 'The user is available' }],
    }])

    expect(result).toContain('### New User')
    expect(result).toContain('        * <P1> Create a new user')
    expect(result).not.toContain('null New User')
  })

  it('uses the document marker grammar for an unmatched add and produces lintable output', () => {
    const baseline = [
      '# Plan',
      '* Existing top category',
      '    * Existing child',
      '        * <P1> Existing scenario',
      '            - Existing step',
    ].join('\n')

    const result = editScenarioBlocks(baseline, [{
      scenario_title: '<P1> New scenario', disposition: 'add',
      category: 'New category', subcategory: 'New subcategory',
      steps: [{ action: 'Create it', expected: 'It exists' }],
    }])

    expect(result).toContain('* New category\n    * New subcategory\n        * <P1> New scenario')
    expect(lintRefinedPlan(result)).toEqual({ ok: true, failures: [] })
  })
})
