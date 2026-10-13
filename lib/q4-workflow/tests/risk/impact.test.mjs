import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import * as operations from '../../risk/workflow.mjs'
import { reviewedScenario, concern, recordedAt } from './fixtures.mjs'
it('flags a retained credible customer impact before RCA while pending review alone only requests review', async () => {
  const impact = { kind: 'customer-impact', description: 'Reproduced regression blocks an agreed customer workflow',
    actualAt: '2026-10-14T10:00:00+08:00', credible: true, rootCause: { state: 'unknown', reason: 'Investigation ongoing' } }
  const state = await reviewedScenario(operations, { facts: concern(recordedAt, { impact }), review: false })
  try {
    const result = await operations.projectRisk('concern-9', { store: state.store, now: recordedAt })
    expect(result.risk).toBe('flagged')
    expect(result.triggers).toEqual(['customer-impact'])
    expect(result.reviewRequested).toBe(true)
    expect(result.aging.state).toBe('unknown')
  } finally { rmSync(state.root, { recursive: true, force: true }) }
  const pending = await reviewedScenario(operations, { review: false })
  try {
    const result = await operations.projectRisk('concern-9', { store: pending.store, now: recordedAt })
    expect(result.risk).toBe('unknown')
    expect(result.triggers).toEqual([])
    expect(result.reviewRequested).toBe(true)
  } finally { rmSync(pending.root, { recursive: true, force: true }) }
})
