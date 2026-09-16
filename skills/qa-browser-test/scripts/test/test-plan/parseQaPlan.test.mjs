import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'

const BCIN9446_FIXTURE = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const comparableScenario = ({ id, title, priority, category, subcategory, iterates, steps }) => (
  { id, title, priority, category, subcategory, iterates, steps }
)

const MINIMAL_PLAN = `BCIN-1234 Feature QA Plan
- Category A
    - Subcategory A1
        - Test scenario one <P1>
            - Step 1 action
                - Expected result 1
            - Step 2 action
                - Expected result 2
`

const MULTI_SCENARIO_PLAN = `BCIN-9999 Multi QA Plan
- EndToEnd
    - Flow A
        - Scenario A runs correctly <P1>
            - Do something
                - Something happens
        - Scenario B with lower priority <P2>
            - Do another thing
                - Another result
    - Flow B
        - Scenario C is P3 <P3>
            - Final action
                - Final result
- Error Handling
    - Error Display
        - Error scenario D <P1>
            - Trigger error
                - Error shown
`

const NO_PRIORITY_PLAN = `BCIN-5555 No Priority Plan
- Category
    - Sub
        - Test without priority tag
            - Step
                - Result
`

const STAR_BULLET_PLAN = `# Feature QA Plan (BCED-4080)

- EndToEnd
    * Library Web — Legend Consumption
        - Library Web users can view the Global Legend on a dossier page <P1>
            - Publish a dossier to Library
                - Open the dossier in Library Web
                    - The Global Legend is visible
        - Library Web users can interact with the Global Legend <P1>
            - Click a legend element when the legend is set to filter mode
                - Target visualizations update to show only filtered data
    * Library Mobile — Legend Consumption
        - Library Mobile users can view the Global Legend <P1>
            - Open a dossier in Library mobile app
                - The Global Legend is visible
`

describe('parseQaPlan', () => {
  it('parses a minimal plan into one scenario', () => {
    const result = parseQaPlan(MINIMAL_PLAN)
    expect(result.title).toBe('BCIN-1234 Feature QA Plan')
    expect(result.categories).toHaveLength(1)
    expect(result.categories[0]).toBe('Category A')
    expect(result.scenarios).toHaveLength(1)

    const s = result.scenarios[0]
    expect(s.id).toBe('scenario-01')
    expect(s.title).toBe('Test scenario one')
    expect(s.category).toBe('Category A')
    expect(s.subcategory).toBe('Subcategory A1')
    expect(s.priority).toBe('P1')
    expect(s.steps).toHaveLength(2)
    expect(s.steps[0]).toEqual({
      action: 'Step 1 action',
      expected: 'Expected result 1',
    })
  })

  it('parses multiple scenarios across categories', () => {
    const result = parseQaPlan(MULTI_SCENARIO_PLAN)
    expect(result.scenarios).toHaveLength(4)
    expect(result.categories).toEqual(['EndToEnd', 'Error Handling'])

    expect(result.scenarios[0].title).toBe('Scenario A runs correctly')
    expect(result.scenarios[0].priority).toBe('P1')
    expect(result.scenarios[0].category).toBe('EndToEnd')
    expect(result.scenarios[0].subcategory).toBe('Flow A')

    expect(result.scenarios[1].title).toBe('Scenario B with lower priority')
    expect(result.scenarios[1].priority).toBe('P2')

    expect(result.scenarios[2].title).toBe('Scenario C is P3')
    expect(result.scenarios[2].priority).toBe('P3')
    expect(result.scenarios[2].category).toBe('EndToEnd')
    expect(result.scenarios[2].subcategory).toBe('Flow B')

    expect(result.scenarios[3].title).toBe('Error scenario D')
    expect(result.scenarios[3].category).toBe('Error Handling')
  })

  it('assigns sequential IDs to scenarios', () => {
    const result = parseQaPlan(MULTI_SCENARIO_PLAN)
    expect(result.scenarios.map((s) => s.id)).toEqual([
      'scenario-01',
      'scenario-02',
      'scenario-03',
      'scenario-04',
    ])
  })

  it('defaults to P2 when no priority tag is present', () => {
    const result = parseQaPlan(NO_PRIORITY_PLAN)
    expect(result.scenarios).toHaveLength(1)
    expect(result.scenarios[0].priority).toBe('P2')
    expect(result.scenarios[0].title).toBe('Test without priority tag')
  })

  it('returns empty scenarios for empty input', () => {
    const result = parseQaPlan('')
    expect(result.scenarios).toEqual([])
    expect(result.categories).toEqual([])
    expect(result.title).toBe('')
  })

  it('returns empty scenarios for whitespace-only input', () => {
    const result = parseQaPlan('   \n\n  ')
    expect(result.scenarios).toEqual([])
  })

  it('preserves rawText for each scenario', () => {
    const result = parseQaPlan(MINIMAL_PLAN)
    expect(result.scenarios[0].rawText).toContain('Step 1 action')
    expect(result.scenarios[0].rawText).toContain('Expected result 1')
  })

  it('parses plans using * bullets for subcategories', () => {
    const result = parseQaPlan(STAR_BULLET_PLAN)
    expect(result.categories).toEqual(['EndToEnd'])
    expect(result.scenarios).toHaveLength(3)
    expect(result.scenarios[0].title).toBe('Library Web users can view the Global Legend on a dossier page')
    expect(result.scenarios[0].subcategory).toContain('Library Web')
    expect(result.scenarios[0].priority).toBe('P1')
    expect(result.scenarios[2].subcategory).toContain('Library Mobile')
  })

  it('extracts priority from subcategory line and propagates to child scenarios', () => {
    const planWithSubPriority = `Test Plan
- Category
    * Subcategory with priority <P1>
        - Scenario inherits from subcategory
            - Step
                - Result
        - Scenario with own priority <P3>
            - Step
                - Result
`
    const result = parseQaPlan(planWithSubPriority)
    expect(result.scenarios).toHaveLength(2)
    // Inherits P1 from subcategory
    expect(result.scenarios[0].priority).toBe('P1')
    // Own P3 overrides subcategory P1
    expect(result.scenarios[1].priority).toBe('P3')
  })
})

describe('Applies to: matrix line', () => {
  // NOTE: indentation corrected vs. task-2.1-brief.md's pasted snippet, which
  // over-indents every line by one 4-space level (Category at level 1 instead
  // of level 0). That shift pushes the whole tree down a level, landing
  // "Applies to:" on the level-4 "expected" line instead of the level-3 step
  // line ADR 0012 requires ("scenario's FIRST level-3 line"), and it contradicts
  // this same file's established convention (see MINIMAL_PLAN above: category=0
  // spaces, subcategory=4, scenario=8, step=12, expected=16). Corrected here so
  // the fixture actually exercises the grammar under test; see task-2.1-report.md.
  const plan = [
    'Plan',
    '- Category',
    '    - Sub',
    '        - Metric sort applies everywhere <P1>',
    '            - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring',
    '            - Open the column axis sort dialog',
    '                - The sort applies to the metric column',
  ].join('\n')

  it('pops the Applies to line into matrix and leaves steps intact', () => {
    const { scenarios } = parseQaPlan(plan)
    expect(scenarios[0].matrix).toEqual([
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Library-Report', mode: 'consumption' },
      { surface: 'Library-Dashboard-ModernGridViz', mode: 'authoring' },
    ])
    expect(scenarios[0].steps.map(s => s.action)).toEqual(['Open the column axis sort dialog'])
    expect(scenarios[0].steps[0].expected).toBe('The sort applies to the metric column')
  })

  it('treats the surface as an opaque blob (does not parse internal dashes) and defaults matrix to [] without the line', () => {
    const noMatrix = ['Plan', '- C', '    - S', '        - t <P2>', '            - do it', '                - ok'].join('\n')
    expect(parseQaPlan(noMatrix).scenarios[0].matrix).toEqual([])
  })
})

// Task 2.2b: parseQaPlan attaches the raw plan's `## Common Setup` block
// (Task 2.4 authoring grammar) to the returned object, mirroring how Task 2.1
// attached `matrix` onto each scenario — one markdown parse, one structured
// result, no separate raw-text plumbing into testPlanBuilder.
describe('parseQaPlan — Common Setup', () => {
  it('attaches parsed Common Setup blocks when the plan has a `## Common Setup` section', () => {
    const plan = [
      'Plan',
      '',
      '## Common Setup',
      '',
      '### CS-1',
      '  - Sign in as admin',
      '',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const result = parseQaPlan(plan)
    expect(result.commonSetup).toEqual([
      { id: 'CS-1', steps: [{ action: 'Sign in as admin', expected: '' }] },
    ])
    // Common Setup lines never leak into category/scenario parsing
    expect(result.scenarios).toHaveLength(1)
    expect(result.categories).toEqual(['Category'])
  })

  it('defaults commonSetup to [] when the plan has no Common Setup section', () => {
    expect(parseQaPlan(MINIMAL_PLAN).commonSetup).toEqual([])
  })

  it('defaults commonSetup to [] for empty input', () => {
    expect(parseQaPlan('').commonSetup).toEqual([])
  })
})

describe('parseQaPlan — Fixture isolation declaration', () => {
  const scenarioPlan = (...leaves) => [
    'Plan',
    '- Category',
    '    - Sub',
    '        - Isolation scenario <P1>',
    ...leaves.map((leaf) => `            ${leaf}`),
  ].join('\n')

  it('parses `Fixture isolation:` as a leading declaration and keeps it out of steps', () => {
    const { scenarios } = parseQaPlan(scenarioPlan(
      '- Applies to: Library-Report/authoring',
      '- Fixture isolation: shared',
      '- Open the report',
      '    - grid renders',
    ))
    expect(scenarios[0].fixture_isolation).toBe('shared')
    expect(scenarios[0].steps.map((step) => step.action)).toEqual(['Open the report'])
    expect(scenarios[0].steps.some((step) => /Fixture isolation/i.test(step.action))).toBe(false)
  })

  it('drops a Fixture isolation line that appears after the first step and folds it into fixture_isolation', () => {
    const { scenarios } = parseQaPlan(scenarioPlan(
      '- Applies to: Library-Report/authoring',
      '- Open the report',
      '    - grid renders',
      '- Fixture isolation: exclusive',
    ))
    expect(scenarios[0].fixture_isolation).toBe('exclusive')
    expect(scenarios[0].steps.map((step) => step.action)).toEqual(['Open the report'])
    expect(scenarios[0].steps.some((step) => /Fixture isolation/i.test(`${step.action} ${step.expected}`))).toBe(false)
  })

  it('throws FIXTURE_ISOLATION_CONFLICT for two different Fixture isolation values on one scenario', () => {
    let error
    try {
      parseQaPlan(scenarioPlan(
        '- Fixture isolation: shared',
        '- Open the report',
        '    - grid renders',
        '- Fixture isolation: exclusive',
      ))
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(Error)
    expect(error.code).toBe('FIXTURE_ISOLATION_CONFLICT')
    expect(error.message).toContain('scenario-01')
  })

  it('plans without a Fixture isolation line parse to fixture_isolation null and otherwise unchanged output', () => {
    const minimal = parseQaPlan(MINIMAL_PLAN).scenarios[0]
    expect(minimal.fixture_isolation).toBeNull()
    expect(minimal.id).toBe('scenario-01')
    expect(minimal.title).toBe('Test scenario one')
    expect(minimal.steps).toHaveLength(2)

    const sanitized = readFileSync(new URL('qa_plan_input.sanitized.md', BCIN9446_FIXTURE), 'utf8')
    const committed = JSON.parse(readFileSync(new URL('scenarios.json', BCIN9446_FIXTURE), 'utf8'))
    const parsed = parseQaPlan(sanitized).scenarios
    expect(parsed).toHaveLength(committed.length)
    expect(parsed.every((scenario) => scenario.fixture_isolation === null)).toBe(true)
    expect(parsed.map(comparableScenario)).toEqual(committed.map(comparableScenario))

    expect(parseQaPlan(scenarioPlan('- Fixture isolation: Exclusive', '- Step', '    - ok')).scenarios[0].fixture_isolation).toBe('exclusive')
    expect(parseQaPlan(scenarioPlan('- Fixture isolation: SHARED', '- Step', '    - ok')).scenarios[0].fixture_isolation).toBe('shared')

    const invalid = parseQaPlan(scenarioPlan('- Fixture isolation: sometimes', '- Real step', '    - ok')).scenarios[0]
    expect(invalid.fixture_isolation).toBeNull()
    expect(invalid.steps.map((step) => step.action)).toContain('Fixture isolation: sometimes')
    expect(invalid.steps.map((step) => step.action)).toContain('Real step')
  })
})
