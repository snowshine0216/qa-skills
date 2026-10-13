import { expect, test } from 'vitest'
import * as boundary from '../../checkins/workflow.mjs'
import { at, setup, request } from './fixtures.mjs'

test('manual checkin reads the reviewed concern, saves one prefilled material-gap batch and retains partial answers', async () => {
  const fixture = await setup()
  const result = await boundary.runCheckin(request(fixture.concern, { answers: [{ key: 'impact', state: 'unknown', reason: 'Customer impact not independently known' }] }), fixture)
  expect(result.exitCode).toBe(0)
  expect(result.snapshot.lifecycle).toBe('awaiting-input')
  expect(result.snapshot.batch.reasons).toEqual(['daily', 'event', 'stalled-progress'])
  expect(result.snapshot.batch.prefilled.progress.actualAt).toBe('2026-10-01T10:00:00+08:00')
  expect(result.snapshot.batch.questions.map(question => question.key)).toEqual(['ownerAction', 'decision', 'commitment'])
  expect(result.snapshot.answers.impact).toEqual({ key: 'impact', state: 'unknown', reason: 'Customer impact not independently known' })
  expect(result.snapshot.aging.origin).toBe('2026-10-01T10:00:00+08:00')
  expect(result.snapshot.driver.manualFallback).toBe(true)
  expect(result.snapshot.discoveryTime).toEqual({ state: 'unknown', reason: 'Actual discovery time not supplied' })
  const detail = await boundary.readCheckin(result.id, { store: fixture.store })
  expect(detail.snapshotDigest).toBe(result.snapshotDigest)
  expect(detail.save.verified).toBe(true)
})

test('same concern/material revision merges daily/event/weekly reasons and retains urgent information without another standalone prompt', async () => {
  const fixture = await setup(), first = await boundary.runCheckin(request(fixture.concern), fixture)
  expect(first.snapshot.newStandalone).toBe(true)
  const again = await boundary.runCheckin(request(fixture.concern, { sourceKey: 'checkin:again', expectedRevision: first.revisionId,
    triggers: ['weekly', 'event'], urgency: { source: 'synthetic-event', actualAt: at, reason: 'Material blocker threatens release' } }), fixture)
  expect(again.snapshot.newStandalone).toBe(false)
  expect(again.snapshot.batch.reasons).toEqual(['daily', 'event', 'stalled-progress', 'weekly'])
  expect(again.snapshot.urgentInformation).toEqual([{ source: 'synthetic-event', actualAt: at, reason: 'Material blocker threatens release' }])
  expect(again.snapshot.communication.delivery).toBe('unknown')
  const detail = await boundary.readCheckin(first.id, { store: fixture.store, revision: first.revisionId })
  expect(detail.snapshot.batch.reasons).not.toContain('weekly')
})

test('no-change reuses a supported owner/action answer and keeps the new response in history without resetting age', async () => {
  const fixture = await setup()
  const owner = { key: 'ownerAction', state: 'known', value: { owner: 'operator', action: 'Follow up on blocker', source: 'operator-log' } }
  const first = await boundary.runCheckin(request(fixture.concern, { answers: [owner] }), fixture)
  const next = await boundary.runCheckin(request(fixture.concern, { sourceKey: 'checkin:no-change', expectedRevision: first.revisionId,
    answers: [{ key: 'ownerAction', state: 'no-change' }, { key: 'progress', state: 'no-change' }] }), fixture)
  expect(next.snapshot.answers.ownerAction).toEqual(owner)
  expect(next.snapshot.answerHistory.at(-2).answer).toEqual({ key: 'ownerAction', state: 'no-change' })
  expect(next.snapshot.aging.origin).toBe('2026-10-01T10:00:00+08:00')
  expect(next.snapshot.newStandalone).toBe(false)
})
