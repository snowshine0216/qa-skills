import { expect, it } from 'vitest'
import { fillPlannerTask } from '../../lib/analyze/fillPlannerTask.mjs'

it('uses existing v2 contract and full approved source context for qa-run without a closure sidecar', () => {
  const task = fillPlannerTask({ feature: 'BCIN-8171', qaRun: '/feature/runs/one' })
  expect(task).toContain('wdio-author-contract/v2')
  expect(task).toContain('source_case.id')
  expect(task).toContain('test_objects')
})
