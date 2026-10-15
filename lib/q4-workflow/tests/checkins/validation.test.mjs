import { expect, test } from 'vitest'
import { runCheckin } from '../../checkins/workflow.mjs'
import { setup, request, at } from './fixtures.mjs'

const cases = [
  ['inherited answer key', input => { input.answers = [{ key: 'constructor', state: 'known', value: 'unsupported' }] }],
  ['inherited state name', input => { input.answers = [{ key: 'impact', state: 'toString' }] }],
  ['coerced progress time', input => { input.answers = [{ key: 'progress', state: 'known', value: { source: 'manual', description: 'Finding', actualAt: 123 } }] }],
  ['correction without provenance', input => { input.answers = [{ key: 'decision', state: 'correct', value: 'changed' }] }],
  ['bare deadline without timezone', input => { input.answers = [{ key: 'commitment', state: 'known', value: { owner: 'owner', action: 'update', deadline: '2026-10-16', source: 'manual', actualAt: at, provenance: 'manual-log', evidenced: true } }] }],
  ['false verified calendar', input => { input.calendar = { status: 'verified', holidays: ['2026-02-30'], leaveDates: [] } }],
  ['unsupported driver state', input => { input.driverReceipt.status = 'constructor' }],
]
test.each(cases)('public checkin rejects %s before saving any interaction', async (name, change) => {
  const fixture = await setup(), input = request(fixture.concern)
  change(input)
  const result = await runCheckin(input, fixture)
  expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_CHECKIN' })
})

test('typed correction retains original answer/source lineage and never changes owning substantive age', async () => {
  const fixture = await setup(), first = await runCheckin(request(fixture.concern, { answers: [{ key: 'decision', state: 'known', value: 'Need supplied approval', source: 'operator-log' }] }), fixture)
  const corrected = await runCheckin(request(fixture.concern, { sourceKey: 'checkin:correct', expectedRevision: first.revisionId,
    answers: [{ key: 'decision', state: 'correct', value: 'No further decision in fixture', source: 'corrected-operator-log', reason: 'Original decision was stale', actualAt: at }] }), fixture)
  expect(corrected.exitCode).toBe(0)
  expect(corrected.snapshot.answerHistory).toHaveLength(2)
  expect(corrected.snapshot.answerHistory[0].answer.value).toBe('Need supplied approval')
  expect(corrected.snapshot.answerHistory[1].answer.source).toBe('corrected-operator-log')
  expect(corrected.snapshot.aging.origin).toBe('2026-10-01T10:00:00+08:00')
})

test.each([
  ['untyped discovery time', input => { input.discoveryTime = 123 }],
  ['untyped reconciliation', input => { input.reconciliation = { previousConcernRefDigest: 'f'.repeat(64), source: 123, reason: 'source reread' } }],
  ['future actual urgency', input => { input.urgency = { source: 'future-claim', reason: 'Cannot have happened yet', actualAt: '2026-10-17T10:00:00+08:00' } }],
])('%s cannot create a factual interaction revision', async (name, change) => {
  const fixture = await setup(), input = request(fixture.concern)
  change(input)
  expect(await runCheckin(input, fixture)).toMatchObject({ exitCode: 1, error: 'INVALID_CHECKIN' })
})
