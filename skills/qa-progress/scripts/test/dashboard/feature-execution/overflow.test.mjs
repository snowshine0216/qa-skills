import { afterEach, expect, test } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectFeatureRange } from '../../../lib/dashboard/feature-execution/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { nativeFixture, writeRun, request, settle } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
test('safe per-run All rows cannot silently overflow aggregate TC precision', async () => {
  const f = nativeFixture(); cleanup.push(f.dispose)
  for (const name of ['huge-a', 'huge-b']) {
    const path = writeRun(f.plansRoot, { name, start: '2026-10-27 12:00' })
    writeFileSync(path, readFileSync(path, 'utf8').replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 9007199254740991 | 0 | 0 | 0 | 9007199254740991 |'))
  }
  const e = createSyncExecutor({ ...f, sync: { rtt: null, github: null, rca: null, feature: f.feature } }); cleanup.push(e.close)
  e.start(request()); expect((await settle(e)).state).toBe('succeeded')
  const view = projectFeatureRange({ ...readCalendarEvidence({ dbPath: f.appDbPath }), range: calendarRange('2026-10-27', '2026-10-27') })
  expect(view.span.runs.eligible).toBe(2)
  expect(view.span.recorded).toBeNull()
  expect(view.span.reason).toBe('FEATURE_TC_TOTAL_UNSAFE')
})
