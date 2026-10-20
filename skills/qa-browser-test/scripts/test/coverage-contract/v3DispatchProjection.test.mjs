import { expect, it } from 'vitest'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'
it('projects grounded action and oracle, rejecting unresolved check content', () => {
  const manifest = { execution_units: [{ unit_id: 'sort:master', display_id: 'Sort', role: 'master', check_ids: ['sort'], initial_status: 'pending' }], checks: [{ check_id: 'sort', action: 'Open Sort', oracle: 'Sort panel appears' }] }
  expect(projectV3Scenarios(manifest)[0].steps[0]).toMatchObject({ check_id: 'sort', description: 'Open Sort → Sort panel appears', action: 'Open Sort', expected_result: 'Sort panel appears' })
  for (const checks of [[], [{ check_id: 'sort', action: 'Open Sort' }], [{ check_id: 'sort', action: ' ', oracle: 'Sort appears' }]]) {
    expect(() => projectV3Scenarios({ ...manifest, checks })).toThrow('CHECKPOINT_DESCRIPTION_INVALID')
  }
})
