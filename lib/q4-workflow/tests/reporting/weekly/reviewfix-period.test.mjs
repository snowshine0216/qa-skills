import { expect, test } from 'vitest'
import { setup, request, cutoff } from './fixtures/accepted-preview.mjs'
import { progress, source } from '../../risk/fixtures.mjs'
import { recordProgress } from '../../../risk/workflow.mjs'
import { reviewExactRevision } from '../../../review/workflow.mjs'
import { runWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { runMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { reportEvents, weeklyPeriod } from '../../../reporting/weekly/period.mjs'
import { monthlyPeriod } from '../../../reporting/monthly/period.mjs'

const recordedAt = '2026-10-16T15:00:00+08:00'
const reviewedAt = '2026-10-16T15:05:00+08:00'
test('public progress → exact review → weekly/monthly attributes a known original ISO instant', async () => {
  const f = await setup()
  try {
    const facts = progress({ actualAt: '2026-10-15T10:00:00+08:00' })
    const input = { id: 'progress-probe', expectedRevision: null, sourceKey: 'probe-progress',
      actor: 'fixture-steward', recordedAt, facts, source: source(facts, recordedAt) }
    const saved = await recordProgress(input, { store: f.store })
    expect(saved.exitCode).toBe(0)
    const reviewed = await reviewExactRevision({ id: saved.id, expectedRevision: saved.revisionId,
      revisionId: saved.revisionId, digest: saved.digest, sourceKey: 'probe-review', reviewer: 'fixture-reviewer',
      reviewedAt, action: 'accept' }, { store: f.store })
    expect(reviewed.exitCode).toBe(0)
    const sourceRefs = [{ id: reviewed.id, revisionId: reviewed.headRevisionId, digest: reviewed.save.digest }]
    const weekly = await runWeeklyAlignment({ ...request(f.inventoryRef), sourceRefs }, { store: f.store })
    const monthly = await runMonthlyScorecard({ ...request(f.inventoryRef), id: 'monthly-probe',
      sourceKey: 'probe-monthly', monthStart: '2026-10-01T00:00:00+08:00', sourceRefs }, { store: f.store })
    for (const result of [weekly, monthly]) {
      expect(result.exitCode).toBe(0)
      expect(result.snapshot.projection.events).toEqual([{ sourceId: saved.id, eventId: saved.id,
        eventTime: facts.actualAt, periodState: 'in-period', includedAtCutoff: true,
        recordedAt: reviewedAt, extractedAt: null }])
      expect((await f.store.read(result.id)).snapshot.projection.events).toEqual(result.snapshot.projection.events)
    }
  } finally { f.cleanup() }
})

const controls = [
  ['2026-10-11T23:59:59+08:00', 'prior-period', false],
  ['2026-10-12T00:00:00+08:00', 'in-period', true],
  ['2026-10-11T16:00:00Z', 'in-period', true],
  [cutoff, 'in-period', true],
  ['2026-10-16T16:00:01+08:00', 'in-period', false],
  ['2026-10-19T00:00:00+08:00', 'next-period', false],
  [{ state: 'known', value: '2026-10-15T02:00:00Z', source: 'journal' }, 'in-period', true],
  [{ state: 'unknown', reason: 'Not supplied', source: 'journal' }, 'unknown-event-time', null],
  [{ state: 'unknown', reason: 'No trusted instant', value: cutoff }, 'unknown-event-time', null],
  ['invalid-instant', 'unknown-event-time', null],
]
test.each(controls)('weekly preserves representation and half-open/cutoff attribution %j', (time, state, included) => {
  const record = { id: 'event-one', recordedAt: reviewedAt,
    snapshot: { facts: { actualAt: time }, source: { extractedAt: recordedAt } } }
  const before = structuredClone(record)
  expect(reportEvents([record], weeklyPeriod('2026-10-12T00:00:00+08:00', cutoff), cutoff)).toEqual([
    { sourceId: 'event-one', eventId: 'event-one', eventTime: time, periodState: state,
      includedAtCutoff: included, recordedAt: reviewedAt, extractedAt: recordedAt }])
  expect(record).toEqual(before)
})

test.each([
  ['2026-09-30T23:59:59+08:00', 'prior-period', false],
  ['2026-09-30T16:00:00Z', 'in-period', true],
  ['2026-11-01T00:00:00+08:00', 'next-period', false],
])('monthly keeps own Shanghai boundary %s', (time, periodState, includedAtCutoff) => {
  const record = { id: 'observation', recordedAt: reviewedAt, snapshot: {
    observations: [{ resultId: 'result-one', eventTime: time }], extractedAt: recordedAt } }
  expect(reportEvents([record], monthlyPeriod('2026-10-01T00:00:00+08:00', cutoff), cutoff)[0]).toEqual({
    sourceId: 'observation', eventId: 'result-one', eventTime: time, periodState, includedAtCutoff,
    recordedAt: reviewedAt, extractedAt: recordedAt })
})
