import { test, expect } from 'vitest'
import { runWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup, request, cutoff } from './fixtures/accepted-preview.mjs'
import { fullFixture } from '../shared/fixtures/full-inventory.mjs'

test('half-open Shanghai week uses actual event time and Friday cutoff without replacing unknown events with extraction or preparation', async () => {
  const f = await setup()
  try {
    const times = ['2026-10-11T23:59:59+08:00', '2026-10-12T00:00:00+08:00', cutoff,
      '2026-10-17T12:00:00+08:00', '2026-10-19T00:00:00+08:00', null]
    const sourceRefs = []
    for (const [index, value] of times.entries()) {
      const saved = await f.store.append({ id: `event-${index}`, kind: 'supplied-event', expectedRevision: null,
        sourceKey: `fixture:event:${index}`, actor: 'fixture-operator', recordedAt: '2026-10-20T10:00:00+08:00',
        payload: { eventTime: value ? { state: 'known', value, source: 'fixture journal' } :
          { state: 'unknown', reason: 'Original event time unavailable' },
        extractedAt: '2026-10-20T09:00:00+08:00', review: { state: 'pending' } } })
      sourceRefs.push({ id: saved.id, revisionId: saved.revisionId, digest: saved.digest })
    }
    const result = await runWeeklyAlignment({ ...request(f.inventoryRef), sourceRefs,
      preparedAt: '2026-10-20T11:00:00+08:00' }, { store: f.store })
    expect(result.exitCode).toBe(0)
    expect(result.snapshot.projection.events.map(event => event.periodState)).toEqual([
      'prior-period', 'in-period', 'in-period', 'in-period', 'next-period', 'unknown-event-time'])
    expect(result.snapshot.projection.events.map(event => event.includedAtCutoff)).toEqual([false, true, true, false, false, null])
    expect(result.snapshot.projection.events[5]).toMatchObject({ eventTime: { state: 'unknown' },
      extractedAt: '2026-10-20T09:00:00+08:00', recordedAt: '2026-10-20T10:00:00+08:00' })
    expect(result.snapshot.period.partial).toBe(true)
    expect(result.snapshot.preparedAt).toBe('2026-10-20T11:00:00+08:00')
  } finally { f.cleanup() }
})

test('later weekend addendum retains the Friday snapshot and reuses unchanged exact reviewed facts in one material-change batch', async () => {
  const f = await fullFixture()
  try {
    const input = { ...request(f.inventoryRef), sourceRefs: f.sourceRefs }
    const friday = await runWeeklyAlignment(input, { store: f.store })
    const later = await runWeeklyAlignment({ ...input, sourceKey: 'fixture:weekend:addendum', expectedRevision: friday.revisionId,
      asOf: '2026-10-18T23:59:59+08:00', preparedAt: '2026-10-19T10:00:00+08:00',
      changeKind: 'addendum' }, { store: f.store })
    expect(later).toMatchObject({ exitCode: 0, snapshot: { lineage: { kind: 'addendum', predecessorRevision: friday.revisionId },
      materialChanges: { changedSources: [], proofWaiver: false, reviewTargetMinutes: 10 } } })
    expect(later.snapshot.materialChanges.unchangedReviewedFacts).toHaveLength(4)
    const historical = await f.store.read(friday.id, { revision: friday.revisionId })
    expect(historical.digest).toBe(friday.digest)
    expect(historical.snapshot.asOf).toBe(cutoff)
    expect(historical.snapshot.preparedAt).toBe('2026-10-16T16:05:00+08:00')
  } finally { f.cleanup() }
})
