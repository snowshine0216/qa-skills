import { afterEach, expect, test } from 'vitest'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { listRetainedRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
test('real native first Sync retains Run/Summary and exposes its start-day progress through the shared calendar', async () => {
  const fixture = nativeFixture(); cleanup.push(fixture.dispose)
  writeRun(fixture.plansRoot, { start: '2026-10-27 23:55', state: '**running** (TC-13)' })
  const executor = createSyncExecutor({ ...fixture, sync: { rtt: null, github: null, rca: null, feature: fixture.feature,
    clock: () => '2026-10-29T02:00:00Z' } }); cleanup.push(executor.close)
  expect(executor.catalog().map(source => source.id)).toContain('local-feature-execution')
  expect(listRetainedRecords({ dbPath: fixture.appDbPath })).toEqual([])
  executor.start(request())
  const done = await settle(executor)
  expect(done.state).toBe('succeeded')
  expect(done.sources[0].receipt.provenanceOrigin).toBe('configured-native-filesystem')
  const evidence = readCalendarEvidence({ dbPath: fixture.appDbPath })
  expect(evidence.records.filter(record => record.kind === 'feature-execution')).toHaveLength(1)
  expect(evidence.records.filter(record => record.kind === 'feature-candidate')).toHaveLength(1)
  expect(evidence.records.find(record => record.kind === 'feature-execution').rawValue.originalId).toBe('BCIN-1/run-a')
  const calendar = projectCalendar({ ...evidence, range: calendarRange('2026-10-27', '2026-10-29') })
  expect(calendar.feature.span.recorded).toEqual({ pass: 9, fail: 2, blocked: 1, notRun: 1, total: 13, handled: 12 })
  expect(calendar.feature.span.runs).toEqual({ eligible: 1, finished: 0, running: 1, paused: 0 })
  expect(calendar.feature.days.map(day => day.recorded?.handled ?? null)).toEqual([12, null, null])
  expect(calendar.feature.span.completeTotal).toBeNull()
  expect(evidence.sources[0].envelope.inputs.some(ref => ref.path.endsWith('test-results.md'))).toBe(true)
  executor.start(request('overlap'))
  await settle(executor)
  expect(listRetainedRecords({ dbPath: fixture.appDbPath })[0].sourceRevisions).toHaveLength(1)
})
