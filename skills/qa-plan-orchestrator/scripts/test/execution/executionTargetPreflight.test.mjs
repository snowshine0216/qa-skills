import { describe, expect, it } from 'vitest'
import { validateScenarioExecutionTargets } from '../../lib/execution/executionTargetPreflight.mjs'

const scenario = (over = {}) => ({
  title: 'Verify subscription behavior',
  priority: 'P0',
  matrix: [],
  rawText: '',
  ...over,
})

describe('validateScenarioExecutionTargets', () => {
  it('rejects P0/P1 scenarios with neither Applies-to coordinates nor an explicit route', () => {
    expect(validateScenarioExecutionTargets([scenario()])).toEqual({
      ok: false,
      failures: ['P0 scenario "Verify subscription behavior" has neither an Applies-to coordinate nor an explicit Route declaration'],
    })
  })

  it('accepts an explicit non-UI route and a registered surface declaration', () => {
    expect(validateScenarioExecutionTargets([
      scenario({ rawText: '- Route: api' }),
      scenario({ title: 'Library path', matrix: [{ surface: 'Library-Subscription', mode: 'authoring' }] }),
    ])).toEqual({ ok: true, failures: [] })
  })

  it('does not make P2/P3 target completeness a promotion blocker', () => {
    expect(validateScenarioExecutionTargets([scenario({ priority: 'P2' })])).toEqual({ ok: true, failures: [] })
  })
})
