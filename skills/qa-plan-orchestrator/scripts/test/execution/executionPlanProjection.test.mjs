import { describe, expect, it } from 'vitest'
import { executionScenariosFromPlan } from '../../lib/execution/executionPlanProjection.mjs'

const plan = `BCIN-8194 QA Plan

- Compatibility
    - Supported platforms, upgrade, and responsive boundaries
        * Workstation client
        * Mobile View
        * <P1> Snapshot persists on Library
            - Applies to: Library-SubscriptionEditor/authoring
                - Save and reopen Snapshot
                    - Snapshot remains selected
        * <P1> Snapshot contract remains compatible through the API
            - Route: api
                - Read the saved subscription
                    - The response retains Snapshot
`

describe('executionScenariosFromPlan', () => {
  it('excludes bare standard-checklist labels that are not executable scenarios', () => {
    const titles = executionScenariosFromPlan(plan).map((scenario) => scenario.title)

    expect(titles).not.toContain('Workstation client')
    expect(titles).not.toContain('Mobile View')
  })

  it('retains matrix-routed and explicit-route scenarios', () => {
    const titles = executionScenariosFromPlan(plan).map((scenario) => scenario.title)

    expect(titles).toEqual([
      'Snapshot persists on Library',
      'Snapshot contract remains compatible through the API',
    ])
  })

  it('excludes disposition content under an assumptions-only layer', () => {
    const assumptionsPlan = `BCIN-8194 QA Plan

- Explicit assumptions
    - Execution boundary
        * <P2> Desktop host remains excluded
            - Not an executable scenario: the desktop host is out of scope.
`

    expect(executionScenariosFromPlan(assumptionsPlan)).toEqual([])
  })
})
