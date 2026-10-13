import { expect, test } from 'vitest'
import { runWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { request } from '../weekly/fixtures/accepted-preview.mjs'
import { fullFixture } from './fixtures/full-inventory.mjs'

test('independent full census retains adverse, interrupted, no-output, uncaptured and unknown outside-slice members beside deduplicated resources', async () => {
  const f = await fullFixture()
  try {
    const result = await runWeeklyAlignment({ ...request(f.inventoryRef), sourceRefs: f.sourceRefs }, { store: f.store })
    expect(result, JSON.stringify(result)).toMatchObject({ exitCode: 0 })
    const p = result.snapshot.projection
    expect(p.census.filter(row => row.goalId === 'customer').map(row => row.disposition))
      .toEqual(['failed', 'passed', 'blocked', 'inconclusive', 'interrupted', 'uncaptured', 'no-output', 'unknown'])
    expect(p.census.find(row => row.unitId === 'eligible-8')).toMatchObject({ membership: { state: 'unknown' }, surface: 'outside-Library' })
    expect(p.workIds).toHaveLength(8)
    expect(p.customerIssueIds).toEqual(['TEST-1', 'TEST-3', 'TEST-4', 'TEST-5'])
    expect(p.reviewedResults.map(row => row.verdict)).toEqual(['failed', 'confirmed', 'blocked', 'inconclusive'])
    expect(p.resources.effort.personMinutes).toBe(12)
    expect(p.resources.effort.actors).toHaveLength(3)
    expect(p.resources.usage.countedIdentities).toHaveLength(2)
    expect(p.resources.cost.status).toBe('partial')
    expect(p.resources.cost.actualBill).toBe(false)
    expect(p.resources.cost.perAcceptedOutput).toBeNull()
    expect(p.resources.coverage.missingAttempts).toHaveLength(5)
    expect(p.attainment.state).toBe('not-evaluated')
  } finally { f.cleanup() }
})
