import { describe, expect, it } from 'vitest'
import { classifierDependencyCoverageFailures } from '../lib/classifierDependencyCoverage.mjs'

const plan = `# QA Plan

- Core Functional Flows
    - Save
        * <P1> Save Snapshot
            - Applies to: Library-SubscriptionEditor/authoring
                - Save Snapshot
                    - Snapshot persists
- Out of Scope / Assumptions
    - Deferred clients
        * <P3> Legacy client remains unconfirmed
            - Applies to: Library-SubscriptionEditor/authoring
                - Record the exclusion
                    - The residual risk remains visible
`

describe('classifierDependencyCoverageFailures', () => {
  it('allows a disposition for a known non-executable out-of-scope scenario', () => {
    const manifest = {
      strategy_objects: [], environment_prerequisites: [],
      scenario_dependencies: [
        { scenario: 'Save Snapshot', status: 'none_required', prerequisites: [] },
        { scenario: 'Legacy client remains unconfirmed', status: 'none_required', prerequisites: [] },
      ],
    }

    expect(classifierDependencyCoverageFailures(plan, manifest)).toEqual([])
  })
})
