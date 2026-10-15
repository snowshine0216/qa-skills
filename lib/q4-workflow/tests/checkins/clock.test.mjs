import { expect, test } from 'vitest'
import { runCheckin } from '../../checkins/workflow.mjs'
import { setup, request } from './fixtures.mjs'

test.each([
  ['exactly14', '2026-10-15T10:00:00+08:00', false],
  ['over14', '2026-10-15T10:00:01+08:00', true],
])('%s elapsed calendar days and no-change replies retain the owning age boundary', async (name, now, stalled) => {
  const fixture = await setup(now)
  const result = await runCheckin(request(fixture.concern, { answers: [{ key: 'progress', state: 'no-change' }] }), fixture)
  expect(result.snapshot.aging.stalled).toBe(stalled)
  expect(result.snapshot.aging.origin).toBe('2026-10-01T10:00:00+08:00')
})

test('an outside-window overdue commitment queues; an explicitly invoked next weekday daily checkin gets one reminder while old source coverage stays unknown', async () => {
  const friday = '2026-10-16T18:00:00+08:00', fixture = await setup(friday)
  const answer = { key: 'commitment', state: 'known', value: { id: 'next-update', owner: 'operator', action: 'Update blocker',
    deadline: '2026-10-16T17:00:00+08:00', actualAt: '2026-10-16T16:00:00+08:00', timezone: 'Asia/Shanghai',
    source: 'synthetic-commitment', provenance: 'manual-log', evidenced: true } }
  const queued = await runCheckin(request(fixture.concern, { triggers: ['daily'], answers: [answer] }), fixture)
  expect(queued.snapshot.contact.state).toBe('queued')
  expect(queued.snapshot.followUp.newReminder).toBe(false)
  const monday = await runCheckin(request(fixture.concern, { sourceKey: 'monday-invocation', expectedRevision: queued.revisionId,
    triggers: ['daily'], now: '2026-10-19T10:00:00+08:00' }), fixture)
  expect(monday.snapshot.followUp.newReminder).toBe(true)
  expect(monday.snapshot.aging.state).toBe('unknown')
  expect(monday.snapshot.calendar).toEqual({ status: 'unknown', reason: 'Holiday/leave coverage not supplied' })
  expect(monday.snapshot.reminders).toHaveLength(1)
})
