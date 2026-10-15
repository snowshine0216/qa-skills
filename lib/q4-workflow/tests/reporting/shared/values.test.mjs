import { test, expect } from 'vitest'
import { runWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { importGoalEvidence, readGoalEvidence } from '../../../goals/api.mjs'
import { snapshot, request as importRequest, known, unknown } from '../../goals/fixtures/inventory.mjs'
import { metric } from '../../goals/fixtures/measures.mjs'
import { setup, request } from '../weekly/fixtures/accepted-preview.mjs'

test('known zero, unknown, not-applicable and no qualifying measure remain distinct source declarations without a fabricated ratio', async () => {
  const f = await setup()
  try {
    const base = snapshot()
    const measures = [
      { ...metric(known(0)), id: 'empty', numerator: known(0), sample: known(0), declaredRatio: unknown('Empty denominator') },
      { ...metric(unknown('Population unavailable')), id: 'unknown-denominator' },
      { ...metric({ state: 'not-applicable', reason: 'No applicable measure', provenance: 'fixture-source' }), id: 'not-applicable' },
      { ...metric(known(10)), id: 'known-zero', numerator: known(0), declaredRatio: known(0) },
    ]
    const payload = { ...base, inventoryId: 'values-inventory', goals: base.goals.map(goal =>
      goal.id === 'feature' ? { ...goal, metrics: measures } : goal) }
    const imported = importRequest(payload)
    const saved = await importGoalEvidence({ ...imported, append: { ...imported.append, sourceKey: 'fixture:values' } }, { store: f.store })
    expect(saved, JSON.stringify(saved)).toMatchObject({ exitCode: 0 })
    const source = await readGoalEvidence({ id: payload.inventoryId }, { store: f.store })
    const projected = await runWeeklyAlignment(request({ id: source.id, revisionId: source.headRevisionId, digest: source.save.digest }), { store: f.store })
    const metrics = projected.snapshot.projection.goals.find(goal => goal.id === 'feature').metrics
    expect(metrics.map(value => value.ratio.state)).toEqual(['no-qualifying-events', 'withheld', 'not-applicable', 'withheld'])
    expect(metrics.map(value => value.ratio.value)).toEqual([null, null, null, null])
    expect(metrics[3].numerator).toMatchObject({ state: 'known', value: 0 })
    expect(metrics[3].declaredRatio).toMatchObject({ state: 'known', value: 0 })
    expect(metrics[1].denominator.state).toBe('unknown')
  } finally { f.cleanup() }
})

test.each(['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable'])
('source read state %s survives the public report checkpoint without inventing all-clear, attainment or zero', async status => {
  const f = await setup()
  try {
    const head = await f.store.read(f.inventoryRef.id)
    const sources = head.snapshot.sources.map(source => ({ ...source, status, presence: 'no-qualifying-events',
      coverage: { state: status === 'complete' ? 'complete' : 'unknown', omissions: status === 'complete' ? [] : ['Source gap'] } }))
    const saved = await f.store.append({ id: head.id, kind: head.kind, expectedRevision: head.revisionId,
      sourceKey: 'fixture:status', actor: 'fixture-owner', recordedAt: '2026-10-15T10:00:00+08:00',
      payload: { ...head.snapshot, sources } })
    const result = await runWeeklyAlignment(request({ id: saved.id, revisionId: saved.revisionId, digest: saved.digest }), { store: f.store })
    expect(result.exitCode).toBe(0)
    expect(result.snapshot.projection.sources[0]).toMatchObject({ status, presence: 'no-qualifying-events' })
    expect(result.snapshot.projection.coverage.fullCoveragePermitted).toBe(false)
    expect(result.snapshot.projection.attainment.state).toBe('not-evaluated')
  } finally { f.cleanup() }
})
