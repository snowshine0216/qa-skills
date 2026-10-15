import { test, expect } from 'vitest'
import { monthlyPeriod } from '../../../reporting/monthly/period.mjs'
import { runMonthlyScorecard, continueMonthlyScorecard, readMonthlyScorecard, reviewMonthlyScorecard, correctMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { fixture, supplied, request, draftFixture, reviewRequest } from './fixtures/workflow.mjs'
import { fcSource } from '../shared/fixtures/fc-sources.mjs'
import { digestBytes } from '../../../evidence/codec.mjs'

test('Shanghai day-one half-open boundaries, year rollover and partial cutoffs retain independent actual clocks', async () => {
  expect(monthlyPeriod('2026-12-01T00:00:00+08:00', '2027-01-01T00:00:00+08:00'))
    .toEqual({ start: '2026-12-01T00:00:00+08:00', end: '2027-01-01T00:00:00+08:00', timezone: 'Asia/Shanghai', boundary: 'half-open', partial: false })
  for (const start of ['2026-10-02T00:00:00+08:00', '2026-13-01T00:00:00+08:00', '2026-10-01T00:00:00Z']) {
    expect(() => monthlyPeriod(start, '2026-10-16T16:00:00+08:00')).toThrow('INVALID_PERIOD')
  }
  const f = await fixture()
  try {
    const ref = await fcSource(f.store, 1, 'fail', '2026-11-02T09:00:00+08:00')
    const source = await f.store.read(ref.id)
    const times = ['2026-10-01T00:00:00+08:00', '2026-11-01T00:00:00+08:00']
    const changed = await f.store.append({ id: ref.id, kind: source.kind, expectedRevision: source.revisionId,
      actor: 'fixture-owner', sourceKey: 'fixture:boundary-source', recordedAt: '2026-11-02T09:00:00+08:00',
      payload: { ...source.snapshot, extractedAt: '2026-11-02T08:00:00+08:00', observations: source.snapshot.observations.map((o, i) =>
        ({ ...o, eventTime: { state: 'known', value: times[i % 2], provenance: 'fixture-event-journal' } })) } })
    const result = await runMonthlyScorecard({ ...request(f.inventoryRef), id: 'monthly-frozen', sourceKey: 'fixture:freeze',
      preparedAt: '2026-11-02T10:00:00+08:00', asOf: '2026-11-01T00:00:00+08:00',
      sourceRefs: [{ id: ref.id, revisionId: changed.revisionId, digest: changed.digest }] }, { store: f.store })
    expect(result.exitCode).toBe(0)
    expect(result.snapshot.period.partial).toBe(false)
    expect(result.snapshot.preparedAt).toBe('2026-11-02T10:00:00+08:00')
    expect(result.snapshot.projection.events[0]).toMatchObject({ periodState: 'in-period', includedAtCutoff: true,
      extractedAt: '2026-11-02T08:00:00+08:00' })
    const boundary = await f.store.append({ id: ref.id, kind: source.kind, expectedRevision: changed.revisionId,
      actor: 'fixture-owner', sourceKey: 'fixture:next-boundary-source', recordedAt: '2026-11-02T09:05:00+08:00',
      payload: { ...changed.snapshot, observations: changed.snapshot.observations.map(o =>
        ({ ...o, eventTime: { state: 'known', value: times[1], provenance: 'fixture-event-journal' } })) } })
    const next = await runMonthlyScorecard({ ...request(f.inventoryRef), id: 'monthly-next-boundary', sourceKey: 'fixture:next-boundary',
      preparedAt: '2026-11-02T10:00:00+08:00', asOf: '2026-11-01T00:00:00+08:00',
      sourceRefs: [{ id: ref.id, revisionId: boundary.revisionId, digest: boundary.digest }] }, { store: f.store })
    expect(next.snapshot.projection.events[0]).toMatchObject({ periodState: 'next-period', includedAtCutoff: false })
    expect(result.snapshot.projection.reviewedResults).toEqual([])
  } finally { f.cleanup() }
})

test('wording/source-owner correction and weekend addendum preserve accepted historical monthly bytes', async () => {
  const f = await draftFixture()
  try {
    const accepted = await reviewMonthlyScorecard(reviewRequest(f.draft), { store: f.store })
    const markdown = f.authored.monthly.markdown.replace('Proposed\nrecommendation:', 'Revised proposed\nrecommendation:')
    const corrected = await correctMonthlyScorecard({ ...reviewRequest(f.draft), expectedRevision: accepted.headRevisionId,
      permitted: true, actor: 'fixture-steward', sourceKey: 'fixture:wording', recordedAt: '2026-10-17T10:00:00+08:00',
      actualAt: '2026-10-17T09:00:00+08:00', source: 'Explicit supplied wording', reason: 'Clarify proposal',
      authored: { ...f.authored, monthly: { markdown, sha256: digestBytes(markdown) } } }, { store: f.store })
    expect(corrected).toMatchObject({ exitCode: 0, review: { state: 'pending' } })
    expect(corrected.reviewHistory[0].staleForCurrent).toBe(true)
    const historical = await readMonthlyScorecard({ id: f.draft.id, revision: accepted.headRevisionId }, { store: f.store })
    expect(historical.review.state).toBe('accepted')
    expect(historical.documents.monthly.markdown).toBe(f.authored.monthly.markdown)
    const head = await f.store.read(f.inventoryRef.id)
    const ownerCorrection = await f.store.append({ id: head.id, kind: head.kind, expectedRevision: head.revisionId,
      sourceKey: 'fixture:owner-source-correction', actor: 'fixture-source-owner', recordedAt: '2026-10-18T10:00:00+08:00',
      payload: { ...head.snapshot, asOf: '2026-10-18T09:00:00+08:00' } })
    expect((await readMonthlyScorecard({ id: f.draft.id }, { store: f.store })).sourceReconciliation.state).toBe('required')
    const next = await runMonthlyScorecard({ ...request({ id: head.id, revisionId: ownerCorrection.revisionId, digest: ownerCorrection.digest }),
      expectedRevision: corrected.headRevisionId, sourceKey: 'fixture:weekend-addendum', changeKind: 'addendum',
      preparedAt: '2026-10-18T10:05:00+08:00', asOf: '2026-10-18T10:00:00+08:00' }, { store: f.store })
    expect(next).toMatchObject({ exitCode: 0, snapshot: { lineage: { kind: 'addendum' }, documents: null, review: { state: 'pending' } } })
    expect((await readMonthlyScorecard({ id: f.draft.id, revision: accepted.headRevisionId }, { store: f.store })).documents)
      .toEqual(historical.documents)
  } finally { f.cleanup() }
})

test('a future month-end cutoff cannot masquerade as a frozen report prepared before that evidence cutoff', async () => {
  const f = await fixture()
  try {
    const result = await runMonthlyScorecard({ ...request(f.inventoryRef), id: 'monthly-too-early', sourceKey: 'fixture:early-freeze',
      asOf: '2026-11-01T00:00:00+08:00' }, { store: f.store })
    expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_PREPARATION_TIME' })
    expect(await f.store.read('monthly-too-early')).toBeNull()
  } finally { f.cleanup() }
})

test('actual source review after asOf stays in the full census and cannot become a reviewed-at-cutoff highlight', async () => {
  const f = await fixture()
  try {
    const ref = await fcSource(f.store, 8, 'fail', '2026-10-16T16:30:00+08:00')
    const head = await f.store.read(f.inventoryRef.id)
    const inventory = await f.store.append({ id: head.id, kind: head.kind, expectedRevision: head.revisionId,
      sourceKey: 'fixture:monthly-cutoff-inventory', actor: 'fixture-source-owner', recordedAt: '2026-10-16T15:00:00+08:00',
      payload: { ...head.snapshot, goals: head.snapshot.goals.map(goal => ({ ...goal,
        units: goal.units.map(unit => ({ ...unit, underlyingWorkId: ref.id })) })) } })
    const result = await runMonthlyScorecard({ ...request({ id: inventory.id, revisionId: inventory.revisionId, digest: inventory.digest }),
      id: 'monthly-late-review', sourceKey: 'fixture:monthly-late-review', sourceRefs: [ref] }, { store: f.store })
    expect(result.exitCode).toBe(0)
    expect(result.snapshot.projection.reviewedResults).toEqual([])
    expect(result.snapshot.projection.records[0].review.reviewedAt).toBe('2026-10-16T16:30:00+08:00')
    expect(result.snapshot.projection.census[0]).toMatchObject({ verdict: 'failed', reviewAtCutoff: { state: 'unknown' } })
  } finally { f.cleanup() }
})
