import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/test-plan/parseQaPlan.mjs'

// Regression for the parseSteps nesting-depth undercount (flagged as a non-blocking
// observation during the qa-plan parity-recall-fix work).
//
// The historical parseSteps hardcoded action-at-level-3 / expected-at-level-4. Real
// qa-plan-orchestrator plans (e.g. output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md)
// put an `Applies to:` matrix line at level 3, which pushes the setup line to level 4,
// its action to level 5, and expected results to level 6 — a Given/When/Then tree one
// level deeper than the fixed assumption. Against the real plan this lifted only 4 of 56
// non-empty scenarios' steps (0 of 51 `From Common Setup CS-` occurrences) into
// scenario.steps[].action; the rest were silently dropped, so the qa-test-planner seed
// prompt (testPlanBuilder → resolveCommonSetupRefs → formatScenarioSummary) saw empty
// step lists and never received the Common Setup references to resolve.

// The canonical deeply-nested shape from the real BCIN-8337 plan:
//   level 0  Category
//   level 1    Subcategory
//   level 2      Scenario title (<P#>)
//   level 3        Applies to: … (matrix — consumed, not a step)
//   level 4          From Common Setup CS-N, then open … (given/setup)
//   level 5            <the actual action> (when)
//   level 6              <expected result> (then)
//   level 6              <expected result> (then)
const NESTED_PLAN = [
  '# Feature QA Plan — BCIN-TEST',
  '',
  '- EndToEnd',
  '    - Column-axis metric Sort Criteria selection — golden journey',
  '        * <P1> [happy-path] [AC1] Sort Criteria selection scopes a column-axis metric sort',
  '            - Applies to: Library-Report/authoring; Library-Report/consumption',
  '                - From Common Setup CS-1, then open RPT_ColMetricsSingleRow in report editing mode and open the Advanced Sort Editor for the column axis',
  '                    - Pick a metric in the metric selector, then apply the sort in ascending order',
  '                        - The grid columns reorder so the values ascend for the chosen metric',
  '                        - A USR_Viewer who later opens the saved report sees the same scoped column order',
].join('\n')

describe('parseQaPlan — deeply-nested step regions (Given/When/Then below a matrix line)', () => {
  it('lifts the level-4 "From Common Setup CS-N" setup line into a step action', () => {
    const { scenarios } = parseQaPlan(NESTED_PLAN)
    expect(scenarios).toHaveLength(1)
    const actions = scenarios[0].steps.map((s) => s.action)
    // The regression: previously this scenario captured ZERO steps, so the CS ref
    // never reached scenario.steps[].action and resolveCommonSetupRefs had nothing
    // to resolve.
    expect(actions.some((a) => a.startsWith('From Common Setup CS-1'))).toBe(true)
  })

  it('captures the level-5 action and folds its level-6 expected results', () => {
    const { scenarios } = parseQaPlan(NESTED_PLAN)
    const steps = scenarios[0].steps
    // The matrix line is parsed out; the three semantic levels below it become steps.
    expect(scenarios[0].matrix).toEqual([
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Library-Report', mode: 'consumption' },
    ])
    const when = steps.find((s) => s.action.startsWith('Pick a metric'))
    expect(when).toBeDefined()
    // Both level-6 expected leaves are preserved (joined), not dropped.
    expect(when.expected).toContain('The grid columns reorder')
    expect(when.expected).toContain('A USR_Viewer who later opens the saved report')
  })

  it('captures every scenario step (no scenario silently loses its whole step list)', () => {
    const { scenarios } = parseQaPlan(NESTED_PLAN)
    // setup(given) + action(when) = 2 action steps; the two expected leaves fold in.
    expect(scenarios[0].steps).toHaveLength(2)
  })

  // Boundary guard: the step region ends at the next structural line (level < 3).
  // A stepless (matrix-only) scenario's step scan starts at the *next* scenario's
  // level-2 title, and must not swallow that sibling's steps into its own list.
  it('does not let a matrix-only scenario swallow the following scenario\'s steps', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Matrix-only scenario <P1>',
      '            - Applies to: Library-Report/authoring',
      '        - Sibling scenario with real steps <P1>',
      '            - Do the sibling action',
      '                - The sibling result appears',
    ].join('\n')
    const { scenarios } = parseQaPlan(plan)
    expect(scenarios).toHaveLength(2)
    // The matrix-only scenario has zero steps — it must not absorb the sibling.
    expect(scenarios[0].steps).toEqual([])
    // The sibling keeps exactly its own step.
    expect(scenarios[1].steps).toEqual([
      { action: 'Do the sibling action', expected: 'The sibling result appears' },
    ])
  })
})
