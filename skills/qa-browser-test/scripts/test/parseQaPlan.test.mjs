import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/parseQaPlan.mjs'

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
