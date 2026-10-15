import { test, expect } from 'vitest'
import { runWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup, request } from '../weekly/fixtures/accepted-preview.mjs'
import { fcSource } from './fixtures/fc-sources.mjs'

test('actual source review after report cutoff remains visible and cannot become a reviewed-at-cutoff highlight', async () => {
  const f = await setup()
  try {
    const ref = await fcSource(f.store, 7, 'fail', '2026-10-16T16:30:00+08:00')
    const head = await f.store.read(f.inventoryRef.id)
    const goals = head.snapshot.goals.map(goal => ({ ...goal, units: goal.units.map(unit => ({ ...unit, underlyingWorkId: 'work-7' })) }))
    const inventory = await f.store.append({ id: head.id, kind: head.kind, expectedRevision: head.revisionId,
      actor: 'fixture-owner', sourceKey: 'fixture:cutoff:inventory', recordedAt: '2026-10-16T15:00:00+08:00',
      payload: { ...head.snapshot, goals } })
    const result = await runWeeklyAlignment({ ...request({ id: inventory.id, revisionId: inventory.revisionId, digest: inventory.digest }),
      sourceRefs: [ref] }, { store: f.store })
    expect(result.exitCode).toBe(0)
    expect(result.snapshot.projection.records[0].review.reviewedAt).toBe('2026-10-16T16:30:00+08:00')
    expect(result.snapshot.projection.reviewedResults).toEqual([])
    expect(result.snapshot.projection.census[0].reviewAtCutoff).toMatchObject({ state: 'unknown', reason: 'Selected source review is after report cutoff' })
    expect(result.snapshot.projection.census[0].verdict).toBe('failed')
  } finally { f.cleanup() }
})
