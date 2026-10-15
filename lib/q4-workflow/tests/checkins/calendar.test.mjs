import { expect, test } from 'vitest'
import { runCheckin } from '../../checkins/workflow.mjs'
import { setup, request } from './fixtures.mjs'

const cases = [
  ['Tuesday daily 10', '2026-10-13T10:00:00+08:00', ['daily'], 'permitted'],
  ['daily before 10', '2026-10-13T09:59:59+08:00', ['daily'], 'queued'],
  ['closing boundary', '2026-10-13T18:00:00+08:00', ['event'], 'queued'],
  ['Friday weekly 16', '2026-10-16T16:00:00+08:00', ['weekly'], 'permitted'],
  ['Friday weekly before 16', '2026-10-16T15:59:59+08:00', ['weekly'], 'queued'],
  ['Saturday', '2026-10-17T10:00:00+08:00', ['daily', 'event'], 'queued'],
  ['Sunday', '2026-10-18T10:00:00+08:00', ['event'], 'queued'],
  ['UTC timezone equivalent', '2026-10-16T02:00:00Z', ['daily'], 'permitted'],
]
test.each(cases)('%s explicitly invoked contact decision follows Shanghai windows without creating a schedule', async (name, now, triggers, state) => {
  const fixture = await setup(now)
  const result = await runCheckin(request(fixture.concern, { triggers }), fixture)
  expect(result.exitCode).toBe(0)
  expect(result.snapshot.contact).toMatchObject({ state, timezone: 'Asia/Shanghai', scheduleConfigured: false })
  expect(result.snapshot.contact.calendarGaps).toContain('Holiday/leave coverage not verified for this day')
  expect(result.snapshot.aging.origin).toBe('2026-10-01T10:00:00+08:00')
})

test.each(['holiday', 'leave'])('verified %s excludes routine contact while calendar aging continues', async kind => {
  const now = '2026-10-16T16:00:00+08:00', fixture = await setup(now)
  const calendar = { status: 'verified', source: 'synthetic-calendar', from: '2026-10-01', through: '2026-10-31',
    holidays: kind === 'holiday' ? ['2026-10-16'] : [], leaveDates: kind === 'leave' ? ['2026-10-16'] : [] }
  const result = await runCheckin(request(fixture.concern, { triggers: ['weekly', 'event'], calendar }), fixture)
  expect(result.snapshot.contact).toMatchObject({ state: 'queued', exclusion: kind, calendarGaps: [] })
  expect(result.snapshot.aging.stalled).toBe(true)
  expect(result.snapshot.batch.reasons).toContain('stalled-progress')
})

test('unverified exclusion cannot silently suppress weekday contact; its calendar gap remains', async () => {
  const fixture = await setup()
  const result = await runCheckin(request(fixture.concern, { calendar: { status: 'partial', holidays: ['2026-10-16'], reason: 'Holiday not verified' } }), fixture)
  expect(result.snapshot.contact.state).toBe('permitted')
  expect(result.snapshot.contact.calendarGaps).not.toEqual([])
})
