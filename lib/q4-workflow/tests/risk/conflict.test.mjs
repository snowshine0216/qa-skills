import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { reviewedScenario, progress, recordedAt } from './fixtures.mjs'
it('retains a material source conflict as unknown with scope, freshness and principal gaps', async () => {
  const state = await reviewedScenario(operations, { events: [progress({ materialConflicts: ['Competing original event times'] })] })
  try {
    const result = await operations.projectRisk('concern-9', { store: state.store, now: recordedAt })
    expect(result.aging.state).toBe('unknown')
    expect(result.coverage.jiraKeys).toEqual(['TEST-9'])
    expect(result.sourceAsOf).toBe(recordedAt)
    expect(result.gaps).toContain('Actual principal entitlement not verified by supplied snapshots')
    expect(result.progress[0].snapshot.facts.materialConflicts).toEqual(['Competing original event times'])
  } finally { rmSync(state.root, { recursive: true, force: true }) }
})
