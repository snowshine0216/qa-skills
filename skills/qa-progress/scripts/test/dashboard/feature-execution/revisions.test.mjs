import { afterEach, expect, test } from 'vitest'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectFeatureRange } from '../../../lib/dashboard/feature-execution/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
test('observed running → paused → running is three retained revisions on its original start day; unchanged replay is one revision', async () => {
  const fixture = nativeFixture(); cleanup.push(fixture.dispose)
  let observed = '2026-10-28T01:00:00Z'
  const executor = createSyncExecutor({ ...fixture, sync: { rtt: null, github: null, rca: null, feature: fixture.feature, clock: () => observed } })
  cleanup.push(executor.close)
  for (const [index, state] of ['**running** (TC-13)', '**paused**: waiting', '**running** (TC-13)', '**running** (TC-13)'].entries()) {
    observed = `2026-10-${28 + index}T01:00:00Z`
    writeRun(fixture.plansRoot, { start: '2026-10-27 23:55', state })
    executor.start(request(`revision-${index}`)); await settle(executor)
  }
  const evidence = readCalendarEvidence({ dbPath: fixture.appDbPath })
  const view = projectFeatureRange({ ...evidence, range: calendarRange('2026-10-27', '2026-10-29') })
  expect(evidence.records.find(record => record.kind === 'feature-execution').sourceRevisions).toHaveLength(3)
  expect(view.span.runs).toEqual({ eligible: 1, finished: 0, running: 1, paused: 0 })
  expect(view.days.map(day => day.runs.eligible)).toEqual([1, 0, 0])
})
